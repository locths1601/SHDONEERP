using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Application.Modules.Party360.Duplicates;

/// <summary>Tìm ứng viên trùng trong DB (Infrastructure: sp_Party_FindDuplicateCandidates).</summary>
public interface IPartyDuplicateCandidateFinder
{
    Task<IReadOnlyList<DuplicateCandidateRow>> FindAsync(DuplicateCheckInput input, Guid? excludePartyId, CancellationToken cancellationToken = default);
}

/// <summary>Quyết định cần ghi log sau khi lưu thành công (ResultPartyId điền lúc ghi).</summary>
public sealed record PendingDuplicateDecision(string Decision, Guid MatchedPartyId, IReadOnlyList<string> RuleCodes);

public interface IPartyDuplicateService
{
    /// <summary>Kiểm tra khi người dùng đang nhập (hiển thị ngay dưới form).</summary>
    Task<Result<DuplicateCheckResponse>> CheckAsync(DuplicateCheckRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Kiểm tra lại khi lưu (không tin kết quả ở trình duyệt). Trả lỗi DUPLICATE_BLOCKED / DUPLICATE_UNCONFIRMED /
    /// DUPLICATE_REASON_REQUIRED nếu chưa xử lý đủ; thành công thì trả danh sách quyết định để ghi log.
    /// </summary>
    Task<Result<IReadOnlyList<PendingDuplicateDecision>>> EnforceAsync(
        string context,
        Guid? legalEntityId,
        DuplicateCheckInput input,
        DuplicateResolution? resolution,
        IReadOnlyCollection<Guid> excludePartyIds,
        CancellationToken cancellationToken = default);

    /// <summary>Thêm các dòng log quyết định vào context (lưu cùng transaction với nghiệp vụ).</summary>
    Task StageDecisionsAsync(string context, IEnumerable<PendingDuplicateDecision> decisions, Guid? resultPartyId, string? reason, CancellationToken cancellationToken = default);
}

public class PartyDuplicateService : IPartyDuplicateService
{
    private static readonly string[] PiiPermissions = { "hrm.employee.pii.view", "party.pii.view" };

    private readonly IShdOneErpDbContext _context;
    private readonly IPartyDuplicateCandidateFinder _finder;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public PartyDuplicateService(IShdOneErpDbContext context, IPartyDuplicateCandidateFinder finder, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _finder = finder;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result<DuplicateCheckResponse>> CheckAsync(DuplicateCheckRequest request, CancellationToken cancellationToken = default)
    {
        if (!DuplicateContexts.All.Contains(request.Context))
            return Result<DuplicateCheckResponse>.Fail("INVALID_CONTEXT", "Ngữ cảnh kiểm tra trùng không hợp lệ.");
        if (!request.HasAnyValue)
            return Result<DuplicateCheckResponse>.Ok(new DuplicateCheckResponse());

        var exclude = request.ExcludePartyId.HasValue ? new[] { request.ExcludePartyId.Value } : Array.Empty<Guid>();
        var matches = await EvaluateAsync(request.Context, request.LegalEntityId, request, exclude, cancellationToken);
        var canViewPii = await HasAnyPermissionAsync(PiiPermissions, cancellationToken);

        var items = new List<DuplicateMatchDto>();
        foreach (var m in matches)
        {
            var row = m.Candidate;
            items.Add(new DuplicateMatchDto
            {
                PartyId = row.PartyId,
                FullName = row.FullName,
                DateOfBirth = row.DateOfBirth,
                Phone = canViewPii ? row.Phone : MaskPhone(row.Phone),
                Email = canViewPii ? row.Email : MaskEmail(row.Email),
                IdNumber = canViewPii ? row.IdNumber : MaskIdNumber(row.IdNumber),
                Group = m.Group,
                EmployeeId = row.EmployeeId,
                EmployeeCode = row.EmployeeCode,
                Action = m.Action,
                Rules = m.Rules.Select(r => new DuplicateRuleHitDto { Code = r.Code, Name = r.Name, Action = r.EffectiveAction(request.LegalEntityId) }).ToList(),
                MatchedFields = DuplicateRuleEvaluator.MatchedFieldLabels(row),
                CanOverride = m.Action == DuplicateActions.Block && await CanOverrideAsync(m, request.LegalEntityId, cancellationToken),
                RequireReasonToIgnore = m.Action == DuplicateActions.Block || m.Rules.Any(r => r.RequireReasonToIgnore),
            });
        }

        var highest = items.Count == 0 ? "None" : items.Select(i => i.Action).Aggregate(DuplicateActions.Off, DuplicateActions.Strongest);
        return Result<DuplicateCheckResponse>.Ok(new DuplicateCheckResponse { HighestAction = highest, Matches = items });
    }

    public async Task<Result<IReadOnlyList<PendingDuplicateDecision>>> EnforceAsync(
        string context,
        Guid? legalEntityId,
        DuplicateCheckInput input,
        DuplicateResolution? resolution,
        IReadOnlyCollection<Guid> excludePartyIds,
        CancellationToken cancellationToken = default)
    {
        var decisions = new List<PendingDuplicateDecision>();
        if (!input.HasAnyValue)
            return Result<IReadOnlyList<PendingDuplicateDecision>>.Ok(decisions);

        var ignored = new HashSet<Guid>(resolution?.IgnoredPartyIds ?? new List<Guid>());
        var reason = resolution?.Reason?.Trim();
        var matches = await EvaluateAsync(context, legalEntityId, input, excludePartyIds, cancellationToken);

        foreach (var m in matches)
        {
            var ruleNames = string.Join(", ", m.Rules.Select(r => r.Name.ToLowerInvariant()));
            var codes = m.Rules.Select(r => r.Code).ToList();

            if (m.Action == DuplicateActions.Block)
            {
                if (!ignored.Contains(m.Candidate.PartyId) || !await CanOverrideAsync(m, legalEntityId, cancellationToken))
                    return Result<IReadOnlyList<PendingDuplicateDecision>>.Fail(
                        "DUPLICATE_BLOCKED",
                        $"Không thể tạo mới vì {ruleNames} với {m.Candidate.FullName}. Hãy dùng hồ sơ có sẵn hoặc liên hệ người có quyền vượt chặn.");
                if (string.IsNullOrWhiteSpace(reason))
                    return Result<IReadOnlyList<PendingDuplicateDecision>>.Fail(
                        "DUPLICATE_REASON_REQUIRED", "Vượt chặn trùng hồ sơ bắt buộc phải nhập lý do.");
                decisions.Add(new PendingDuplicateDecision(DuplicateDecisionTypes.OverrideBlock, m.Candidate.PartyId, codes));
            }
            else
            {
                if (!ignored.Contains(m.Candidate.PartyId))
                    return Result<IReadOnlyList<PendingDuplicateDecision>>.Fail(
                        "DUPLICATE_UNCONFIRMED",
                        $"Có thể đã có người này trong hệ thống ({m.Candidate.FullName} — {ruleNames}). Hãy kiểm tra và xác nhận trước khi lưu.");
                if (m.Rules.Any(r => r.RequireReasonToIgnore) && string.IsNullOrWhiteSpace(reason))
                    return Result<IReadOnlyList<PendingDuplicateDecision>>.Fail(
                        "DUPLICATE_REASON_REQUIRED", "Quy tắc trùng yêu cầu nhập lý do khi xác nhận \"Không phải người này\".");
                decisions.Add(new PendingDuplicateDecision(DuplicateDecisionTypes.NotSamePerson, m.Candidate.PartyId, codes));
            }
        }

        return Result<IReadOnlyList<PendingDuplicateDecision>>.Ok(decisions);
    }

    public async Task StageDecisionsAsync(string context, IEnumerable<PendingDuplicateDecision> decisions, Guid? resultPartyId, string? reason, CancellationToken cancellationToken = default)
    {
        foreach (var d in decisions)
        {
            await _context.PartyDuplicateDecisions.AddAsync(
                new PartyDuplicateDecision(context, d.Decision, d.MatchedPartyId, resultPartyId, d.RuleCodes, reason, _currentUser.UserId),
                cancellationToken);
        }
    }

    private async Task<IReadOnlyList<DuplicateRuleEvaluator.EvaluatedMatch>> EvaluateAsync(
        string context, Guid? legalEntityId, DuplicateCheckInput input, IReadOnlyCollection<Guid> excludePartyIds, CancellationToken cancellationToken)
    {
        var rules = await _context.PartyDuplicateRules.Include(r => r.Overrides).Where(r => r.IsActive).ToListAsync(cancellationToken);
        if (rules.Count == 0)
            return Array.Empty<DuplicateRuleEvaluator.EvaluatedMatch>();

        var candidates = await _finder.FindAsync(input, excludePartyIds.Count == 1 ? excludePartyIds.First() : null, cancellationToken);
        var filtered = candidates.Where(c => !excludePartyIds.Contains(c.PartyId));
        return DuplicateRuleEvaluator.Evaluate(rules, context, legalEntityId, filtered);
    }

    /// <summary>Vượt chặn được khi MỌI quy tắc Chặn đã khớp đều có quyền vượt và người dùng có quyền đó.</summary>
    private async Task<bool> CanOverrideAsync(DuplicateRuleEvaluator.EvaluatedMatch match, Guid? legalEntityId, CancellationToken cancellationToken)
    {
        var blockRules = match.Rules.Where(r => r.EffectiveAction(legalEntityId) == DuplicateActions.Block).ToList();
        if (blockRules.Any(r => string.IsNullOrWhiteSpace(r.OverridePermission)))
            return false;
        foreach (var permission in blockRules.Select(r => r.OverridePermission!).Distinct())
        {
            if (!await HasAnyPermissionAsync(new[] { permission }, cancellationToken))
                return false;
        }
        return true;
    }

    private async Task<bool> HasAnyPermissionAsync(IEnumerable<string> codes, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return false;
        foreach (var code in codes)
        {
            if (await _permissions.HasAnyScopePermissionAsync(userId.Value, code, cancellationToken))
                return true;
        }
        return false;
    }

    public static string? MaskPhone(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var v = value.Trim();
        return v.Length <= 6 ? new string('*', v.Length) : $"{v[..3]}{new string('*', v.Length - 6)}{v[^3..]}";
    }

    public static string? MaskIdNumber(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var v = value.Trim();
        return v.Length <= 4 ? new string('*', v.Length) : $"{new string('*', v.Length - 4)}{v[^4..]}";
    }

    public static string? MaskEmail(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var v = value.Trim();
        var at = v.IndexOf('@');
        if (at <= 0) return new string('*', v.Length);
        return $"{v[0]}***{v[at..]}";
    }
}

/// <summary>Quản trị danh mục quy tắc trùng (DEC-EMP-02: tập đoàn sở hữu, pháp nhân chỉ được siết).</summary>
public interface IPartyDuplicateRuleService
{
    Task<IReadOnlyList<PartyDuplicateRuleDto>> ListAsync(CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreateAsync(SavePartyDuplicateRuleRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateAsync(Guid id, SavePartyDuplicateRuleRequest request, CancellationToken cancellationToken = default);
    Task<Result> SetOverrideAsync(Guid id, SetDuplicateRuleOverrideRequest request, CancellationToken cancellationToken = default);
}

public class PartyDuplicateRuleService : IPartyDuplicateRuleService
{
    private const string ManagePermission = "party.duplicate_rule.manage";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public PartyDuplicateRuleService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<IReadOnlyList<PartyDuplicateRuleDto>> ListAsync(CancellationToken cancellationToken = default)
    {
        var rules = await _context.PartyDuplicateRules.AsNoTracking().Include(r => r.Overrides)
            .OrderBy(r => r.SortOrder).ThenBy(r => r.Code).ToListAsync(cancellationToken);
        var leIds = rules.SelectMany(r => r.Overrides.Select(o => o.LegalEntityId)).Distinct().ToList();
        var leNames = await _context.LegalEntities.AsNoTracking().Where(l => leIds.Contains(l.Id))
            .ToDictionaryAsync(l => l.Id, l => l.Name, cancellationToken);

        return rules.Select(r => new PartyDuplicateRuleDto
        {
            Id = r.Id,
            Code = r.Code,
            Name = r.Name,
            Description = r.Description,
            Criteria = r.CriteriaList,
            Action = r.Action,
            OverridePermission = r.OverridePermission,
            RequireReasonToIgnore = r.RequireReasonToIgnore,
            AppliesTo = r.AppliesToList,
            SearchIn = r.SearchInList,
            SortOrder = r.SortOrder,
            IsActive = r.IsActive,
            Overrides = r.Overrides.Select(o => new PartyDuplicateRuleOverrideDto
            {
                LegalEntityId = o.LegalEntityId,
                LegalEntityName = leNames.GetValueOrDefault(o.LegalEntityId),
                Action = o.Action,
            }).ToList(),
            RowVersionBase64 = r.RowVersion is { Length: > 0 } ? Convert.ToBase64String(r.RowVersion) : null,
        }).ToList();
    }

    public async Task<Result<Guid>> CreateAsync(SavePartyDuplicateRuleRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasGlobalManageAsync(cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Chỉ quản trị dữ liệu tập đoàn được thêm quy tắc kiểm tra trùng.");

        var code = request.Code.Trim().ToUpperInvariant();
        if (await _context.PartyDuplicateRules.AnyAsync(r => r.Code == code, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã quy tắc '{code}' đã tồn tại.");

        var rule = new PartyDuplicateRule(code, request.Name, request.Description, request.Criteria, request.Action,
            request.OverridePermission, request.RequireReasonToIgnore, request.AppliesTo, request.SearchIn, request.SortOrder);
        rule.SetActive(request.IsActive);
        await _context.PartyDuplicateRules.AddAsync(rule, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(rule.Id, "Đã thêm quy tắc kiểm tra trùng.");
    }

    public async Task<Result> UpdateAsync(Guid id, SavePartyDuplicateRuleRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasGlobalManageAsync(cancellationToken))
            return Result.Fail("FORBIDDEN", "Chỉ quản trị dữ liệu tập đoàn được sửa quy tắc kiểm tra trùng.");

        var rule = await _context.PartyDuplicateRules.Include(r => r.Overrides).FirstOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (rule == null) return Result.Fail("NOT_FOUND", "Không tìm thấy quy tắc.");
        if (!RowVersionMatches(rule.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Quy tắc vừa được người khác thay đổi. Vui lòng tải lại.");

        rule.Update(request.Name, request.Description, request.Criteria, request.Action,
            request.OverridePermission, request.RequireReasonToIgnore, request.AppliesTo, request.SearchIn, request.SortOrder);
        rule.SetActive(request.IsActive);

        // Mức chung đổi mạnh lên có thể làm mức ghi đè của pháp nhân không còn "siết" hơn: bỏ các ghi đè đó.
        foreach (var o in rule.Overrides.Where(o => DuplicateActions.Rank(o.Action) <= DuplicateActions.Rank(rule.Action)).ToList())
            rule.SetLegalEntityOverride(o.LegalEntityId, null);

        await _context.SaveChangesAsync(cancellationToken);
        return Result.Ok("Đã cập nhật quy tắc kiểm tra trùng.");
    }

    public async Task<Result> SetOverrideAsync(Guid id, SetDuplicateRuleOverrideRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue || !await _permissions.HasPermissionAsync(userId.Value, ManagePermission, request.LegalEntityId, null, null, cancellationToken))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền chỉnh quy tắc trùng cho pháp nhân này.");

        var rule = await _context.PartyDuplicateRules.Include(r => r.Overrides).FirstOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (rule == null) return Result.Fail("NOT_FOUND", "Không tìm thấy quy tắc.");
        if (!RowVersionMatches(rule.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Quy tắc vừa được người khác thay đổi. Vui lòng tải lại.");
        if (!await _context.LegalEntities.AnyAsync(l => l.Id == request.LegalEntityId, cancellationToken))
            return Result.Fail("LEGAL_ENTITY_NOT_FOUND", "Không tìm thấy pháp nhân.");

        rule.SetLegalEntityOverride(request.LegalEntityId, string.IsNullOrWhiteSpace(request.Action) ? null : request.Action);
        await _context.SaveChangesAsync(cancellationToken);
        return Result.Ok(request.Action == null ? "Đã bỏ ghi đè của pháp nhân." : "Đã lưu mức áp dụng riêng cho pháp nhân.");
    }

    private async Task<bool> HasGlobalManageAsync(CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        return userId.HasValue && await _permissions.HasGlobalPermissionAsync(userId.Value, ManagePermission, cancellationToken);
    }

    private static bool RowVersionMatches(byte[] current, string? clientBase64)
    {
        if (string.IsNullOrWhiteSpace(clientBase64) || current is not { Length: > 0 }) return true;
        try { return Convert.FromBase64String(clientBase64).AsSpan().SequenceEqual(current); }
        catch (FormatException) { return false; }
    }
}
