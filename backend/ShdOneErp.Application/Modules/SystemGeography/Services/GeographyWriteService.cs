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
/// Write-side (EF Core) cho module Địa lý SYS-REF-03.
/// - Fail-closed phân quyền (defense in depth ngoài [Authorize] của API).
/// - Chống vòng lặp phân cấp (CYCLIC_HIERARCHY).
/// - Mã (Code) bất biến sau khi tạo; trùng mã theo phạm vi =&gt; DUPLICATE_CODE.
/// - Đổi tên / sáp nhập: đóng version hiện hành và tạo version mới (VersionNo + 1), không sửa dòng cũ (AC02).
/// - RowVersion bắt buộc khi cập nhật =&gt; CONCURRENCY_CONFLICT (HTTP 409).
/// </summary>
public class GeographyWriteService : IGeographyWriteService
{
    public const string PermissionView = "system.geography.view";
    public const string PermissionManage = "system.geography.manage";
    public const string PermissionImport = "system.geography.import";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public GeographyWriteService(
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

    private static byte[] ParseRowVersion(string? rowVersion)
    {
        if (string.IsNullOrWhiteSpace(rowVersion))
            return [];

        try
        {
            return Convert.FromBase64String(rowVersion);
        }
        catch (FormatException)
        {
            throw new BusinessRuleViolationException("INVALID_ROW_VERSION", "Mã phiên bản (RowVersion) không hợp lệ.");
        }
    }

    /// <summary>
    /// So sánh RowVersion do client gửi với RowVersion hiện tại trong DB.
    /// Bắt buộc kiểm tra tường minh: khi thay đổi chỉ tạo thêm dòng version
    /// (đổi tên / sáp nhập) thì EF Core KHÔNG phát sinh UPDATE trên bảng gốc,
    /// do đó concurrency token của EF sẽ không được kiểm tra. So sánh tường minh
    /// đảm bảo mọi thay đổi đều fail-closed với CONCURRENCY_CONFLICT (HTTP 409).
    /// </summary>
    private static bool RowVersionMatches(byte[]? current, byte[] requested)
    {
        if (current is null || current.Length == 0)
            return false;

        if (current.Length != requested.Length)
            return false;

        for (var i = 0; i < current.Length; i++)
        {
            if (current[i] != requested[i])
                return false;
        }

        return true;
    }

    // =========================================================================
    // SOURCES
    // =========================================================================

    public async Task<Result<Guid>> CreateSourceAsync(CreateGeographySourceRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền tạo nguồn dữ liệu địa lý (system.geography.manage).");

        var validator = new CreateGeographySourceRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result<Guid>.Fail("VALIDATION_ERROR", "Dữ liệu nguồn dữ liệu địa lý không hợp lệ.", errors);
        }

        var code = request.Code.Trim().ToUpperInvariant();
        if (await _context.GeographySources.AnyAsync(s => s.Code == code, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã nguồn dữ liệu '{code}' đã tồn tại.");

        try
        {
            var source = new GeographySource(code, request.Name, request.Description, request.SourceUrl);
            _context.GeographySources.Add(source);
            await _context.SaveChangesAsync(cancellationToken);

            return Result<Guid>.Ok(source.Id, "Tạo mới nguồn dữ liệu địa lý thành công.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> UpdateSourceAsync(Guid id, UpdateGeographySourceRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền chỉnh sửa nguồn dữ liệu địa lý (system.geography.manage).");

        var validator = new UpdateGeographySourceRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu cập nhật nguồn dữ liệu địa lý không hợp lệ.", errors);
        }

        var source = await _context.GeographySources.FirstOrDefaultAsync(s => s.Id == id, cancellationToken);
        if (source is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy nguồn dữ liệu địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographySources.Entry(source).OriginalValues[nameof(GeographySource.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(source.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            source.UpdateDetails(request.Name, request.Description, request.SourceUrl);
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Cập nhật nguồn dữ liệu địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu nguồn dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> ActivateSourceAsync(Guid id, ChangeGeographySourceStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền kích hoạt nguồn dữ liệu địa lý (system.geography.manage).");

        var validator = new ChangeGeographySourceStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var source = await _context.GeographySources.FirstOrDefaultAsync(s => s.Id == id, cancellationToken);
        if (source is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy nguồn dữ liệu địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographySources.Entry(source).OriginalValues[nameof(GeographySource.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(source.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            source.Activate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã kích hoạt nguồn dữ liệu địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu nguồn dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> DeactivateSourceAsync(Guid id, ChangeGeographySourceStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền ngừng dùng nguồn dữ liệu địa lý (system.geography.manage).");

        var validator = new ChangeGeographySourceStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var source = await _context.GeographySources.FirstOrDefaultAsync(s => s.Id == id, cancellationToken);
        if (source is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy nguồn dữ liệu địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographySources.Entry(source).OriginalValues[nameof(GeographySource.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(source.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            source.Deactivate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã ngừng dùng nguồn dữ liệu địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu nguồn dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    // =========================================================================
    // UNIT TYPES
    // =========================================================================

    public async Task<Result<Guid>> CreateUnitTypeAsync(CreateGeographyUnitTypeRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền tạo loại đơn vị địa lý (system.geography.manage).");

        var validator = new CreateGeographyUnitTypeRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result<Guid>.Fail("VALIDATION_ERROR", "Dữ liệu loại đơn vị địa lý không hợp lệ.", errors);
        }

        var code = request.Code.Trim().ToUpperInvariant();
        if (await _context.GeographyUnitTypes.AnyAsync(t => t.Code == code, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã loại đơn vị địa lý '{code}' đã tồn tại.");

        if (request.ParentTypeId.HasValue)
        {
            var parentExists = await _context.GeographyUnitTypes.AnyAsync(t => t.Id == request.ParentTypeId.Value, cancellationToken);
            if (!parentExists)
                return Result<Guid>.Fail("INVALID_PARENT_TYPE", "Loại đơn vị cha không tồn tại.");
        }

        try
        {
            var unitType = new GeographyUnitType(code, request.Name, request.ParentTypeId, request.Description, request.SortOrder);
            _context.GeographyUnitTypes.Add(unitType);
            await _context.SaveChangesAsync(cancellationToken);

            return Result<Guid>.Ok(unitType.Id, "Tạo mới loại đơn vị địa lý thành công.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> UpdateUnitTypeAsync(Guid id, UpdateGeographyUnitTypeRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền chỉnh sửa loại đơn vị địa lý (system.geography.manage).");

        var validator = new UpdateGeographyUnitTypeRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu cập nhật loại đơn vị địa lý không hợp lệ.", errors);
        }

        var unitType = await _context.GeographyUnitTypes.FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (unitType is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy loại đơn vị địa lý.");

        if (request.ParentTypeId.HasValue)
        {
            if (request.ParentTypeId.Value == id)
                return Result.Fail("CANNOT_PARENT_SELF", "Loại đơn vị địa lý không thể làm cha chính nó.");

            var parentExists = await _context.GeographyUnitTypes.AnyAsync(t => t.Id == request.ParentTypeId.Value, cancellationToken);
            if (!parentExists)
                return Result.Fail("INVALID_PARENT_TYPE", "Loại đơn vị cha không tồn tại.");

            var cycle = await DetectUnitTypeCycleAsync(id, request.ParentTypeId.Value, cancellationToken);
            if (cycle)
                return Result.Fail("CYCLIC_HIERARCHY", "Phát hiện quan hệ phân cấp loại đơn vị tạo thành vòng lặp không hợp lệ.");
        }

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnitTypes.Entry(unitType).OriginalValues[nameof(GeographyUnitType.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unitType.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            unitType.UpdateDetails(request.Name, request.ParentTypeId, request.Description, request.SortOrder);
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Cập nhật loại đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu loại đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> ActivateUnitTypeAsync(Guid id, ChangeGeographyUnitTypeStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền kích hoạt loại đơn vị địa lý (system.geography.manage).");

        var validator = new ChangeGeographyUnitTypeStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var unitType = await _context.GeographyUnitTypes.FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (unitType is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy loại đơn vị địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnitTypes.Entry(unitType).OriginalValues[nameof(GeographyUnitType.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unitType.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            unitType.Activate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã kích hoạt loại đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu loại đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> DeactivateUnitTypeAsync(Guid id, ChangeGeographyUnitTypeStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền ngừng dùng loại đơn vị địa lý (system.geography.manage).");

        var validator = new ChangeGeographyUnitTypeStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var unitType = await _context.GeographyUnitTypes.FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (unitType is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy loại đơn vị địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnitTypes.Entry(unitType).OriginalValues[nameof(GeographyUnitType.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unitType.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            unitType.Deactivate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã ngừng dùng loại đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu loại đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    // =========================================================================
    // UNITS
    // =========================================================================

    public async Task<Result<Guid>> CreateUnitAsync(CreateGeographyUnitRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền tạo đơn vị địa lý (system.geography.manage).");

        var validator = new CreateGeographyUnitRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result<Guid>.Fail("VALIDATION_ERROR", "Dữ liệu đơn vị địa lý không hợp lệ.", errors);
        }

        var unitType = await _context.GeographyUnitTypes.FirstOrDefaultAsync(t => t.Id == request.UnitTypeId, cancellationToken);
        if (unitType is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy loại đơn vị địa lý.");
        if (!unitType.IsActive)
            return Result<Guid>.Fail("UNIT_TYPE_INACTIVE", "Không thể tạo đơn vị địa lý với loại đơn vị đang ngừng dùng.");

        var code = request.Code.Trim().ToUpperInvariant();

        // Xác định phạm vi: cấp quốc gia (không có cha) hoặc cấp con (có cha)
        Guid? countryId = null;
        if (request.ParentUnitId.HasValue)
        {
            var parent = await _context.GeographyUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == request.ParentUnitId.Value, cancellationToken);
            if (parent is null)
                return Result<Guid>.Fail("INVALID_PARENT_UNIT", "Đơn vị cha không tồn tại.");

            countryId = parent.CountryId ?? parent.Id;
        }
        else if (request.CountryId.HasValue)
        {
            var country = await _context.GeographyUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == request.CountryId.Value, cancellationToken);
            if (country is null)
                return Result<Guid>.Fail("INVALID_COUNTRY", "Quốc gia không tồn tại.");
            if (country.CountryId is not null)
                return Result<Guid>.Fail("INVALID_COUNTRY", "Đơn vị được chỉ định không phải cấp quốc gia.");

            countryId = country.Id;
        }
        else if (unitType.ParentTypeId is not null)
        {
            return Result<Guid>.Fail("COUNTRY_REQUIRED", "Đơn vị cấp con phải thuộc một quốc gia hoặc có đơn vị cha.");
        }

        var duplicate = await _context.GeographyUnits.AnyAsync(
            u => u.Code == code && ((countryId == null && u.CountryId == null) || (countryId != null && u.CountryId == countryId)),
            cancellationToken);
        if (duplicate)
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã đơn vị địa lý '{code}' đã tồn tại trong phạm vi này.");

        if (request.SourceId.HasValue && !await _context.GeographySources.AnyAsync(s => s.Id == request.SourceId.Value, cancellationToken))
            return Result<Guid>.Fail("INVALID_SOURCE", "Nguồn dữ liệu không tồn tại.");

        try
        {
            var unit = new GeographyUnit(request.UnitTypeId, code, countryId, request.ParentUnitId);
            var version = new GeographyUnitVersion(
                unit.Id,
                1,
                request.Name,
                request.EffectiveFromUtc,
                request.SourceId,
                request.SourceVersion,
                "CREATE");

            _context.GeographyUnits.Add(unit);
            _context.GeographyUnitVersions.Add(version);
            await _context.SaveChangesAsync(cancellationToken);

            return Result<Guid>.Ok(unit.Id, "Tạo mới đơn vị địa lý thành công.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> UpdateUnitAsync(Guid id, UpdateGeographyUnitRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền chỉnh sửa đơn vị địa lý (system.geography.manage).");

        var validator = new UpdateGeographyUnitRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu cập nhật đơn vị địa lý không hợp lệ.", errors);
        }

        var unit = await _context.GeographyUnits.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (unit is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị địa lý.");

        if (unit.MergedIntoUnitId.HasValue)
            return Result.Fail("UNIT_ALREADY_MERGED", "Đơn vị địa lý đã được sáp nhập, không thể chỉnh sửa.");

        // Đổi cha: kiểm tra chu trình phân cấp (AC03)
        if (request.ParentUnitId.HasValue && request.ParentUnitId.Value != unit.ParentUnitId)
        {
            if (request.ParentUnitId.Value == id)
                return Result.Fail("CANNOT_PARENT_SELF", "Đơn vị địa lý không thể làm cha chính nó.");

            var parentExists = await _context.GeographyUnits.AnyAsync(u => u.Id == request.ParentUnitId.Value, cancellationToken);
            if (!parentExists)
                return Result.Fail("INVALID_PARENT_UNIT", "Đơn vị cha không tồn tại.");

            if (await DetectUnitCycleAsync(id, request.ParentUnitId.Value, cancellationToken))
                return Result.Fail("CYCLIC_HIERARCHY", "Phát hiện quan hệ phân cấp tạo thành vòng lặp không hợp lệ.");
        }

        var currentVersion = await _context.GeographyUnitVersions
            .Where(v => v.UnitId == id && v.EffectiveToUtc == null)
            .OrderByDescending(v => v.VersionNo)
            .FirstOrDefaultAsync(cancellationToken);

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnits.Entry(unit).OriginalValues[nameof(GeographyUnit.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unit.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            var effectiveFrom = request.EffectiveFromUtc ?? DateTime.UtcNow;
            var nameChanged = currentVersion is null
                || !string.Equals(currentVersion.Name.Trim(), request.Name.Trim(), StringComparison.Ordinal);

            if (nameChanged)
            {
                // AC02: không sửa dòng version cũ - đóng version hiện hành và tạo version mới
                if (currentVersion is not null)
                {
                    var closeAt = effectiveFrom > currentVersion.EffectiveFromUtc
                        ? effectiveFrom
                        : currentVersion.EffectiveFromUtc.AddTicks(1);
                    currentVersion.Close(closeAt);
                }

                var nextVersionNo = (currentVersion?.VersionNo ?? 0) + 1;
                var newVersion = new GeographyUnitVersion(
                    id,
                    nextVersionNo,
                    request.Name,
                    effectiveFrom,
                    request.SourceId,
                    request.SourceVersion,
                    "RENAME");

                _context.GeographyUnitVersions.Add(newVersion);

                // Chạm bản ghi gốc để RowVersion tiến lên => client giữ RowVersion cũ sẽ bị 409.
                unit.Touch();
            }

            if (request.ParentUnitId.HasValue)
                unit.ChangeParent(request.ParentUnitId.Value);

            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Cập nhật đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> MergeUnitAsync(Guid id, MergeGeographyUnitRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền sáp nhập đơn vị địa lý (system.geography.manage).");

        var validator = new MergeGeographyUnitRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu sáp nhập đơn vị địa lý không hợp lệ.", errors);
        }

        var unit = await _context.GeographyUnits.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (unit is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị địa lý.");

        if (request.MergedIntoUnitId == id)
            return Result.Fail("CANNOT_MERGE_SELF", "Đơn vị địa lý không thể sáp nhập vào chính nó.");

        var target = await _context.GeographyUnits.FirstOrDefaultAsync(u => u.Id == request.MergedIntoUnitId, cancellationToken);
        if (target is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị địa lý đích để sáp nhập.");

        // Nếu đích sáp nhập nằm trong cây con của đơn vị gốc => tạo vòng lặp
        if (await IsDescendantAsync(request.MergedIntoUnitId, id, cancellationToken))
            return Result.Fail("CYCLIC_HIERARCHY", "Sáp nhập sẽ tạo thành vòng lặp phân cấp không hợp lệ.");

        var currentVersion = await _context.GeographyUnitVersions
            .Where(v => v.UnitId == id && v.EffectiveToUtc == null)
            .OrderByDescending(v => v.VersionNo)
            .FirstOrDefaultAsync(cancellationToken);

        var effectiveFrom = request.EffectiveFromUtc ?? DateTime.UtcNow;

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnits.Entry(unit).OriginalValues[nameof(GeographyUnit.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unit.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            // AC02: đóng version hiện hành, tạo version mới thể hiện sáp nhập
            if (currentVersion is not null)
            {
                var closeAt = effectiveFrom > currentVersion.EffectiveFromUtc
                    ? effectiveFrom
                    : currentVersion.EffectiveFromUtc.AddTicks(1);
                currentVersion.Close(closeAt);
            }

            var targetVersion = await _context.GeographyUnitVersions
                .Where(v => v.UnitId == target.Id && v.EffectiveToUtc == null)
                .OrderByDescending(v => v.VersionNo)
                .FirstOrDefaultAsync(cancellationToken);

            var nextVersionNo = (currentVersion?.VersionNo ?? 0) + 1;
            var mergedVersion = new GeographyUnitVersion(
                id,
                nextVersionNo,
                targetVersion?.Name ?? target.Code,
                effectiveFrom,
                request.SourceId,
                request.SourceVersion,
                "MERGE");

            _context.GeographyUnitVersions.Add(mergedVersion);
            unit.MergeInto(target.Id);
            unit.Touch();

            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Sáp nhập đơn vị địa lý thành công. Lịch sử địa chỉ cũ được giữ nguyên.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> ActivateUnitAsync(Guid id, ChangeGeographyUnitStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền kích hoạt đơn vị địa lý (system.geography.manage).");

        var validator = new ChangeGeographyUnitStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var unit = await _context.GeographyUnits.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (unit is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị địa lý.");
        if (unit.MergedIntoUnitId.HasValue)
            return Result.Fail("UNIT_ALREADY_MERGED", "Đơn vị địa lý đã được sáp nhập, không thể kích hoạt lại.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnits.Entry(unit).OriginalValues[nameof(GeographyUnit.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unit.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            unit.Activate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã kích hoạt đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> DeactivateUnitAsync(Guid id, ChangeGeographyUnitStatusRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền ngừng dùng đơn vị địa lý (system.geography.manage).");

        var validator = new ChangeGeographyUnitStatusRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu thay đổi trạng thái không hợp lệ.", errors);
        }

        var unit = await _context.GeographyUnits.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (unit is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị địa lý.");

        try
        {
            var originalRowVersion = ParseRowVersion(request.RowVersion);
            _context.GeographyUnits.Entry(unit).OriginalValues[nameof(GeographyUnit.RowVersion)] = originalRowVersion;
            if (!RowVersionMatches(unit.RowVersion, originalRowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.");
            }

            unit.Deactivate();
            await _context.SaveChangesAsync(cancellationToken);

            return Result.Ok("Đã ngừng dùng đơn vị địa lý thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu mới nhất.");
        }
        catch (DomainException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    /// <summary>
    /// Dò chu trình phân cấp: đi từ parentId lên gốc, nếu gặp chính unitId => vòng lặp.
    /// </summary>
    private async Task<bool> DetectUnitCycleAsync(Guid unitId, Guid parentUnitId, CancellationToken cancellationToken)
    {
        var visited = new HashSet<Guid> { unitId };
        Guid? current = parentUnitId;

        while (current.HasValue)
        {
            if (!visited.Add(current.Value))
                return true;

            var ancestor = await _context.GeographyUnits.AsNoTracking()
                .Where(u => u.Id == current.Value)
                .Select(u => u.ParentUnitId)
                .FirstOrDefaultAsync(cancellationToken);

            current = ancestor;
        }

        return false;
    }

    private async Task<bool> DetectUnitTypeCycleAsync(Guid unitTypeId, Guid parentTypeId, CancellationToken cancellationToken)
    {
        var visited = new HashSet<Guid> { unitTypeId };
        Guid? current = parentTypeId;

        while (current.HasValue)
        {
            if (!visited.Add(current.Value))
                return true;

            var ancestor = await _context.GeographyUnitTypes.AsNoTracking()
                .Where(t => t.Id == current.Value)
                .Select(t => t.ParentTypeId)
                .FirstOrDefaultAsync(cancellationToken);

            current = ancestor;
        }

        return false;
    }

    /// <summary>
    /// Kiểm tra candidateId có nằm trong cây con của ancestorId hay không.
    /// </summary>
    private async Task<bool> IsDescendantAsync(Guid candidateId, Guid ancestorId, CancellationToken cancellationToken)
    {
        var visited = new HashSet<Guid>();
        var current = (Guid?)candidateId;

        while (current.HasValue)
        {
            if (!visited.Add(current.Value))
                return false;

            if (current.Value == ancestorId)
                return true;

            var parent = await _context.GeographyUnits.AsNoTracking()
                .Where(u => u.Id == current.Value)
                .Select(u => u.ParentUnitId)
                .FirstOrDefaultAsync(cancellationToken);

            current = parent;
        }

        return false;
    }
}
