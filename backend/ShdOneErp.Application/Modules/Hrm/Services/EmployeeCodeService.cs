using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Services;

public record EmployeeCodePreviewDto
{
    /// <summary>false = chưa cấu hình công thức nào: HR nhập mã tay như trước.</summary>
    public bool HasRule { get; init; }
    public Guid? RuleId { get; init; }
    public string? RuleName { get; init; }
    public string? Pattern { get; init; }
    public bool AllowEditOnCreate { get; init; }
    /// <summary>Mã dự kiến — chỉ được cấp chính thức khi hoàn tất tiếp nhận.</summary>
    public string? NextCode { get; init; }
    /// <summary>Ba mã kế tiếp (màn thiết lập dùng để xem trước).</summary>
    public IReadOnlyList<string> NextCodes { get; init; } = Array.Empty<string>();
    /// <summary>Lý do chưa dựng được mã (vd. công thức cần chi nhánh mà chưa chọn).</summary>
    public string? Problem { get; init; }
}

public record EmployeeCodeRuleDto
{
    public Guid Id { get; init; }
    public Guid? LegalEntityId { get; init; }
    public string? LegalEntityName { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Pattern { get; init; } = string.Empty;
    public string SequenceScope { get; init; } = string.Empty;
    public string SequenceReset { get; init; } = string.Empty;
    public int SequenceStart { get; init; }
    public bool AllowEditOnCreate { get; init; }
    public bool IsActive { get; init; }
    public string? RowVersionBase64 { get; init; }
}

public record SaveEmployeeCodeRuleRequest
{
    public Guid? LegalEntityId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Pattern { get; init; } = string.Empty;
    public string SequenceScope { get; init; } = EmployeeCodeSequenceScopes.Global;
    public string SequenceReset { get; init; } = EmployeeCodeSequenceResets.Never;
    public int SequenceStart { get; init; } = 1;
    public bool AllowEditOnCreate { get; init; }
    public bool IsActive { get; init; } = true;
    public string? RowVersionBase64 { get; init; }
}

public interface IEmployeeCodeService
{
    /// <summary>Công thức đang áp dụng cho pháp nhân: riêng pháp nhân nếu có, không thì công thức chung.</summary>
    Task<EmployeeCodeRule?> ResolveRuleAsync(Guid legalEntityId, CancellationToken cancellationToken = default);

    Task<EmployeeCodePreviewDto> PreviewAsync(Guid? legalEntityId, Guid? branchId, DateTime? hireDate, Guid? ruleId = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Cấp mã thật: tăng bộ đếm trong context (lưu cùng transaction với hồ sơ), bỏ qua số đã có người dùng.
    /// </summary>
    Task<Result<string>> AllocateAsync(EmployeeCodeRule rule, Guid legalEntityId, Guid? branchId, DateTime hireDate, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<EmployeeCodeRuleDto>> ListRulesAsync(CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreateRuleAsync(SaveEmployeeCodeRuleRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateRuleAsync(Guid id, SaveEmployeeCodeRuleRequest request, CancellationToken cancellationToken = default);
}

public class EmployeeCodeService : IEmployeeCodeService
{
    private const int MaxSkips = 200;
    private const string ManagePermission = "hrm.setup_catalog.manage";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public EmployeeCodeService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<EmployeeCodeRule?> ResolveRuleAsync(Guid legalEntityId, CancellationToken cancellationToken = default)
    {
        var rules = await _context.EmployeeCodeRules
            .Where(r => r.IsActive && (r.LegalEntityId == legalEntityId || r.LegalEntityId == null))
            .ToListAsync(cancellationToken);
        return rules.FirstOrDefault(r => r.LegalEntityId == legalEntityId) ?? rules.FirstOrDefault(r => r.LegalEntityId == null);
    }

    public async Task<EmployeeCodePreviewDto> PreviewAsync(Guid? legalEntityId, Guid? branchId, DateTime? hireDate, Guid? ruleId = null, CancellationToken cancellationToken = default)
    {
        EmployeeCodeRule? rule;
        if (ruleId.HasValue)
            rule = await _context.EmployeeCodeRules.AsNoTracking().FirstOrDefaultAsync(r => r.Id == ruleId.Value, cancellationToken);
        else if (legalEntityId.HasValue)
            rule = await ResolveRuleAsync(legalEntityId.Value, cancellationToken);
        else
            rule = await _context.EmployeeCodeRules.AsNoTracking().FirstOrDefaultAsync(r => r.IsActive && r.LegalEntityId == null, cancellationToken);

        if (rule == null)
            return new EmployeeCodePreviewDto { HasRule = false };

        var date = (hireDate ?? DateTime.UtcNow).Date;
        var preview = new EmployeeCodePreviewDto
        {
            HasRule = true,
            RuleId = rule.Id,
            RuleName = rule.Name,
            Pattern = rule.Pattern,
            AllowEditOnCreate = rule.AllowEditOnCreate,
        };

        var context = await BuildContextAsync(legalEntityId ?? rule.LegalEntityId, branchId, date, cancellationToken);
        if (rule.RequiresBranch && string.IsNullOrWhiteSpace(context.BranchCode))
            context = context with { BranchCode = "CN" }; // xem trước khi chưa chọn chi nhánh

        try
        {
            var last = await CurrentValueAsync(rule.SequenceKey(date), cancellationToken);
            var codes = new List<string>();
            var next = Math.Max(last + 1, rule.SequenceStart);
            for (var guard = 0; codes.Count < 3 && guard < MaxSkips; guard++, next++)
            {
                var code = rule.Render(context, next);
                if (!await CodeExistsAsync(code, cancellationToken)) codes.Add(code);
            }
            return preview with { NextCode = codes.FirstOrDefault(), NextCodes = codes };
        }
        catch (BusinessRuleViolationException ex)
        {
            return preview with { Problem = ex.Message };
        }
    }

    public async Task<Result<string>> AllocateAsync(EmployeeCodeRule rule, Guid legalEntityId, Guid? branchId, DateTime hireDate, CancellationToken cancellationToken = default)
    {
        var date = hireDate.Date;
        var context = await BuildContextAsync(legalEntityId, branchId, date, cancellationToken);
        var key = rule.SequenceKey(date);

        // Bộ đếm có thể đã được thêm vào context trong cùng request (vd. tiếp nhận hàng loạt) — ưu tiên bản đang theo dõi.
        var sequence = _context.EmployeeCodeSequences.Local.FirstOrDefault(s => s.ScopeKey == key)
                       ?? await _context.EmployeeCodeSequences.FirstOrDefaultAsync(s => s.ScopeKey == key, cancellationToken);
        var next = Math.Max((sequence?.LastValue ?? 0) + 1, rule.SequenceStart);

        for (var guard = 0; guard < MaxSkips; guard++, next++)
        {
            string code;
            try { code = rule.Render(context, next); }
            catch (BusinessRuleViolationException ex) { return Result<string>.Fail(ex.Code ?? "EMPLOYEE_CODE_ERROR", ex.Message); }

            if (await CodeExistsAsync(code, cancellationToken)) continue;

            if (sequence == null)
            {
                sequence = new EmployeeCodeSequence(key, next);
                await _context.EmployeeCodeSequences.AddAsync(sequence, cancellationToken);
            }
            else
            {
                sequence.Advance(next);
            }
            return Result<string>.Ok(code);
        }

        return Result<string>.Fail("EMPLOYEE_CODE_EXHAUSTED", "Không tìm được mã nhân viên còn trống theo công thức. Hãy kiểm tra lại công thức hoặc số bắt đầu.");
    }

    // ------------------------------------------------------------------ Quản trị công thức

    public async Task<IReadOnlyList<EmployeeCodeRuleDto>> ListRulesAsync(CancellationToken cancellationToken = default)
    {
        var rules = await _context.EmployeeCodeRules.AsNoTracking()
            .OrderBy(r => r.LegalEntityId == null ? 0 : 1).ThenByDescending(r => r.IsActive).ThenBy(r => r.Name)
            .ToListAsync(cancellationToken);
        var leIds = rules.Where(r => r.LegalEntityId.HasValue).Select(r => r.LegalEntityId!.Value).Distinct().ToList();
        var names = await _context.LegalEntities.AsNoTracking().Where(l => leIds.Contains(l.Id)).ToDictionaryAsync(l => l.Id, l => l.Name, cancellationToken);

        return rules.Select(r => new EmployeeCodeRuleDto
        {
            Id = r.Id,
            LegalEntityId = r.LegalEntityId,
            LegalEntityName = r.LegalEntityId.HasValue ? names.GetValueOrDefault(r.LegalEntityId.Value) : null,
            Name = r.Name,
            Pattern = r.Pattern,
            SequenceScope = r.SequenceScope,
            SequenceReset = r.SequenceReset,
            SequenceStart = r.SequenceStart,
            AllowEditOnCreate = r.AllowEditOnCreate,
            IsActive = r.IsActive,
            RowVersionBase64 = r.RowVersion is { Length: > 0 } ? Convert.ToBase64String(r.RowVersion) : null,
        }).ToList();
    }

    public async Task<Result<Guid>> CreateRuleAsync(SaveEmployeeCodeRuleRequest request, CancellationToken cancellationToken = default)
    {
        var forbidden = await CheckScopeAsync(request.LegalEntityId, cancellationToken);
        if (forbidden != null) return Result<Guid>.Fail(forbidden.ErrorCode!, forbidden.Message!);

        var rule = new EmployeeCodeRule(request.LegalEntityId, request.Name, request.Pattern, request.SequenceScope,
            request.SequenceReset, request.SequenceStart, request.AllowEditOnCreate);
        if (request.IsActive)
            await DeactivateOthersAsync(request.LegalEntityId, null, cancellationToken);
        else
            rule.SetActive(false);

        await _context.EmployeeCodeRules.AddAsync(rule, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(rule.Id, "Đã thêm công thức mã nhân viên.");
    }

    public async Task<Result> UpdateRuleAsync(Guid id, SaveEmployeeCodeRuleRequest request, CancellationToken cancellationToken = default)
    {
        var rule = await _context.EmployeeCodeRules.FirstOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (rule == null) return Result.Fail("NOT_FOUND", "Không tìm thấy công thức.");

        var forbidden = await CheckScopeAsync(rule.LegalEntityId, cancellationToken);
        if (forbidden != null) return forbidden;
        if (!RowVersionMatches(rule.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Công thức vừa được người khác thay đổi. Vui lòng tải lại.");

        // Đổi công thức không đánh lại mã đã cấp — chỉ áp dụng cho nhân sự tiếp nhận sau.
        rule.Update(request.Name, request.Pattern, request.SequenceScope, request.SequenceReset, request.SequenceStart, request.AllowEditOnCreate);
        if (request.IsActive && !rule.IsActive)
            await DeactivateOthersAsync(rule.LegalEntityId, rule.Id, cancellationToken);
        rule.SetActive(request.IsActive);

        await _context.SaveChangesAsync(cancellationToken);
        return Result.Ok("Đã cập nhật công thức mã nhân viên.");
    }

    // ------------------------------------------------------------------ helpers

    private async Task DeactivateOthersAsync(Guid? legalEntityId, Guid? exceptId, CancellationToken cancellationToken)
    {
        var others = await _context.EmployeeCodeRules
            .Where(r => r.IsActive && r.LegalEntityId == legalEntityId && (!exceptId.HasValue || r.Id != exceptId.Value))
            .ToListAsync(cancellationToken);
        foreach (var other in others) other.SetActive(false);
        if (others.Count > 0)
            await _context.SaveChangesAsync(cancellationToken); // tránh vi phạm unique "một công thức đang dùng mỗi phạm vi"
    }

    private async Task<Result?> CheckScopeAsync(Guid? legalEntityId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa đăng nhập.");
        var allowed = legalEntityId.HasValue
            ? await _permissions.HasPermissionAsync(userId.Value, ManagePermission, legalEntityId, null, null, cancellationToken)
            : await _permissions.HasGlobalPermissionAsync(userId.Value, ManagePermission, cancellationToken);
        return allowed ? null : Result.Fail("FORBIDDEN", legalEntityId.HasValue
            ? "Bạn không có quyền cấu hình mã nhân viên cho pháp nhân này."
            : "Chỉ quản trị tập đoàn được cấu hình công thức mã chung.");
    }

    private async Task<EmployeeCodeContext> BuildContextAsync(Guid? legalEntityId, Guid? branchId, DateTime hireDate, CancellationToken cancellationToken)
    {
        string? leCode = null, brCode = null;
        if (legalEntityId.HasValue)
            leCode = await _context.LegalEntities.Where(l => l.Id == legalEntityId.Value).Select(l => l.Code).FirstOrDefaultAsync(cancellationToken);
        if (branchId.HasValue)
            brCode = await _context.Branches.Where(b => b.Id == branchId.Value).Select(b => b.Code).FirstOrDefaultAsync(cancellationToken);
        return new EmployeeCodeContext(leCode, brCode, hireDate);
    }

    private async Task<int> CurrentValueAsync(string key, CancellationToken cancellationToken) =>
        await _context.EmployeeCodeSequences.AsNoTracking().Where(s => s.ScopeKey == key).Select(s => (int?)s.LastValue).FirstOrDefaultAsync(cancellationToken) ?? 0;

    /// <summary>Kiểm tra cả hồ sơ đã xóa mềm để không tái sử dụng mã cũ.</summary>
    private Task<bool> CodeExistsAsync(string code, CancellationToken cancellationToken) =>
        _context.Employees.IgnoreQueryFilters().AnyAsync(e => e.EmployeeCode == code, cancellationToken);

    private static bool RowVersionMatches(byte[] current, string? clientBase64)
    {
        if (string.IsNullOrWhiteSpace(clientBase64) || current is not { Length: > 0 }) return true;
        try { return Convert.FromBase64String(clientBase64).AsSpan().SequenceEqual(current); }
        catch (FormatException) { return false; }
    }
}
