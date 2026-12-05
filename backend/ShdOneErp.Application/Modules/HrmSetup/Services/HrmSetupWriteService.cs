using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Domain.Entities.Hrm.Setup;

namespace ShdOneErp.Application.Modules.HrmSetup.Services;

/// <summary>
/// Ghi danh mục thiết lập nhân sự (HRM-SETUP-001 / S1).
/// Quy tắc chung:
///  - Mục dùng chung tập đoàn (LegalEntityId = null) cần quyền <c>hrm.setup_catalog.manage</c> ở scope Global;
///    mục riêng cần quyền đó tại pháp nhân tương ứng (DEC-ORG-01).
///  - Mã không trùng giữa mục chung và mục riêng; mã và phạm vi bất biến sau khi tạo.
///  - Không xóa; chỉ ngừng / kích hoạt. Mục hệ thống không được ngừng.
/// </summary>
public class HrmSetupWriteService : IHrmSetupWriteService
{
    public const string ManagePermission = "hrm.setup_catalog.manage";
    public const string JobPermission = "hrm.setup.job";
    public const string PositionPermission = "hrm.setup.position";
    public const string DecisionPermission = "hrm.setup.decision";
    public const string PayPermission = "hrm.setup.pay";

    /// <summary>Quyền quản trị theo từng danh mục (HRM-SETUP-001 mục 12).</summary>
    public static string PermissionFor(string catalogKey) => catalogKey.ToLowerInvariant() switch
    {
        HrmSetupCatalogKeys.JobFamilies or HrmSetupCatalogKeys.Jobs => JobPermission,
        HrmSetupCatalogKeys.PositionTypes => PositionPermission,
        HrmSetupCatalogKeys.DecisionTypes => DecisionPermission,
        HrmSetupCatalogKeys.PayComponents => PayPermission,
        _ => ManagePermission
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public HrmSetupWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    // ------------------------------------------------------------ Employment types

    public Task<Result<Guid>> CreateEmploymentTypeAsync(CreateEmploymentTypeRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.EmploymentTypes, r,
            () => new EmploymentType(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder,
                r.RequiresLaborContract, r.SocialInsuranceApplicable, r.CountsInHeadcount), ct);

    public Task<Result> UpdateEmploymentTypeAsync(Guid id, UpdateEmploymentTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.EmploymentTypes, id, r,
            e => e.SetAttributes(r.RequiresLaborContract, r.SocialInsuranceApplicable, r.CountsInHeadcount), ct);

    // ------------------------------------------------------------ Contract types

    public Task<Result<Guid>> CreateContractTypeAsync(CreateContractTypeRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.ContractTypes, r,
            () => new ContractType(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder, r.LegalCategory, r.IsProbation,
                r.HasFixedTerm, r.MinMonths, r.MaxMonths, r.MaxRenewals, r.MaxProbationDays, r.SocialInsuranceApplicable,
                r.NumberingPattern), ct);

    public Task<Result> UpdateContractTypeAsync(Guid id, UpdateContractTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.ContractTypes, id, r,
            e => e.SetAttributes(r.LegalCategory, r.IsProbation, r.HasFixedTerm, r.MinMonths, r.MaxMonths, r.MaxRenewals,
                r.MaxProbationDays, r.SocialInsuranceApplicable, r.NumberingPattern), ct);

    // ------------------------------------------------------------ Contract amendment types

    public Task<Result<Guid>> CreateContractAmendmentTypeAsync(CreateContractAmendmentTypeRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.ContractAmendmentTypes, r,
            () => new ContractAmendmentType(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder,
                r.RequiresCompensationPackage, r.RequiresDecision), ct);

    public Task<Result> UpdateContractAmendmentTypeAsync(Guid id, UpdateContractAmendmentTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.ContractAmendmentTypes, id, r,
            e => e.SetAttributes(r.RequiresCompensationPackage, r.RequiresDecision), ct);

    // ------------------------------------------------------------ Pay components (E3)

    public async Task<Result<Guid>> CreatePayComponentTypeAsync(CreatePayComponentTypeRequest r, CancellationToken ct = default)
    {
        var check = await CheckMinPositionTypeAsync(r.MinPositionTypeId, ct);
        if (check != null) return Result<Guid>.Fail(check.ErrorCode!, check.Message!);
        return await CreateScopedAsync(_context.PayComponentTypes, r,
            () => new PayComponentType(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder, r.Category, r.CalculationMethod,
                r.DefaultAmount, r.DefaultPercent, r.IsInsurable, r.IsTaxable, r.TaxExemptAmount, r.Frequency, r.MinPositionTypeId), ct, PayPermission);
    }

    public async Task<Result> UpdatePayComponentTypeAsync(Guid id, UpdatePayComponentTypeRequest r, CancellationToken ct = default)
    {
        var check = await CheckMinPositionTypeAsync(r.MinPositionTypeId, ct);
        if (check != null) return check;
        return await UpdateAsync(_context.PayComponentTypes, id, r,
            e => e.SetAttributes(r.Category, r.CalculationMethod, r.DefaultAmount, r.DefaultPercent, r.IsInsurable, r.IsTaxable,
                r.TaxExemptAmount, r.Frequency, r.MinPositionTypeId), ct, PayPermission);
    }

    private async Task<Result?> CheckMinPositionTypeAsync(Guid? id, CancellationToken ct)
        => id.HasValue && !await _context.PositionTypes.AnyAsync(p => p.Id == id.Value && p.IsActive, ct)
            ? Result.Fail("POSITION_TYPE_NOT_FOUND", "Chức vụ chuẩn không tồn tại hoặc đã ngừng sử dụng.")
            : null;

    // ------------------------------------------------------------ Termination reason groups

    public Task<Result<Guid>> CreateTerminationReasonGroupAsync(CreateTerminationReasonGroupRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.TerminationReasonGroups, r,
            () => new TerminationReasonGroup(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder, r.Nature), ct);

    public Task<Result> UpdateTerminationReasonGroupAsync(Guid id, UpdateTerminationReasonGroupRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TerminationReasonGroups, id, r, e => e.SetNature(r.Nature), ct);

    // ------------------------------------------------------------ Termination reasons

    public async Task<Result<Guid>> CreateTerminationReasonAsync(CreateTerminationReasonRequest r, CancellationToken ct = default)
    {
        var groupCheck = await CheckReasonGroupAsync(r.GroupId, r.LegalEntityId, ct);
        if (groupCheck != null) return Result<Guid>.Fail(groupCheck.ErrorCode!, groupCheck.Message!);

        return await CreateScopedAsync(_context.TerminationReasons, r,
            () => new TerminationReason(r.LegalEntityId, r.GroupId, r.Code, r.Name, r.Description, r.SortOrder, r.IsRegrettable,
                r.DefaultRehireEligible, r.CountsInTurnover, r.RequiresExitInterview, r.LegalBasisNote), ct);
    }

    public async Task<Result> UpdateTerminationReasonAsync(Guid id, UpdateTerminationReasonRequest r, CancellationToken ct = default)
    {
        var entity = await _context.TerminationReasons.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null) return NotFound();

        if (entity.GroupId != r.GroupId)
        {
            var groupCheck = await CheckReasonGroupAsync(r.GroupId, entity.LegalEntityId, ct);
            if (groupCheck != null) return groupCheck;
        }

        return await UpdateAsync(_context.TerminationReasons, id, r, e =>
        {
            e.SetGroup(r.GroupId);
            e.SetAttributes(r.IsRegrettable, r.DefaultRehireEligible, r.CountsInTurnover, r.RequiresExitInterview, r.LegalBasisNote);
        }, ct);
    }

    // ------------------------------------------------------------ Generations (global)

    public async Task<Result<Guid>> CreateGenerationAsync(CreateGenerationRequest r, CancellationToken ct = default)
    {
        var candidate = new Generation(r.Code, r.Name, r.Description, r.SortOrder, r.BirthYearFrom, r.BirthYearTo);
        var overlap = await FindOverlapAsync(_context.Generations, candidate.Id, candidate.Range, g => g.Range, ct);
        if (overlap != null) return Result<Guid>.Fail("RANGE_OVERLAP", OverlapMessage("năm sinh", overlap));

        return await CreateGlobalAsync(_context.Generations, r, () => candidate, ct);
    }

    public async Task<Result> UpdateGenerationAsync(Guid id, UpdateGenerationRequest r, CancellationToken ct = default)
    {
        var range = new IntRange(r.BirthYearFrom, r.BirthYearTo);
        var overlap = await FindOverlapAsync(_context.Generations, id, range, g => g.Range, ct);
        if (overlap != null) return Result.Fail("RANGE_OVERLAP", OverlapMessage("năm sinh", overlap));

        return await UpdateAsync(_context.Generations, id, r, e => e.SetRange(r.BirthYearFrom, r.BirthYearTo), ct);
    }

    // ------------------------------------------------------------ Age bands (global)

    public async Task<Result<Guid>> CreateAgeBandAsync(CreateAgeBandRequest r, CancellationToken ct = default)
    {
        var candidate = new AgeBand(r.Code, r.Name, r.Description, r.SortOrder, r.AgeFrom, r.AgeTo);
        var overlap = await FindOverlapAsync(_context.AgeBands, candidate.Id, candidate.Range, a => a.Range, ct);
        if (overlap != null) return Result<Guid>.Fail("RANGE_OVERLAP", OverlapMessage("tuổi", overlap));

        return await CreateGlobalAsync(_context.AgeBands, r, () => candidate, ct);
    }

    public async Task<Result> UpdateAgeBandAsync(Guid id, UpdateAgeBandRequest r, CancellationToken ct = default)
    {
        var range = new IntRange(r.AgeFrom, r.AgeTo);
        var overlap = await FindOverlapAsync(_context.AgeBands, id, range, a => a.Range, ct);
        if (overlap != null) return Result.Fail("RANGE_OVERLAP", OverlapMessage("tuổi", overlap));

        return await UpdateAsync(_context.AgeBands, id, r, e => e.SetRange(r.AgeFrom, r.AgeTo), ct);
    }

    // ------------------------------------------------------------ Employee statuses (global)

    public Task<Result<Guid>> CreateEmployeeStatusAsync(CreateEmployeeStatusRequest r, CancellationToken ct = default)
        => CreateGlobalAsync(_context.EmployeeStatuses, r,
            () => new EmployeeStatus(r.Code, r.Name, r.Description, r.SortOrder, r.BadgeTone, r.AllowedOnOnboarding, r.CountsAsWorking), ct);

    public Task<Result> UpdateEmployeeStatusAsync(Guid id, UpdateEmployeeStatusRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.EmployeeStatuses, id, r, e => e.SetAttributes(r.BadgeTone, r.AllowedOnOnboarding, r.CountsAsWorking), ct);

    // ------------------------------------------------------------ Job families / jobs (S3)

    public Task<Result<Guid>> CreateJobFamilyAsync(CreateJobFamilyRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.JobFamilies, r,
            () => new JobFamily(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder), ct, JobPermission);

    public Task<Result> UpdateJobFamilyAsync(Guid id, UpdateJobFamilyRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.JobFamilies, id, r, _ => { }, ct, JobPermission);

    public async Task<Result<Guid>> CreateJobAsync(CreateJobRequest r, CancellationToken ct = default)
    {
        var familyCheck = await CheckJobFamilyAsync(r.JobFamilyId, r.LegalEntityId, ct);
        if (familyCheck != null) return Result<Guid>.Fail(familyCheck.ErrorCode!, familyCheck.Message!);

        return await CreateScopedAsync(_context.Jobs, r,
            () => new Job(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder, r.JobFamilyId, r.DefaultEmployeeRoleType), ct, JobPermission);
    }

    public async Task<Result> UpdateJobAsync(Guid id, UpdateJobRequest r, CancellationToken ct = default)
    {
        var entity = await _context.Jobs.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null) return NotFound();
        if (entity.JobFamilyId != r.JobFamilyId)
        {
            var familyCheck = await CheckJobFamilyAsync(r.JobFamilyId, entity.LegalEntityId, ct);
            if (familyCheck != null) return familyCheck;
        }

        return await UpdateAsync(_context.Jobs, id, r, e => e.SetAttributes(r.JobFamilyId, r.DefaultEmployeeRoleType), ct, JobPermission);
    }

    // ------------------------------------------------------------ Position types (S3, global)

    public Task<Result<Guid>> CreatePositionTypeAsync(CreatePositionTypeRequest r, CancellationToken ct = default)
        => CreateGlobalAsync(_context.PositionTypes, r,
            () => new PositionType(r.Code, r.Name, r.Description, r.SortOrder, r.AuthorityLevel, r.IsManagerial, r.IsHeadOfUnit), ct, PositionPermission);

    public Task<Result> UpdatePositionTypeAsync(Guid id, UpdatePositionTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.PositionTypes, id, r, e => e.SetAttributes(r.AuthorityLevel, r.IsManagerial, r.IsHeadOfUnit), ct, PositionPermission);

    // ------------------------------------------------------------ Decision types (S4)

    public Task<Result<Guid>> CreateDecisionTypeAsync(ShdOneErp.Application.Modules.Hrm.Actions.CreateDecisionTypeRequest r, CancellationToken ct = default)
        => CreateScopedAsync(_context.DecisionTypes, r,
            () => new DecisionType(r.LegalEntityId, r.Code, r.Name, r.Description, r.SortOrder, r.Category, r.SystemAction,
                r.LegalDocumentMode, r.DecisionNumberMode, r.NumberingPattern, r.ApprovalMode, r.AllowBackdateDays, r.IsQuickAction, r.Icon),
            ct, DecisionPermission);

    public Task<Result> UpdateDecisionTypeAsync(Guid id, ShdOneErp.Application.Modules.Hrm.Actions.UpdateDecisionTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.DecisionTypes, id, r,
            e => e.SetAttributes(r.Category, r.LegalDocumentMode, r.DecisionNumberMode, r.NumberingPattern, r.ApprovalMode,
                r.AllowBackdateDays, r.IsQuickAction, r.Icon), ct, DecisionPermission);

    public async Task<Result> SetDecisionTypeOverrideAsync(Guid id, ShdOneErp.Application.Modules.Hrm.Actions.SetDecisionTypeOverrideRequest r, CancellationToken ct = default)
    {
        var type = await _context.DecisionTypes.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (type == null) return NotFound();
        if (type.LegalEntityId.HasValue)
            return Result.Fail("OVERRIDE_NOT_APPLICABLE", "Loại quyết định riêng của pháp nhân: sửa trực tiếp, không cần ghi đè.");
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == r.LegalEntityId, ct))
            return Result.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");
        if (!await CanManageAsync(r.LegalEntityId, ct, DecisionPermission)) return Forbidden(r.LegalEntityId, DecisionPermission);
        if (type.SystemAction is HrSystemActions.ConfirmProbation or HrSystemActions.RenewContract
            && r.LegalDocumentMode != null && r.LegalDocumentMode != LegalDocumentModes.NewContract)
            return Result.Fail("HRM_SETUP_CONTRACT_REQUIRED", "Hết thử việc và ký tiếp hợp đồng luôn phải kèm hợp đồng mới.");

        var entity = await _context.DecisionTypeOverrides.FirstOrDefaultAsync(x => x.DecisionTypeId == id && x.LegalEntityId == r.LegalEntityId, ct);
        if (entity == null)
        {
            entity = new DecisionTypeOverride(id, r.LegalEntityId);
            _context.DecisionTypeOverrides.Add(entity);
        }
        entity.Set(r.LegalDocumentMode, r.DecisionNumberMode, r.ApprovalMode);
        if (entity.IsEmpty) _context.DecisionTypeOverrides.Remove(entity);
        await _context.SaveChangesAsync(ct);
        return Result.Ok(entity.IsEmpty ? "Pháp nhân dùng lại cấu hình chung." : "Đã lưu cấu hình riêng của pháp nhân.");
    }

    public async Task<ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto> GetLegalEntitySettingAsync(Guid legalEntityId, CancellationToken ct = default)
    {
        var s = await _context.HrmLegalEntitySettings.AsNoTracking().FirstOrDefaultAsync(x => x.LegalEntityId == legalEntityId, ct);
        return new ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto
        {
            LegalEntityId = legalEntityId,
            RequireAmendmentOnCompensationChange = s?.RequireAmendmentOnCompensationChange ?? true,
            ContractExpiryWarningDays = s?.ContractExpiryWarningDays ?? HrmLegalEntitySetting.DefaultContractExpiryWarningDays,
            ProbationEndWarningDays = s?.ProbationEndWarningDays ?? HrmLegalEntitySetting.DefaultProbationEndWarningDays
        };
    }

    public async Task<Result> SetLegalEntitySettingAsync(ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto r, CancellationToken ct = default)
    {
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == r.LegalEntityId, ct))
            return Result.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");
        if (!await CanManageAsync(r.LegalEntityId, ct, DecisionPermission)) return Forbidden(r.LegalEntityId, DecisionPermission);
        var entity = await _context.HrmLegalEntitySettings.FirstOrDefaultAsync(x => x.LegalEntityId == r.LegalEntityId, ct);
        if (entity == null)
        {
            entity = new HrmLegalEntitySetting(r.LegalEntityId, r.RequireAmendmentOnCompensationChange);
            _context.HrmLegalEntitySettings.Add(entity);
        }
        else
            entity.SetRequireAmendmentOnCompensationChange(r.RequireAmendmentOnCompensationChange);
        try
        {
            entity.SetWarningDays(r.ContractExpiryWarningDays ?? entity.ContractExpiryWarningDays, r.ProbationEndWarningDays ?? entity.ProbationEndWarningDays);
        }
        catch (ShdOneErp.Domain.Common.BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã lưu cấu hình của pháp nhân.");
    }

    // ------------------------------------------------------------ Status

    public async Task<Result> ChangeStatusAsync(string catalogKey, Guid id, bool activate, ChangeHrmSetupItemStatusRequest request, CancellationToken ct = default)
    {
        HrmSetupCatalogItem? item = catalogKey.ToLowerInvariant() switch
        {
            HrmSetupCatalogKeys.EmployeeStatuses => await _context.EmployeeStatuses.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.EmploymentTypes => await _context.EmploymentTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.ContractTypes => await _context.ContractTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.ContractAmendmentTypes => await _context.ContractAmendmentTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.TerminationReasonGroups => await _context.TerminationReasonGroups.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.TerminationReasons => await _context.TerminationReasons.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.Generations => await _context.Generations.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.AgeBands => await _context.AgeBands.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.JobFamilies => await _context.JobFamilies.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.Jobs => await _context.Jobs.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.PositionTypes => await _context.PositionTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.DecisionTypes => await _context.DecisionTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            HrmSetupCatalogKeys.PayComponents => await _context.PayComponentTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            _ => null
        };

        if (!HrmSetupCatalogKeys.All.Contains(catalogKey))
            return Result.Fail("INVALID_CATALOG", $"Danh mục '{catalogKey}' không tồn tại.");
        if (item == null) return NotFound();

        var permission = PermissionFor(catalogKey);
        if (!await CanManageAsync(item.LegalEntityId, ct, permission)) return Forbidden(item.LegalEntityId, permission);

        var concurrency = CheckRowVersion(item, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (activate)
        {
            if (item is TerminationReason reason)
            {
                var groupActive = await _context.TerminationReasonGroups.AnyAsync(g => g.Id == reason.GroupId && g.IsActive, ct);
                if (!groupActive)
                    return Result.Fail("GROUP_INACTIVE", "Nhóm lý do đang ngừng sử dụng. Hãy kích hoạt nhóm trước.");
            }
            else if (item is Generation generation)
            {
                var overlap = await FindOverlapAsync(_context.Generations, generation.Id, generation.Range, g => g.Range, ct);
                if (overlap != null) return Result.Fail("RANGE_OVERLAP", OverlapMessage("năm sinh", overlap));
            }
            else if (item is AgeBand band)
            {
                var overlap = await FindOverlapAsync(_context.AgeBands, band.Id, band.Range, a => a.Range, ct);
                if (overlap != null) return Result.Fail("RANGE_OVERLAP", OverlapMessage("tuổi", overlap));
            }
            else if (item is Job job && job.JobFamilyId.HasValue)
            {
                var familyActive = await _context.JobFamilies.AnyAsync(f => f.Id == job.JobFamilyId.Value && f.IsActive, ct);
                if (!familyActive)
                    return Result.Fail("GROUP_INACTIVE", "Nhóm chức danh đang ngừng sử dụng. Hãy kích hoạt nhóm trước.");
            }

            item.Activate();
        }
        else
        {
            if (item is TerminationReasonGroup group)
            {
                var hasActiveReasons = await _context.TerminationReasons.AnyAsync(x => x.GroupId == group.Id && x.IsActive, ct);
                if (hasActiveReasons)
                    return Result.Fail("HAS_DEPENDENT_RECORDS", "Nhóm còn lý do nghỉ việc đang sử dụng. Hãy ngừng hoặc chuyển các lý do sang nhóm khác trước.");
            }
            else if (item is JobFamily family)
            {
                var hasActiveJobs = await _context.Jobs.AnyAsync(x => x.JobFamilyId == family.Id && x.IsActive, ct);
                if (hasActiveJobs)
                    return Result.Fail("HAS_DEPENDENT_RECORDS", "Nhóm còn chức danh đang sử dụng. Hãy ngừng hoặc chuyển các chức danh sang nhóm khác trước.");
            }
            else if (item is DecisionType decisionType)
            {
                if (await _context.HrActions.AnyAsync(x => x.DecisionTypeId == decisionType.Id && x.Status == "Submitted", ct))
                    return Result.Fail("HAS_DEPENDENT_RECORDS", "Đang có quyết định thuộc loại này chờ duyệt. Hãy xử lý xong trước khi ngừng.");
            }
            else if (item is PositionType positionType)
            {
                var usedByUnits = await _context.OrgUnitPositions.AnyAsync(x => x.PositionTypeId == positionType.Id && x.IsActive, ct);
                if (usedByUnits)
                    return Result.Fail("HAS_DEPENDENT_RECORDS", "Chức vụ chuẩn đang được dùng cho chức vụ của các đơn vị. Hãy ngừng các chức vụ đó trước.");
            }
            else if (item is EmployeeStatus statusItem && statusItem.IsSystem)
            {
                return Result.Fail("SYSTEM_ITEM_LOCKED", "Trạng thái vòng đời mặc định của hệ thống không thể ngừng sử dụng.");
            }

            item.Deactivate();
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt mục danh mục." : "Đã ngừng sử dụng mục danh mục.");
    }

    // ------------------------------------------------------------ Helpers

    private async Task<Result<Guid>> CreateScopedAsync<T>(DbSet<T> set, CreateScopedHrmSetupItemRequest request, Func<T> factory, CancellationToken ct,
        string permission = ManagePermission)
        where T : HrmSetupCatalogItem
    {
        var legalEntityId = request.LegalEntityId;
        if (!await CanManageAsync(legalEntityId, ct, permission)) return Result<Guid>.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId, permission));

        if (legalEntityId.HasValue && !await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId.Value, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var code = HrmSetupCatalogItem.NormalizeCode(request.Code);
        var duplicate = legalEntityId.HasValue
            ? await set.AnyAsync(x => x.Code == code && (x.LegalEntityId == null || x.LegalEntityId == legalEntityId), ct)
            : await set.AnyAsync(x => x.Code == code, ct);
        if (duplicate)
            return Result<Guid>.Fail("DUPLICATE_CODE", legalEntityId.HasValue
                ? $"Mã '{code}' đã tồn tại trong danh mục dùng chung hoặc của pháp nhân này."
                : $"Mã '{code}' đã được sử dụng (ở danh mục dùng chung hoặc mục riêng của một pháp nhân).");

        var entity = factory();
        set.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Tạo mục danh mục thành công.");
    }

    private async Task<Result<Guid>> CreateGlobalAsync<T>(DbSet<T> set, CreateHrmSetupItemRequest request, Func<T> factory, CancellationToken ct,
        string permission = ManagePermission)
        where T : HrmSetupCatalogItem
    {
        if (!await CanManageAsync(null, ct, permission)) return Result<Guid>.Fail("FORBIDDEN", ForbiddenMessage(null, permission));

        var code = HrmSetupCatalogItem.NormalizeCode(request.Code);
        if (await set.AnyAsync(x => x.Code == code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã '{code}' đã tồn tại.");

        var entity = factory();
        set.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Tạo mục danh mục thành công.");
    }

    private async Task<Result> UpdateAsync<T>(DbSet<T> set, Guid id, UpdateHrmSetupItemRequest request, Action<T> apply, CancellationToken ct,
        string permission = ManagePermission)
        where T : HrmSetupCatalogItem
    {
        var entity = await set.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null) return NotFound();

        if (!await CanManageAsync(entity.LegalEntityId, ct, permission)) return Forbidden(entity.LegalEntityId, permission);

        var concurrency = CheckRowVersion(entity, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        entity.UpdateBasics(request.Name, request.Description, request.SortOrder);
        apply(entity);

        await _context.SaveChangesAsync(ct);
        return Result.Ok("Cập nhật mục danh mục thành công.");
    }

    private async Task<Result?> CheckReasonGroupAsync(Guid groupId, Guid? reasonLegalEntityId, CancellationToken ct)
    {
        var group = await _context.TerminationReasonGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId, ct);
        if (group == null)
            return Result.Fail("GROUP_NOT_FOUND", "Nhóm lý do nghỉ việc không tồn tại.");
        if (!group.IsActive)
            return Result.Fail("GROUP_INACTIVE", "Nhóm lý do nghỉ việc đang ngừng sử dụng.");
        if (group.LegalEntityId.HasValue && group.LegalEntityId != reasonLegalEntityId)
            return Result.Fail("GROUP_SCOPE_MISMATCH", "Lý do phải thuộc nhóm dùng chung hoặc nhóm của cùng pháp nhân.");
        return null;
    }

    private async Task<Result?> CheckJobFamilyAsync(Guid? familyId, Guid? jobLegalEntityId, CancellationToken ct)
    {
        if (!familyId.HasValue || familyId.Value == Guid.Empty) return null;
        var family = await _context.JobFamilies.AsNoTracking().FirstOrDefaultAsync(f => f.Id == familyId.Value, ct);
        if (family == null)
            return Result.Fail("GROUP_NOT_FOUND", "Nhóm chức danh không tồn tại.");
        if (!family.IsActive)
            return Result.Fail("GROUP_INACTIVE", "Nhóm chức danh đang ngừng sử dụng.");
        if (family.LegalEntityId.HasValue && family.LegalEntityId != jobLegalEntityId)
            return Result.Fail("GROUP_SCOPE_MISMATCH", "Chức danh phải thuộc nhóm dùng chung hoặc nhóm của cùng pháp nhân.");
        return null;
    }

    /// <summary>Tìm mục đang hoạt động khác có khoảng giá trị chồng lấn (Thế hệ / Nhóm tuổi).</summary>
    private static async Task<T?> FindOverlapAsync<T>(DbSet<T> set, Guid selfId, IntRange range, Func<T, IntRange> rangeOf, CancellationToken ct)
        where T : HrmSetupCatalogItem
    {
        var others = await set.AsNoTracking().Where(x => x.IsActive && x.Id != selfId).ToListAsync(ct);
        return others.FirstOrDefault(o => rangeOf(o).Overlaps(range));
    }

    private static string OverlapMessage(string label, HrmSetupCatalogItem other)
        => $"Khoảng {label} bị chồng lấn với mục đang sử dụng '{other.Code} – {other.Name}'.";

    private static Result? CheckRowVersion(HrmSetupCatalogItem entity, string? rowVersionBase64)
    {
        byte[] client;
        try
        {
            client = Convert.FromBase64String(rowVersionBase64 ?? string.Empty);
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại trang.");
        }

        return entity.RowVersion.SequenceEqual(client)
            ? null
            : Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
    }

    private Task<bool> CanManageAsync(Guid? legalEntityId, CancellationToken ct, string permission = ManagePermission)
    {
        if (!_currentUser.UserId.HasValue) return Task.FromResult(false);
        var userId = _currentUser.UserId.Value;

        return legalEntityId.HasValue
            ? _permissionResolver.HasPermissionAsync(userId, permission, legalEntityId.Value, cancellationToken: ct)
            : _permissionResolver.HasGlobalPermissionAsync(userId, permission, ct);
    }

    private static string ForbiddenMessage(Guid? legalEntityId, string permission = ManagePermission) => legalEntityId.HasValue
        ? $"Bạn không có quyền {permission} tại pháp nhân này."
        : $"Mục dùng chung tập đoàn cần quyền {permission} ở phạm vi toàn hệ thống (Global).";

    private static Result Forbidden(Guid? legalEntityId, string permission = ManagePermission) => Result.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId, permission));

    private static Result NotFound() => Result.Fail("NOT_FOUND", "Không tìm thấy mục danh mục.");
}
