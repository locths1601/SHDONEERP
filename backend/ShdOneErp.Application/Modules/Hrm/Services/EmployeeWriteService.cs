using FluentValidation;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Hrm.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Hrm.Services;

public class EmployeeWriteService : IEmployeeWriteService
{
    private readonly IShdOneErpDbContext _context;
    private readonly IValidator<CreateEmployeeRequest> _createValidator;
    private readonly IValidator<UpdateEmployeeRequest> _updateValidator;
    private readonly IValidator<CreateEmployeeAddressRequest> _addressValidator;
    private readonly IValidator<CreateWorkAssignmentRequest> _assignmentValidator;
    private readonly IValidator<CreateEmploymentContractRequest> _contractValidator;
    private readonly IValidator<CreateContractAmendmentRequest> _amendmentValidator;
    private readonly IValidator<CreateCompensationPackageRequest> _compensationValidator;
    private readonly IValidator<TerminateEmploymentRequest> _terminateValidator;
    private readonly IPartyDuplicateService _duplicates;
    private readonly IEmployeeCodeService _employeeCodes;
    private readonly IAssignmentCatalogResolver _catalog;
    private readonly IHrActionService? _hrActions;
    private readonly ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService _accountLocks;

    private static DateTime Today => DateTime.UtcNow.Date;

    public EmployeeWriteService(
        IShdOneErpDbContext context,
        IValidator<CreateEmployeeRequest> createValidator,
        IValidator<UpdateEmployeeRequest> updateValidator,
        IValidator<CreateEmployeeAddressRequest> addressValidator,
        IValidator<CreateWorkAssignmentRequest> assignmentValidator,
        IValidator<CreateEmploymentContractRequest> contractValidator,
        IValidator<CreateContractAmendmentRequest> amendmentValidator,
        IValidator<CreateCompensationPackageRequest> compensationValidator,
        IValidator<TerminateEmploymentRequest> terminateValidator,
        IPartyDuplicateService duplicates,
        IEmployeeCodeService employeeCodes,
        IAssignmentCatalogResolver catalog,
        IHrActionService? hrActions = null,
        ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService? accountLocks = null)
    {
        _accountLocks = accountLocks ?? ShdOneErp.Application.Modules.Identity.Accounts.UserAccountLockService.WithoutCache(context);
        _context = context;
        _createValidator = createValidator;
        _updateValidator = updateValidator;
        _addressValidator = addressValidator;
        _assignmentValidator = assignmentValidator;
        _contractValidator = contractValidator;
        _amendmentValidator = amendmentValidator;
        _compensationValidator = compensationValidator;
        _terminateValidator = terminateValidator;
        _duplicates = duplicates;
        _employeeCodes = employeeCodes;
        _catalog = catalog;
        _hrActions = hrActions;
    }

    // =====================================================================
    // Tiếp nhận
    // =====================================================================

    /// <summary>API cũ (tạo hồ sơ đơn lẻ) — dùng chung luồng tiếp nhận để có kiểm tra trùng và sinh mã.</summary>
    public Task<Result<Guid>> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default) =>
        OnboardAsync(new OnboardEmployeeRequest { Employee = request }, null, cancellationToken);

    /// <summary>
    /// Tiếp nhận trọn gói trong một lần SaveChanges (một transaction): hồ sơ, quan hệ lao động, phân công,
    /// địa chỉ / liên hệ, hợp đồng, gói lương, sổ cái, bộ đếm mã NV và log quyết định trùng.
    /// HRM-EMP-001: E0 (một transaction) + E1 (kiểm tra trùng, dùng lại Party, tái tuyển, sinh mã).
    /// </summary>
    public async Task<Result<Guid>> OnboardAsync(OnboardEmployeeRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var errors = new List<string>();
        errors.AddRange((await _createValidator.ValidateAsync(request.Employee, cancellationToken)).Errors.Select(e => e.ErrorMessage));
        foreach (var address in request.Addresses)
            errors.AddRange((await _addressValidator.ValidateAsync(address, cancellationToken)).Errors.Select(e => e.ErrorMessage));
        if (request.Contract != null)
            errors.AddRange((await _contractValidator.ValidateAsync(request.Contract, cancellationToken)).Errors.Select(e => e.ErrorMessage));
        if (request.Compensation != null)
            errors.AddRange((await _compensationValidator.ValidateAsync(request.Compensation, cancellationToken)).Errors.Select(e => e.ErrorMessage));
        if (errors.Count > 0)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", errors.Distinct()));

        var e = request.Employee;
        var startDate = (e.JoinedDate ?? DateTime.UtcNow).Date;

        // 0. Đơn vị / chức vụ / chức danh / bậc theo danh mục S3 → tên ghi snapshot, quản lý gợi ý, năng lực theo chức danh
        var catalog = await ApplyCatalogSelectionAsync(e, startDate, request.RehireEmployeeId, cancellationToken);
        if (!catalog.Success)
            return Result<Guid>.Fail(catalog.ErrorCode!, catalog.Message!);
        e = catalog.Data!;

        var validatedEnums = await ResolveOnboardingStatusAndTypeAsync(e, cancellationToken);
        if (!validatedEnums.Success)
            return Result<Guid>.Fail(validatedEnums.ErrorCode!, validatedEnums.Message!);
        var (resolvedStatus, resolvedEmploymentType) = validatedEnums.Data;
        e = e with { Status = resolvedStatus, EmploymentType = resolvedEmploymentType };

        var demographicsValid = await ValidatePersonMasterDataAsync(e.ReligionItemId, e.MaritalStatusItemId, cancellationToken);
        if (!demographicsValid.Success)
            return Result<Guid>.Fail(demographicsValid.ErrorCode!, demographicsValid.Message!);

        // 1. Người đã có trong hệ thống: tái tuyển (nhân sự cũ) hoặc dùng lại Party (học viên, người thân...)
        Employee? rehireEmployee = null;
        Party? existingParty = null;
        var decisionsToLog = new List<PendingDuplicateDecision>();

        if (request.RehireEmployeeId.HasValue)
        {
            rehireEmployee = await _context.Employees.FirstOrDefaultAsync(x => x.Id == request.RehireEmployeeId.Value, cancellationToken);
            if (rehireEmployee == null)
                return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự cũ để tái tuyển dụng.");
            if (await HasEffectiveEmploymentAsync(rehireEmployee.Id, cancellationToken))
                return Result<Guid>.Fail("EMPLOYEE_ALREADY_ACTIVE", $"{rehireEmployee.EmployeeCode} đang có quan hệ lao động còn hiệu lực — không tái tuyển được. Hãy mở hồ sơ để ghi nhận thay đổi.");
            existingParty = await LoadPartyAsync(rehireEmployee.PartyId, cancellationToken);
            decisionsToLog.Add(new PendingDuplicateDecision(DuplicateDecisionTypes.Rehire, rehireEmployee.PartyId, Array.Empty<string>()));
        }
        else if (request.ExistingPartyId.HasValue)
        {
            existingParty = await LoadPartyAsync(request.ExistingPartyId.Value, cancellationToken);
            if (existingParty?.Person == null)
                return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ người được chọn.");
            var linked = await _context.Employees.FirstOrDefaultAsync(x => x.PartyId == existingParty.Id, cancellationToken);
            if (linked != null)
                return await HasEffectiveEmploymentAsync(linked.Id, cancellationToken)
                    ? Result<Guid>.Fail("EMPLOYEE_ALREADY_ACTIVE", $"Người này đang là nhân sự ({linked.EmployeeCode}). Hãy mở hồ sơ để ghi nhận thay đổi.")
                    : Result<Guid>.Fail("REHIRE_REQUIRED", $"Người này từng là nhân sự ({linked.EmployeeCode}). Hãy chọn \"Tái tuyển dụng\" để giữ mã nhân viên cũ.");
            decisionsToLog.Add(new PendingDuplicateDecision(DuplicateDecisionTypes.UseExisting, existingParty.Id, Array.Empty<string>()));
        }

        // 2. Kiểm tra trùng lại ở backend (không tin kết quả ở trình duyệt)
        var exclude = existingParty != null ? new[] { existingParty.Id } : Array.Empty<Guid>();
        var duplicateCheck = await _duplicates.EnforceAsync(
            DuplicateContexts.HrmOnboard, e.LegalEntityId, ToDuplicateInput(e.CitizenId, e.LastName, e.FirstName, e.DateOfBirth, e.PhoneNumber, e.Email),
            request.DuplicateResolution, exclude, cancellationToken);
        if (!duplicateCheck.Success)
            return Result<Guid>.Fail(duplicateCheck.ErrorCode!, duplicateCheck.Message!);
        decisionsToLog.AddRange(duplicateCheck.Data!);

        // 3. Mã nhân viên
        string employeeCode;
        if (rehireEmployee != null)
        {
            employeeCode = rehireEmployee.EmployeeCode; // tái tuyển giữ mã cũ (DEC-EMP-01)
        }
        else
        {
            var code = await ResolveEmployeeCodeAsync(e, startDate, cancellationToken);
            if (!code.Success)
                return Result<Guid>.Fail(code.ErrorCode!, code.Message!);
            employeeCode = code.Data!;
        }

        // 4. Hồ sơ + quan hệ lao động + phân công + sổ cái
        var staged = rehireEmployee != null
            ? await StageRehireAsync(rehireEmployee, e, startDate, actorUserId, cancellationToken)
            : await StageNewEmployeeAsync(e, employeeCode, existingParty, startDate, actorUserId, cancellationToken);
        if (!staged.Success)
            return Result<Guid>.Fail(staged.ErrorCode!, staged.Message!);

        var (employee, employment) = staged.Data!;

        try
        {
            if (!string.IsNullOrWhiteSpace(request.WorkEmail))
            {
                employee.SetWorkEmail(request.WorkEmail);
                if (employee.WorkEmail is { } workEmail)
                {
                    var emailTaken = await _context.Employees.AnyAsync(
                        x => x.Id != employee.Id && !x.IsDeleted && x.Status != "Resigned" && x.WorkEmail == workEmail,
                        cancellationToken);
                    if (emailTaken)
                        return Result<Guid>.Fail("WORK_EMAIL_IN_USE", $"Email công việc {workEmail} đã thuộc hồ sơ nhân sự khác đang làm việc.");
                }
            }

            if (!string.IsNullOrWhiteSpace(request.WorkPhone))
                employee.SetWorkPhone(request.WorkPhone);

            if (request.LegalIdentifiers is { } legal && (
                !string.IsNullOrWhiteSpace(legal.TaxCode)
                || !string.IsNullOrWhiteSpace(legal.SocialInsuranceNumber)
                || !string.IsNullOrWhiteSpace(legal.BankName)
                || !string.IsNullOrWhiteSpace(legal.BankAccountNumber)
                || !string.IsNullOrWhiteSpace(legal.BankAccountHolder)))
            {
                employee.SetLegalIdentifiers(
                    legal.TaxCode,
                    legal.SocialInsuranceNumber,
                    legal.BankName,
                    legal.BankAccountNumber,
                    legal.BankAccountHolder);
            }

            foreach (var dep in request.Dependents)
            {
                var dependent = new EmployeeDependent(
                    employee.Id,
                    dep.FullName,
                    dep.Relationship,
                    dep.DateOfBirth,
                    dep.CitizenId,
                    dep.PhoneNumber,
                    dep.IsTaxDependent,
                    dep.TaxDependentFrom,
                    dep.TaxDependentTo,
                    dep.Notes);
                await _context.EmployeeDependents.AddAsync(dependent, cancellationToken);
            }

            if (request.Educations.Count > 0)
            {
                var highestIdx = -1;
                for (var idx = request.Educations.Count - 1; idx >= 0; idx--)
                {
                    if (request.Educations[idx].IsHighest)
                    {
                        highestIdx = idx;
                        break;
                    }
                }

                for (var idx = 0; idx < request.Educations.Count; idx++)
                {
                    var edu = request.Educations[idx];
                    var education = new EmployeeEducation(
                        employee.Id,
                        edu.Level,
                        edu.Title,
                        edu.Major,
                        edu.School,
                        edu.GraduationYear,
                        edu.Classification,
                        idx == highestIdx,
                        edu.Notes);
                    await _context.EmployeeEducations.AddAsync(education, cancellationToken);
                }
            }
        }
        catch (ShdOneErp.Domain.Common.BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }

        foreach (var address in request.Addresses)
            await _context.EmployeeAddresses.AddAsync(BuildAddress(employee.Id, address), cancellationToken);

        Guid? onboardContractId = null;
        if (request.Contract != null)
        {
            if (request.Contract.EffectiveFrom.Date < employment.StartDate)
                return Result<Guid>.Fail("CONTRACT_BEFORE_HIRE_DATE", "Hợp đồng không thể có hiệu lực trước ngày bắt đầu làm việc.");

            var contract = await StageContractAsync(employment, request.Contract, actorUserId, cancellationToken);
            if (!contract.Success)
                return Result<Guid>.Fail(contract.ErrorCode!, contract.Message!);
            onboardContractId = contract.Data;
        }

        if (request.Compensation != null)
        {
            if (request.Compensation.EffectiveFrom.Date < employment.StartDate)
                return Result<Guid>.Fail("COMPENSATION_BEFORE_HIRE_DATE", "Gói lương không thể có hiệu lực trước ngày bắt đầu làm việc.");

            // Gói lương tiếp nhận có văn bản nguồn là HĐ ký cùng lúc (mục 6.3).
            var compensation = await StageCompensationAsync(employment, request.Compensation, actorUserId, cancellationToken,
                sourceContractId: onboardContractId, enforceSourceDocument: false);
            if (!compensation.Success)
                return Result<Guid>.Fail(compensation.ErrorCode!, compensation.Message!);
        }

        await _duplicates.StageDecisionsAsync(DuplicateContexts.HrmOnboard, decisionsToLog, employee.PartyId, request.DuplicateResolution?.Reason, cancellationToken);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Hai người cùng lấy số thứ tự mã NV (RowVersion của bộ đếm) — không lưu gì, người dùng bấm lưu lại.
            return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Có người khác vừa tiếp nhận nhân sự cùng lúc. Vui lòng bấm Hoàn tất lại để lấy mã mới.");
        }

        return Result<Guid>.Ok(employee.Id, rehireEmployee != null
            ? $"Tái tuyển dụng nhân sự {employeeCode} thành công."
            : $"Tiếp nhận nhân sự {employeeCode} thành công.");
    }

    private sealed record StagedEmployee(Employee Employee, Employment Employment);

    /// <summary>
    /// Có chọn chức vụ theo bộ phận (S3) thì kiểm tra lựa chọn và điền tên đơn vị / chức vụ / bậc, quản lý gợi ý
    /// và năng lực nghiệp vụ theo chức danh. Không chọn thì giữ luồng cũ (MasterData JOB_POSITION) để tương thích.
    /// </summary>
    private async Task<Result<CreateEmployeeRequest>> ApplyCatalogSelectionAsync(
        CreateEmployeeRequest e, DateTime startDate, Guid? employeeId, CancellationToken cancellationToken)
    {
        if (!e.OrgUnitPositionId.HasValue) return Result<CreateEmployeeRequest>.Ok(e);
        if (!e.OrgUnitId.HasValue)
            return Result<CreateEmployeeRequest>.Fail("ORG_UNIT_REQUIRED", "Hãy chọn đơn vị trước khi chọn chức vụ.");

        var resolved = await _catalog.ResolveAsync(new AssignmentCatalogInput
        {
            LegalEntityId = e.LegalEntityId,
            OrgUnitId = e.OrgUnitId.Value,
            OrgUnitPositionId = e.OrgUnitPositionId.Value,
            JobId = e.JobId,
            GradeId = e.GradeId,
            IsPrimary = true,
            EffectiveDate = startDate,
            EmployeeId = employeeId,
            OverQuotaReason = e.OverQuotaReason
        }, cancellationToken);
        if (!resolved.Success)
            return Result<CreateEmployeeRequest>.Fail(resolved.ErrorCode!, resolved.Message!);

        var s = resolved.Data!;
        return Result<CreateEmployeeRequest>.Ok(e with
        {
            Department = Cap(s.OrgUnitName, 100),
            JobTitle = Cap(s.JobName ?? s.PositionName, 100),
            JobId = s.JobId,
            GradeId = s.GradeId,
            JobGrade = s.GradeName,
            PositionId = null,
            JobGradeId = null,
            BusinessUnitId = e.BusinessUnitId ?? s.BusinessUnitId,
            DirectManagerEmployeeId = e.DirectManagerEmployeeId ?? s.SuggestedManagerEmployeeId,
            EmployeeRoleType = s.JobRoleType ?? e.EmployeeRoleType
        });
    }

    private async Task<Result<string>> ResolveEmployeeCodeAsync(CreateEmployeeRequest request, DateTime startDate, CancellationToken cancellationToken)
    {
        var manualCode = string.IsNullOrWhiteSpace(request.EmployeeCode) ? null : request.EmployeeCode.Trim().ToUpperInvariant();
        var rule = await _employeeCodes.ResolveRuleAsync(request.LegalEntityId, cancellationToken);

        if (rule == null || (rule.AllowEditOnCreate && manualCode != null))
        {
            if (manualCode == null)
                return Result<string>.Fail("EMPLOYEE_CODE_REQUIRED", "Chưa cấu hình công thức mã nhân viên — hãy nhập mã nhân viên.");
            if (await _context.Employees.IgnoreQueryFilters().AnyAsync(x => x.EmployeeCode == manualCode, cancellationToken))
                return Result<string>.Fail("DUPLICATE_CODE", $"Mã nhân viên '{manualCode}' đã tồn tại trong hệ thống.");
            return Result<string>.Ok(manualCode);
        }

        // Công thức không cho sửa: bỏ qua mã người dùng gửi lên, luôn cấp theo công thức.
        return await _employeeCodes.AllocateAsync(rule, request.LegalEntityId, request.BranchId, startDate, cancellationToken);
    }

    /// <summary>Thêm vào context (chưa lưu): Party (mới hoặc dùng lại), hồ sơ, quan hệ lao động, phân công và sự kiện HIRED.</summary>
    private static readonly IReadOnlyDictionary<string, string> StatusCodeToCanonical = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["ACTIVE"] = EmploymentStatuses.Active,
        ["PROBATION"] = EmploymentStatuses.Probation,
        ["ON_LEAVE"] = EmploymentStatuses.OnLeave,
        ["RESIGNED"] = "Resigned",
    };

    private static readonly IReadOnlySet<string> LegacyEmploymentTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "FullTime", "PartTime", "Probation", "Contractor",
    };

    private async Task<Result> ValidatePersonMasterDataAsync(Guid? religionItemId, Guid? maritalStatusItemId, CancellationToken ct)
    {
        if (religionItemId.HasValue)
        {
            var check = await ValidateMasterDataItemAsync("PERSON_RELIGION", "Tôn giáo", religionItemId.Value, ct);
            if (!check.Success) return check;
        }
        if (maritalStatusItemId.HasValue)
        {
            var check = await ValidateMasterDataItemAsync("STUDENT_MARITAL_STATUS", "Tình trạng hôn nhân", maritalStatusItemId.Value, ct);
            if (!check.Success) return check;
        }
        return Result.Ok();
    }

    private async Task<Result> ValidateMasterDataItemAsync(string catalogCode, string label, Guid itemId, CancellationToken ct)
    {
        if (itemId == Guid.Empty)
            return Result.Fail("INVALID_MASTER_DATA_ITEM", $"{label} không hợp lệ.");

        var valid = await (
            from i in _context.MasterDataItems.AsNoTracking()
            join c in _context.MasterDataCatalogs.AsNoTracking() on i.CatalogId equals c.Id
            where i.Id == itemId && i.IsActive && c.IsActive && c.Code == catalogCode
            select i.Id
        ).AnyAsync(ct);

        return valid
            ? Result.Ok()
            : Result.Fail("INVALID_MASTER_DATA_ITEM", $"{label} không tồn tại hoặc đã ngừng sử dụng trong Master Data.");
    }

    private async Task<Result<(string Status, string EmploymentType)>> ResolveOnboardingStatusAndTypeAsync(
        CreateEmployeeRequest request, CancellationToken ct)
    {
        var rawStatus = string.IsNullOrWhiteSpace(request.Status) ? EmploymentStatuses.Active : request.Status.Trim();
        var canonicalStatus = StatusCodeToCanonical.TryGetValue(rawStatus, out var mapped) ? mapped : rawStatus.ToUpperInvariant();

        var statuses = await _context.EmployeeStatuses.AsNoTracking().ToListAsync(ct);
        string resolvedStatus;
        if (statuses.Count > 0)
        {
            var matchedStatus = statuses.FirstOrDefault(s =>
                string.Equals(s.Code, rawStatus, StringComparison.OrdinalIgnoreCase)
                || (StatusCodeToCanonical.TryGetValue(s.Code, out var mappedCode)
                    && string.Equals(mappedCode, canonicalStatus, StringComparison.OrdinalIgnoreCase)));
            if (matchedStatus == null || !matchedStatus.IsActive)
                return Result<(string, string)>.Fail("INVALID_EMPLOYMENT_STATUS", $"Trạng thái '{rawStatus}' không tồn tại hoặc đang ngừng sử dụng trong danh mục HRM.");
            if (!matchedStatus.AllowedOnOnboarding)
                return Result<(string, string)>.Fail("INVALID_EMPLOYMENT_STATUS", $"Trạng thái '{matchedStatus.Name}' không được phép chọn khi tiếp nhận nhân sự mới.");

            resolvedStatus = StatusCodeToCanonical.TryGetValue(matchedStatus.Code, out var stored) ? stored : matchedStatus.Code;
        }
        else
        {
            if (canonicalStatus != EmploymentStatuses.Active && canonicalStatus != EmploymentStatuses.Probation)
                return Result<(string, string)>.Fail("INVALID_EMPLOYMENT_STATUS", "Nhân sự mới chỉ được ở trạng thái Chính thức hoặc Thử việc.");
            resolvedStatus = canonicalStatus;
        }

        var rawType = string.IsNullOrWhiteSpace(request.EmploymentType) ? string.Empty : request.EmploymentType.Trim();
        if (string.IsNullOrEmpty(rawType))
            return Result<(string, string)>.Fail("INVALID_EMPLOYMENT_TYPE", "Hình thức làm việc không được để trống.");

        var hasEmploymentTypeCatalog = await _context.EmploymentTypes.AsNoTracking().AnyAsync(ct);
        if (hasEmploymentTypeCatalog)
        {
            var matchedType = await _context.EmploymentTypes.AsNoTracking()
                .Where(t => t.IsActive && (t.LegalEntityId == null || t.LegalEntityId == request.LegalEntityId))
                .FirstOrDefaultAsync(t => t.Code == rawType.ToUpperInvariant() || t.Code == rawType, ct);

            if (matchedType != null)
                return Result<(string, string)>.Ok((resolvedStatus, matchedType.Code));

            if (!LegacyEmploymentTypes.Contains(rawType))
                return Result<(string, string)>.Fail("INVALID_EMPLOYMENT_TYPE", $"Hình thức làm việc '{rawType}' không tồn tại hoặc đang ngừng sử dụng cho pháp nhân này.");
        }

        return Result<(string, string)>.Ok((resolvedStatus, rawType));
    }

    private async Task<Result<StagedEmployee>> StageNewEmployeeAsync(
        CreateEmployeeRequest request, string employeeCode, Party? existingParty, DateTime startDate, Guid? actorUserId, CancellationToken cancellationToken)
    {
        var status = string.IsNullOrWhiteSpace(request.Status) ? EmploymentStatuses.Active : request.Status.Trim();

        // 1. Party: dùng lại người đã có (đã kiểm tra trùng) hoặc tạo mới
        var party = existingParty;
        if (party == null)
        {
            var partyCode = $"EMP-{employeeCode}";
            if (partyCode.Length > 50 || await _context.Parties.AnyAsync(p => p.Code == partyCode, cancellationToken))
                partyCode = $"EMP-{Guid.NewGuid():N}"; // mã Party là khóa kỹ thuật; không còn dùng để tìm người (lỗi E5)

            party = new Party(PartyType.Person, partyCode);
            party.AttachPerson(new Person(
                party.Id,
                request.FirstName.Trim(),
                request.LastName.Trim(),
                request.DateOfBirth,
                request.Gender,
                string.IsNullOrWhiteSpace(request.Nationality) ? "Việt Nam" : request.Nationality.Trim(),
                request.ReligionItemId,
                request.MaritalStatusItemId));
            await _context.Parties.AddAsync(party, cancellationToken);
        }
        else if (party.Person != null && (request.ReligionItemId.HasValue || request.MaritalStatusItemId.HasValue))
        {
            party.Person.SetDemographics(
                request.ReligionItemId ?? party.Person.ReligionItemId,
                request.MaritalStatusItemId ?? party.Person.MaritalStatusItemId);
        }

        party.AddRole("Employee", request.LegalEntityId);
        if (request.IsSalesman)
            party.AddRole("Salesperson", request.LegalEntityId);
        ApplyContactAndId(party, request.Email, request.PhoneNumber, request.CitizenId, request.CitizenIdIssueDate, request.CitizenIdIssuingAuthority);

        // 2. Tên chức danh / cấp bậc từ MasterData nếu chỉ có ID
        var (jobTitle, jobGrade) = await ResolveTitleAndGradeAsync(request, cancellationToken);

        var employee = new Employee(
            employeeCode,
            party.Id,
            request.UserId,
            request.LegalEntityId,
            request.BusinessUnitId,
            request.BranchId,
            request.Department,
            jobTitle,
            request.EmployeeRoleType,
            request.EmploymentType,
            request.DirectManagerEmployeeId,
            startDate,
            status,
            request.IsSalesman,
            request.MaxActiveLeads,
            request.IsAutoLeadAssigned,
            request.Notes,
            request.PositionId,
            request.JobGradeId);
        await _context.Employees.AddAsync(employee, cancellationToken);

        var employment = await StageEmploymentAsync(employee, request, $"REL-{employeeCode}", status, startDate, jobTitle, jobGrade,
            "HIRED", "Tiếp nhận công tác nhân sự ban đầu", actorUserId, cancellationToken);
        return Result<StagedEmployee>.Ok(new StagedEmployee(employee, employment));
    }

    /// <summary>Tái tuyển dụng: giữ hồ sơ và mã NV, cập nhật thông tin hiện tại, mở quan hệ lao động mới (sự kiện REHIRED).</summary>
    private async Task<Result<StagedEmployee>> StageRehireAsync(
        Employee employee, CreateEmployeeRequest request, DateTime startDate, Guid? actorUserId, CancellationToken cancellationToken)
    {
        var status = string.IsNullOrWhiteSpace(request.Status) ? EmploymentStatuses.Active : request.Status.Trim();

        var lastEnd = await _context.Employments.Where(m => m.EmployeeId == employee.Id).MaxAsync(m => (DateTime?)m.EndDate, cancellationToken);
        if (lastEnd.HasValue && startDate <= lastEnd.Value)
            return Result<StagedEmployee>.Fail("REHIRE_BEFORE_LAST_END", $"Ngày vào làm lại phải sau ngày nghỉ việc gần nhất ({lastEnd:dd/MM/yyyy}).");

        var party = await LoadPartyAsync(employee.PartyId, cancellationToken);
        if (party != null)
        {
            party.AddRole("Employee", request.LegalEntityId);
            if (request.IsSalesman)
                party.AddRole("Salesperson", request.LegalEntityId);
            ApplyContactAndId(party, request.Email, request.PhoneNumber, request.CitizenId, request.CitizenIdIssueDate, request.CitizenIdIssuingAuthority);
            if (party.Person != null && (request.ReligionItemId.HasValue || request.MaritalStatusItemId.HasValue))
            {
                party.Person.SetDemographics(
                    request.ReligionItemId ?? party.Person.ReligionItemId,
                    request.MaritalStatusItemId ?? party.Person.MaritalStatusItemId);
            }
        }

        var (jobTitle, jobGrade) = await ResolveTitleAndGradeAsync(request, cancellationToken);
        employee.Update(
            request.UserId ?? employee.UserId,
            request.LegalEntityId,
            request.BusinessUnitId,
            request.BranchId,
            request.Department,
            jobTitle,
            request.EmployeeRoleType,
            request.EmploymentType,
            request.DirectManagerEmployeeId,
            startDate,
            status,
            request.IsSalesman,
            request.MaxActiveLeads,
            request.IsAutoLeadAssigned,
            string.IsNullOrWhiteSpace(request.Notes) ? employee.Notes : request.Notes,
            request.PositionId,
            request.JobGradeId);

        var sequence = await _context.Employments.CountAsync(m => m.EmployeeId == employee.Id, cancellationToken) + 1;
        var employment = await StageEmploymentAsync(employee, request, $"REL-{employee.EmployeeCode}-{sequence}", status, startDate, jobTitle, jobGrade,
            "REHIRED", "Tái tuyển dụng", actorUserId, cancellationToken);
        return Result<StagedEmployee>.Ok(new StagedEmployee(employee, employment));
    }

    private async Task<Employment> StageEmploymentAsync(
        Employee employee, CreateEmployeeRequest request, string employmentCode, string status, DateTime startDate,
        string jobTitle, string? jobGrade, string eventCode, string eventReason, Guid? actorUserId, CancellationToken cancellationToken)
    {
        var employment = new Employment(employee.Id, request.LegalEntityId, employmentCode, request.EmploymentType, status, startDate, null, null, true);
        await _context.Employments.AddAsync(employment, cancellationToken);

        await _context.WorkAssignments.AddAsync(new WorkAssignment(
            employment.Id,
            employee.Id,
            request.BusinessUnitId,
            request.BranchId,
            request.Department,
            null,
            await PositionTitleAsync(request, jobTitle, cancellationToken),
            jobGrade,
            request.DirectManagerEmployeeId,
            true,
            startDate,
            null,
            AssignmentReason(eventCode == "REHIRED" ? "Tái tuyển dụng" : "Khởi tạo hồ sơ ban đầu", request.OverQuotaReason),
            request.OrgUnitId,
            request.PositionId,
            request.JobGradeId,
            request.OrgUnitPositionId,
            request.JobId,
            request.GradeId), cancellationToken);

        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            employee.Id, employment.Id, eventCode, startDate, null, null, null, eventReason, actorUserId), cancellationToken);

        return employment;
    }

    /// <summary>Phân công ghi tên chức vụ theo bộ phận; hồ sơ (snapshot) ghi chức danh — dễ đọc hơn trên danh sách.</summary>
    private async Task<string> PositionTitleAsync(CreateEmployeeRequest request, string fallback, CancellationToken cancellationToken)
    {
        if (!request.OrgUnitPositionId.HasValue) return fallback;
        var name = await _context.OrgUnitPositions.Where(p => p.Id == request.OrgUnitPositionId.Value).Select(p => p.Name).FirstOrDefaultAsync(cancellationToken);
        return string.IsNullOrWhiteSpace(name) ? fallback : Cap(name, 100);
    }

    /// <summary>Cột snapshot (phòng ban, chức danh) giới hạn 100 ký tự; tên danh mục tối đa 200.</summary>
    private static string Cap(string value, int max) => value.Length > max ? value[..max] : value;

    private static string? AssignmentReason(string reason, string? overQuotaReason)
    {
        var text = string.IsNullOrWhiteSpace(overQuotaReason) ? reason : $"{reason}. Vượt định biên: {overQuotaReason.Trim()}";
        return text.Length > 200 ? text[..200] : text;
    }

    private async Task<(string JobTitle, string? JobGrade)> ResolveTitleAndGradeAsync(CreateEmployeeRequest request, CancellationToken cancellationToken)
    {
        var jobTitle = request.JobTitle?.Trim() ?? string.Empty;
        var jobGrade = request.JobGrade?.Trim();
        if (string.IsNullOrWhiteSpace(jobTitle) && request.PositionId.HasValue)
            jobTitle = (await _context.MasterDataItems.FirstOrDefaultAsync(i => i.Id == request.PositionId.Value, cancellationToken))?.Name ?? string.Empty;
        if (string.IsNullOrWhiteSpace(jobGrade) && request.JobGradeId.HasValue)
            jobGrade = (await _context.MasterDataItems.FirstOrDefaultAsync(i => i.Id == request.JobGradeId.Value, cancellationToken))?.Name;
        return (jobTitle, jobGrade);
    }

    private Task<Party?> LoadPartyAsync(Guid partyId, CancellationToken cancellationToken) =>
        _context.Parties
            .Include(p => p.Person)
            .Include(p => p.Roles)
            .Include(p => p.ContactMethods)
            .Include(p => p.Identifications)
            .FirstOrDefaultAsync(p => p.Id == partyId, cancellationToken);

    private Task<bool> HasEffectiveEmploymentAsync(Guid employeeId, CancellationToken cancellationToken) =>
        _context.Employments.AnyAsync(m => m.EmployeeId == employeeId && EmploymentStatuses.Effective.Contains(m.Status), cancellationToken);

    /// <summary>Liên hệ / CCCD: không thêm dòng trùng; CCCD mới thay CCCD cũ (cũ chuyển hết hiệu lực — lỗi E4).</summary>
    private static void ApplyContactAndId(Party party, string? email, string? phone, string? citizenId,
        DateTime? citizenIdIssueDate = null, string? citizenIdIssuingAuthority = null)
    {
        if (!string.IsNullOrWhiteSpace(email))
            party.SetPrimaryContact(ContactType.Email, email.Trim());
        if (!string.IsNullOrWhiteSpace(phone))
            party.SetPrimaryContact(ContactType.Phone, phone.Trim());
        if (string.IsNullOrWhiteSpace(citizenId)) return;
        // E4: tiếp nhận ghi luôn ngày cấp / nơi cấp CCCD (trước đây nhập ở form nhưng không lưu)
        if (citizenIdIssueDate.HasValue || !string.IsNullOrWhiteSpace(citizenIdIssuingAuthority))
            party.ReplaceIdentification("CitizenId", citizenId.Trim(), citizenIdIssueDate, citizenIdIssuingAuthority);
        else
            party.ReplaceIdentification("CitizenId", citizenId.Trim());
    }

    private static DuplicateCheckInput ToDuplicateInput(string? citizenId, string? lastName, string? firstName, DateTime? dateOfBirth, string? phone, string? email) => new()
    {
        IdNumber = citizenId,
        FullName = $"{lastName} {firstName}".Trim(),
        DateOfBirth = dateOfBirth?.Date,
        Phone = phone,
        Email = email,
    };

    // =====================================================================
    // Hồ sơ
    // =====================================================================

    public async Task<Result> UpdateAsync(Guid id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default)
    {
        var validationResult = await _updateValidator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            var errors = validationResult.Errors.Select(e => e.ErrorMessage).ToList();
            return Result.Fail("VALIDATION_ERROR", string.Join(" ", errors));
        }

        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken);
        if (employee == null)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        }

        var concurrency = CheckRowVersion(employee.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        var party = await LoadPartyAsync(employee.PartyId, cancellationToken);

        // Kiểm tra trùng khi đổi thông tin định danh / liên hệ (ngữ cảnh HRM_EDIT, bỏ qua chính người này)
        List<PendingDuplicateDecision> decisions = new();
        if (party?.Person != null && IdentityOrContactChanged(party, request))
        {
            var check = await _duplicates.EnforceAsync(
                DuplicateContexts.HrmEdit, request.LegalEntityId,
                ToDuplicateInput(request.CitizenId, request.LastName, request.FirstName, request.DateOfBirth, request.PhoneNumber, request.Email),
                request.DuplicateResolution, new[] { party.Id }, cancellationToken);
            if (!check.Success)
                return Result.Fail(check.ErrorCode!, check.Message!);
            decisions.AddRange(check.Data!);
        }

        var jobTitle = request.JobTitle?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(jobTitle) && request.PositionId.HasValue)
        {
            var posItem = await _context.MasterDataItems.FirstOrDefaultAsync(i => i.Id == request.PositionId.Value, cancellationToken);
            if (posItem != null)
            {
                jobTitle = posItem.Name;
            }
        }
        if (string.IsNullOrWhiteSpace(jobTitle))
        {
            jobTitle = employee.JobTitle;
        }

        employee.Update(
            request.UserId,
            request.LegalEntityId,
            request.BusinessUnitId,
            request.BranchId,
            request.Department,
            jobTitle,
            request.EmployeeRoleType,
            request.EmploymentType,
            request.DirectManagerEmployeeId,
            request.JoinedDate,
            request.Status,
            request.IsSalesman,
            request.MaxActiveLeads,
            request.IsAutoLeadAssigned,
            request.Notes,
            request.PositionId,
            request.JobGradeId
        );

        if (party?.Person != null)
        {
            party.Person.Update(
                request.FirstName.Trim(),
                request.LastName.Trim(),
                request.DateOfBirth,
                request.Gender,
                party.Person.Nationality
            );

            if (request.IsSalesman)
            {
                party.AddRole("Salesperson", request.LegalEntityId);
            }

            ApplyContactAndId(party, request.Email, request.PhoneNumber, request.CitizenId);
        }

        if (party != null)
            await _duplicates.StageDecisionsAsync(DuplicateContexts.HrmEdit, decisions, party.Id, request.DuplicateResolution?.Reason, cancellationToken);

        try { await _context.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { return ConcurrencyConflict(); }
        return Result.Ok("Cập nhật thông tin cán bộ nhân viên thành công.");
    }

    private static bool IdentityOrContactChanged(Party party, UpdateEmployeeRequest request)
    {
        static bool Differs(string? requested, IEnumerable<string> current) =>
            !string.IsNullOrWhiteSpace(requested) && !current.Any(c => c.Trim().Equals(requested.Trim(), StringComparison.OrdinalIgnoreCase));

        var person = party.Person!;
        var nameChanged = !$"{person.LastName} {person.FirstName}".Trim().Equals($"{request.LastName} {request.FirstName}".Trim(), StringComparison.OrdinalIgnoreCase);
        var dobChanged = person.DateOfBirth?.Date != request.DateOfBirth?.Date;
        return nameChanged || dobChanged
            || Differs(request.CitizenId, party.Identifications.Where(i => i.IsActive).Select(i => i.IdentificationNumber))
            || Differs(request.PhoneNumber, party.ContactMethods.Where(c => c.ContactType == ContactType.Phone && c.IsPrimary).Select(c => c.Value))
            || Differs(request.Email, party.ContactMethods.Where(c => c.ContactType == ContactType.Email && c.IsPrimary).Select(c => c.Value));
    }

    public async Task<Result> DeleteAsync(Guid id, string? rowVersionBase64 = null, CancellationToken cancellationToken = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken);
        if (employee == null)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        }

        var concurrency = CheckRowVersion(employee.RowVersion, rowVersionBase64);
        if (concurrency != null) return concurrency;

        employee.SoftDelete();
        try { await _context.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { return ConcurrencyConflict(); }

        return Result.Ok("Ngưng sử dụng hồ sơ nhân sự thành công.");
    }

    /// <summary>
    /// Chống ghi đè (P0): client gửi RowVersion đã đọc; lệch => CONCURRENCY_CONFLICT (409).
    /// Không gửi => bỏ qua để tương thích client cũ (cùng quy ước với HrmProfileService).
    /// </summary>
    private static Result? CheckRowVersion(byte[] current, string? rowVersionBase64)
    {
        if (string.IsNullOrWhiteSpace(rowVersionBase64)) return null;
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(rowVersionBase64)) ? null : ConcurrencyConflict();
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại.");
        }
    }

    private static Result ConcurrencyConflict() =>
        Result.Fail("CONCURRENCY_CONFLICT", "Hồ sơ vừa được người khác cập nhật. Tải lại để xem thay đổi mới nhất rồi thao tác lại.");

    public async Task<Result<Guid>> AddAddressAsync(Guid employeeId, CreateEmployeeAddressRequest request, CancellationToken cancellationToken = default)
    {
        var validation = await _addressValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var employeeExists = await _context.Employees.AnyAsync(e => e.Id == employeeId, cancellationToken);
        if (!employeeExists)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");

        var address = BuildAddress(employeeId, request);
        await _context.EmployeeAddresses.AddAsync(address, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(address.Id, "Thêm địa chỉ / liên hệ thành công.");
    }

    private static EmployeeAddress BuildAddress(Guid employeeId, CreateEmployeeAddressRequest request) => new(
        employeeId,
        request.AddressType,
        request.ProvinceUnitId,
        request.WardUnitId,
        string.IsNullOrWhiteSpace(request.AddressLine) ? "—" : request.AddressLine,
        request.ContactPersonName,
        request.ContactPhoneNumber,
        request.Relationship,
        request.IsPrimary);

    // =====================================================================
    // Quan hệ lao động đang hiệu lực
    // =====================================================================

    /// <summary>
    /// Chọn quan hệ lao động đang hiệu lực (Đang làm việc / Thử việc / Tạm hoãn) để thao tác.
    /// Có <paramref name="employmentId"/> thì dùng đúng quan hệ đó; không có thì chỉ tự chọn khi nhân sự có đúng một.
    /// </summary>
    private async Task<Result<Employment>> ResolveEffectiveEmploymentAsync(Guid employeeId, Guid? employmentId, CancellationToken cancellationToken)
    {
        var effective = _context.Employments
            .Where(e => e.EmployeeId == employeeId && EmploymentStatuses.Effective.Contains(e.Status));

        if (employmentId.HasValue)
        {
            var selected = await effective.FirstOrDefaultAsync(e => e.Id == employmentId.Value, cancellationToken);
            return selected == null
                ? Result<Employment>.Fail("NO_ACTIVE_EMPLOYMENT", "Quan hệ lao động được chọn không còn hiệu lực hoặc không thuộc nhân sự này.")
                : Result<Employment>.Ok(selected);
        }

        var list = await effective.Take(2).ToListAsync(cancellationToken);
        return list.Count switch
        {
            0 => Result<Employment>.Fail("NO_ACTIVE_EMPLOYMENT", "Nhân sự không có quan hệ lao động đang hiệu lực (đang làm việc, thử việc hoặc tạm hoãn)."),
            1 => Result<Employment>.Ok(list[0]),
            _ => Result<Employment>.Fail("EMPLOYMENT_REQUIRED", "Nhân sự có nhiều quan hệ lao động đang hiệu lực. Hãy chọn quan hệ lao động cần thao tác.")
        };
    }

    // =====================================================================
    // Phân công công tác
    // =====================================================================

    public async Task<Result<Guid>> CreateAssignmentAsync(Guid employeeId, CreateWorkAssignmentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var validation = await _assignmentValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, cancellationToken);
        if (employee == null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");

        if (request.ReportingManagerEmployeeId.HasValue && request.ReportingManagerEmployeeId.Value == employeeId)
            return Result<Guid>.Fail("INVALID_MANAGER", "Cán bộ quản lý trực tiếp không thể là chính bản thân nhân sự.");

        var resolved = await ResolveEffectiveEmploymentAsync(employeeId, request.EmploymentId, cancellationToken);
        if (!resolved.Success)
            return Result<Guid>.Fail(resolved.ErrorCode!, resolved.Message!);
        var employment = resolved.Data!;

        var positionTitle = request.PositionTitle?.Trim() ?? string.Empty;
        var jobGrade = request.JobGrade?.Trim();
        if (string.IsNullOrWhiteSpace(positionTitle) && request.PositionId.HasValue)
            positionTitle = (await _context.MasterDataItems.FirstOrDefaultAsync(i => i.Id == request.PositionId.Value, cancellationToken))?.Name ?? string.Empty;
        if (string.IsNullOrWhiteSpace(jobGrade) && request.JobGradeId.HasValue)
            jobGrade = (await _context.MasterDataItems.FirstOrDefaultAsync(i => i.Id == request.JobGradeId.Value, cancellationToken))?.Name;

        // Phân công chính mới -> đóng phân công chính cũ còn mở và đồng bộ snapshot sang Hrm_Employees
        if (request.IsPrimary)
        {
            var openPrimary = await _context.WorkAssignments
                .Where(w => w.EmploymentId == employment.Id && w.IsPrimary && (w.EffectiveTo == null || w.EffectiveTo > request.EffectiveFrom))
                .ToListAsync(cancellationToken);

            foreach (var old in openPrimary)
            {
                old.CloseAssignment(request.EffectiveFrom);
            }

            employee.Update(
                employee.UserId,
                employee.LegalEntityId,
                request.BusinessUnitId,
                request.BranchId,
                request.DepartmentName,
                positionTitle,
                employee.EmployeeRoleType,
                employee.EmploymentType,
                request.ReportingManagerEmployeeId,
                employee.JoinedDate,
                employee.Status,
                employee.IsSalesman,
                employee.MaxActiveLeads,
                employee.IsAutoLeadAssigned,
                employee.Notes,
                request.PositionId,
                request.JobGradeId
            );
        }

        var assignment = new WorkAssignment(
            employment.Id,
            employeeId,
            request.BusinessUnitId,
            request.BranchId,
            request.DepartmentName,
            request.TeamName,
            positionTitle,
            jobGrade,
            request.ReportingManagerEmployeeId,
            request.IsPrimary,
            request.EffectiveFrom,
            null,
            request.ChangeReason,
            request.OrgUnitId,
            request.PositionId,
            request.JobGradeId
        );

        await _context.WorkAssignments.AddAsync(assignment, cancellationToken);
        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            employeeId,
            employment.Id,
            "ASSIGNMENT_TRANSFERRED",
            request.EffectiveFrom,
            null,
            null,
            null,
            request.ChangeReason ?? "Điều chuyển / bổ nhiệm phân công công tác",
            actorUserId), cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(assignment.Id, "Thiết lập phân công công tác thành công.");
    }

    // =====================================================================
    // Hợp đồng & phụ lục
    // =====================================================================

    public async Task<Result<Guid>> CreateContractAsync(Guid employeeId, CreateEmploymentContractRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var validation = await _contractValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var resolved = await ResolveEffectiveEmploymentAsync(employeeId, request.EmploymentId, cancellationToken);
        if (!resolved.Success)
            return Result<Guid>.Fail(resolved.ErrorCode!, resolved.Message!);

        var staged = await StageContractAsync(resolved.Data!, request, actorUserId, cancellationToken);
        if (!staged.Success)
            return staged;

        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(staged.Data, "Tạo hợp đồng lao động thành công.");
    }

    private async Task<Result<Guid>> StageContractAsync(Employment employment, CreateEmploymentContractRequest request, Guid? actorUserId, CancellationToken cancellationToken)
    {
        var contractNumber = (request.ContractNumber ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(contractNumber))
        {
            var numbers = new ContractNumberAllocator(_context);
            var contractType = await numbers.FindTypeAsync(employment.LegalEntityId, request.ContractType, cancellationToken);
            contractNumber = await numbers.AllocateAsync(employment.LegalEntityId, contractType, request.EffectiveFrom.Date, cancellationToken);
        }
        else if (await _context.EmploymentContracts.AnyAsync(c => c.ContractNumber == contractNumber, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CONTRACT", $"Số hợp đồng '{contractNumber}' đã tồn tại trong hệ thống.");

        var contract = new EmploymentContract(
            employment.Id,
            employment.EmployeeId,
            contractNumber,
            request.ContractType,
            request.SignDate,
            request.EffectiveFrom,
            request.EffectiveTo,
            request.SignerRepresentativeName,
            request.DocumentId,
            request.Status,
            request.Notes);
        await _context.EmploymentContracts.AddAsync(contract, cancellationToken);

        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            employment.EmployeeId,
            employment.Id,
            "CONTRACT_SIGNED",
            request.SignDate,
            contractNumber,
            null,
            null,
            $"Ký hợp đồng lao động số {contractNumber}",
            actorUserId), cancellationToken);

        return Result<Guid>.Ok(contract.Id);
    }

    public async Task<Result<Guid>> AddContractAmendmentAsync(Guid contractId, CreateContractAmendmentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var validation = await _amendmentValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var contract = await _context.EmploymentContracts
            .Include(c => c.Amendments)
            .FirstOrDefaultAsync(c => c.Id == contractId, cancellationToken);
        if (contract == null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hợp đồng lao động.");

        contract.AddAmendment(
            request.AmendmentNumber,
            request.SignDate,
            request.EffectiveFrom,
            request.ContentSummary,
            request.DocumentId
        );

        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            contract.EmployeeId,
            contract.EmploymentId,
            "CONTRACT_AMENDED",
            request.SignDate,
            request.AmendmentNumber,
            null,
            null,
            $"Ký phụ lục số {request.AmendmentNumber}",
            actorUserId), cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(contract.Id, "Thêm phụ lục hợp đồng thành công.");
    }

    // =====================================================================
    // Lương & phụ cấp
    // =====================================================================

    public async Task<Result<Guid>> CreateCompensationPackageAsync(Guid employeeId, CreateCompensationPackageRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var validation = await _compensationValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var resolved = await ResolveEffectiveEmploymentAsync(employeeId, request.EmploymentId, cancellationToken);
        if (!resolved.Success)
            return Result<Guid>.Fail(resolved.ErrorCode!, resolved.Message!);

        var staged = await StageCompensationAsync(resolved.Data!, request, actorUserId, cancellationToken);
        if (!staged.Success)
            return staged;
        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(staged.Data, "Thiết lập gói thu nhập thành công.");
    }

    /// <summary>
    /// Lập gói lương qua <see cref="CompensationBuilder"/> (E3): khoản theo danh mục, phụ cấp %, lương đóng BHXH (DEC-EMP-08).
    /// Gói cũ kết thúc vào ngày hôm trước. Lập trực tiếp (không qua quyết định) khi đã có HĐ đã ký thì cần văn bản nguồn,
    /// trừ khi pháp nhân tắt quy tắc phụ lục (DEC-EMP-04) — đổi lương thường đi qua "Ghi nhận thay đổi".
    /// </summary>
    private async Task<Result<Guid>> StageCompensationAsync(Employment employment, CreateCompensationPackageRequest request, Guid? actorUserId,
        CancellationToken cancellationToken, Guid? sourceContractId = null, bool enforceSourceDocument = true)
    {
        var from = request.EffectiveFrom.Date;
        var input = new CompensationInput
        {
            Currency = request.Currency,
            BaseSalary = request.Components.Where(c => c.ComponentType == "BaseSalary").Sum(c => c.Amount),
            Allowances = request.Components.Where(c => c.ComponentType != "BaseSalary")
                .Select(c => new AllowanceInput { PayComponentTypeId = c.PayComponentTypeId, Name = c.ComponentName, Amount = c.Amount, Percent = c.Percent })
                .ToList(),
            InsuranceSalary = request.InsuranceSalary,
            InsuranceSalaryReason = request.InsuranceSalaryReason
        };
        var built = await new CompensationBuilder(_context).BuildAsync(employment.LegalEntityId, input, null, cancellationToken);
        if (!built.Success)
            return Result<Guid>.Fail(built.ErrorCode!, built.Message!);

        var source = sourceContractId ?? request.SourceContractId;
        if (request.SourceAmendmentId.HasValue)
        {
            var amendment = await _context.ContractAmendments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == request.SourceAmendmentId.Value, cancellationToken);
            if (amendment == null || !await _context.EmploymentContracts.AnyAsync(c => c.Id == amendment.ContractId && c.EmploymentId == employment.Id, cancellationToken))
                return Result<Guid>.Fail("SOURCE_DOCUMENT_NOT_FOUND", "Phụ lục nguồn không thuộc quan hệ lao động này.");
            source = amendment.ContractId;
        }
        else if (enforceSourceDocument && !source.HasValue)
        {
            var requireDocument = await _context.HrmLegalEntitySettings.AsNoTracking()
                .Where(s => s.LegalEntityId == employment.LegalEntityId).Select(s => (bool?)s.RequireAmendmentOnCompensationChange)
                .FirstOrDefaultAsync(cancellationToken) ?? true;
            var hasSignedContract = await _context.EmploymentContracts.AnyAsync(c => c.EmploymentId == employment.Id
                && (c.Status == ContractStatuses.Signed || c.Status == ContractStatuses.Effective), cancellationToken);
            if (requireDocument && hasSignedContract)
                return Result<Guid>.Fail("SOURCE_DOCUMENT_REQUIRED",
                    "Đổi lương cần phụ lục hợp đồng. Hãy dùng \"Ghi nhận thay đổi\" → \"Điều chỉnh lương\", hệ thống sẽ tự lập phụ lục.");
        }

        var openPackages = await _context.CompensationPackages
            .Where(p => p.EmploymentId == employment.Id && CompensationPackageStatuses.InForce.Contains(p.Status) && (p.EffectiveTo == null || p.EffectiveTo >= from))
            .ToListAsync(cancellationToken);
        if (openPackages.Any(p => p.EffectiveFrom >= from))
            return Result<Guid>.Fail("SAME_DAY_COMPENSATION", "Đã có gói lương bắt đầu từ ngày này hoặc sau đó. Hãy chọn ngày hiệu lực khác.");
        foreach (var oldPkg in openPackages)
            oldPkg.Deactivate(from.AddDays(-1)); // gói cũ kết thúc vào ngày hôm trước (mục 6.3)

        var package = built.Data!.ToPackage(employment.Id, employment.EmployeeId, request.PackageName, from, actorUserId, request.ChangeReason);
        if (source.HasValue || request.SourceAmendmentId.HasValue) package.LinkSource(source, request.SourceAmendmentId);

        await _context.CompensationPackages.AddAsync(package, cancellationToken);
        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            employment.EmployeeId,
            employment.Id,
            "COMPENSATION_CHANGED",
            from,
            null,
            null,
            null,
            request.ChangeReason ?? "Điều chỉnh gói lương và phụ cấp",
            actorUserId), cancellationToken);

        return Result<Guid>.Ok(package.Id);
    }

    // =====================================================================
    // Nghỉ việc
    // =====================================================================

    /// <summary>
    /// Chấm dứt đúng một quan hệ lao động (sửa E6): đóng phân công, chấm dứt / hủy hợp đồng, kết thúc / hủy gói lương.
    /// Hồ sơ chỉ chuyển "Đã nghỉ" và tài khoản chỉ bị khóa khi không còn quan hệ lao động nào đang hiệu lực.
    /// </summary>
    public async Task<Result> TerminateEmploymentAsync(Guid employeeId, TerminateEmploymentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default)
    {
        var validation = await _terminateValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return Result.Fail("VALIDATION_ERROR", string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));

        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, cancellationToken);
        if (employee == null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");

        var resolved = await ResolveEffectiveEmploymentAsync(employeeId, request.EmploymentId, cancellationToken);
        if (!resolved.Success)
            return Result.Fail(resolved.ErrorCode!, resolved.Message!);
        var employment = resolved.Data!;
        var endDate = request.EndDate.Date;
        if (endDate < employment.StartDate)
            return Result.Fail("END_BEFORE_START", $"Ngày nghỉ việc không thể trước ngày vào làm ({employment.StartDate:dd/MM/yyyy}).");

        // Quyết định có hiệu lực sau ngày làm việc cuối (VD: công nhận hết thử việc, ký tiếp HĐ) không còn ý nghĩa:
        // hủy chúng trước (trả lại HĐ / lương / phân công mà chúng tạo), rồi mới chấm dứt — để dòng thời gian khớp hồ sơ.
        var voided = 0;
        if (_hrActions != null)
        {
            voided = await _hrActions.VoidActionsAfterAsync(employment.Id, endDate,
                $"Tự hủy do nghỉ việc từ {endDate.AddDays(1):dd/MM/yyyy}", cancellationToken);
            if (voided > 0) await _context.SaveChangesAsync(cancellationToken);
        }

        var openAssignments = await _context.WorkAssignments
            .Where(w => w.EmploymentId == employment.Id && (w.EffectiveTo == null || w.EffectiveTo > endDate))
            .ToListAsync(cancellationToken);

        var futureAssignment = openAssignments.Where(a => a.EffectiveFrom > endDate).OrderBy(a => a.EffectiveFrom).FirstOrDefault();
        if (futureAssignment != null)
            return Result.Fail(
                "FUTURE_ASSIGNMENT_EXISTS",
                $"Nhân sự có phân công công tác bắt đầu ngày {futureAssignment.EffectiveFrom:dd/MM/yyyy}, sau ngày nghỉ việc {endDate:dd/MM/yyyy}. Hãy kiểm tra lại ngày nghỉ việc.");

        // Ngày làm việc cuối chưa qua → vẫn đang làm việc đến hết ngày đó; job nền chuyển trạng thái khi qua ngày.
        employment.Terminate(endDate, request.Reason, Today);
        if (request.TerminationReasonId.HasValue || request.OffboardingCaseId.HasValue)
            employment.SetTerminationDetails(request.TerminationReasonId, request.RehireEligible, request.OffboardingCaseId);
        var endsNow = endDate < Today;

        foreach (var assignment in openAssignments)
        {
            // Giữ cờ phân công chính để tra cứu theo ngày vẫn thấy vị trí đến hết ngày làm việc cuối
            assignment.EndAt(endDate);
        }

        var openContracts = await _context.EmploymentContracts
            .Where(c => c.EmploymentId == employment.Id
                && ContractStatuses.Open.Contains(c.Status)
                && (c.EffectiveTo == null || c.EffectiveTo > endDate))
            .ToListAsync(cancellationToken);

        foreach (var contract in openContracts)
        {
            if (contract.Status == ContractStatuses.Draft || contract.EffectiveFrom > endDate)
                contract.Cancel();
            else
                contract.Terminate(endDate);
        }

        var openPackages = await _context.CompensationPackages
            .Where(p => p.EmploymentId == employment.Id
                && (CompensationPackageStatuses.InForce.Contains(p.Status) || p.Status == CompensationPackageStatuses.Draft)
                && (p.EffectiveTo == null || p.EffectiveTo > endDate))
            .ToListAsync(cancellationToken);

        foreach (var package in openPackages)
        {
            if (package.EffectiveFrom > endDate)
                package.Cancel();
            else
                package.Deactivate(endDate);
        }

        var stillEmployed = await _context.Employments.AnyAsync(
            e => e.EmployeeId == employeeId && e.Id != employment.Id && EmploymentStatuses.Effective.Contains(e.Status),
            cancellationToken);

        if (!stillEmployed && endsNow)
            MarkEmployeeResigned(employee);

        // Khóa qua một cửa Identity: bỏ qua nếu tài khoản còn gắn hồ sơ khác đang làm việc (kiêm nhiệm)
        if (!stillEmployed && request.RevokeUserAccessImmediately && employee.UserId.HasValue)
            await _accountLocks.LockForHrmAsync(employee.UserId.Value, employee.Id, "Nghỉ việc — khóa ngay khi ghi nhận", cancellationToken);

        await _context.EmploymentEvents.AddAsync(new EmploymentEvent(
            employeeId,
            employment.Id,
            "EMPLOYMENT_TERMINATED",
            endDate,
            null,
            null,
            null,
            $"Chấm dứt quan hệ lao động: {request.Reason}",
            actorUserId), cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        var voidedNote = voided > 0 ? $" Đã tự hủy {voided} quyết định có hiệu lực sau ngày nghỉ việc." : string.Empty;
        return Result.Ok((stillEmployed
            ? "Đã chấm dứt quan hệ lao động được chọn. Nhân sự vẫn còn quan hệ lao động khác đang hiệu lực nên tài khoản không bị khóa."
            : endsNow
                ? "Ghi nhận thôi việc và kết thúc công tác thành công."
                : $"Đã ghi nhận nghỉ việc. Nhân sự vẫn làm việc đến hết ngày {endDate:dd/MM/yyyy}.") + voidedNote);
    }

    /// <summary>Nhân sự không còn quan hệ lao động nào: trạng thái "Đã nghỉ việc", bỏ quản lý trực tiếp, ngắt nhận lead.</summary>
    internal static void MarkEmployeeResigned(Employee employee) =>
        employee.Update(
            employee.UserId,
            employee.LegalEntityId,
            employee.BusinessUnitId,
            employee.BranchId,
            employee.Department,
            employee.JobTitle,
            employee.EmployeeRoleType,
            employee.EmploymentType,
            null, // bỏ quản lý trực tiếp
            employee.JoinedDate,
            "Resigned",
            false, // ngắt salesman
            0,
            false, // ngắt auto lead
            employee.Notes);
}
