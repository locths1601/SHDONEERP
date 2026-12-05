using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Interfaces;

namespace ShdOneErp.Application.Modules.Hrm.Services;

/// <summary>
/// Cổng ứng dụng cho <c>api/v1/hrm/employees</c> (P0 bảo mật 30/11/2026): kiểm quyền THEO PHÁP NHÂN của hồ sơ,
/// che CCCD / MST / BHXH, rồi mới gọi read-side (SP) / write-side. Controller chỉ còn nhận request và trả kết quả.
/// Cổng policy ở controller chỉ xác nhận "có quyền ở bất kỳ scope nào"; thu hẹp theo pháp nhân nằm ở đây (deny by default).
/// </summary>
public interface IEmployeeAccessService
{
    Task<Result<PagedResult<EmployeeItemDto>>> GetPagedAsync(EmployeeFilterQuery query, CancellationToken ct = default);
    Task<Result<IReadOnlyList<EmployeeLookupDto>>> GetLookupAsync(bool? isSalesman, string? roleType, Guid? branchId, Guid? legalEntityId, bool onlyActive, CancellationToken ct = default);
    Task<Result<EmployeeItemDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<EmployeeDetail360Response>> GetDetail360Async(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<WorkAssignmentDto>>> GetAssignmentsAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<CompensationPackageDto>>> GetCompensationAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<EmployeeAsOfDateDto>>> GetAsOfDateAsync(DateTime asOfDate, Guid? legalEntityId, string? departmentName, CancellationToken ct = default);
    Task<Result<IReadOnlyList<EnterpriseContractDto>>> GetContractsAsync(Guid? legalEntityId, string? searchTerm, CancellationToken ct = default);
    Task<Result<IReadOnlyList<EnterpriseCompensationDto>>> GetCompensationSummaryAsync(Guid? legalEntityId, CancellationToken ct = default);
    Task<Result<IReadOnlyList<EnterpriseLifecycleEventDto>>> GetLifecycleEventsAsync(Guid? legalEntityId, string? eventCode, CancellationToken ct = default);

    Task<Result<Guid>> OnboardAsync(OnboardEmployeeRequest request, CancellationToken ct = default);
    Task<Result<Guid>> AddAddressAsync(Guid id, CreateEmployeeAddressRequest request, CancellationToken ct = default);
    Task<Result> DeleteAsync(Guid id, string? rowVersionBase64, CancellationToken ct = default);
}

public class EmployeeAccessService : IEmployeeAccessService
{
    public const string EmployeeView = "hrm.employee.view";
    public const string EmployeeCreate = "hrm.employee.create";
    public const string EmployeeEdit = "hrm.employee.edit";
    public const string EmployeeDelete = "hrm.employee.delete";
    public const string PiiView = "hrm.employee.pii.view";
    public const string PiiEdit = "hrm.employee.pii.edit";
    public const string EmploymentView = "hrm.employment.view";
    public const string ContractView = "hrm.contract.view";
    public const string ContractManage = "hrm.contract.manage";
    public const string CompensationView = "hrm.compensation.view";
    public const string CompensationManage = "hrm.compensation.manage";

    private const string ForbiddenCode = "FORBIDDEN";
    private const string ForbiddenLegalEntity = "Bạn không có quyền với hồ sơ nhân sự thuộc pháp nhân này.";

    private readonly IShdOneErpDbContext _context;
    private readonly IEmployeeReadService _read;
    private readonly IEmployeeWriteService _write;
    private readonly IPermissionResolver _permissions;
    private readonly ICurrentUser _currentUser;

    public EmployeeAccessService(IShdOneErpDbContext context, IEmployeeReadService read, IEmployeeWriteService write,
        IPermissionResolver permissions, ICurrentUser currentUser)
    {
        _context = context;
        _read = read;
        _write = write;
        _permissions = permissions;
        _currentUser = currentUser;
    }

    // =====================================================================
    // Đọc
    // =====================================================================

    public async Task<Result<PagedResult<EmployeeItemDto>>> GetPagedAsync(EmployeeFilterQuery query, CancellationToken ct = default)
    {
        if (query.LegalEntityId.HasValue && !await CanAtAsync(EmployeeView, query.LegalEntityId.Value, ct))
            return Result<PagedResult<EmployeeItemDto>>.Fail(ForbiddenCode, ForbiddenLegalEntity);

        // SP lọc theo membership của @CurrentUserId (fail closed) — migration 20261130_0080.
        var page = await _read.GetPagedAsync(query, ct);
        var piiByLegalEntity = new Dictionary<Guid, bool>();
        var items = new List<EmployeeItemDto>(page.Items.Count);
        foreach (var item in page.Items)
        {
            if (!piiByLegalEntity.TryGetValue(item.LegalEntityId, out var canViewPii))
                piiByLegalEntity[item.LegalEntityId] = canViewPii = await CanAtAsync(PiiView, item.LegalEntityId, ct);
            items.Add(canViewPii ? item : EmployeePiiMasking.Mask(item));
        }
        return Result<PagedResult<EmployeeItemDto>>.Ok(new PagedResult<EmployeeItemDto>(items, page.Page, page.PageSize, page.TotalItems));
    }

    public async Task<Result<IReadOnlyList<EmployeeLookupDto>>> GetLookupAsync(bool? isSalesman, string? roleType, Guid? branchId, Guid? legalEntityId,
        bool onlyActive, CancellationToken ct = default)
    {
        if (legalEntityId.HasValue && !await CanAtAsync(EmployeeView, legalEntityId.Value, ct))
            return Result<IReadOnlyList<EmployeeLookupDto>>.Fail(ForbiddenCode, ForbiddenLegalEntity);
        // SP lọc theo membership của @CurrentUserId và chỉ trả email / SĐT công việc.
        return Result<IReadOnlyList<EmployeeLookupDto>>.Ok(await _read.GetLookupAsync(isSalesman, roleType, branchId, legalEntityId, onlyActive, ct));
    }

    public async Task<Result<EmployeeItemDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var employee = await _read.GetByIdAsync(id, ct);
        if (employee is null) return Result<EmployeeItemDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ cán bộ nhân viên.");
        if (!await CanAtAsync(EmployeeView, employee.LegalEntityId, ct))
            return Result<EmployeeItemDto>.Fail(ForbiddenCode, ForbiddenLegalEntity);
        return Result<EmployeeItemDto>.Ok(await CanAtAsync(PiiView, employee.LegalEntityId, ct) ? employee : EmployeePiiMasking.Mask(employee));
    }

    public async Task<Result<EmployeeDetail360Response>> GetDetail360Async(Guid id, CancellationToken ct = default)
    {
        var le = await LegalEntityOfAsync(id, ct);
        if (le is null) return Result<EmployeeDetail360Response>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự 360°.");
        if (!await CanAtAsync(EmployeeView, le.Value, ct))
            return Result<EmployeeDetail360Response>.Fail(ForbiddenCode, ForbiddenLegalEntity);

        var canViewPii = await CanAtAsync(PiiView, le.Value, ct);
        var canViewComp = await CanAtAsync(CompensationView, le.Value, ct);
        var profile = await _read.GetDetail360Async(id, canViewPii, canViewComp, ct);
        return profile is null
            ? Result<EmployeeDetail360Response>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự 360°.")
            : Result<EmployeeDetail360Response>.Ok(profile);
    }

    public async Task<Result<IReadOnlyList<WorkAssignmentDto>>> GetAssignmentsAsync(Guid id, CancellationToken ct = default)
    {
        var denied = await DenyUnlessAtEmployeeAsync<IReadOnlyList<WorkAssignmentDto>>(id, EmploymentView, ct);
        return denied ?? Result<IReadOnlyList<WorkAssignmentDto>>.Ok(await _read.GetAssignmentsAsync(id, ct));
    }

    public async Task<Result<IReadOnlyList<CompensationPackageDto>>> GetCompensationAsync(Guid id, CancellationToken ct = default)
    {
        var denied = await DenyUnlessAtEmployeeAsync<IReadOnlyList<CompensationPackageDto>>(id, CompensationView, ct);
        return denied ?? Result<IReadOnlyList<CompensationPackageDto>>.Ok(await _read.GetCompensationAsync(id, canViewCompensation: true, ct));
    }

    public Task<Result<IReadOnlyList<EmployeeAsOfDateDto>>> GetAsOfDateAsync(DateTime asOfDate, Guid? legalEntityId, string? departmentName, CancellationToken ct = default) =>
        ScopedListAsync(EmployeeView, legalEntityId,
            le => _read.GetAsOfDateAsync(asOfDate, le, departmentName, ct),
            rows => rows.OrderBy(r => r.DepartmentName).ThenBy(r => r.EmployeeCode), ct);

    public Task<Result<IReadOnlyList<EnterpriseContractDto>>> GetContractsAsync(Guid? legalEntityId, string? searchTerm, CancellationToken ct = default) =>
        ScopedListAsync(ContractView, legalEntityId,
            le => _read.GetContractsAsync(le, searchTerm, ct),
            rows => rows.OrderByDescending(r => r.SignDate), ct);

    public Task<Result<IReadOnlyList<EnterpriseCompensationDto>>> GetCompensationSummaryAsync(Guid? legalEntityId, CancellationToken ct = default) =>
        ScopedListAsync(CompensationView, legalEntityId,
            le => _read.GetCompensationSummaryAsync(le, canViewCompensation: true, ct),
            rows => rows.OrderByDescending(r => r.EffectiveFrom), ct);

    public Task<Result<IReadOnlyList<EnterpriseLifecycleEventDto>>> GetLifecycleEventsAsync(Guid? legalEntityId, string? eventCode, CancellationToken ct = default) =>
        ScopedListAsync(EmploymentView, legalEntityId,
            le => _read.GetLifecycleEventsAsync(le, eventCode, ct),
            rows => rows.OrderByDescending(r => r.EffectiveDate).ThenByDescending(r => r.CreatedAtUtc), ct);

    // =====================================================================
    // Ghi
    // =====================================================================

    public async Task<Result<Guid>> OnboardAsync(OnboardEmployeeRequest request, CancellationToken ct = default)
    {
        var le = request.Employee.LegalEntityId;
        if (!await CanAtAsync(EmployeeCreate, le, ct))
            return Result<Guid>.Fail(ForbiddenCode, "Bạn không có quyền tiếp nhận nhân sự vào pháp nhân này.");

        if (request.RehireEmployeeId.HasValue)
        {
            var oldLe = await LegalEntityOfAsync(request.RehireEmployeeId.Value, ct);
            if (oldLe.HasValue && oldLe.Value != le && !await CanAtAsync(EmployeeCreate, oldLe.Value, ct))
                return Result<Guid>.Fail(ForbiddenCode, "Bạn không có quyền tái tuyển hồ sơ nhân sự thuộc pháp nhân cũ của người này.");
        }

        if (request.Contract != null && !await CanAtAsync(ContractManage, le, ct))
            return Result<Guid>.Fail(ForbiddenCode, "Bạn không có quyền lập hợp đồng lao động. Bỏ phần hợp đồng hoặc liên hệ quản trị.");

        if (request.Compensation != null && !await CanAtAsync(CompensationManage, le, ct))
            return Result<Guid>.Fail(ForbiddenCode, "Bạn không có quyền thiết lập lương. Bỏ phần lương hoặc liên hệ quản trị.");

        var hasLegalPii = request.LegalIdentifiers != null && (
            !string.IsNullOrWhiteSpace(request.LegalIdentifiers.TaxCode)
            || !string.IsNullOrWhiteSpace(request.LegalIdentifiers.SocialInsuranceNumber)
            || !string.IsNullOrWhiteSpace(request.LegalIdentifiers.BankName)
            || !string.IsNullOrWhiteSpace(request.LegalIdentifiers.BankAccountNumber)
            || !string.IsNullOrWhiteSpace(request.LegalIdentifiers.BankAccountHolder));
        var hasDependentId = request.Dependents.Any(d => !string.IsNullOrWhiteSpace(d.CitizenId));
        if ((hasLegalPii || hasDependentId) && !await CanAtAsync(PiiEdit, le, ct))
            return Result<Guid>.Fail(ForbiddenCode, "Bạn không có quyền nhập thông tin nhạy cảm (MST, BHXH, ngân hàng, CCCD người thân).");

        return await _write.OnboardAsync(request, _currentUser.UserId, ct);
    }

    public async Task<Result<Guid>> AddAddressAsync(Guid id, CreateEmployeeAddressRequest request, CancellationToken ct = default)
    {
        var denied = await DenyUnlessAtEmployeeAsync<Guid>(id, EmployeeEdit, ct);
        return denied ?? await _write.AddAddressAsync(id, request, ct);
    }

    public async Task<Result> DeleteAsync(Guid id, string? rowVersionBase64, CancellationToken ct = default)
    {
        var denied = await DenyUnlessAtEmployeeAsync<bool>(id, EmployeeDelete, ct);
        if (denied != null) return Result.Fail(denied.ErrorCode!, denied.Message!);
        return await _write.DeleteAsync(id, rowVersionBase64, ct);
    }

    // =====================================================================
    // Hỗ trợ
    // =====================================================================

    /// <summary>Pháp nhân của hồ sơ (truy vấn nội bộ phục vụ kiểm quyền — ngoại lệ "auth internals" của rule 15).</summary>
    private Task<Guid?> LegalEntityOfAsync(Guid employeeId, CancellationToken ct) =>
        _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => (Guid?)e.LegalEntityId).FirstOrDefaultAsync(ct);

    private async Task<Result<T>?> DenyUnlessAtEmployeeAsync<T>(Guid employeeId, string permission, CancellationToken ct)
    {
        var le = await LegalEntityOfAsync(employeeId, ct);
        if (le is null) return Result<T>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        return await CanAtAsync(permission, le.Value, ct) ? null : Result<T>.Fail(ForbiddenCode, ForbiddenLegalEntity);
    }

    /// <summary>
    /// Danh sách không phân trang theo pháp nhân: có chọn pháp nhân => phải có quyền tại đó; không chọn => grant Global
    /// gọi SP một lần cho mọi pháp nhân, còn lại gọi SP lần lượt cho từng pháp nhân được cấp (không có => rỗng, fail closed).
    /// </summary>
    private async Task<Result<IReadOnlyList<T>>> ScopedListAsync<T>(string permission, Guid? legalEntityId,
        Func<Guid?, Task<IReadOnlyList<T>>> load, Func<IEnumerable<T>, IEnumerable<T>> order, CancellationToken ct)
    {
        if (legalEntityId.HasValue)
        {
            return await CanAtAsync(permission, legalEntityId.Value, ct)
                ? Result<IReadOnlyList<T>>.Ok(await load(legalEntityId))
                : Result<IReadOnlyList<T>>.Fail(ForbiddenCode, ForbiddenLegalEntity);
        }

        var (global, legalEntities) = await AllowedLegalEntitiesAsync(permission, ct);
        if (global) return Result<IReadOnlyList<T>>.Ok(await load(null));

        var rows = new List<T>();
        foreach (var le in legalEntities) rows.AddRange(await load(le));
        return Result<IReadOnlyList<T>>.Ok(legalEntities.Count > 1 ? order(rows).ToList() : rows);
    }

    /// <summary>Cùng ngữ nghĩa với <see cref="IPermissionResolver.HasPermissionAsync"/> theo pháp nhân: Global hoặc grant LegalEntity.</summary>
    private async Task<(bool Global, IReadOnlyList<Guid> LegalEntities)> AllowedLegalEntitiesAsync(string permission, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return (false, Array.Empty<Guid>());
        var grants = (await _permissions.GetUserPermissionsAsync(_currentUser.UserId.Value, ct)).Where(g => g.PermissionCode == permission).ToList();
        if (grants.Any(g => g.ScopeType == "Global")) return (true, Array.Empty<Guid>());
        return (false, grants.Where(g => g.ScopeType == "LegalEntity" && g.ScopeLegalEntityId.HasValue)
            .Select(g => g.ScopeLegalEntityId!.Value).Distinct().ToList());
    }

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct) =>
        _currentUser.UserId.HasValue && await _permissions.HasPermissionAsync(_currentUser.UserId.Value, permission, legalEntityId, cancellationToken: ct);
}

/// <summary>Che CCCD / MST / số sổ BHXH khi người xem không có hrm.employee.pii.view tại pháp nhân của hồ sơ.</summary>
public static class EmployeePiiMasking
{
    public static EmployeeItemDto Mask(EmployeeItemDto e) => e with
    {
        CitizenId = MaskTail(e.CitizenId),
        TaxCode = MaskTail(e.TaxCode),
        SocialInsuranceNumber = MaskTail(e.SocialInsuranceNumber),
    };

    /// <summary>Giữ 3 ký tự cuối để còn đối chiếu được, còn lại thay bằng "•".</summary>
    public static string? MaskTail(string? value) =>
        string.IsNullOrWhiteSpace(value) ? value
        : value.Length <= 3 ? new string('•', value.Length)
        : new string('•', value.Length - 3) + value[^3..];
}
