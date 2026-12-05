using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;
using ShdOneErp.Application.Modules.SystemGeography.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.SystemGeography.Services;

/// <summary>
/// Import dữ liệu địa lý hàng loạt (SYS-REF-03 / AC04).
/// - Preview: parse + validate từng dòng, ghi lỗi theo dòng, KHÔNG ghi dữ liệu nghiệp vụ.
/// - Commit: chỉ chạy khi không còn dòng lỗi; ghi trong một lần SaveChanges (transaction) => không ghi dữ liệu sai.
/// - Retry an toàn: commit lại cùng batch đã COMMIT => không tạo bản ghi trùng.
/// </summary>
public class GeographyImportService : IGeographyImportService
{
    public const string PermissionImport = "system.geography.import";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public GeographyImportService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    private async Task<bool> HasPermissionAsync(string permissionCode, CancellationToken cancellationToken)
    {
        if (_currentUser.IsAdmin) return true;
        if (!_currentUser.UserId.HasValue) return false;

        return await _permissionResolver.HasPermissionAsync(
            _currentUser.UserId.Value,
            permissionCode,
            cancellationToken: cancellationToken);
    }

    // =========================================================================
    // PREVIEW
    // =========================================================================

    public async Task<Result<GeographyImportPreviewResult>> PreviewAsync(GeographyImportPreviewRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionImport, cancellationToken))
            return Result<GeographyImportPreviewResult>.Fail("FORBIDDEN", "Bạn không có quyền import dữ liệu địa lý (system.geography.import).");

        var validator = new GeographyImportPreviewRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result<GeographyImportPreviewResult>.Fail("VALIDATION_ERROR", "Tệp import không hợp lệ.", errors);
        }

        if (request.SourceId.HasValue && !await _context.GeographySources.AnyAsync(s => s.Id == request.SourceId.Value, cancellationToken))
            return Result<GeographyImportPreviewResult>.Fail("INVALID_SOURCE", "Nguồn dữ liệu không tồn tại.");

        IReadOnlyList<GeographyCsvRow> parsedRows;
        try
        {
            parsedRows = GeographyCsvParser.Parse(request.Content);
        }
        catch (FormatException ex)
        {
            return Result<GeographyImportPreviewResult>.Fail("INVALID_CSV", $"Tệp CSV không hợp lệ: {ex.Message}");
        }

        if (parsedRows.Count == 0)
            return Result<GeographyImportPreviewResult>.Fail("EMPTY_FILE", "Tệp import không có dòng dữ liệu nào.");

        var contentHash = ComputeSha256(request.Content);

        var unitTypes = await _context.GeographyUnitTypes.AsNoTracking().ToListAsync(cancellationToken);
        var unitTypeByCode = unitTypes
            .Where(t => t.IsActive)
            .GroupBy(t => t.Code)
            .ToDictionary(g => g.Key, g => g.First());

        var existingUnits = await _context.GeographyUnits.AsNoTracking().ToListAsync(cancellationToken);
        var currentVersionNames = await LoadCurrentVersionNamesAsync(
            existingUnits.Select(u => u.Id).ToList(),
            cancellationToken);

        // Bản đồ scope: mã quốc gia (cấp gốc) -> đơn vị tương ứng trong DB.
        var countryByCode = existingUnits
            .Where(u => u.CountryId == null)
            .GroupBy(u => u.Code)
            .ToDictionary(g => g.Key, g => g.First());

        var countryCodeById = existingUnits
            .Where(u => u.CountryId == null)
            .GroupBy(u => u.Id)
            .ToDictionary(g => g.Key, g => g.First().Code);

        var dbUnitByCode = existingUnits
            .GroupBy(u => u.Code)
            .ToDictionary(g => g.Key, g => g.ToList());

        var rows = new List<PreviewRow>();

        // PASS 1: thu thập toàn bộ mã trong tệp để biết trước các tham chiếu nội bộ
        // (quốc gia / đơn vị cha được tạo ở dòng khác trong cùng tệp).
        var inFileByCode = new Dictionary<string, GeographyCsvRow>(StringComparer.OrdinalIgnoreCase);

        foreach (var parsed in parsedRows)
        {
            var rawCode = parsed.Code?.Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(rawCode))
                continue;

            if (!inFileByCode.ContainsKey(rawCode))
                inFileByCode[rawCode] = parsed;
        }

        // PASS 2: validate từng dòng.
        var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var parsed in parsedRows)
        {
            var code = parsed.Code?.Trim().ToUpperInvariant();
            var name = parsed.Name?.Trim();
            var parentCode = parsed.ParentCode?.Trim().ToUpperInvariant();
            var unitTypeCode = parsed.UnitTypeCode?.Trim().ToUpperInvariant();
            var countryCode = parsed.CountryCode?.Trim().ToUpperInvariant();

            string? error = null;
            var action = "ERROR";

            if (string.IsNullOrWhiteSpace(code))
            {
                error = "Thiếu mã đơn vị (Code).";
            }
            else if (!GeographyCodeRules.IsValidCode(code))
            {
                error = $"Mã '{code}' không hợp lệ (chỉ cho phép chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm).";
            }
            else if (string.IsNullOrWhiteSpace(name))
            {
                error = "Thiếu tên đơn vị (Name).";
            }
            else if (seenCodes.Contains(code))
            {
                // Lần xuất hiện thứ hai trở đi của cùng một mã trong tệp.
                error = $"Mã '{code}' bị trùng trong cùng tệp import.";
            }
            else if (string.IsNullOrWhiteSpace(unitTypeCode))
            {
                error = "Thiếu mã loại đơn vị (UnitTypeCode).";
            }
            else if (!unitTypeByCode.ContainsKey(unitTypeCode))
            {
                error = $"Mã loại đơn vị '{unitTypeCode}' không tồn tại hoặc đã ngừng dùng.";
            }
            else if (unitTypeByCode[unitTypeCode].ParentTypeId is not null
                && string.IsNullOrWhiteSpace(parentCode)
                && string.IsNullOrWhiteSpace(countryCode))
            {
                // Loại đơn vị không phải cấp quốc gia => bắt buộc phải có cha hoặc quốc gia.
                error = $"Đơn vị loại '{unitTypeCode}' phải có mã đơn vị cha (ParentCode) hoặc mã quốc gia (CountryCode).";
            }
            else if (!string.IsNullOrWhiteSpace(countryCode)
                && !countryByCode.ContainsKey(countryCode)
                && !IsCountryLevelRow(countryCode!, inFileByCode, unitTypeByCode))
            {
                error = $"Mã quốc gia '{countryCode}' không tồn tại.";
            }

            if (error is null && !string.IsNullOrWhiteSpace(parentCode))
            {
                var parentExists = existingUnits.Any(u => u.Code == parentCode)
                    || inFileByCode.ContainsKey(parentCode);
                if (!parentExists)
                    error = $"Mã đơn vị cha '{parentCode}' không tồn tại.";
                else if (inFileByCode.ContainsKey(parentCode) && DetectInFileCycle(parentCode, inFileByCode))
                    error = $"Phân cấp tạo vòng lặp: '{parentCode}' không thể làm cha của '{code}'.";
            }

            if (error is null)
            {
                seenCodes.Add(code!);

                var scopeKey = CountryScopeOfRow(code!, parentCode, countryCode, inFileByCode, dbUnitByCode, countryCodeById);
                var existing = existingUnits.FirstOrDefault(u =>
                    u.Code == code && CountryScopeOfDbUnit(u, countryCodeById) == scopeKey);

                if (existing is null)
                {
                    action = "CREATE";
                }
                else
                {
                    var currentVersionName = currentVersionNames.GetValueOrDefault(existing.Id);
                    action = string.Equals(currentVersionName, name, StringComparison.Ordinal) ? "UNCHANGED" : "UPDATE";
                }
            }

            rows.Add(new PreviewRow(
                parsed.RowNumber,
                action,
                code,
                name,
                parentCode,
                unitTypeCode,
                countryCode,
                error));
        }

        var createCount = rows.Count(r => r.Action == "CREATE");
        var updateCount = rows.Count(r => r.Action == "UPDATE");
        var unchangedCount = rows.Count(r => r.Action == "UNCHANGED");
        var errorCount = rows.Count(r => r.Action == "ERROR");

        try
        {
            var batch = new GeographyImportBatch(request.FileName, contentHash, request.SourceId, _currentUser.UserId);
            batch.SetCounts(rows.Count, createCount, updateCount, unchangedCount, errorCount);

            _context.GeographyImportBatches.Add(batch);

            foreach (var row in rows)
            {
                var entity = new GeographyImportRow(
                    batch.Id,
                    row.RowNumber,
                    row.Action,
                    row.Code,
                    row.Name,
                    row.ParentCode,
                    row.UnitTypeCode,
                    row.CountryCode,
                    row.ErrorMessage);
                _context.GeographyImportRows.Add(entity);
            }

            await _context.SaveChangesAsync(cancellationToken);

            var preview = new GeographyImportPreviewResult
            {
                BatchId = batch.Id,
                FileName = batch.FileName,
                ContentHash = batch.ContentHash,
                TotalRows = rows.Count,
                CreateCount = createCount,
                UpdateCount = updateCount,
                UnchangedCount = unchangedCount,
                ErrorCount = errorCount,
                HasErrors = errorCount > 0,
                Rows = rows.Select(r => new GeographyImportRowDto
                {
                    Id = null,
                    RowNumber = r.RowNumber,
                    Action = r.Action,
                    Code = r.Code,
                    Name = r.Name,
                    ParentCode = r.ParentCode,
                    UnitTypeCode = r.UnitTypeCode,
                    CountryCode = r.CountryCode,
                    ErrorMessage = r.ErrorMessage
                }).ToList()
            };

            return Result<GeographyImportPreviewResult>.Ok(preview, errorCount > 0
                ? $"Preview hoàn tất: {errorCount} dòng lỗi. Không thể commit cho tới khi hết lỗi."
                : "Preview hoàn tất. Dữ liệu chưa được ghi cho tới khi commit.");
        }
        catch (DomainException ex)
        {
            return Result<GeographyImportPreviewResult>.Fail(ex.Code, ex.Message);
        }
    }

    // =========================================================================
    // COMMIT
    // =========================================================================

    public async Task<Result<GeographyImportCommitResult>> CommitAsync(Guid batchId, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionImport, cancellationToken))
            return Result<GeographyImportCommitResult>.Fail("FORBIDDEN", "Bạn không có quyền import dữ liệu địa lý (system.geography.import).");

        var batch = await _context.GeographyImportBatches.FirstOrDefaultAsync(b => b.Id == batchId, cancellationToken);
        if (batch is null)
            return Result<GeographyImportCommitResult>.Fail("NOT_FOUND", "Không tìm thấy batch import.");

        // Retry an toàn: batch đã commit => không ghi lại, trả kết quả cũ.
        if (batch.IsCommitted)
        {
            return Result<GeographyImportCommitResult>.Ok(new GeographyImportCommitResult
            {
                BatchId = batch.Id,
                Status = batch.Status,
                CreatedCount = batch.CreateCount,
                UpdateCount = batch.UpdateCount,
                UnchangedCount = batch.UnchangedCount,
                ErrorCount = batch.ErrorCount,
                AlreadyCommitted = true
            }, "Batch đã được commit trước đó. Không có thay đổi mới.");
        }

        var rows = await _context.GeographyImportRows
            .Where(r => r.BatchId == batch.Id)
            .OrderBy(r => r.RowNumber)
            .ToListAsync(cancellationToken);

        var errorRows = rows.Where(r => r.Action == "ERROR").ToList();
        if (errorRows.Count > 0)
        {
            return Result<GeographyImportCommitResult>.Fail(
                "IMPORT_HAS_ERRORS",
                $"Batch import còn {errorRows.Count} dòng lỗi. Không có dữ liệu nào được ghi. Vui lòng sửa tệp và preview lại.");
        }

        var unitTypes = await _context.GeographyUnitTypes.AsNoTracking().ToListAsync(cancellationToken);
        var unitTypeByCode = unitTypes
            .GroupBy(t => t.Code)
            .ToDictionary(g => g.Key, g => g.First());

        var existingUnits = await _context.GeographyUnits.ToListAsync(cancellationToken);
        var countryByCode = existingUnits
            .Where(u => u.CountryId == null)
            .GroupBy(u => u.Code)
            .ToDictionary(g => g.Key, g => g.First());

        // Đơn vị được tạo trong chính batch này (dùng để nối cha-con trong cùng tệp).
        var createdByCode = new Dictionary<string, GeographyUnit>(StringComparer.OrdinalIgnoreCase);
        var createdCount = 0;
        var updatedCount = 0;
        var unchangedCount = 0;

        try
        {
            // Sắp xếp theo thứ tự phụ thuộc: cha trước con.
            var ordered = OrderByDependency(rows);

            foreach (var row in ordered)
            {
                var code = row.Code?.Trim().ToUpperInvariant();
                if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(row.Name))
                    continue;

                var unitTypeCode = row.UnitTypeCode?.Trim().ToUpperInvariant();
                if (unitTypeCode is null || !unitTypeByCode.TryGetValue(unitTypeCode, out var unitType))
                    continue;

                var parentCode = row.ParentCode?.Trim().ToUpperInvariant();
                var countryCode = row.CountryCode?.Trim().ToUpperInvariant();

                // Xác định đơn vị cha (từ DB hoặc từ chính batch này).
                GeographyUnit? parentUnit = null;
                if (!string.IsNullOrWhiteSpace(parentCode))
                {
                    parentUnit = createdByCode.TryGetValue(parentCode, out var newlyCreated)
                        ? newlyCreated
                        : existingUnits.FirstOrDefault(u => u.Code == parentCode);
                }

                // Xác định quốc gia (đơn vị cấp gốc) chứa đơn vị này.
                // Quốc gia có thể đã tồn tại trong DB hoặc được tạo ở dòng trước trong cùng tệp.
                Guid? countryId = null;
                if (!string.IsNullOrWhiteSpace(countryCode))
                {
                    if (createdByCode.TryGetValue(countryCode, out var createdCountry) && createdCountry.CountryId is null)
                        countryId = createdCountry.Id;
                    else if (countryByCode.TryGetValue(countryCode, out var country))
                        countryId = country.Id;
                }
                else if (parentUnit is not null)
                {
                    countryId = parentUnit.CountryId ?? parentUnit.Id;
                }

                var existing = existingUnits.FirstOrDefault(u =>
                    u.Code == code && ((countryId == null && u.CountryId == null) || (countryId != null && u.CountryId == countryId)));

                if (existing is null)
                {
                    var unit = new GeographyUnit(unitType.Id, code, countryId, parentUnit?.Id);
                    var version = new GeographyUnitVersion(unit.Id, 1, row.Name!, null, batch.SourceId, null, "CREATE");

                    _context.GeographyUnits.Add(unit);
                    _context.GeographyUnitVersions.Add(version);
                    existingUnits.Add(unit);
                    createdByCode[code] = unit;
                    createdCount++;
                    continue;
                }

                var currentVersion = await _context.GeographyUnitVersions
                    .Where(v => v.UnitId == existing.Id && v.EffectiveToUtc == null)
                    .OrderByDescending(v => v.VersionNo)
                    .FirstOrDefaultAsync(cancellationToken);

                if (currentVersion is not null && string.Equals(currentVersion.Name.Trim(), row.Name!.Trim(), StringComparison.Ordinal))
                {
                    unchangedCount++;
                    continue;
                }

                // AC02: đóng version hiện hành, tạo version mới (không sửa dòng cũ)
                var effectiveFrom = DateTime.UtcNow;
                if (currentVersion is not null)
                {
                    var closeAt = effectiveFrom > currentVersion.EffectiveFromUtc
                        ? effectiveFrom
                        : currentVersion.EffectiveFromUtc.AddTicks(1);
                    currentVersion.Close(closeAt);
                }

                var nextVersionNo = (currentVersion?.VersionNo ?? 0) + 1;
                _context.GeographyUnitVersions.Add(new GeographyUnitVersion(
                    existing.Id,
                    nextVersionNo,
                    row.Name!,
                    effectiveFrom,
                    batch.SourceId,
                    null,
                    "RENAME"));

                updatedCount++;
            }

            batch.SetCounts(rows.Count, createdCount, updatedCount, unchangedCount, 0);
            batch.MarkCommitted();

            // Một lần SaveChanges => EF Core bọc trong transaction, không ghi dữ liệu sai dở dang.
            await _context.SaveChangesAsync(cancellationToken);

            return Result<GeographyImportCommitResult>.Ok(new GeographyImportCommitResult
            {
                BatchId = batch.Id,
                Status = batch.Status,
                CreatedCount = createdCount,
                UpdateCount = updatedCount,
                UnchangedCount = unchangedCount,
                ErrorCount = 0,
                AlreadyCommitted = false
            }, $"Import thành công: {createdCount} tạo mới, {updatedCount} cập nhật, {unchangedCount} không đổi.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<GeographyImportCommitResult>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác trong lúc import. Vui lòng thử lại.");
        }
        catch (DomainException ex)
        {
            return Result<GeographyImportCommitResult>.Fail(ex.Code, ex.Message);
        }
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    /// <summary>
    /// Kiểm tra một mã trong tệp import có phải đơn vị cấp quốc gia hay không.
    /// Quốc gia là đơn vị dùng loại có ParentTypeId = NULL và không có đơn vị cha.
    /// </summary>
    private static bool IsCountryLevelRow(
        string code,
        Dictionary<string, GeographyCsvRow> inFileByCode,
        Dictionary<string, GeographyUnitType> unitTypeByCode)
    {
        if (!inFileByCode.TryGetValue(code, out var row))
            return false;

        var unitTypeCode = row.UnitTypeCode?.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(unitTypeCode)
            || !unitTypeByCode.TryGetValue(unitTypeCode, out var unitType))
            return false;

        if (unitType.ParentTypeId is not null)
            return false;

        return string.IsNullOrWhiteSpace(row.ParentCode?.Trim());
    }

    /// <summary>
    /// Mã quốc gia (đơn vị cấp gốc) chứa một đơn vị đang tồn tại trong DB.
    /// Đơn vị cấp gốc (CountryId = NULL) thuộc về chính nó.
    /// </summary>
    private static string CountryScopeOfDbUnit(GeographyUnit unit, Dictionary<Guid, string> countryCodeById)
    {
        if (unit.CountryId is null)
            return unit.Code;

        return countryCodeById.TryGetValue(unit.CountryId.Value, out var code)
            ? code
            : unit.CountryId.Value.ToString("N");
    }

    /// <summary>
    /// Mã quốc gia (đơn vị cấp gốc) chứa một dòng trong tệp import.
    /// - Có ParentCode =&gt; kế thừa scope của cha (cha có thể nằm trong DB hoặc trong cùng tệp).
    /// - Có CountryCode =&gt; scope là quốc gia được chỉ định.
    /// - Không có cả hai =&gt; dòng này là cấp gốc, scope là chính mã của nó.
    /// </summary>
    private static string CountryScopeOfRow(
        string code,
        string? parentCode,
        string? countryCode,
        Dictionary<string, GeographyCsvRow> inFileByCode,
        Dictionary<string, List<GeographyUnit>> dbUnitByCode,
        Dictionary<Guid, string> countryCodeById,
        HashSet<string>? visiting = null)
    {
        visiting ??= new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!visiting.Add(code))
            return code; // vòng lặp đã được chặn ở bước validate

        if (!string.IsNullOrWhiteSpace(parentCode))
        {
            if (inFileByCode.TryGetValue(parentCode, out var parentRow))
            {
                var scope = CountryScopeOfRow(
                    parentCode,
                    parentRow.ParentCode?.Trim().ToUpperInvariant(),
                    parentRow.CountryCode?.Trim().ToUpperInvariant(),
                    inFileByCode,
                    dbUnitByCode,
                    countryCodeById,
                    visiting);

                visiting.Remove(code);
                return scope;
            }

            if (dbUnitByCode.TryGetValue(parentCode, out var parentCandidates))
            {
                visiting.Remove(code);

                if (parentCandidates.Count == 1)
                    return CountryScopeOfDbUnit(parentCandidates[0], countryCodeById);

                // Nhiều đơn vị cùng mã ở các quốc gia khác nhau => dùng CountryCode của dòng để chọn.
                if (!string.IsNullOrWhiteSpace(countryCode))
                {
                    var matched = parentCandidates.FirstOrDefault(u =>
                        CountryScopeOfDbUnit(u, countryCodeById) == countryCode);
                    if (matched is not null)
                        return countryCode;
                }

                return countryCode ?? parentCode;
            }

            visiting.Remove(code);
            return parentCode;
        }

        visiting.Remove(code);

        if (!string.IsNullOrWhiteSpace(countryCode))
            return countryCode;

        return code;
    }

    /// <summary>
    /// Phát hiện vòng lặp phân cấp giữa các dòng trong cùng tệp import.
    /// </summary>
    private static bool DetectInFileCycle(string code, Dictionary<string, GeographyCsvRow> inFileByCode)
    {
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var current = code;

        while (!string.IsNullOrWhiteSpace(current))
        {
            if (!visited.Add(current))
                return true;

            if (!inFileByCode.TryGetValue(current, out var row))
                return false;

            current = row.ParentCode?.Trim().ToUpperInvariant() ?? string.Empty;
        }

        return false;
    }

    /// <summary>
    /// Sắp xếp các dòng theo thứ tự phụ thuộc (cha trước con) để trong cùng một tệp,
    /// đơn vị cha luôn được tạo trước đơn vị con.
    /// </summary>
    private static List<GeographyImportRow> OrderByDependency(List<GeographyImportRow> rows)
    {
        var byCode = rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Code))
            .GroupBy(r => r.Code!.Trim().ToUpperInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        var ordered = new List<GeographyImportRow>();
        var visited = new HashSet<Guid>();

        void Visit(GeographyImportRow row, HashSet<Guid> path)
        {
            if (visited.Contains(row.Id) || !path.Add(row.Id))
                return;

            var parentCode = row.ParentCode?.Trim().ToUpperInvariant();
            if (!string.IsNullOrWhiteSpace(parentCode)
                && byCode.TryGetValue(parentCode, out var parentRow)
                && !parentRow.Id.Equals(row.Id))
            {
                Visit(parentRow, path);
            }

            path.Remove(row.Id);
            if (visited.Add(row.Id))
                ordered.Add(row);
        }

        foreach (var row in rows)
            Visit(row, new HashSet<Guid>());

        return ordered;
    }

    private async Task<Dictionary<Guid, string>> LoadCurrentVersionNamesAsync(List<Guid> unitIds, CancellationToken cancellationToken)
    {
        if (unitIds.Count == 0)
            return new Dictionary<Guid, string>();

        var versions = await _context.GeographyUnitVersions.AsNoTracking()
            .Where(v => unitIds.Contains(v.UnitId) && v.EffectiveToUtc == null)
            .OrderByDescending(v => v.VersionNo)
            .ToListAsync(cancellationToken);

        return versions
            .GroupBy(v => v.UnitId)
            .ToDictionary(g => g.Key, g => g.First().Name);
    }

    /// <summary>
    /// Dòng preview trong bộ nhớ (chưa ghi DB). Chỉ ghi thành entity System_GeographyImportRows
    /// sau khi đã có BatchId hợp lệ.
    /// </summary>
    private sealed record PreviewRow(
        int RowNumber,
        string Action,
        string? Code,
        string? Name,
        string? ParentCode,
        string? UnitTypeCode,
        string? CountryCode,
        string? ErrorMessage);

    public static string ComputeSha256(string content)
    {
        var bytes = Encoding.UTF8.GetBytes(content ?? string.Empty);
        var hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}

/// <summary>
/// Parser CSV địa lý. Cột bắt buộc: Code, Name. Cột tùy chọn: ParentCode, UnitTypeCode, CountryCode.
/// Dòng tiêu đề (header) được đọc theo tên cột, không phân biệt hoa thường.
/// </summary>
public static class GeographyCsvParser
{
    private static readonly string[] SupportedColumns =
    {
        "code", "name", "parentcode", "unittypecode", "countrycode"
    };

    public static IReadOnlyList<GeographyCsvRow> Parse(string content)
    {
        if (string.IsNullOrWhiteSpace(content))
            return Array.Empty<GeographyCsvRow>();

        var lines = SplitLines(content);
        var rows = new List<GeographyCsvRow>();

        var headerMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var headerFound = false;

        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            if (string.IsNullOrWhiteSpace(line))
                continue;

            var cells = SplitCsvLine(line);

            if (!headerFound)
            {
                var normalized = cells.Select(c => c.Trim().ToLowerInvariant()).ToList();
                var codeIndex = normalized.IndexOf("code");
                var nameIndex = normalized.IndexOf("name");
                if (codeIndex < 0 || nameIndex < 0)
                    throw new FormatException("Tệp CSV phải có dòng tiêu đề chứa các cột Code và Name.");

                headerFound = true;
                for (var c = 0; c < normalized.Count; c++)
                {
                    if (SupportedColumns.Contains(normalized[c]))
                        headerMap[normalized[c]] = c;
                }

                continue;
            }

            rows.Add(new GeographyCsvRow
            {
                RowNumber = i + 1,
                Code = GetCell(cells, headerMap, "code"),
                Name = GetCell(cells, headerMap, "name"),
                ParentCode = GetCell(cells, headerMap, "parentcode"),
                UnitTypeCode = GetCell(cells, headerMap, "unittypecode"),
                CountryCode = GetCell(cells, headerMap, "countrycode")
            });
        }

        return rows;
    }

    private static string? GetCell(IReadOnlyList<string> cells, IReadOnlyDictionary<string, int> headerMap, string column)
    {
        if (!headerMap.TryGetValue(column, out var index)) return null;
        if (index >= cells.Count) return null;
        var value = cells[index].Trim();
        return string.IsNullOrEmpty(value) ? null : value;
    }

    private static List<string> SplitLines(string content)
    {
        return content
            .Replace("\r\n", "\n")
            .Replace('\r', '\n')
            .Split('\n')
            .ToList();
    }

    private static List<string> SplitCsvLine(string line)
    {
        var cells = new List<string>();
        var current = new StringBuilder();
        var inQuotes = false;

        for (var i = 0; i < line.Length; i++)
        {
            var ch = line[i];

            if (inQuotes)
            {
                if (ch == '"')
                {
                    if (i + 1 < line.Length && line[i + 1] == '"')
                    {
                        current.Append('"');
                        i++;
                    }
                    else
                    {
                        inQuotes = false;
                    }
                }
                else
                {
                    current.Append(ch);
                }
            }
            else
            {
                if (ch == '"')
                {
                    inQuotes = true;
                }
                else if (ch == ',')
                {
                    cells.Add(current.ToString());
                    current.Clear();
                }
                else
                {
                    current.Append(ch);
                }
            }
        }

        cells.Add(current.ToString());
        return cells;
    }
}
