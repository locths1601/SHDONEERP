using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// FEAT-28 — Chương trình &amp; kỳ nhập học (BR-CRM-016, BR-CRM-017).
/// - Chương trình: quản trị ở phạm vi Global (crm.program.manage không kèm scope).
/// - Kỳ nhập học: crm.program.manage trong phạm vi khối sở hữu chương trình.
/// Dữ liệu tham chiếu nhỏ nên đọc qua EF.
/// </summary>
public partial class CrmProgramService : ICrmProgramService
{
    public const string IntakeTermCatalogCode = "STUDENT_INTAKE_TERM";

    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,39}$")]
    private static partial Regex CodePattern();

    [GeneratedRegex("^[A-Z]{2}$")]
    private static partial Regex CountryPattern();

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public CrmProgramService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    // ------------------------------------------------------------------ Chương trình

    public async Task<Result<IReadOnlyList<CrmProgramDto>>> ListProgramsAsync(string? status, Guid? businessUnitId, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<IReadOnlyList<CrmProgramDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem chương trình.");

        var query = _context.CrmPrograms.AsNoTracking().Include(p => p.Products).AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(p => p.Status == status);
        if (businessUnitId.HasValue)
            query = query.Where(p => p.OwningBusinessUnitId == businessUnitId);

        var programs = await query.OrderBy(p => p.DisplayOrder).ThenBy(p => p.Name).ToListAsync(ct);
        return Result<IReadOnlyList<CrmProgramDto>>.Ok(await MapProgramsAsync(programs, ct));
    }

    public async Task<Result<CrmProgramDto>> GetProgramAsync(Guid id, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<CrmProgramDto>.Fail("FORBIDDEN", "Bạn không có quyền xem chương trình.");

        var program = await _context.CrmPrograms.AsNoTracking().Include(p => p.Products).FirstOrDefaultAsync(p => p.Id == id, ct);
        return program is null
            ? Result<CrmProgramDto>.Fail("NOT_FOUND", "Không tìm thấy chương trình.")
            : Result<CrmProgramDto>.Ok((await MapProgramsAsync(new[] { program }, ct))[0]);
    }

    public async Task<Result<CrmProgramDto>> CreateProgramAsync(SaveCrmProgramRequest request, CancellationToken ct = default)
    {
        if (!await CanManageProgramsAsync(ct))
            return Result<CrmProgramDto>.Fail("FORBIDDEN", "Quản trị chương trình cần quyền crm.program.manage ở phạm vi toàn hệ thống.");

        var error = await ValidateProgramAsync(request, ct);
        if (error is not null)
            return Result<CrmProgramDto>.Fail(error.Value.Code, error.Value.Message);

        var code = request.Code.Trim().ToUpperInvariant();
        if (await _context.CrmPrograms.AnyAsync(p => p.Code == code, ct))
            return Result<CrmProgramDto>.Fail("DUPLICATE_CODE", $"Mã chương trình '{code}' đã tồn tại.");

        try
        {
            var program = new CrmProgram(code, request.Name, request.CountryCode, request.ProgramType, request.OwningBusinessUnitId,
                request.RequiresIntake, request.DisplayOrder, _currentUser.UserId);
            if (request.Status != "Active")
                program.Update(request.Name, request.CountryCode, request.ProgramType, request.OwningBusinessUnitId,
                    request.RequiresIntake, request.DisplayOrder, request.Status, _currentUser.UserId);
            foreach (var productId in request.ProductIds.Distinct())
                program.Products.Add(new CrmProgramProduct(program.Id, productId));

            _context.CrmPrograms.Add(program);
            await _context.SaveChangesAsync(ct);
            return await GetProgramAsync(program.Id, ct);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CrmProgramDto>.Fail("VALIDATION_ERROR", ex.Message);
        }
    }

    public async Task<Result<CrmProgramDto>> UpdateProgramAsync(Guid id, SaveCrmProgramRequest request, CancellationToken ct = default)
    {
        if (!await CanManageProgramsAsync(ct))
            return Result<CrmProgramDto>.Fail("FORBIDDEN", "Quản trị chương trình cần quyền crm.program.manage ở phạm vi toàn hệ thống.");

        var program = await _context.CrmPrograms.Include(p => p.Products).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (program is null)
            return Result<CrmProgramDto>.Fail("NOT_FOUND", "Không tìm thấy chương trình.");
        if (!RowVersionMatches(program.RowVersion, request.RowVersion))
            return Result<CrmProgramDto>.Fail("CONCURRENCY_CONFLICT", "Chương trình đã bị thay đổi, vui lòng tải lại.");
        if (!string.Equals(program.Code, request.Code?.Trim(), StringComparison.OrdinalIgnoreCase))
            return Result<CrmProgramDto>.Fail("VALIDATION_ERROR", "Không được đổi mã chương trình.");

        var error = await ValidateProgramAsync(request, ct);
        if (error is not null)
            return Result<CrmProgramDto>.Fail(error.Value.Code, error.Value.Message);

        try
        {
            program.Update(request.Name, request.CountryCode, request.ProgramType, request.OwningBusinessUnitId,
                request.RequiresIntake, request.DisplayOrder, request.Status, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CrmProgramDto>.Fail("VALIDATION_ERROR", ex.Message);
        }

        var wanted = request.ProductIds.Distinct().ToHashSet();
        foreach (var removed in program.Products.Where(p => !wanted.Contains(p.ProductId)).ToList())
            program.Products.Remove(removed);
        foreach (var added in wanted.Where(pid => program.Products.All(p => p.ProductId != pid)))
            program.Products.Add(new CrmProgramProduct(program.Id, added));

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<CrmProgramDto>.Fail("CONCURRENCY_CONFLICT", "Chương trình đã bị thay đổi, vui lòng tải lại.");
        }

        return await GetProgramAsync(program.Id, ct);
    }

    // ------------------------------------------------------------------ Kỳ nhập học

    public async Task<Result<IReadOnlyList<CrmIntakeDto>>> ListIntakesAsync(Guid programId, bool selectableOnly, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<IReadOnlyList<CrmIntakeDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem kỳ nhập học.");

        var program = await _context.CrmPrograms.AsNoTracking().FirstOrDefaultAsync(p => p.Id == programId, ct);
        if (program is null)
            return Result<IReadOnlyList<CrmIntakeDto>>.Fail("NOT_FOUND", "Không tìm thấy chương trình.");

        var query = _context.CrmIntakes.AsNoTracking().Where(i => i.ProgramId == programId);
        if (selectableOnly)
            query = query.Where(i => i.Status == CrmIntake.Statuses.Planned || i.Status == CrmIntake.Statuses.Open);

        var intakes = await query.OrderBy(i => i.StartDate).ToListAsync(ct);
        var termNames = await TermNamesAsync(intakes.Select(i => i.IntakeTermItemId), ct);
        return Result<IReadOnlyList<CrmIntakeDto>>.Ok(intakes.Select(i => MapIntake(i, program.Code, termNames)).ToList());
    }

    public async Task<Result<CrmIntakeDto>> CreateIntakeAsync(Guid programId, SaveCrmIntakeRequest request, CancellationToken ct = default)
    {
        var program = await _context.CrmPrograms.AsNoTracking().FirstOrDefaultAsync(p => p.Id == programId, ct);
        if (program is null)
            return Result<CrmIntakeDto>.Fail("NOT_FOUND", "Không tìm thấy chương trình.");
        if (!await CanManageIntakesAsync(program, ct))
            return Result<CrmIntakeDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền quản trị kỳ nhập học của khối này.");

        var termError = await ValidateTermAsync(request.IntakeTermItemId, ct);
        if (termError is not null)
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", termError);

        if (await _context.CrmIntakes.AnyAsync(i => i.ProgramId == programId && i.IntakeTermItemId == request.IntakeTermItemId, ct))
            return Result<CrmIntakeDto>.Fail("CRM_INTAKE_DUPLICATE", "Chương trình đã có kỳ nhập học này.");

        var code = string.IsNullOrWhiteSpace(request.Code)
            ? $"{program.Code}_{request.StartDate:yyyy}_{request.StartDate:MM}"
            : request.Code.Trim().ToUpperInvariant();
        if (code.Length > 60 || !Regex.IsMatch(code, "^[A-Z0-9_]+$"))
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", "Mã kỳ chỉ gồm A-Z, 0-9, dấu gạch dưới, tối đa 60 ký tự.");
        if (await _context.CrmIntakes.AnyAsync(i => i.Code == code, ct))
            return Result<CrmIntakeDto>.Fail("DUPLICATE_CODE", $"Mã kỳ nhập học '{code}' đã tồn tại.");

        CrmIntake intake;
        try
        {
            intake = new CrmIntake(programId, request.IntakeTermItemId, code, request.Name, request.StartDate,
                request.ApplicationDeadline, request.DocumentDeadline, request.VisaDeadline, request.Capacity, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", ex.Message);
        }

        _context.CrmIntakes.Add(intake);
        await _context.SaveChangesAsync(ct);
        return Result<CrmIntakeDto>.Ok(MapIntake(intake, program.Code, await TermNamesAsync(new[] { intake.IntakeTermItemId }, ct)));
    }

    public async Task<Result<CrmIntakeDto>> UpdateIntakeAsync(Guid intakeId, SaveCrmIntakeRequest request, CancellationToken ct = default)
    {
        var intake = await _context.CrmIntakes.FirstOrDefaultAsync(i => i.Id == intakeId, ct);
        if (intake is null)
            return Result<CrmIntakeDto>.Fail("NOT_FOUND", "Không tìm thấy kỳ nhập học.");
        var program = await _context.CrmPrograms.AsNoTracking().FirstAsync(p => p.Id == intake.ProgramId, ct);
        if (!await CanManageIntakesAsync(program, ct))
            return Result<CrmIntakeDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền quản trị kỳ nhập học của khối này.");
        if (!RowVersionMatches(intake.RowVersion, request.RowVersion))
            return Result<CrmIntakeDto>.Fail("CONCURRENCY_CONFLICT", "Kỳ nhập học đã bị thay đổi, vui lòng tải lại.");
        if (intake.Status == CrmIntake.Statuses.Archived)
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", "Kỳ nhập học đã lưu trữ, không thể sửa.");

        var termError = await ValidateTermAsync(request.IntakeTermItemId, ct);
        if (termError is not null)
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", termError);
        if (await _context.CrmIntakes.AnyAsync(i => i.Id != intakeId && i.ProgramId == intake.ProgramId && i.IntakeTermItemId == request.IntakeTermItemId, ct))
            return Result<CrmIntakeDto>.Fail("CRM_INTAKE_DUPLICATE", "Chương trình đã có kỳ nhập học này.");

        try
        {
            intake.Update(request.IntakeTermItemId, request.Name, request.StartDate, request.ApplicationDeadline,
                request.DocumentDeadline, request.VisaDeadline, request.Capacity, _currentUser.UserId);
            await _context.SaveChangesAsync(ct);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CrmIntakeDto>.Fail("VALIDATION_ERROR", ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<CrmIntakeDto>.Fail("CONCURRENCY_CONFLICT", "Kỳ nhập học đã bị thay đổi, vui lòng tải lại.");
        }

        return Result<CrmIntakeDto>.Ok(MapIntake(intake, program.Code, await TermNamesAsync(new[] { intake.IntakeTermItemId }, ct)));
    }

    public async Task<Result<CrmIntakeDto>> ChangeIntakeStatusAsync(Guid intakeId, ChangeCrmIntakeStatusRequest request, CancellationToken ct = default)
    {
        var intake = await _context.CrmIntakes.FirstOrDefaultAsync(i => i.Id == intakeId, ct);
        if (intake is null)
            return Result<CrmIntakeDto>.Fail("NOT_FOUND", "Không tìm thấy kỳ nhập học.");
        var program = await _context.CrmPrograms.AsNoTracking().FirstAsync(p => p.Id == intake.ProgramId, ct);
        if (!await CanManageIntakesAsync(program, ct))
            return Result<CrmIntakeDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền quản trị kỳ nhập học của khối này.");
        if (!RowVersionMatches(intake.RowVersion, request.RowVersion))
            return Result<CrmIntakeDto>.Fail("CONCURRENCY_CONFLICT", "Kỳ nhập học đã bị thay đổi, vui lòng tải lại.");

        try
        {
            intake.ChangeStatus(request.Status, _currentUser.UserId);
            await _context.SaveChangesAsync(ct);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CrmIntakeDto>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<CrmIntakeDto>.Fail("CONCURRENCY_CONFLICT", "Kỳ nhập học đã bị thay đổi, vui lòng tải lại.");
        }

        return Result<CrmIntakeDto>.Ok(MapIntake(intake, program.Code, await TermNamesAsync(new[] { intake.IntakeTermItemId }, ct)));
    }

    public async Task<int> CloseExpiredIntakesAsync(DateOnly today, CancellationToken ct = default)
    {
        var cutoff = today.ToDateTime(TimeOnly.MinValue);
        var expired = await _context.CrmIntakes
            .Where(i => i.Status == CrmIntake.Statuses.Open && i.ApplicationDeadline != null && i.ApplicationDeadline < cutoff)
            .ToListAsync(ct);
        foreach (var intake in expired)
            intake.ChangeStatus(CrmIntake.Statuses.Closed, null);
        if (expired.Count > 0)
            await _context.SaveChangesAsync(ct);
        return expired.Count;
    }

    // ------------------------------------------------------------------ helpers

    private async Task<bool> CanViewAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && (
            await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.ProgramView, ct)
            || await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadView, ct)
            || await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadOwn, ct)));

    private async Task<bool> CanManageProgramsAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasGlobalPermissionAsync(uid, CrmPermissions.ProgramManage, ct));

    private async Task<bool> CanManageIntakesAsync(CrmProgram program, CancellationToken ct)
    {
        if (_currentUser.IsAdmin) return true;
        if (_currentUser.UserId is not { } uid) return false;
        var legalEntityId = await _context.BusinessUnits.AsNoTracking()
            .Where(b => b.Id == program.OwningBusinessUnitId).Select(b => (Guid?)b.LegalEntityId).FirstOrDefaultAsync(ct);
        return await _permissions.HasPermissionAsync(uid, CrmPermissions.ProgramManage, legalEntityId, program.OwningBusinessUnitId, null, ct);
    }

    private async Task<(string Code, string Message)?> ValidateProgramAsync(SaveCrmProgramRequest r, CancellationToken ct)
    {
        if (!CodePattern().IsMatch((r.Code ?? string.Empty).Trim().ToUpperInvariant()))
            return ("VALIDATION_ERROR", "Mã chương trình bắt đầu bằng chữ, chỉ gồm A-Z, 0-9, dấu gạch dưới, 2–40 ký tự.");
        if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Trim().Length > 200)
            return ("VALIDATION_ERROR", "Tên chương trình bắt buộc, tối đa 200 ký tự.");
        if (!CountryPattern().IsMatch((r.CountryCode ?? string.Empty).Trim().ToUpperInvariant()))
            return ("VALIDATION_ERROR", "Mã quốc gia phải là 2 chữ cái theo ISO (ví dụ KR, DE, JP).");
        if (string.IsNullOrWhiteSpace(r.ProgramType) || r.ProgramType.Trim().Length > 50)
            return ("VALIDATION_ERROR", "Loại chương trình bắt buộc, tối đa 50 ký tự.");
        if (!await _context.BusinessUnits.AnyAsync(b => b.Id == r.OwningBusinessUnitId, ct))
            return ("VALIDATION_ERROR", "Khối sở hữu không tồn tại.");
        return null;
    }

    private async Task<string?> ValidateTermAsync(Guid termItemId, CancellationToken ct)
    {
        var ok = await (from item in _context.MasterDataItems
                        join cat in _context.MasterDataCatalogs on item.CatalogId equals cat.Id
                        where item.Id == termItemId && cat.Code == IntakeTermCatalogCode
                        select item.Id).AnyAsync(ct);
        return ok ? null : $"Kỳ phải chọn từ danh mục {IntakeTermCatalogCode}.";
    }

    private async Task<Dictionary<Guid, string>> TermNamesAsync(IEnumerable<Guid> ids, CancellationToken ct)
    {
        var set = ids.Distinct().ToList();
        return await _context.MasterDataItems.AsNoTracking()
            .Where(i => set.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, i => i.Name, ct);
    }

    private async Task<List<CrmProgramDto>> MapProgramsAsync(IReadOnlyCollection<CrmProgram> programs, CancellationToken ct)
    {
        var buIds = programs.Select(p => p.OwningBusinessUnitId).Distinct().ToList();
        var buNames = await _context.BusinessUnits.AsNoTracking().Where(b => buIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Name, ct);
        var programIds = programs.Select(p => p.Id).ToList();
        var openCounts = await _context.CrmIntakes.AsNoTracking()
            .Where(i => programIds.Contains(i.ProgramId) && i.Status == CrmIntake.Statuses.Open)
            .GroupBy(i => i.ProgramId).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        return programs.Select(p => new CrmProgramDto
        {
            Id = p.Id,
            Code = p.Code,
            Name = p.Name,
            CountryCode = p.CountryCode,
            ProgramType = p.ProgramType,
            OwningBusinessUnitId = p.OwningBusinessUnitId,
            OwningBusinessUnitName = buNames.GetValueOrDefault(p.OwningBusinessUnitId),
            DefaultPipelineId = p.DefaultPipelineId,
            RequiresIntake = p.RequiresIntake,
            DisplayOrder = p.DisplayOrder,
            Status = p.Status,
            OpenIntakeCount = openCounts.GetValueOrDefault(p.Id),
            ProductIds = p.Products.Select(x => x.ProductId).ToList(),
            RowVersion = ToBase64(p.RowVersion)
        }).ToList();
    }

    private static CrmIntakeDto MapIntake(CrmIntake i, string programCode, IReadOnlyDictionary<Guid, string> termNames) => new()
    {
        Id = i.Id,
        ProgramId = i.ProgramId,
        ProgramCode = programCode,
        IntakeTermItemId = i.IntakeTermItemId,
        IntakeTermName = termNames.GetValueOrDefault(i.IntakeTermItemId),
        Code = i.Code,
        Name = i.Name,
        StartDate = i.StartDate,
        ApplicationDeadline = i.ApplicationDeadline,
        DocumentDeadline = i.DocumentDeadline,
        VisaDeadline = i.VisaDeadline,
        Capacity = i.Capacity,
        Status = i.Status,
        RowVersion = ToBase64(i.RowVersion)
    };

    internal static string? ToBase64(byte[]? rowVersion) =>
        rowVersion is { Length: > 0 } ? Convert.ToBase64String(rowVersion) : null;

    /// <summary>Bắt buộc gửi RowVersion khi cập nhật; InMemory (test) không sinh RowVersion nên mảng rỗng được chấp nhận với chuỗi rỗng.</summary>
    internal static bool RowVersionMatches(byte[] current, string? base64)
    {
        if (base64 is null) return false;
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(base64));
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
