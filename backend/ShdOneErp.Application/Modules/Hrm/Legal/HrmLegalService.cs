using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Hrm.Legal;

/// <summary>
/// HRM-EMP-001 E3 — tab Pháp lý: hợp đồng đang hiệu lực + phụ lục, HĐ trước đây, lương & phụ cấp, MST / BHXH / ngân hàng;
/// phụ lục không đi kèm thay đổi công tác (mục 6.1 cách 3); vòng đời HĐ giản lược (mục 6.4); "Việc cần làm" (mục 9.3).
/// Thay đổi lương / chức vụ / ký tiếp HĐ vẫn đi qua "Ghi nhận thay đổi" (E2) để có quá trình công tác, duyệt, hủy, đính chính.
/// </summary>
public class HrmLegalService : IHrmLegalService
{
    public const string ContractViewPermission = "hrm.contract.view";
    public const string ContractManagePermission = "hrm.contract.manage";
    public const string CompensationViewPermission = "hrm.compensation.view";
    public const string PiiViewPermission = "hrm.employee.pii.view";
    public const string PiiEditPermission = "hrm.employee.pii.edit";
    public const string ActionCreatePermission = "hrm.action.create";
    public const string EmployeeViewPermission = "hrm.employee.view";

    private const long MaxFileBytes = 10 * 1024 * 1024;
    private static readonly string[] AllowedExtensions = { ".pdf", ".jpg", ".jpeg", ".png" };
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IHrmLegalReadService _read;
    private readonly IDocumentStorageService _storage;
    private readonly IHrActionService _actions;

    public HrmLegalService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IHrmLegalReadService read, IDocumentStorageService storage, IHrActionService actions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _storage = storage;
        _actions = actions;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    // =====================================================================================
    // Tab Pháp lý
    // =====================================================================================

    public async Task<Result<EmployeeLegalDto>> GetLegalAsync(Guid employeeId, CancellationToken ct = default)
    {
        var raw = await _read.GetLegalAsync(employeeId, ct);
        if (raw.Header == null) return Result<EmployeeLegalDto>.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");
        var h = raw.Header;
        var le = h.LegalEntityId;
        var today = Today;

        var dto = new EmployeeLegalDto
        {
            EmployeeId = h.EmployeeId, EmployeeCode = h.EmployeeCode, FullName = h.FullName, LegalEntityId = le, LegalEntityName = h.LegalEntityName,
            CurrentEmploymentId = h.CurrentEmploymentId, EmploymentStatus = h.EmploymentStatus,
            ContractExpiryWarningDays = h.ContractExpiryWarningDays, ProbationEndWarningDays = h.ProbationEndWarningDays,
            RequireAmendmentOnCompensationChange = h.RequireAmendmentOnCompensationChange,
            CanManageContract = await CanAtAsync(ContractManagePermission, le, ct),
            CanViewCompensation = await CanAtAsync(CompensationViewPermission, le, ct),
            CanCreateAction = await CanAtAsync(ActionCreatePermission, le, ct),
            CanViewIdentifiers = await CanAtAsync(PiiViewPermission, le, ct),
            CanEditIdentifiers = await CanAtAsync(PiiEditPermission, le, ct),
            RowVersionBase64 = h.RowVersion != null ? Convert.ToBase64String(h.RowVersion) : null
        };
        if (dto.CanViewIdentifiers)
            dto.Identifiers = new LegalIdentifiersDto
            {
                TaxCode = h.TaxCode, SocialInsuranceNumber = h.SocialInsuranceNumber, BankName = h.BankName,
                BankAccountNumber = h.BankAccountNumber, BankAccountHolder = h.BankAccountHolder
            };

        // ---------------------------------------------------------------- Hợp đồng + phụ lục
        var types = await _context.ContractTypes.AsNoTracking().Where(t => t.LegalEntityId == null || t.LegalEntityId == le).ToListAsync(ct);
        ContractType? TypeOf(string code) => types.Where(t => t.Code == ContractTypeRules.NormalizeCode(code))
            .OrderBy(t => t.LegalEntityId == null ? 1 : 0).FirstOrDefault();

        // Lương theo từng văn bản (chiều ngược của "lương theo HĐ / phụ lục nào")
        var payRows = dto.CanViewCompensation
            ? raw.Packages.Where(p => CompensationPackageStatuses.InForce.Contains(p.Status) && p.SourceContractId.HasValue).ToList()
            : new List<LegalPackageRow>();
        LegalPayBriefDto Brief(LegalPackageRow p) => new()
        {
            PackageId = p.Id, EffectiveFrom = p.EffectiveFrom, EffectiveTo = p.EffectiveTo, InsuranceSalary = p.InsuranceSalary,
            BaseSalary = BaseSalaryOf(raw.Components, p.Id), MonthlyAllowance = MonthlyAllowanceOf(raw.Components, p.Id),
            AmendmentNumber = p.SourceAmendmentNumber
        };

        var contracts = new List<LegalContractDto>();
        foreach (var c in raw.Contracts.OrderBy(c => c.EffectiveFrom))
        {
            var type = TypeOf(c.ContractType);
            var prior = contracts.Count(p => p.EmploymentId == c.EmploymentId && p.Status != ContractStatuses.Cancelled && !p.IsProbation
                                             && TypeOf(p.ContractType)?.HasFixedTerm == true);
            var display = ContractLifecycle.DisplayStatus(c.Status, c.EffectiveFrom, c.EffectiveTo, today);
            var days = ContractLifecycle.DaysRemaining(c.EffectiveTo, today);
            contracts.Add(new LegalContractDto
            {
                Id = c.Id, EmploymentId = c.EmploymentId, ContractNumber = c.ContractNumber, ContractType = c.ContractType,
                ContractTypeName = type?.Name ?? c.ContractType, IsProbation = type?.IsProbation ?? ContractTypeRules.NormalizeCode(c.ContractType) == "PROBATION",
                SignDate = c.SignDate, EffectiveFrom = c.EffectiveFrom, EffectiveTo = c.EffectiveTo,
                TermMonths = c.EffectiveTo.HasValue ? ContractLifecycle.TermMonths(c.EffectiveFrom, c.EffectiveTo.Value) : null,
                SignerRepresentativeName = c.SignerRepresentativeName, DocumentId = c.DocumentId, DocumentFileName = c.DocumentFileName,
                Status = c.Status, DisplayStatus = display, DaysRemaining = days,
                IsExpiringSoon = display == ContractLifecycle.InEffect && days.HasValue && days.Value <= h.ContractExpiryWarningDays,
                Notes = c.Notes, HrActionId = c.HrActionId, SourceLabel = SourceLabel(c.HrActionTitle, c.DecisionNumber),
                Warnings = c.Status is ContractStatuses.Cancelled ? new List<string>()
                    : ContractTypeRules.Warnings(type, c.EffectiveFrom, c.EffectiveTo, prior).ToList(),
                Amendments = raw.Amendments.Where(a => a.ContractId == c.Id && a.Status != ContractStatuses.Cancelled)
                    .OrderByDescending(a => a.EffectiveFrom).ThenByDescending(a => a.CreatedAtUtc)
                    .Select(a => new LegalAmendmentDto
                    {
                        Id = a.Id, ContractId = a.ContractId, AmendmentNumber = a.AmendmentNumber, SignDate = a.SignDate, EffectiveFrom = a.EffectiveFrom,
                        ContentSummary = a.ContentSummary, DocumentId = a.DocumentId, DocumentFileName = a.DocumentFileName, Status = a.Status,
                        AmendmentTypeName = a.AmendmentTypeName, HrActionId = a.HrActionId, SourceLabel = SourceLabel(a.HrActionTitle, a.DecisionNumber),
                        Pay = payRows.Where(p => p.SourceAmendmentId == a.Id).OrderByDescending(p => p.EffectiveFrom).Select(Brief).FirstOrDefault()
                    }).ToList(),
                Pay = payRows.Where(p => p.SourceContractId == c.Id).OrderByDescending(p => p.EffectiveFrom).Select(Brief).ToList(),
                RowVersionBase64 = c.RowVersion != null ? Convert.ToBase64String(c.RowVersion) : null
            });
        }

        var employmentId = h.CurrentEmploymentId;
        var mine = contracts.Where(c => c.EmploymentId == employmentId).ToList();
        dto.CurrentContract = mine.Where(c => c.DisplayStatus == ContractLifecycle.InEffect).OrderByDescending(c => c.EffectiveFrom).FirstOrDefault();
        dto.UpcomingContracts = mine.Where(c => c.DisplayStatus == ContractLifecycle.Upcoming).OrderBy(c => c.EffectiveFrom).ToList();
        dto.UnsignedContracts = mine.Where(c => c.DisplayStatus == ContractLifecycle.Unsigned).OrderBy(c => c.EffectiveFrom).ToList();
        dto.PreviousContracts = contracts.Where(c => c != dto.CurrentContract && !dto.UpcomingContracts.Contains(c) && !dto.UnsignedContracts.Contains(c)
                                                     && c.DisplayStatus != ContractLifecycle.Cancelled)
            .OrderByDescending(c => c.EffectiveFrom).ToList();
        if (dto.CurrentContract != null) dto.NextAmendmentNumber = NextAmendmentNumber(raw.Amendments.Where(a => a.ContractId == dto.CurrentContract.Id));

        // ---------------------------------------------------------------- Lương & phụ cấp
        if (dto.CanViewCompensation)
        {
            var packages = raw.Packages.Select(p =>
            {
                var comps = raw.Components.Where(c => c.PackageId == p.Id).ToList();
                return new LegalPackageDto
                {
                    Id = p.Id, PackageName = p.PackageName, Currency = p.Currency, EffectiveFrom = p.EffectiveFrom, EffectiveTo = p.EffectiveTo,
                    Status = p.Status, ChangeReason = p.ChangeReason,
                    BaseSalary = BaseSalaryOf(raw.Components, p.Id),
                    MonthlyAllowance = MonthlyAllowanceOf(raw.Components, p.Id),
                    InsuranceSalary = p.InsuranceSalary, InsuranceSalaryOverridden = p.InsuranceSalaryOverridden, InsuranceSalaryReason = p.InsuranceSalaryReason,
                    SourceLabel = p.SourceAmendmentNumber != null
                        ? $"Phụ lục {p.SourceAmendmentNumber}{(p.SourceContractNumber != null ? $" · HĐ {p.SourceContractNumber}" : string.Empty)}"
                        : p.SourceContractNumber != null ? $"HĐ {p.SourceContractNumber}" : null,
                    EmploymentId = p.EmploymentId, SourceContractId = p.SourceContractId, SourceAmendmentId = p.SourceAmendmentId,
                    CanLinkSource = dto.CanManageContract && CompensationPackageStatuses.InForce.Contains(p.Status)
                                    && (!p.HrActionId.HasValue || !p.SourceContractId.HasValue),
                    HrActionTitle = p.HrActionTitle, Components = comps
                };
            }).ToList();
            var current = raw.Packages
                .Where(p => p.EmploymentId == employmentId && CompensationPackageStatuses.InForce.Contains(p.Status) && p.EffectiveFrom <= today && (p.EffectiveTo == null || p.EffectiveTo >= today))
                .OrderByDescending(p => p.EffectiveFrom).FirstOrDefault();
            dto.CurrentPackage = current != null ? packages.First(p => p.Id == current.Id) : null;
            dto.PackageHistory = packages.Where(p => p.Id != dto.CurrentPackage?.Id).OrderByDescending(p => p.EffectiveFrom).ToList();
        }

        // ---------------------------------------------------------------- Nhãn nhắc việc (mục 9.1)
        if (h.EmploymentStatus != EmploymentStatuses.Terminated && employmentId.HasValue)
        {
            var cur = dto.CurrentContract;
            var hasNext = dto.UpcomingContracts.Count > 0 || dto.UnsignedContracts.Count > 0;
            if (cur?.DaysRemaining is { } d && !hasNext)
            {
                if (cur.IsProbation && h.EmploymentStatus == EmploymentStatuses.Probation)
                {
                    if (d <= h.ProbationEndWarningDays)
                        dto.Alerts.Add(new LegalAlertDto { Kind = "ProbationEnding", Severity = d <= 0 ? "danger" : "warning", Text = $"Hết thử việc {DaysText(d)}" });
                }
                else if (d <= h.ContractExpiryWarningDays)
                    dto.Alerts.Add(new LegalAlertDto { Kind = "ContractExpiring", Severity = d <= 7 ? "danger" : "warning", Text = $"HĐ còn {d} ngày" });
            }
            if (cur == null && !hasNext)
            {
                var lastEnded = mine.Where(c => c.DisplayStatus == ContractLifecycle.Ended).OrderByDescending(c => c.EffectiveTo).FirstOrDefault();
                dto.Alerts.Add(lastEnded != null
                    ? new LegalAlertDto { Kind = "ContractExpired", Severity = "danger", Text = $"HĐ đã hết hạn {lastEnded.EffectiveTo:dd/MM/yyyy}" }
                    : new LegalAlertDto { Kind = "NoContract", Severity = "danger", Text = "Chưa có hợp đồng" });
            }
            if (dto.UnsignedContracts.Count > 0)
                dto.Alerts.Add(new LegalAlertDto { Kind = "ContractUnsigned", Severity = "info", Text = "HĐ chưa ký" });
            if (dto.CurrentPackage is { SourceLabel: null } && dto.CurrentContract != null)
                dto.Alerts.Add(new LegalAlertDto { Kind = "PackageNoSource", Severity = "info", Text = "Lương hiện tại chưa gắn HĐ" });
        }
        return Result<EmployeeLegalDto>.Ok(dto);
    }

    private static string DaysText(int days) => days switch
    {
        < 0 => $"đã quá {-days} ngày",
        0 => "hôm nay",
        _ => $"còn {days} ngày"
    };

    private static decimal BaseSalaryOf(IEnumerable<LegalComponentDto> components, Guid packageId)
        => components.Where(c => c.PackageId == packageId && c.ComponentType == "BaseSalary").Sum(c => c.Amount);

    private static decimal MonthlyAllowanceOf(IEnumerable<LegalComponentDto> components, Guid packageId)
        => components.Where(c => c.PackageId == packageId && c.ComponentType != "BaseSalary" && c.Frequency == PayFrequencies.Monthly).Sum(c => c.Amount);

    private static string? SourceLabel(string? title, string? decisionNumber)
        => title == null ? null : decisionNumber != null ? $"{title} · QĐ {decisionNumber}" : title;

    private static string NextAmendmentNumber(IEnumerable<LegalAmendmentRow> amendments)
    {
        var list = amendments.ToList();
        var n = list.Count(a => a.Status != ContractStatuses.Cancelled) + 1;
        while (list.Any(a => a.AmendmentNumber == $"PL{n:00}")) n++;
        return $"PL{n:00}";
    }

    // =====================================================================================
    // Phụ lục không đi kèm thay đổi công tác (mục 6.1 cách 3)
    // =====================================================================================

    public async Task<Result<Guid>> AddAmendmentAsync(Guid contractId, AddContractAmendmentRequest r, CancellationToken ct = default)
    {
        var contract = await _context.EmploymentContracts.Include(c => c.Amendments).FirstOrDefaultAsync(c => c.Id == contractId, ct);
        if (contract == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hợp đồng.");
        var employment = await _context.Employments.AsNoTracking().FirstAsync(e => e.Id == contract.EmploymentId, ct);
        if (!await CanAtAsync(ContractManagePermission, employment.LegalEntityId, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền lập phụ lục hợp đồng ở pháp nhân này.");

        var type = await _context.ContractAmendmentTypes.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == r.AmendmentTypeId && (t.LegalEntityId == null || t.LegalEntityId == employment.LegalEntityId), ct);
        if (type == null || !type.IsActive) return Result<Guid>.Fail("AMENDMENT_TYPE_REQUIRED", "Hãy chọn loại phụ lục.");
        if (type.RequiresDecision || type.RequiresCompensationPackage)
            return Result<Guid>.Fail("USE_RECORD_CHANGE",
                $"Phụ lục \"{type.Name}\" đi kèm thay đổi công tác / lương — hãy dùng \"Ghi nhận thay đổi\", hệ thống sẽ tự lập phụ lục.");

        var display = ContractLifecycle.DisplayStatus(contract.Status, contract.EffectiveFrom, contract.EffectiveTo, Today);
        if (display == ContractLifecycle.Unsigned) return Result<Guid>.Fail("CONTRACT_NOT_SIGNED", "Hợp đồng chưa ký — hãy đánh dấu đã ký trước khi lập phụ lục.");
        if (display is ContractLifecycle.Ended or ContractLifecycle.Cancelled)
            return Result<Guid>.Fail("CONTRACT_ENDED", "Hợp đồng đã hết hiệu lực — không lập phụ lục được.");
        if (string.IsNullOrWhiteSpace(r.ContentSummary)) return Result<Guid>.Fail("CONTENT_REQUIRED", "Hãy ghi nội dung thay đổi của phụ lục.");
        if (r.SignDate == default || r.EffectiveFrom == default) return Result<Guid>.Fail("DATES_REQUIRED", "Hãy chọn ngày ký và ngày hiệu lực.");

        var number = string.IsNullOrWhiteSpace(r.AmendmentNumber)
            ? NextAmendmentNumber(contract.Amendments.Select(a => new LegalAmendmentRow { AmendmentNumber = a.AmendmentNumber, Status = a.Status }))
            : r.AmendmentNumber.Trim().ToUpperInvariant();
        if (contract.Amendments.Any(a => a.AmendmentNumber == number && a.Status != ContractStatuses.Cancelled))
            return Result<Guid>.Fail("DUPLICATE_AMENDMENT_NUMBER", $"Hợp đồng đã có phụ lục số {number}.");

        ContractAmendment amendment;
        try
        {
            var summary = r.ContentSummary.Trim();
            amendment = contract.AddAmendment(number, r.SignDate, r.EffectiveFrom, summary.Length > 1000 ? summary[..1000] : summary, null, type.Id);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        _context.EmploymentEvents.Add(new EmploymentEvent(contract.EmployeeId, contract.EmploymentId, "CONTRACT_AMENDED", r.EffectiveFrom.Date, number,
            null, null, $"Ký phụ lục {number} ({type.Name}) cho HĐ {contract.ContractNumber}", UserId));
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(amendment.Id, $"Đã thêm phụ lục {number}.");
    }

    // =====================================================================================
    // Gắn căn cứ cho gói lương (mục 6.3)
    // =====================================================================================

    public async Task<Result> LinkPackageSourceAsync(Guid packageId, LinkPackageSourceRequest r, CancellationToken ct = default)
    {
        var package = await _context.CompensationPackages.FirstOrDefaultAsync(p => p.Id == packageId, ct);
        if (package == null) return Result.Fail("NOT_FOUND", "Không tìm thấy gói lương.");
        var employment = await _context.Employments.AsNoTracking().FirstAsync(e => e.Id == package.EmploymentId, ct);
        if (!await CanAtAsync(ContractManagePermission, employment.LegalEntityId, ct) || !await CanAtAsync(CompensationViewPermission, employment.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền gắn căn cứ cho lương ở pháp nhân này.");
        if (!CompensationPackageStatuses.InForce.Contains(package.Status))
            return Result.Fail("PACKAGE_NOT_IN_FORCE", "Gói lương đã hủy hoặc còn nháp.");
        if (package.HrActionId.HasValue && package.SourceContractId.HasValue)
            return Result.Fail("SOURCE_SET_BY_ACTION",
                "Căn cứ của gói lương này do quyết định tự gắn. Muốn đổi, hãy đính chính quyết định trong Quá trình công tác.");

        var contract = await _context.EmploymentContracts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == r.ContractId, ct);
        if (contract == null || contract.EmploymentId != package.EmploymentId)
            return Result.Fail("SOURCE_DOCUMENT_NOT_FOUND", "Hợp đồng không thuộc quan hệ lao động của gói lương này.");
        if (contract.Status == ContractStatuses.Cancelled) return Result.Fail("CONTRACT_CANCELLED", "Hợp đồng đã hủy.");

        ContractAmendment? amendment = null;
        if (r.AmendmentId.HasValue)
        {
            amendment = await _context.ContractAmendments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == r.AmendmentId.Value, ct);
            if (amendment == null || amendment.ContractId != contract.Id)
                return Result.Fail("SOURCE_DOCUMENT_NOT_FOUND", "Phụ lục không thuộc hợp đồng đã chọn.");
            if (amendment.Status == ContractStatuses.Cancelled) return Result.Fail("AMENDMENT_CANCELLED", "Phụ lục đã hủy.");
        }

        // Văn bản phải có hiệu lực trong khoảng áp dụng của gói lương
        var docFrom = amendment?.EffectiveFrom ?? contract.EffectiveFrom;
        var docTo = contract.EffectiveTo ?? DateTime.MaxValue.Date;
        var pkgTo = package.EffectiveTo ?? DateTime.MaxValue.Date;
        if (docFrom > pkgTo || docTo < package.EffectiveFrom)
        {
            var docName = amendment != null ? $"Phụ lục {amendment.AmendmentNumber}" : $"HĐ {contract.ContractNumber}";
            var until = package.EffectiveTo.HasValue ? package.EffectiveTo.Value.ToString("dd/MM/yyyy") : "nay";
            return Result.Fail("SOURCE_PERIOD_MISMATCH",
                $"{docName} không có hiệu lực trong thời gian áp dụng gói lương ({package.EffectiveFrom:dd/MM/yyyy} – {until}).");
        }
        if (package.SourceContractId == contract.Id && package.SourceAmendmentId == amendment?.Id)
            return Result.Ok("Gói lương đã gắn đúng văn bản này.");

        package.LinkSource(contract.Id, amendment?.Id);
        var label = amendment != null ? $"phụ lục {amendment.AmendmentNumber} của HĐ {contract.ContractNumber}" : $"HĐ {contract.ContractNumber}";
        _context.EmploymentEvents.Add(new EmploymentEvent(package.EmployeeId, package.EmploymentId, "COMPENSATION_SOURCE_LINKED", package.EffectiveFrom,
            amendment?.AmendmentNumber ?? contract.ContractNumber, null, null, $"Gắn căn cứ {label} cho lương từ {package.EffectiveFrom:dd/MM/yyyy}", UserId));
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã gắn lương với {label}.");
    }

    // =====================================================================================
    // Vòng đời HĐ: Chưa ký → Đã ký (mục 6.4)
    // =====================================================================================

    public async Task<Result> MarkContractSignedAsync(Guid contractId, MarkContractSignedRequest r, CancellationToken ct = default)
    {
        var (contract, error) = await LoadManagedContractAsync(contractId, r.RowVersionBase64, ct);
        if (error != null) return error;
        if (contract!.Status != ContractStatuses.Draft) return Result.Fail("ALREADY_SIGNED", "Hợp đồng đã ở trạng thái đã ký.");
        contract.MarkSigned(r.SignDate, null);
        _context.EmploymentEvents.Add(new EmploymentEvent(contract.EmployeeId, contract.EmploymentId, "CONTRACT_SIGNED", contract.SignDate,
            contract.ContractNumber, null, null, $"Ký hợp đồng {contract.ContractNumber}", UserId));
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã đánh dấu hợp đồng {contract.ContractNumber} là đã ký.");
    }

    public async Task<Result> UpdateDraftContractAsync(Guid contractId, UpdateDraftContractRequest r, CancellationToken ct = default)
    {
        var (contract, error) = await LoadManagedContractAsync(contractId, r.RowVersionBase64, ct);
        if (error != null) return error;
        if (contract!.Status != ContractStatuses.Draft)
            return Result.Fail("CONTRACT_SIGNED_READONLY", "Hợp đồng đã ký không sửa được. Hãy lập phụ lục.");
        if (contract.HrActionId.HasValue && r.EffectiveFrom.Date != contract.EffectiveFrom)
            return Result.Fail("EFFECTIVE_FROM_LOCKED", "Ngày hiệu lực theo quyết định ký HĐ — muốn đổi hãy đính chính quyết định trong Quá trình công tác.");
        var number = r.ContractNumber.Trim().ToUpperInvariant();
        if (number != contract.ContractNumber && await _context.EmploymentContracts.AnyAsync(c => c.ContractNumber == number && c.Id != contract.Id, ct))
            return Result.Fail("DUPLICATE_CONTRACT_NUMBER", $"Số hợp đồng '{number}' đã tồn tại.");
        try
        {
            contract.UpdateDraft(number, r.ContractType, r.SignDate, r.EffectiveFrom, r.EffectiveTo, r.SignerRepresentativeName, r.Notes);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã lưu hợp đồng.");
    }

    public async Task<Result> CancelDraftContractAsync(Guid contractId, CancelDraftContractRequest r, CancellationToken ct = default)
    {
        var (contract, error) = await LoadManagedContractAsync(contractId, r.RowVersionBase64, ct);
        if (error != null) return error;
        if (contract!.Status != ContractStatuses.Draft) return Result.Fail("CONTRACT_SIGNED_READONLY", "Chỉ hủy được hợp đồng chưa ký.");
        if (contract.HrActionId.HasValue)
            return Result.Fail("USE_ACTION_CANCEL", "Hợp đồng này do một quyết định tạo ra — hãy hủy quyết định đó trong Quá trình công tác.");
        contract.Cancel();
        _context.EmploymentEvents.Add(new EmploymentEvent(contract.EmployeeId, contract.EmploymentId, "CONTRACT_CANCELLED", Today,
            contract.ContractNumber, null, null, $"Hủy hợp đồng chưa ký {contract.ContractNumber}{(string.IsNullOrWhiteSpace(r.Reason) ? string.Empty : $": {r.Reason.Trim()}")}", UserId));
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã hủy hợp đồng chưa ký.");
    }

    private async Task<(EmploymentContract? Contract, Result? Error)> LoadManagedContractAsync(Guid contractId, string? rowVersionBase64, CancellationToken ct)
    {
        var contract = await _context.EmploymentContracts.FirstOrDefaultAsync(c => c.Id == contractId, ct);
        if (contract == null) return (null, Result.Fail("NOT_FOUND", "Không tìm thấy hợp đồng."));
        var le = await _context.Employments.AsNoTracking().Where(e => e.Id == contract.EmploymentId).Select(e => e.LegalEntityId).FirstAsync(ct);
        if (!await CanAtAsync(ContractManagePermission, le, ct))
            return (null, Result.Fail("FORBIDDEN", "Bạn không có quyền quản lý hợp đồng ở pháp nhân này."));
        var concurrency = CheckRowVersion(contract.RowVersion, rowVersionBase64);
        return concurrency != null ? (null, concurrency) : (contract, null);
    }

    // =====================================================================================
    // File đã ký
    // =====================================================================================

    public async Task<Result> AttachContractFileAsync(Guid contractId, IUploadedFile file, CancellationToken ct = default)
    {
        var (contract, error) = await LoadManagedContractAsync(contractId, null, ct);
        if (error != null) return error;
        var check = CheckFile(file);
        if (check != null) return check;
        var party = await _context.Employees.AsNoTracking().Where(e => e.Id == contract!.EmployeeId).Select(e => e.PartyId).FirstAsync(ct);
        var le = await _context.Employments.AsNoTracking().Where(e => e.Id == contract!.EmploymentId).Select(e => e.LegalEntityId).FirstAsync(ct);
        await using var stream = file.OpenReadStream();
        var stored = await _storage.StoreDocumentAsync(stream, file.FileName, file.ContentType, DataClassification.Confidential, le, UserId!.Value,
            party, "EmploymentContract", ct);
        var wasDraft = contract!.Status == ContractStatuses.Draft;
        if (wasDraft) contract.MarkSigned(null, stored.DocumentId); // tải file đã ký lên = đã ký (mục 6.4)
        else contract.AttachDocument(stored.DocumentId);
        if (wasDraft)
            _context.EmploymentEvents.Add(new EmploymentEvent(contract.EmployeeId, contract.EmploymentId, "CONTRACT_SIGNED", contract.SignDate,
                contract.ContractNumber, null, null, $"Ký hợp đồng {contract.ContractNumber} (đã tải file ký)", UserId));
        await _context.SaveChangesAsync(ct);
        return Result.Ok(wasDraft ? "Đã tải file và chuyển hợp đồng sang Đã ký." : "Đã tải file hợp đồng đã ký.");
    }

    public async Task<Result> AttachAmendmentFileAsync(Guid amendmentId, IUploadedFile file, CancellationToken ct = default)
    {
        var amendment = await _context.ContractAmendments.FirstOrDefaultAsync(a => a.Id == amendmentId, ct);
        if (amendment == null) return Result.Fail("NOT_FOUND", "Không tìm thấy phụ lục.");
        var (contract, error) = await LoadManagedContractAsync(amendment.ContractId, null, ct);
        if (error != null) return error;
        var check = CheckFile(file);
        if (check != null) return check;
        var party = await _context.Employees.AsNoTracking().Where(e => e.Id == contract!.EmployeeId).Select(e => e.PartyId).FirstAsync(ct);
        var le = await _context.Employments.AsNoTracking().Where(e => e.Id == contract!.EmploymentId).Select(e => e.LegalEntityId).FirstAsync(ct);
        await using var stream = file.OpenReadStream();
        var stored = await _storage.StoreDocumentAsync(stream, file.FileName, file.ContentType, DataClassification.Confidential, le, UserId!.Value,
            party, "ContractAmendment", ct);
        amendment.AttachDocument(stored.DocumentId);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã tải file phụ lục đã ký.");
    }

    public async Task<Result<DownloadedFile>> GetContractFileAsync(Guid contractId, CancellationToken ct = default)
    {
        var contract = await _context.EmploymentContracts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == contractId, ct);
        return contract?.DocumentId == null
            ? Result<DownloadedFile>.Fail("NOT_FOUND", "Hợp đồng chưa có file đã ký.")
            : await DownloadAsync(contract.DocumentId.Value, ct);
    }

    public async Task<Result<DownloadedFile>> GetAmendmentFileAsync(Guid amendmentId, CancellationToken ct = default)
    {
        var amendment = await _context.ContractAmendments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == amendmentId, ct);
        return amendment?.DocumentId == null
            ? Result<DownloadedFile>.Fail("NOT_FOUND", "Phụ lục chưa có file đã ký.")
            : await DownloadAsync(amendment.DocumentId.Value, ct);
    }

    private async Task<Result<DownloadedFile>> DownloadAsync(Guid documentId, CancellationToken ct)
    {
        if (!UserId.HasValue) return Result<DownloadedFile>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var doc = await _context.Documents.AsNoTracking().FirstOrDefaultAsync(d => d.Id == documentId, ct);
        if (doc == null) return Result<DownloadedFile>.Fail("NOT_FOUND", "Không tìm thấy file.");
        var stream = await _storage.GetDocumentStreamAsync(documentId, UserId.Value, ContractViewPermission, ct);
        return stream == null
            ? Result<DownloadedFile>.Fail("NOT_FOUND", "Không tìm thấy file hoặc bạn không có quyền xem.")
            : Result<DownloadedFile>.Ok(new DownloadedFile { Content = stream, FileName = doc.OriginalFileName, ContentType = doc.ContentType });
    }

    private static Result? CheckFile(IUploadedFile file)
    {
        if (file.Length <= 0) return Result.Fail("INVALID_FILE", "Không có tệp nào được tải lên.");
        if (file.Length > MaxFileBytes) return Result.Fail("FILE_TOO_LARGE", "Tệp tối đa 10 MB.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        return AllowedExtensions.Contains(ext) ? null : Result.Fail("INVALID_FILE_TYPE", "Chỉ nhận file PDF, JPG hoặc PNG.");
    }

    // =====================================================================================
    // MST, BHXH, ngân hàng
    // =====================================================================================

    public async Task<Result> UpdateIdentifiersAsync(Guid employeeId, UpdateLegalIdentifiersRequest r, CancellationToken ct = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return Result.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");
        if (!await CanAtAsync(PiiEditPermission, employee.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền sửa thông tin thuế / bảo hiểm / ngân hàng.");
        var concurrency = CheckRowVersion(employee.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;
        try
        {
            employee.SetLegalIdentifiers(r.TaxCode, r.SocialInsuranceNumber, r.BankName, r.BankAccountNumber, r.BankAccountHolder);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã lưu thông tin thuế, bảo hiểm, ngân hàng.");
    }

    // =====================================================================================
    // Việc cần làm hôm nay (mục 9.3)
    // =====================================================================================

    public async Task<HrmTodoDto> GetTodoAsync(Guid? legalEntityId, CancellationToken ct = default)
    {
        var rows = await _read.GetTodoAsync(legalEntityId, Today, ct);
        var visible = new Dictionary<Guid, bool>();
        var dto = new HrmTodoDto();
        foreach (var row in rows)
        {
            if (!visible.TryGetValue(row.LegalEntityId, out var can))
                visible[row.LegalEntityId] = can = await CanAtAsync(EmployeeViewPermission, row.LegalEntityId, ct);
            if (!can) continue;
            switch (row.Kind)
            {
                case "ContractExpiring": dto.ContractExpiring.Add(row); break;
                case "ProbationEnding": dto.ProbationEnding.Add(row); break;
                case "ContractUnsigned": dto.ContractUnsigned.Add(row); break;
                case "NoContract": dto.NoContract.Add(row); break;
            }
        }
        dto.PendingMyApproval = (await _actions.GetPendingAsync(legalEntityId, ct)).Where(p => p.CanApprove).ToList();
        return dto;
    }

    // =====================================================================================

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasPermissionAsync(UserId.Value, permission, legalEntityId, cancellationToken: ct);

    private static Result? CheckRowVersion(byte[] current, string? rowVersionBase64)
    {
        if (string.IsNullOrWhiteSpace(rowVersionBase64)) return null;
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(rowVersionBase64))
                ? null
                : Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu vừa được người khác cập nhật. Vui lòng tải lại.");
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại.");
        }
    }
}
