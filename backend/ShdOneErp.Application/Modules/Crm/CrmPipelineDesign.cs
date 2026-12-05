using System.Text.Json;
using System.Text.RegularExpressions;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Hằng số loại stage / requirement dùng chung cho validator, compiler, service.</summary>
public static class CrmStageCategories
{
    public const string Open = "Open";
    public const string OnHold = "OnHold";
    public const string Won = "Won";
    public const string Lost = "Lost";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Open, OnHold, Won, Lost };
    public static bool IsTerminal(string category) => category is Won or Lost;
}

public static class CrmRequirementTypes
{
    public const string RequiredField = "RequiredField";
    public const string Checklist = "Checklist";
    public const string RequiredActivity = "RequiredActivity";
    public const string RequiredParticipant = "RequiredParticipant";
    public const string IntakeOpen = "IntakeOpen";
    public const string ConsentGranted = "ConsentGranted";

    /// <summary>Điều kiện ngầm khi Won (BR-CRM-032): hồ sơ Party của gia đình — hệ thống sinh, không cấu hình được, không vượt được.</summary>
    public const string PartyRealization = "PartyRealization";

    public static readonly IReadOnlySet<string> All = new HashSet<string>
    {
        RequiredField, Checklist, RequiredActivity, RequiredParticipant, IntakeOpen, ConsentGranted
    };

    public static readonly IReadOnlySet<string> ParticipantRoles = new HashSet<string> { "Payer", "LegalGuardian", "DecisionMaker", "Parent", "Student" };
}

/// <summary>
/// Kiểm tra cấu hình một phiên bản pipeline (BR-CRM-018..021, 023; guardrail AS-A-03).
/// Thuần logic, không truy cập DB: dữ liệu ngoài (field của form, category đã từng xuất bản) truyền vào.
/// </summary>
public static partial class CrmPipelineValidator
{
    /// <summary>
    /// Lỗi vi phạm ràng buộc DB (CHECK / UNIQUE / FK của migration 0071): chặn cả khi lưu nháp.
    /// Các lỗi khác (thiếu stage Won/Lost, chưa có stage khởi đầu, không đến được…) chỉ chặn khi gửi duyệt / xuất bản.
    /// </summary>
    public static readonly IReadOnlySet<string> BlockingOnSave = new HashSet<string>
    {
        "INVALID_TRANSITION_MODE", "INVALID_STAGE_CODE", "DUPLICATE_STAGE_CODE", "INVALID_STAGE_NAME", "INVALID_CATEGORY",
        "INVALID_PROBABILITY", "INITIAL_NOT_OPEN", "MULTIPLE_INITIAL_STAGES", "GUIDANCE_TOO_LONG", "INVALID_ROTTING",
        "TOO_MANY_STAGES", "TOO_MANY_KEY_FIELDS", "REQUIREMENT_UNKNOWN_STAGE", "INVALID_REQUIREMENT_KIND", "INVALID_REQUIREMENT",
        "TRANSITION_UNKNOWN_STAGE", "TRANSITION_SELF", "TRANSITION_FROM_TERMINAL", "DUPLICATE_ACTION_CODE"
    };

    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,39}$")]
    private static partial Regex StageCodePattern();

    public static CrmPipelineValidationResultDto Validate(
        string transitionMode,
        IReadOnlyList<CrmPipelineStageDto> stages,
        IReadOnlyList<CrmStageRequirementDto> requirements,
        IReadOnlyList<CrmStageTransitionDto> transitions,
        IReadOnlySet<string> formFieldCodes,
        IReadOnlyDictionary<string, string> previouslyPublishedCategories)
    {
        var r = new CrmPipelineValidationResultDto();
        void Err(string code, string msg, string? stage = null) => r.Errors.Add(new() { Code = code, Message = msg, StageCode = stage });
        void Warn(string code, string msg, string? stage = null) => r.Warnings.Add(new() { Code = code, Message = msg, StageCode = stage });

        if (transitionMode is not ("Free" or "Strict"))
            Err("INVALID_TRANSITION_MODE", "Chế độ chuyển stage phải là Free hoặc Strict.");

        // --- Stage
        if (stages.Count == 0)
        {
            Err("NO_STAGES", "Pipeline phải có ít nhất một stage.");
            return r;
        }
        if (stages.Count > CrmPipelineLimits.MaxStages)
            Err("TOO_MANY_STAGES", $"Tối đa {CrmPipelineLimits.MaxStages} stage mỗi pipeline (hiện có {stages.Count}).");

        var codes = new HashSet<string>();
        foreach (var s in stages)
        {
            var code = (s.StageCode ?? string.Empty).Trim().ToUpperInvariant();
            if (!StageCodePattern().IsMatch(code))
                Err("INVALID_STAGE_CODE", $"Mã stage '{s.StageCode}' phải bắt đầu bằng chữ, chỉ gồm A-Z, 0-9, _ (2–40 ký tự).", code);
            else if (!codes.Add(code))
                Err("DUPLICATE_STAGE_CODE", $"Mã stage '{code}' bị trùng.", code);

            if (string.IsNullOrWhiteSpace(s.Name) || s.Name.Trim().Length > 150)
                Err("INVALID_STAGE_NAME", $"Stage {code}: tên bắt buộc, tối đa 150 ký tự.", code);
            if (!CrmStageCategories.All.Contains(s.Category))
            {
                Err("INVALID_CATEGORY", $"Stage {code}: loại phải là Open, OnHold, Won hoặc Lost.", code);
                continue;
            }

            var probOk = s.Category switch
            {
                CrmStageCategories.Won => s.DefaultProbability == 100,
                CrmStageCategories.Lost => s.DefaultProbability == 0,
                _ => s.DefaultProbability is >= 1 and <= 99
            };
            if (!probOk)
                Err("INVALID_PROBABILITY", $"Stage {code}: xác suất Won = 100, Lost = 0, Open/OnHold trong 1–99.", code);

            if (s.IsInitial && s.Category != CrmStageCategories.Open)
                Err("INITIAL_NOT_OPEN", $"Stage khởi đầu {code} phải thuộc loại Open.", code);
            if (s.KeyFieldCodes.Count > CrmPipelineLimits.MaxKeyFields)
                Err("TOO_MANY_KEY_FIELDS", $"Stage {code}: tối đa {CrmPipelineLimits.MaxKeyFields} trường chính.", code);
            foreach (var f in s.KeyFieldCodes.Where(f => !IsKnownField(f, formFieldCodes)))
                Err("UNKNOWN_FIELD", $"Stage {code}: trường chính '{f}' không có trong danh sách trường tĩnh hoặc biểu mẫu của pipeline.", code);
            if (s.GuidanceMarkdown is { Length: > CrmPipelineLimits.MaxGuidanceLength })
                Err("GUIDANCE_TOO_LONG", $"Stage {code}: hướng dẫn tối đa {CrmPipelineLimits.MaxGuidanceLength} ký tự.", code);
            if (s.RottingDays is <= 0)
                Err("INVALID_ROTTING", $"Stage {code}: số ngày 'không hoạt động' phải lớn hơn 0.", code);

            // BR-CRM-023: mã đã từng xuất bản không được đổi nghĩa (loại stage)
            if (previouslyPublishedCategories.TryGetValue(code, out var oldCategory) && oldCategory != s.Category)
                Err("STAGE_CODE_MEANING_CHANGED",
                    $"Mã {code} đã từng xuất bản với loại {oldCategory}; đổi loại thì phải đổi mã stage để báo cáo xuyên phiên bản không sai.", code);
        }

        var initials = stages.Count(s => s.IsInitial);
        if (initials == 0)
            Err("NO_INITIAL_STAGE", "Chọn một stage khởi đầu.");
        else if (initials > 1)
            Err("MULTIPLE_INITIAL_STAGES", "Chỉ được có một stage khởi đầu.");
        if (!stages.Any(s => s.Category == CrmStageCategories.Won))
            Err("NO_WON_STAGE", "Pipeline phải có ít nhất một stage Thành công (Won).");
        if (!stages.Any(s => s.Category == CrmStageCategories.Lost))
            Err("NO_LOST_STAGE", "Pipeline phải có ít nhất một stage Thất bại (Lost).");

        var stageByCode = stages
            .GroupBy(s => (s.StageCode ?? string.Empty).Trim().ToUpperInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        // --- Requirement (BR-CRM-021)
        foreach (var group in requirements.GroupBy(q => (q.StageCode ?? string.Empty).Trim().ToUpperInvariant()))
        {
            if (!stageByCode.ContainsKey(group.Key))
            {
                Err("REQUIREMENT_UNKNOWN_STAGE", $"Điều kiện trỏ tới stage không tồn tại: {group.Key}.", group.Key);
                continue;
            }
            if (group.Count() > CrmPipelineLimits.MaxRequirementsPerStage)
                Err("TOO_MANY_REQUIREMENTS", $"Stage {group.Key}: tối đa {CrmPipelineLimits.MaxRequirementsPerStage} điều kiện.", group.Key);

            foreach (var q in group)
            {
                if (q.Kind is not ("Entry" or "Exit"))
                    Err("INVALID_REQUIREMENT_KIND", $"Stage {group.Key}: điều kiện phải là Entry hoặc Exit.", group.Key);
                if (q.RequirementType == CrmRequirementTypes.RequiredField && !string.IsNullOrWhiteSpace(q.FieldCode)
                    && !IsKnownField(q.FieldCode, formFieldCodes))
                    Err("UNKNOWN_FIELD", $"Stage {group.Key}: trường bắt buộc '{q.FieldCode}' không có trong danh sách trường tĩnh hoặc biểu mẫu của pipeline.", group.Key);

                var problem = q.RequirementType switch
                {
                    CrmRequirementTypes.RequiredField when string.IsNullOrWhiteSpace(q.FieldCode) => "cần mã trường",
                    CrmRequirementTypes.Checklist when q.ChecklistTemplateId is null => "cần mẫu checklist",
                    CrmRequirementTypes.RequiredActivity when string.IsNullOrWhiteSpace(q.ActivityType) => "cần loại hoạt động",
                    CrmRequirementTypes.RequiredActivity when q.MinCount is < 1 => "số lần tối thiểu phải ≥ 1",
                    CrmRequirementTypes.RequiredParticipant when q.ParticipantRole is null || !CrmRequirementTypes.ParticipantRoles.Contains(q.ParticipantRole)
                        => "vai trò phải là Payer, LegalGuardian, DecisionMaker hoặc Parent",
                    CrmRequirementTypes.ConsentGranted when string.IsNullOrWhiteSpace(q.ConsentPurposeCode) => "cần mã mục đích đồng ý",
                    _ when !CrmRequirementTypes.All.Contains(q.RequirementType) => $"loại '{q.RequirementType}' không được hỗ trợ",
                    _ => null
                };
                if (problem is not null)
                    Err("INVALID_REQUIREMENT", $"Stage {group.Key}: điều kiện {q.RequirementType} {problem}.", group.Key);

                if (q.Kind == "Exit" && stageByCode.TryGetValue(group.Key, out var st) && CrmStageCategories.IsTerminal(st.Category))
                    Warn("EXIT_ON_TERMINAL", $"Stage {group.Key} là stage kết thúc nên điều kiện Exit sẽ không bao giờ được đánh giá.", group.Key);
            }
        }

        // --- Transition
        if (transitionMode == "Strict")
        {
            foreach (var t in transitions)
            {
                var from = (t.FromStageCode ?? string.Empty).Trim().ToUpperInvariant();
                var to = (t.ToStageCode ?? string.Empty).Trim().ToUpperInvariant();
                if (!stageByCode.TryGetValue(from, out var fromStage) || !stageByCode.ContainsKey(to))
                    Err("TRANSITION_UNKNOWN_STAGE", $"Bước chuyển {from} → {to} trỏ tới stage không tồn tại.", from);
                else if (from == to)
                    Err("TRANSITION_SELF", $"Bước chuyển {from} → {to} không hợp lệ.", from);
                else if (CrmStageCategories.IsTerminal(fromStage.Category))
                    Err("TRANSITION_FROM_TERMINAL", $"Không có bước chuyển từ stage kết thúc {from}.", from);
            }

            foreach (var dup in transitions
                         .Where(t => !string.IsNullOrWhiteSpace(t.ActionCode))
                         .GroupBy(t => (From: t.FromStageCode.Trim().ToUpperInvariant(), Action: t.ActionCode!.Trim().ToUpperInvariant()))
                         .Where(g => g.Count() > 1))
                Err("DUPLICATE_ACTION_CODE", $"Stage {dup.Key.From}: mã hành động {dup.Key.Action} bị trùng.", dup.Key.From);

            if (r.Errors.Count == 0)
                CheckStrictReachability(stages, transitions, Err);
        }
        else if (transitions.Count > 0)
        {
            Warn("TRANSITIONS_IGNORED", "Chế độ Free tự sinh mọi bước chuyển; danh sách bước chuyển đã khai báo sẽ bị bỏ qua.");
        }

        if (r.Errors.Count == 0)
        {
            r.CompiledTransitionCount = CrmPipelineCompiler.BuildTransitions(transitionMode, stages, transitions).Count;
            if (r.CompiledTransitionCount > CrmPipelineLimits.MaxCompiledTransitions)
                Err("TOO_MANY_TRANSITIONS",
                    $"Pipeline sinh {r.CompiledTransitionCount} bước chuyển (tối đa {CrmPipelineLimits.MaxCompiledTransitions}). Giảm số stage hoặc dùng chế độ Strict.");
        }

        if (!stages.Any(s => s.Category == CrmStageCategories.Open && !s.IsInitial) && stages.Count > 0)
            Warn("ONLY_INITIAL_OPEN", "Pipeline chỉ có stage khởi đầu là stage mở; cân nhắc thêm các bước tư vấn trung gian.");

        return r;
    }

    private static void CheckStrictReachability(
        IReadOnlyList<CrmPipelineStageDto> stages,
        IReadOnlyList<CrmStageTransitionDto> transitions,
        Action<string, string, string?> err)
    {
        var compiled = CrmPipelineCompiler.BuildTransitions("Strict", stages, transitions);
        var edges = compiled.GroupBy(t => t.From).ToDictionary(g => g.Key, g => g.Select(t => t.To).ToList());
        var initial = stages.First(s => s.IsInitial).StageCode.Trim().ToUpperInvariant();

        // BR-CRM-019: mọi stage không kết thúc đến được từ stage khởi đầu…
        var reachable = new HashSet<string> { initial };
        var queue = new Queue<string>(reachable);
        while (queue.Count > 0)
        {
            var cur = queue.Dequeue();
            foreach (var next in edges.GetValueOrDefault(cur) ?? new List<string>())
                if (reachable.Add(next))
                    queue.Enqueue(next);
        }

        var wonCodes = stages.Where(s => s.Category == CrmStageCategories.Won).Select(s => s.StageCode.Trim().ToUpperInvariant()).ToHashSet();
        foreach (var s in stages.Where(s => !CrmStageCategories.IsTerminal(s.Category)))
        {
            var code = s.StageCode.Trim().ToUpperInvariant();
            if (!reachable.Contains(code))
                err("STAGE_UNREACHABLE", $"Stage {code} không đến được từ stage khởi đầu {initial}.", code);

            // …và từ đó đến được ít nhất một stage Won.
            var seen = new HashSet<string> { code };
            var q2 = new Queue<string>(seen);
            var canWin = false;
            while (q2.Count > 0 && !canWin)
            {
                var cur = q2.Dequeue();
                foreach (var next in edges.GetValueOrDefault(cur) ?? new List<string>())
                {
                    if (wonCodes.Contains(next)) { canWin = true; break; }
                    if (seen.Add(next)) q2.Enqueue(next);
                }
            }
            if (!canWin)
                err("STAGE_CANNOT_WIN", $"Từ stage {code} không có đường tới stage Thành công.", code);
        }
    }

    private static bool IsKnownField(string fieldCode, IReadOnlySet<string> formFieldCodes) =>
        CrmStaticFields.All.Contains(fieldCode) || formFieldCodes.Contains(fieldCode.Trim().ToLowerInvariant());
}

/// <summary>
/// Biên dịch phiên bản pipeline thành DefinitionJson của workflow engine FND-03 (§6.2).
/// - Stage khởi đầu → stateType 1; Open/OnHold → 2; Won → 3 (TerminalApproved); Lost → 4 (TerminalRejected).
/// - Free: mọi cặp stage không kết thúc (MOVE_&lt;TO&gt;), cộng mọi stage không kết thúc → Won (WIN_) và → Lost (LOSE_).
/// - Strict: chỉ bước chuyển khai báo, luôn tự thêm LOSE_* từ mọi stage không kết thúc.
/// - Không gắn requiredPermission (giống CRM_LEAD_LIFECYCLE, AS-A-13): CRM service là cổng phân quyền.
/// - Điều kiện stage (requirement) KHÔNG nằm trong JSON; CRM đánh giá trước khi gọi engine (A3).
/// </summary>
public static class CrmPipelineCompiler
{
    public sealed record CompiledTransition(string From, string To, string Action, bool RequiresComment, int TargetStatus);

    public static string DefaultActionCode(string toStageCode, string toCategory) => toCategory switch
    {
        CrmStageCategories.Won => $"WIN_{toStageCode}",
        CrmStageCategories.Lost => $"LOSE_{toStageCode}",
        _ => $"MOVE_{toStageCode}"
    };

    public static IReadOnlyList<CompiledTransition> BuildTransitions(
        string transitionMode,
        IReadOnlyList<CrmPipelineStageDto> stages,
        IReadOnlyList<CrmStageTransitionDto> declared)
    {
        var norm = stages.Select(s => (Code: s.StageCode.Trim().ToUpperInvariant(), s.Category)).ToList();
        var category = norm.ToDictionary(s => s.Code, s => s.Category);
        var nonTerminal = norm.Where(s => !CrmStageCategories.IsTerminal(s.Category)).Select(s => s.Code).ToList();
        var lost = norm.Where(s => s.Category == CrmStageCategories.Lost).Select(s => s.Code).ToList();
        var result = new List<CompiledTransition>();
        var seen = new HashSet<(string, string)>();

        void Add(string from, string to, string? action, bool requiresComment)
        {
            if (from == to || !seen.Add((from, to))) return;
            var toCat = category[to];
            result.Add(new CompiledTransition(from, to,
                string.IsNullOrWhiteSpace(action) ? DefaultActionCode(to, toCat) : action.Trim().ToUpperInvariant(),
                requiresComment || toCat == CrmStageCategories.Lost,
                toCat switch { CrmStageCategories.Won => 2, CrmStageCategories.Lost => 3, _ => 1 }));
        }

        if (transitionMode == "Strict")
        {
            foreach (var t in declared)
            {
                var from = t.FromStageCode.Trim().ToUpperInvariant();
                var to = t.ToStageCode.Trim().ToUpperInvariant();
                if (category.ContainsKey(from) && category.ContainsKey(to) && !CrmStageCategories.IsTerminal(category[from]))
                    Add(from, to, t.ActionCode, t.RequiresComment);
            }
            foreach (var from in nonTerminal)
                foreach (var to in lost)
                    Add(from, to, null, true);
        }
        else
        {
            foreach (var from in nonTerminal)
                foreach (var to in norm.Select(s => s.Code))
                    Add(from, to, null, false);
        }

        return result;
    }

    public static string Compile(
        string transitionMode,
        IReadOnlyList<CrmPipelineStageDto> stages,
        IReadOnlyList<CrmStageTransitionDto> declared)
    {
        var initial = stages.Single(s => s.IsInitial).StageCode.Trim().ToUpperInvariant();
        var schema = new
        {
            version = 1,
            initialState = initial,
            states = stages.OrderBy(s => s.DisplayOrder).Select(s =>
            {
                var code = s.StageCode.Trim().ToUpperInvariant();
                return new
                {
                    code,
                    name = s.Name.Trim(),
                    stateType = code == initial ? 1 : s.Category switch
                    {
                        CrmStageCategories.Won => 3,
                        CrmStageCategories.Lost => 4,
                        _ => 2
                    }
                };
            }),
            transitions = BuildTransitions(transitionMode, stages, declared).Select((t, i) => new
            {
                id = $"p{i + 1:D3}",
                fromState = t.From,
                toState = t.To,
                action = t.Action,
                targetStatus = t.TargetStatus,
                requiresComment = t.RequiresComment
            })
        };
        return JsonSerializer.Serialize(schema);
    }
}

/// <summary>Mẫu pipeline (§11.1) thay cho seed SQL phụ thuộc mã khối: admin chọn mẫu khi tạo pipeline.</summary>
public static class CrmPipelineTemplates
{
    private static CrmPipelineStageDto S(string code, string name, string category, int prob, int order, bool initial = false,
        string? guidance = null, string? color = null, params string[] keyFields) => new()
    {
        StageCode = code, Name = name, Category = category, DefaultProbability = prob, DisplayOrder = order,
        IsInitial = initial, GuidanceMarkdown = guidance, ColorToken = color, KeyFieldCodes = keyFields.ToList()
    };

    private static CrmStageRequirementDto Field(string stage, string field, string kind = "Entry") => new()
    {
        StageCode = stage, Kind = kind, RequirementType = CrmRequirementTypes.RequiredField, FieldCode = field, IsBlocking = true
    };

    public static readonly IReadOnlyList<CrmPipelineTemplateDto> All = new List<CrmPipelineTemplateDto>
    {
        new()
        {
            Code = "STARTER",
            Name = "Khởi đầu trống",
            Description = "Ba stage tối thiểu: Mới, Thành công, Thất bại. Tự thêm các bước tư vấn.",
            SuggestedPipelineCode = "NEW_PIPELINE",
            Stages =
            {
                S("NEW", "Mới", "Open", 10, 1, initial: true, color: "blue"),
                S("WON", "Thành công", "Won", 100, 90, color: "green"),
                S("LOST", "Thất bại", "Lost", 0, 99, color: "red")
            }
        },
        new()
        {
            Code = "CRM_DEFAULT",
            Name = "Mặc định (theo CRM v1)",
            Description = "Tái hiện phễu 6 bước của đặc tả CRM v1.",
            SuggestedPipelineCode = "CRM_DEFAULT",
            Stages =
            {
                S("DISCOVERY", "Khảo sát & định hướng", "Open", 10, 1, initial: true, color: "blue"),
                S("VALUE_PROPOSITION", "Đề xuất lộ trình", "Open", 25, 2, color: "indigo"),
                S("PROPOSAL_SENT", "Đã gửi báo giá", "Open", 50, 3, color: "violet"),
                S("NEGOTIATION", "Đàm phán", "Open", 75, 4, color: "amber"),
                S("CONTRACT_SIGNED", "Đã ký hợp đồng", "Won", 100, 90, color: "green"),
                S("CLOSED_LOST", "Thất bại", "Lost", 0, 99, color: "red")
            }
        },
        new()
        {
            Code = "KR_D41_B2C",
            Name = "Du học Hàn Quốc hệ tiếng D4-1",
            Description = "Khảo sát → Lộ trình & chọn trường → Kiểm tra điều kiện → Báo giá → Đàm phán → Ký hợp đồng.",
            SuggestedPipelineCode = "KR_D41_B2C",
            Stages =
            {
                S("SURVEY", "Khảo sát nhu cầu", "Open", 10, 1, initial: true, color: "blue",
                    guidance: "Gọi trong 15 phút đầu. Xác nhận năm tốt nghiệp, mục tiêu học tiếng, khả năng tài chính sơ bộ."),
                S("ROADMAP", "Tư vấn lộ trình & chọn trường", "Open", 25, 2, color: "indigo",
                    guidance: "Đề xuất 2–3 trường phù hợp GPA và vùng; mời phụ huynh cùng tham gia."),
                S("ELIGIBILITY", "Kiểm tra điều kiện", "Open", 40, 3, color: "violet",
                    guidance: "Kiểm tra GPA 3 năm THPT, số buổi nghỉ, năm trống và chứng minh tài chính."),
                S("QUOTE", "Báo giá", "Open", 55, 4, color: "amber", keyFields: new[] { "EstimatedValue", "IntakeId" }),
                S("NEGOTIATION", "Đàm phán", "Open", 75, 5, color: "orange"),
                S("ON_HOLD", "Tạm dừng", "OnHold", 20, 6, color: "slate"),
                S("CONTRACT_SIGNED", "Đã ký hợp đồng", "Won", 100, 90, color: "green"),
                S("LOST", "Thất bại", "Lost", 0, 99, color: "red")
            },
            Requirements =
            {
                new() { StageCode = "SURVEY", Kind = "Exit", RequirementType = CrmRequirementTypes.RequiredActivity, ActivityType = "PhoneCall", ActivityOutcome = "Connected", MinCount = 1, IsBlocking = true, Message = "Cần ít nhất một cuộc gọi nói chuyện được với khách." },
                new() { StageCode = "ROADMAP", Kind = "Entry", RequirementType = CrmRequirementTypes.RequiredParticipant, ParticipantRole = "Parent", IsBlocking = false, Message = "Nên có thông tin phụ huynh trước khi tư vấn lộ trình." },
                new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = CrmRequirementTypes.IntakeOpen, IsBlocking = true, Message = "Chọn kỳ nhập học đang mở trước khi báo giá." },
                Field("QUOTE", "EstimatedValue"),
                new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = CrmRequirementTypes.RequiredParticipant, ParticipantRole = "Payer", IsBlocking = true, Message = "Xác định người chi trả trước khi báo giá." },
                new() { StageCode = "CONTRACT_SIGNED", Kind = "Entry", RequirementType = CrmRequirementTypes.ConsentGranted, ConsentPurposeCode = "SHARE_WITH_PARTNER_INSTITUTION", IsBlocking = true, Message = "Cần đồng ý chia sẻ hồ sơ với trường đối tác." }
            }
        },
        new()
        {
            Code = "DE_AUSB_B2C",
            Name = "Du học nghề Đức (Ausbildung)",
            Description = "Chu kỳ 6–12 tháng qua giai đoạn học tiếng B1 và tìm doanh nghiệp.",
            SuggestedPipelineCode = "DE_AUSB_B2C",
            Stages =
            {
                S("SURVEY", "Khảo sát nhu cầu", "Open", 10, 1, initial: true, color: "blue"),
                S("LANGUAGE_ASSESSMENT", "Đánh giá tiếng Đức đầu vào", "Open", 20, 2, color: "indigo"),
                S("ENROLLED_GERMAN_COURSE", "Đang học tiếng Đức", "Open", 35, 3, color: "violet"),
                S("B1_ACHIEVED", "Đạt B1", "Open", 50, 4, color: "teal"),
                S("EMPLOYER_MATCHING", "Kết nối doanh nghiệp", "Open", 65, 5, color: "amber"),
                S("QUOTE", "Báo giá", "Open", 80, 6, color: "orange", keyFields: new[] { "EstimatedValue" }),
                S("CONTRACT_SIGNED", "Đã ký hợp đồng", "Won", 100, 90, color: "green"),
                S("LOST", "Thất bại", "Lost", 0, 99, color: "red")
            },
            Requirements = { Field("QUOTE", "EstimatedValue") }
        },
        new()
        {
            Code = "PARTNER_AGENT_B2B",
            Name = "Đối tác / đại lý (B2B)",
            Description = "Tiếp cận → Thẩm định → Đàm phán hoa hồng → Ký thỏa thuận hợp tác.",
            SuggestedPipelineCode = "PARTNER_AGENT_B2B",
            Stages =
            {
                S("PROSPECTING", "Tiếp cận", "Open", 10, 1, initial: true, color: "blue"),
                S("DUE_DILIGENCE", "Thẩm định đối tác", "Open", 30, 2, color: "indigo"),
                S("COMMISSION_NEGOTIATION", "Đàm phán hoa hồng", "Open", 60, 3, color: "amber"),
                S("AGREEMENT_SIGNED", "Đã ký thỏa thuận", "Won", 100, 90, color: "green"),
                S("LOST", "Thất bại", "Lost", 0, 99, color: "red")
            }
        }
    };

    public static CrmPipelineTemplateDto? Find(string? code) =>
        code is null ? null : All.FirstOrDefault(t => string.Equals(t.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));
}
