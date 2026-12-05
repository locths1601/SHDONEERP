using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Party;

/// <summary>Tiêu chí so khớp của quy tắc trùng (danh sách cố định — cách chuẩn hóa nằm ở SQL fn_Party_Normalize*).</summary>
public static class DuplicateCriteria
{
    public const string IdNumber = "IdNumber";
    public const string FullName = "FullName";
    public const string DateOfBirth = "DateOfBirth";
    public const string BirthYear = "BirthYear";
    public const string Phone = "Phone";
    public const string Email = "Email";

    public static readonly IReadOnlyList<string> All = new[] { IdNumber, FullName, DateOfBirth, BirthYear, Phone, Email };

    /// <summary>Cửa sổ thời gian tối đa của một tiêu chí (CR-PARTY-01: <c>Phone@60d</c>).</summary>
    public const int MaxWindowDays = 3650;

    /// <summary>
    /// Tách token tiêu chí "Tên[@Nd]" (CR-PARTY-01). Cửa sổ chỉ có nghĩa với nhóm tìm có mốc tương tác (lead CRM);
    /// với hồ sơ người (Party) chỉ dùng phần tên. Trả null nếu token sai cú pháp hoặc tên không thuộc danh mục.
    /// </summary>
    public static (string Name, int? WindowDays)? Parse(string? token)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;
        var raw = token.Trim();
        int? window = null;
        var at = raw.IndexOf('@');
        if (at >= 0)
        {
            var suffix = raw[(at + 1)..].Trim();
            if (!suffix.EndsWith('d') && !suffix.EndsWith('D')) return null;
            if (!int.TryParse(suffix[..^1], out var days) || days < 1 || days > MaxWindowDays) return null;
            window = days;
            raw = raw[..at].Trim();
        }
        var name = All.FirstOrDefault(a => string.Equals(a, raw, StringComparison.OrdinalIgnoreCase));
        return name is null ? null : (name, window);
    }

    public static string Format(string name, int? windowDays) => windowDays is { } d ? $"{name}@{d}d" : name;
}

/// <summary>Mức xử lý khi khớp quy tắc. Thứ tự mạnh dần: Off &lt; Warn &lt; Block.</summary>
public static class DuplicateActions
{
    public const string Off = "Off";
    public const string Warn = "Warn";
    public const string Block = "Block";

    public static readonly IReadOnlyList<string> All = new[] { Off, Warn, Block };

    public static int Rank(string? action) => action switch
    {
        Block => 2,
        Warn => 1,
        _ => 0,
    };

    public static string Strongest(string a, string b) => Rank(a) >= Rank(b) ? a : b;
}

/// <summary>Ngữ cảnh áp dụng quy tắc.</summary>
public static class DuplicateContexts
{
    public const string HrmOnboard = "HRM_ONBOARD";
    public const string HrmEdit = "HRM_EDIT";

    // CR-PARTY-01 — CRM Phase A (FEAT-34)
    public const string CrmLeadIngest = "CRM_LEAD_INGEST";
    public const string CrmLeadCreate = "CRM_LEAD_CREATE";
    public const string CrmParticipant = "CRM_PARTICIPANT";
    public const string CrmConvert = "CRM_CONVERT";

    public static readonly IReadOnlyList<string> All = new[] { HrmOnboard, HrmEdit, CrmLeadIngest, CrmLeadCreate, CrmParticipant, CrmConvert };
}

/// <summary>Nhóm người được tìm trùng.</summary>
public static class DuplicatePersonGroups
{
    public const string EmployeeActive = "EmployeeActive";
    public const string EmployeeFormer = "EmployeeFormer";
    public const string Student = "Student";
    public const string Parent = "Parent";
    public const string Other = "Other";

    /// <summary>Lead CRM cùng khối kinh doanh (chưa hợp nhất, còn mở — cửa sổ theo tiêu chí).</summary>
    public const string CrmLead = "CrmLead";

    /// <summary>Lead CRM ở khối kinh doanh khác — chỉ liên kết, không lộ chi tiết (AS-A-11).</summary>
    public const string CrmLeadOtherBu = "CrmLeadOtherBU";

    public static readonly IReadOnlyList<string> All = new[] { EmployeeActive, EmployeeFormer, Student, Parent, Other, CrmLead, CrmLeadOtherBu };
}

/// <summary>Quy tắc kiểm tra trùng hồ sơ người (HRM-EMP-001 mục 3.1, DEC-EMP-02/03).</summary>
public class PartyDuplicateRule : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string Criteria { get; private set; } = string.Empty;
    public string Action { get; private set; } = DuplicateActions.Warn;
    public string? OverridePermission { get; private set; }
    public bool RequireReasonToIgnore { get; private set; }
    public string AppliesTo { get; private set; } = string.Empty;
    public string SearchIn { get; private set; } = string.Empty;
    public int SortOrder { get; private set; } = 100;
    public bool IsActive { get; private set; } = true;

    private readonly List<PartyDuplicateRuleOverride> _overrides = new();
    public IReadOnlyCollection<PartyDuplicateRuleOverride> Overrides => _overrides.AsReadOnly();

    private PartyDuplicateRule() { }

    public PartyDuplicateRule(string code, string name, string? description, IEnumerable<string> criteria, string action,
        string? overridePermission, bool requireReasonToIgnore, IEnumerable<string> appliesTo, IEnumerable<string> searchIn, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("DUPLICATE_RULE_CODE_REQUIRED", "Mã quy tắc không được để trống.");
        Code = code.Trim().ToUpperInvariant();
        Update(name, description, criteria, action, overridePermission, requireReasonToIgnore, appliesTo, searchIn, sortOrder);
    }

    /// <summary>Token tiêu chí như đã lưu (có thể kèm cửa sổ, ví dụ "Phone@60d").</summary>
    public IReadOnlyList<string> CriteriaList => Split(Criteria);

    /// <summary>Tiêu chí đã tách tên + cửa sổ thời gian (ngày).</summary>
    public IReadOnlyList<(string Name, int? WindowDays)> ParsedCriteria =>
        CriteriaList.Select(DuplicateCriteria.Parse).Where(p => p.HasValue).Select(p => p!.Value).ToList();
    public IReadOnlyList<string> AppliesToList => Split(AppliesTo);
    public IReadOnlyList<string> SearchInList => Split(SearchIn);

    public void Update(string name, string? description, IEnumerable<string> criteria, string action,
        string? overridePermission, bool requireReasonToIgnore, IEnumerable<string> appliesTo, IEnumerable<string> searchIn, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("DUPLICATE_RULE_NAME_REQUIRED", "Tên quy tắc không được để trống.");

        var criteriaList = NormalizeCriteria(criteria);
        if (criteriaList.Count == 0)
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_CRITERIA", "Quy tắc phải có ít nhất một tiêu chí.");
        var criteriaNames = criteriaList.Select(c => DuplicateCriteria.Parse(c)!.Value.Name).ToList();
        if (criteriaNames.Contains(DuplicateCriteria.DateOfBirth) && criteriaNames.Contains(DuplicateCriteria.BirthYear))
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_CRITERIA", "Không chọn cùng lúc Ngày sinh và Năm sinh.");

        var contexts = Normalize(appliesTo, DuplicateContexts.All, "DUPLICATE_RULE_INVALID_CONTEXT", "Ngữ cảnh áp dụng");
        if (contexts.Count == 0)
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_CONTEXT", "Chọn ít nhất một nơi áp dụng.");
        var groups = Normalize(searchIn, DuplicatePersonGroups.All, "DUPLICATE_RULE_INVALID_GROUP", "Nhóm tìm");
        if (groups.Count == 0)
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_GROUP", "Chọn ít nhất một nhóm người để tìm.");

        SetAction(action);
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        Criteria = string.Join(",", criteriaList);
        OverridePermission = string.IsNullOrWhiteSpace(overridePermission) ? null : overridePermission.Trim();
        RequireReasonToIgnore = requireReasonToIgnore;
        AppliesTo = string.Join(",", contexts);
        SearchIn = string.Join(",", groups);
        SortOrder = sortOrder;
        MarkUpdated();
    }

    public void SetAction(string action)
    {
        if (!DuplicateActions.All.Contains(action))
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_ACTION", "Mức xử lý chỉ được là Chặn, Cảnh báo hoặc Tắt.");
        Action = action;
        MarkUpdated();
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        MarkUpdated();
    }

    /// <summary>
    /// Pháp nhân ghi đè mức xử lý — chỉ được SIẾT (DEC-EMP-02): mức ghi đè phải mạnh hơn mức chung.
    /// Truyền null để bỏ ghi đè.
    /// </summary>
    public void SetLegalEntityOverride(Guid legalEntityId, string? action)
    {
        var existing = _overrides.FirstOrDefault(o => o.LegalEntityId == legalEntityId);
        if (action == null)
        {
            if (existing != null) _overrides.Remove(existing);
            MarkUpdated();
            return;
        }
        if (action != DuplicateActions.Warn && action != DuplicateActions.Block)
            throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_ACTION", "Mức ghi đè chỉ được là Chặn hoặc Cảnh báo.");
        if (DuplicateActions.Rank(action) <= DuplicateActions.Rank(Action))
            throw new BusinessRuleViolationException("DUPLICATE_RULE_OVERRIDE_LOOSER", "Pháp nhân chỉ được siết quy tắc (mức ghi đè phải mạnh hơn mức chung).");

        if (existing != null) existing.SetAction(action);
        else _overrides.Add(new PartyDuplicateRuleOverride(Id, legalEntityId, action));
        MarkUpdated();
    }

    /// <summary>Mức xử lý hiệu lực cho một pháp nhân (mạnh nhất giữa mức chung và mức ghi đè).</summary>
    public string EffectiveAction(Guid? legalEntityId)
    {
        if (!IsActive) return DuplicateActions.Off;
        var over = legalEntityId.HasValue ? _overrides.FirstOrDefault(o => o.LegalEntityId == legalEntityId.Value) : null;
        return over == null ? Action : DuplicateActions.Strongest(Action, over.Action);
    }

    private static IReadOnlyList<string> Split(string value) =>
        value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>Chuẩn hóa token tiêu chí "Tên[@Nd]": giữ thứ tự chuẩn theo tên, mỗi tên một lần.</summary>
    private static List<string> NormalizeCriteria(IEnumerable<string> values)
    {
        var parsed = new Dictionary<string, int?>();
        foreach (var raw in values ?? Array.Empty<string>())
        {
            var p = DuplicateCriteria.Parse(raw)
                    ?? throw new BusinessRuleViolationException("DUPLICATE_RULE_INVALID_CRITERIA",
                        $"Tiêu chí '{raw}' không hợp lệ (dạng Tên hoặc Tên@Nd, N từ 1 đến {DuplicateCriteria.MaxWindowDays}).");
            parsed.TryAdd(p.Name, p.WindowDays);
        }
        return DuplicateCriteria.All.Where(parsed.ContainsKey).Select(n => DuplicateCriteria.Format(n, parsed[n])).ToList();
    }

    private static List<string> Normalize(IEnumerable<string> values, IReadOnlyList<string> allowed, string errorCode, string label)
    {
        var result = new List<string>();
        foreach (var raw in values ?? Array.Empty<string>())
        {
            var match = allowed.FirstOrDefault(a => string.Equals(a, raw?.Trim(), StringComparison.OrdinalIgnoreCase));
            if (match == null)
                throw new BusinessRuleViolationException(errorCode, $"{label} '{raw}' không hợp lệ.");
            if (!result.Contains(match)) result.Add(match);
        }
        // Giữ thứ tự chuẩn để chuỗi lưu ổn định
        return allowed.Where(result.Contains).ToList();
    }
}

public class PartyDuplicateRuleOverride : BaseEntity
{
    public Guid RuleId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public string Action { get; private set; } = DuplicateActions.Block;

    private PartyDuplicateRuleOverride() { }

    internal PartyDuplicateRuleOverride(Guid ruleId, Guid legalEntityId, string action)
    {
        RuleId = ruleId;
        LegalEntityId = legalEntityId;
        Action = action;
    }

    internal void SetAction(string action)
    {
        Action = action;
        MarkUpdated();
    }
}

/// <summary>Quyết định của người dùng trước một kết quả trùng — dùng cho báo cáo "Hồ sơ nghi trùng".</summary>
public static class DuplicateDecisionTypes
{
    public const string NotSamePerson = "NotSamePerson";
    public const string OverrideBlock = "OverrideBlock";
    public const string UseExisting = "UseExisting";
    public const string Rehire = "Rehire";

    // CR-PARTY-01 — CRM
    /// <summary>Lead bị hợp nhất vào lead giữ lại.</summary>
    public const string MergeInto = "MergeInto";

    /// <summary>Ingest trùng: không tạo lead, ghi touchpoint vào lead có sẵn.</summary>
    public const string LinkTouchpoint = "LinkTouchpoint";

    /// <summary>Cùng người ở khối khác: tạo lead riêng và liên kết.</summary>
    public const string LinkOtherBu = "LinkOtherBU";

    /// <summary>Cảnh báo trùng trong cùng khối nhưng vẫn tạo lead (rule Warn) — đánh dấu nghi trùng.</summary>
    public const string FlagPossibleDuplicate = "FlagPossibleDuplicate";
}

public class PartyDuplicateDecision
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Context { get; private set; } = string.Empty;
    public string Decision { get; private set; } = string.Empty;
    /// <summary>Hồ sơ người bị khớp (ngữ cảnh HRM / CRM_CONVERT). Null khi khớp lead CRM.</summary>
    public Guid? MatchedPartyId { get; private set; }
    public Guid? ResultPartyId { get; private set; }

    /// <summary>Lead CRM bị khớp (CR-PARTY-01). Đúng một trong MatchedPartyId / MatchedLeadId có giá trị.</summary>
    public Guid? MatchedLeadId { get; private set; }

    /// <summary>Lead kết quả: lead mới tạo (LinkOtherBU / FlagPossibleDuplicate / OverrideBlock) hoặc lead giữ lại (MergeInto).</summary>
    public Guid? ResultLeadId { get; private set; }
    public string? RuleCodes { get; private set; }
    public string? Reason { get; private set; }
    public Guid? ActorUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PartyDuplicateDecision() { }

    /// <summary>Quyết định trên một lead CRM bị khớp.</summary>
    public static PartyDuplicateDecision ForLead(string context, string decision, Guid matchedLeadId, Guid? resultLeadId,
        IEnumerable<string> ruleCodes, string? reason, Guid? actorUserId)
    {
        var codes = string.Join(",", ruleCodes ?? Array.Empty<string>());
        return new PartyDuplicateDecision
        {
            Context = context,
            Decision = decision,
            MatchedLeadId = matchedLeadId,
            ResultLeadId = resultLeadId,
            RuleCodes = string.IsNullOrEmpty(codes) ? null : codes,
            Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(),
            ActorUserId = actorUserId
        };
    }

    public PartyDuplicateDecision(string context, string decision, Guid matchedPartyId, Guid? resultPartyId,
        IEnumerable<string> ruleCodes, string? reason, Guid? actorUserId)
    {
        Context = context;
        Decision = decision;
        MatchedPartyId = matchedPartyId;
        ResultPartyId = resultPartyId;
        var codes = string.Join(",", ruleCodes ?? Array.Empty<string>());
        RuleCodes = string.IsNullOrEmpty(codes) ? null : codes;
        Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        ActorUserId = actorUserId;
    }
}
