using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

public static class StationeryImportActions
{
    public const string Create = "Create";
    public const string Update = "Update";
}

public sealed class StationeryImportRowDto
{
    public int RowNumber { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public string? GroupName { get; set; }
    public decimal? UnitPrice { get; set; }
    public int? MinStock { get; set; }
    /// <summary>Create | Update; rỗng khi dòng lỗi chưa xác định được.</summary>
    public string? Action { get; set; }
    public List<string> Errors { get; set; } = new();
    public bool IsValid => Errors.Count == 0;
}

public sealed class StationeryImportPreviewDto
{
    public string FileName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public int ErrorRows { get; set; }
    public int ToCreate { get; set; }
    public int ToUpdate { get; set; }
    public bool CanCommit { get; set; }
    public List<StationeryImportRowDto> Rows { get; set; } = new();
}

public sealed class StationeryImportCommitResultDto
{
    public int Created { get; set; }
    public int Updated { get; set; }
}

public interface IStationeryItemImportService
{
    Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default);
    Task<Result<StationeryImportPreviewDto>> PreviewAsync(Guid legalEntityId, IUploadedFile file, CancellationToken ct = default);
    Task<Result<StationeryImportCommitResultDto>> CommitAsync(Guid legalEntityId, IUploadedFile file, CancellationToken ct = default);
}

/// <summary>
/// Nhập danh mục văn phòng phẩm từ Excel / CSV (HC-V01) vào kho của MỘT pháp nhân.
///  - Quyền <c>eoffice.stationery.import</c> tại pháp nhân đó (rule 40: độc lập, không thay bằng <c>.manage</c>).
///  - Mã đã có trong danh mục của pháp nhân → cập nhật tên, nhóm, đơn vị tính, đơn giá, tồn tối thiểu (giữ trạng thái dùng);
///    mã mới → thêm mặt hàng đang dùng. Không nhập số tồn: tồn chỉ đổi qua phiếu kho (HC-V02).
///  - Xem trước và lưu dùng chung một lần đọc + kiểm tra; còn dòng lỗi thì không ghi dòng nào; lưu trong một giao dịch.
/// </summary>
public sealed class StationeryItemImportService : IStationeryItemImportService
{
    public const int MaxRows = 2000;
    public const long MaxFileBytes = 5 * 1024 * 1024;
    public const string TemplateFileName = "Mau_nhap_danh_muc_VPP.xlsx";

    public const string ColCode = "Mã hàng *";
    public const string ColName = "Tên hàng *";
    public const string ColUnit = "Đơn vị tính *";
    public const string ColGroup = "Nhóm hàng";
    public const string ColPrice = "Đơn giá";
    public const string ColMinStock = "Tồn tối thiểu";
    private static readonly string[] Columns = { ColCode, ColName, ColUnit, ColGroup, ColPrice, ColMinStock };
    private static readonly string[] RequiredColumns = { ColCode, ColName, ColUnit };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public StationeryItemImportService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<DownloadedFile>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (!await _permissions.HasAnyScopePermissionAsync(me, EOfficePermissions.StationeryImport, ct))
            return Result<DownloadedFile>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.StationeryImport}.");

        var sample = new List<IReadOnlyList<string?>> { new[] { "BUT-BI-XANH", "Bút bi xanh", "cây", "Bút viết", "5000", "20" } };
        var guide = new List<IReadOnlyList<string?>>
        {
            new[] { ColCode, "Bắt buộc", $"Tối đa {StationeryLimits.CodeMaxLength} ký tự: chữ không dấu, số, \".\", \"-\", \"_\". Tự viết hoa. Mã đã có trong danh mục thì dòng này cập nhật mặt hàng đó." },
            new[] { ColName, "Bắt buộc", $"Tối đa {StationeryLimits.NameMaxLength} ký tự." },
            new[] { ColUnit, "Bắt buộc", $"VD: cây, ram, hộp. Tối đa {StationeryLimits.UnitMaxLength} ký tự." },
            new[] { ColGroup, "Không bắt buộc", $"Tối đa {StationeryLimits.GroupMaxLength} ký tự." },
            new[] { ColPrice, "Không bắt buộc", "Số, đồng. Để trống = 0 (mặt hàng mới) hoặc giữ nguyên (mặt hàng đã có)." },
            new[] { ColMinStock, "Không bắt buộc", $"Số nguyên 0–{StationeryLimits.MaxStock:N0}. Để trống = 0 (mới) hoặc giữ nguyên (đã có)." },
            new[] { "Tồn kho", "", "Không nhập tồn ở đây: dùng Nhập kho hoặc Kiểm kê trên màn Danh mục & tồn kho." },
            new[] { "Lưu", "", $"Tối đa {MaxRows} dòng. Tệp còn dòng lỗi thì không dòng nào được lưu." },
        };
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Danh mục VPP", Columns, sample),
            new StudentExcelPackageHelper.ExcelSheetInput("Hướng dẫn", new[] { "Cột", "Bắt buộc", "Cách nhập" }, guide));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = TemplateFileName,
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }

    public async Task<Result<StationeryImportPreviewDto>> PreviewAsync(Guid legalEntityId, IUploadedFile file, CancellationToken ct = default)
    {
        var analysis = await AnalyzeAsync(legalEntityId, file, track: false, ct);
        return analysis.Success ? Result<StationeryImportPreviewDto>.Ok(analysis.Data!.Preview) : Fail<StationeryImportPreviewDto>(analysis);
    }

    public async Task<Result<StationeryImportCommitResultDto>> CommitAsync(Guid legalEntityId, IUploadedFile file, CancellationToken ct = default)
    {
        var analysis = await AnalyzeAsync(legalEntityId, file, track: true, ct);
        if (!analysis.Success) return Fail<StationeryImportCommitResultDto>(analysis);
        var (preview, plan) = analysis.Data!;
        if (!preview.CanCommit)
        {
            var bad = preview.Rows.Where(r => !r.IsValid).Select(r => r.RowNumber).ToList();
            return Result<StationeryImportCommitResultDto>.Fail("IMPORT_HAS_ERRORS",
                $"Tệp còn {bad.Count} dòng lỗi (dòng {string.Join(", ", bad.Take(10))}{(bad.Count > 10 ? "…" : "")}). Không có dòng nào được lưu — hãy sửa tệp rồi tải lên lại.");
        }

        var me = _currentUser.UserId!.Value;
        var result = new StationeryImportCommitResultDto();
        foreach (var (row, existing) in plan)
        {
            if (existing != null)
            {
                existing.Update(new StationeryItemValues(row.Name, row.GroupName, row.Unit, row.UnitPrice ?? existing.UnitPrice,
                    row.MinStock ?? existing.MinStock, existing.IsActive), me);
                result.Updated++;
            }
            else
            {
                _context.EOfficeStationeryItems.Add(new EOfficeStationeryItem(legalEntityId, row.Code,
                    new StationeryItemValues(row.Name, row.GroupName, row.Unit, row.UnitPrice ?? 0, row.MinStock ?? 0, true), me));
                result.Created++;
            }
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            return Result<StationeryImportCommitResultDto>.Fail("CONCURRENCY_CONFLICT",
                "Danh mục vừa được người khác thay đổi. Không có dòng nào được lưu — vui lòng xem trước lại rồi lưu.");
        }
        return Result<StationeryImportCommitResultDto>.Ok(result, $"Đã nhập danh mục: thêm {result.Created}, cập nhật {result.Updated} mặt hàng.");
    }

    private sealed record Analysis(StationeryImportPreviewDto Preview, List<(StationeryImportRowDto Row, EOfficeStationeryItem? Existing)> Plan);

    private async Task<Result<Analysis>> AnalyzeAsync(Guid legalEntityId, IUploadedFile file, bool track, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } me) return Result<Analysis>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (legalEntityId == Guid.Empty || !await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.StationeryImport, legalEntityId, ct))
            return Result<Analysis>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.StationeryImport} tại pháp nhân này.");

        var read = ReadRows(file);
        if (!read.Success) return Fail<Analysis>(read);
        var rows = read.Data!;

        var codes = rows.Select(r => r.Code).Where(c => c.Length > 0).Distinct().ToList();
        var query = _context.EOfficeStationeryItems.Where(i => i.LegalEntityId == legalEntityId && codes.Contains(i.Code));
        if (!track) query = query.AsNoTracking();
        var existing = (await query.ToListAsync(ct)).ToDictionary(i => i.Code, StringComparer.OrdinalIgnoreCase);

        var plan = new List<(StationeryImportRowDto, EOfficeStationeryItem?)>(rows.Count);
        var firstRowOf = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in rows)
        {
            EOfficeStationeryItem? current = null;
            if (row.Code.Length > 0)
            {
                if (firstRowOf.TryGetValue(row.Code, out var first)) row.Errors.Add($"Trùng mã hàng với dòng {first}.");
                else firstRowOf[row.Code] = row.RowNumber;
                current = existing.GetValueOrDefault(row.Code);
            }

            // Kiểm bằng đúng quy tắc của entity: tạo bản nháp, không thêm vào context.
            try
            {
                _ = new EOfficeStationeryItem(legalEntityId, row.Code,
                    new StationeryItemValues(row.Name, row.GroupName, row.Unit, row.UnitPrice ?? current?.UnitPrice ?? 0, row.MinStock ?? current?.MinStock ?? 0, true), me);
            }
            catch (BusinessRuleViolationException ex)
            {
                row.Errors.Add(ex.Message);
            }
            if (row.IsValid || current != null) row.Action = current != null ? StationeryImportActions.Update : StationeryImportActions.Create;
            plan.Add((row, current));
        }

        var valid = rows.Count(r => r.IsValid);
        var preview = new StationeryImportPreviewDto
        {
            FileName = file.FileName,
            LegalEntityId = legalEntityId,
            TotalRows = rows.Count,
            ValidRows = valid,
            ErrorRows = rows.Count - valid,
            ToCreate = rows.Count(r => r.IsValid && r.Action == StationeryImportActions.Create),
            ToUpdate = rows.Count(r => r.IsValid && r.Action == StationeryImportActions.Update),
            CanCommit = valid == rows.Count,
            Rows = rows,
        };
        return Result<Analysis>.Ok(new Analysis(preview, plan));
    }

    private static Result<List<StationeryImportRowDto>> ReadRows(IUploadedFile file)
    {
        if (file.Length == 0) return Result<List<StationeryImportRowDto>>.Fail("INVALID_FILE", "Tệp rỗng.");
        if (file.Length > MaxFileBytes) return Result<List<StationeryImportRowDto>>.Fail("FILE_TOO_LARGE", "Tệp quá lớn (tối đa 5 MB).");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxRows + 1);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException or IOException)
        {
            return Result<List<StationeryImportRowDto>>.Fail("INVALID_FILE", ex is InvalidDataException ? ex.Message : "Không đọc được tệp. Hãy dùng file mẫu .xlsx.");
        }

        var headers = parsed.Headers.Where(h => !string.IsNullOrWhiteSpace(h)).GroupBy(TaImportText.HeaderKey).ToDictionary(g => g.Key, g => g.First());
        string? Header(string column) => headers.GetValueOrDefault(TaImportText.HeaderKey(column));
        var missing = RequiredColumns.Where(c => Header(c) == null).Select(c => c.TrimEnd(' ', '*')).ToList();
        if (missing.Count > 0)
            return Result<List<StationeryImportRowDto>>.Fail("TEMPLATE_MISMATCH", $"Tệp thiếu cột: {string.Join(", ", missing)}. Hãy dùng file mẫu.");

        var dataRows = parsed.Rows.Where(r => r.Values.Any(v => !string.IsNullOrWhiteSpace(v))).ToList();
        if (dataRows.Count == 0) return Result<List<StationeryImportRowDto>>.Fail("EMPTY_FILE", "Tệp chưa có dòng dữ liệu nào.");
        if (dataRows.Count > MaxRows) return Result<List<StationeryImportRowDto>>.Fail("TOO_MANY_ROWS", $"Tối đa {MaxRows} dòng mỗi lần nhập.");

        string Cell(Dictionary<string, string> row, string column)
            => Header(column) is { } h && row.TryGetValue(h, out var v) ? v.Trim() : string.Empty;

        var rows = new List<StationeryImportRowDto>(dataRows.Count);
        for (var i = 0; i < dataRows.Count; i++)
        {
            var r = dataRows[i];
            var group = Cell(r, ColGroup);
            var dto = new StationeryImportRowDto
            {
                RowNumber = i + 2,
                Code = Cell(r, ColCode).ToUpperInvariant(),
                Name = Cell(r, ColName),
                Unit = Cell(r, ColUnit),
                GroupName = group.Length == 0 ? null : group,
            };
            var price = Cell(r, ColPrice);
            if (price.Length > 0)
            {
                if (TryDecimal(price, out var p)) dto.UnitPrice = p;
                else dto.Errors.Add($"Đơn giá \"{price}\" không phải là số.");
            }
            var min = Cell(r, ColMinStock);
            if (min.Length > 0)
            {
                if (TryDecimal(min, out var m) && m == decimal.Truncate(m) && Math.Abs(m) <= int.MaxValue) dto.MinStock = (int)m;
                else dto.Errors.Add($"Tồn tối thiểu \"{min}\" phải là số nguyên.");
            }
            rows.Add(dto);
        }
        return Result<List<StationeryImportRowDto>>.Ok(rows);
    }

    /// <summary>"5000", "5.000" (nghìn kiểu Việt), "5,000" (nghìn kiểu Anh), "1,5" hoặc "1.5"; Excel trả "5000" cho ô số.</summary>
    private static bool TryDecimal(string text, out decimal value)
    {
        var t = text.Replace(" ", string.Empty).Replace("đ", string.Empty, StringComparison.OrdinalIgnoreCase);
        // Dấu phân cách hàng nghìn: nhóm 3 chữ số sau dấu chấm / phẩy cuối cùng và có từ hai nhóm trở lên, hoặc cả "." lẫn ",".
        if (System.Text.RegularExpressions.Regex.IsMatch(t, @"^-?\d{1,3}([.,]\d{3})+$") && !System.Text.RegularExpressions.Regex.IsMatch(t, @"^-?\d+[.,]\d{1,2}$"))
            t = t.Replace(".", string.Empty).Replace(",", string.Empty);
        return decimal.TryParse(t.Replace(',', '.'), NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out value);
    }

    private static Result<T> Fail<T>(Result failure) => Result<T>.Fail(failure.ErrorCode!, failure.Message!);
}
