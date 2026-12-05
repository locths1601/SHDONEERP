namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Dữ kiện của một cơ hội dùng để đánh giá điều kiện stage (đã gộp giá trị người dùng nhập trong popup).</summary>
public class CrmGateFacts
{
    /// <summary>Khóa: mã trường viết thường (trường tĩnh hoặc fieldCode biểu mẫu) → đã có giá trị.</summary>
    public Dictionary<string, bool> FilledFields { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Kiểu nhập gợi ý cho popup theo mã trường (Number | Date | Text | Intake | Branch).</summary>
    public Dictionary<string, string> FieldInputTypes { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Nhãn hiển thị theo mã trường (trường tĩnh + nhãn trường biểu mẫu); thiếu thì dùng mã.</summary>
    public Dictionary<string, string> FieldLabels { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Mẫu checklist → số mục BẮT BUỘC chưa Done/Waived.</summary>
    public Dictionary<Guid, int> PendingMandatoryChecklistItems { get; } = new();

    /// <summary>Nhật ký tư vấn của lead + cơ hội: (Channel, CallOutcome).</summary>
    public List<(string Channel, string Outcome)> Activities { get; } = new();

    // ---- FEAT-23 / FEAT-22 (A5) ----

    /// <summary>Đã nạp dữ liệu gia đình (false = engine cũ / test A3: RequiredParticipant trả Skipped như AS-A-23).</summary>
    public bool HouseholdLoaded { get; set; }

    /// <summary>Vai trò có trong gia đình: Student (học sinh có họ tên), Parent, Payer, LegalGuardian, DecisionMaker.</summary>
    public HashSet<string> ParticipantRoles { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Học sinh có họ tên đầy đủ (BR-CRM-031: bắt buộc trước Won và trước stage có RequiredParticipant).</summary>
    public bool StudentHasName { get; set; }

    /// <summary>Đã nạp sổ đồng ý (false → ConsentGranted trả Skipped).</summary>
    public bool ConsentLoaded { get; set; }

    /// <summary>Mục đích đang được đồng ý (theo thương hiệu cơ hội) trên điểm liên lạc của gia đình.</summary>
    public HashSet<string> GrantedPurposes { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Won: vấn đề hiện thực hóa Party (thiếu tên / trùng hồ sơ cần quyết định) — không vượt được (BR-CRM-032).</summary>
    public List<string> PartyRealizationIssues { get; } = new();

    public string? IntakeStatus { get; set; }
    public bool HasIntake { get; set; }
    public bool ProgramRequiresIntake { get; set; }
    public string? SubmitterRelation { get; set; }
}

/// <summary>
/// Đánh giá điều kiện stage (FEAT-13, BR-CRM-026). Thuần logic.
/// - Exit của stage nguồn chỉ đánh giá khi tiến tới stage có thứ tự lớn hơn hoặc tới Won; không khi tới Lost hoặc lùi.
/// - Entry của stage đích luôn đánh giá.
/// - Ngầm định BR-CRM-016: tới Won khi chương trình bắt buộc kỳ nhập học thì phải có kỳ.
/// - RequiredParticipant / ConsentGranted đánh giá trên gia đình + sổ đồng ý (A5); chưa nạp dữ liệu → Skipped (AS-A-23).
/// - Ngầm định BR-CRM-031 / 032: tới Won phải có tên học sinh và hồ sơ Party hiện thực hóa được (không vượt được).
/// </summary>
public static class CrmStageGateRules
{
    public static List<CrmGateRequirementResultDto> Evaluate(
        CrmPipelineStageDto from,
        CrmPipelineStageDto to,
        IReadOnlyList<CrmStageRequirementDto> requirements,
        CrmGateFacts facts)
    {
        var forward = to.Category == CrmStageCategories.Won
                      || (to.Category != CrmStageCategories.Lost && to.DisplayOrder > from.DisplayOrder);

        var applicable = requirements
            .Where(r => (r.Kind == "Exit" && forward && SameStage(r.StageCode, from.StageCode))
                        || (r.Kind == "Entry" && SameStage(r.StageCode, to.StageCode)))
            .OrderBy(r => r.Kind == "Exit" ? 0 : 1).ThenBy(r => r.DisplayOrder);

        var results = applicable.Select(r => EvaluateOne(r, facts)).ToList();

        if (to.Category == CrmStageCategories.Won && facts.HouseholdLoaded && !facts.StudentHasName
            && !results.Any(r => r.RequirementType == CrmRequirementTypes.RequiredParticipant && r.Status == CrmGateStatuses.Fail))
        {
            results.Add(new CrmGateRequirementResultDto
            {
                StageCode = to.StageCode,
                Kind = "Entry",
                RequirementType = CrmRequirementTypes.RequiredParticipant,
                IsBlocking = true,
                Status = CrmGateStatuses.Fail,
                Message = "Bổ sung họ tên đầy đủ của học sinh (tab Gia đình) trước khi chốt (BR-CRM-031)."
            });
        }

        if (to.Category == CrmStageCategories.Won)
            foreach (var issue in facts.PartyRealizationIssues)
                results.Add(new CrmGateRequirementResultDto
                {
                    StageCode = to.StageCode,
                    Kind = "Entry",
                    RequirementType = CrmRequirementTypes.PartyRealization,
                    IsBlocking = true,
                    Status = CrmGateStatuses.Fail,
                    Message = issue
                });

        if (to.Category == CrmStageCategories.Won && facts.ProgramRequiresIntake && !facts.HasIntake)
        {
            results.Add(new CrmGateRequirementResultDto
            {
                StageCode = to.StageCode,
                Kind = "Entry",
                RequirementType = CrmRequirementTypes.RequiredField,
                FieldCode = "IntakeId",
                FieldInputType = "Intake",
                IsBlocking = true,
                Status = CrmGateStatuses.Fail,
                Message = "Chương trình bắt buộc kỳ nhập học: chọn kỳ trước khi chốt thành công (BR-CRM-016)."
            });
        }

        return results;
    }

    private static CrmGateRequirementResultDto EvaluateOne(CrmStageRequirementDto r, CrmGateFacts f)
    {
        var res = new CrmGateRequirementResultDto
        {
            StageCode = r.StageCode,
            Kind = r.Kind,
            RequirementType = r.RequirementType,
            IsBlocking = r.IsBlocking,
            FieldCode = r.FieldCode,
            ChecklistTemplateId = r.ChecklistTemplateId
        };

        bool? pass;
        string defaultMessage;
        switch (r.RequirementType)
        {
            case CrmRequirementTypes.RequiredField:
                pass = r.FieldCode is not null && f.FilledFields.GetValueOrDefault(r.FieldCode);
                res.FieldInputType = r.FieldCode is null ? "Text" : f.FieldInputTypes.GetValueOrDefault(r.FieldCode, "Text");
                defaultMessage = $"Nhập {(r.FieldCode is null ? "trường bắt buộc" : f.FieldLabels.GetValueOrDefault(r.FieldCode, r.FieldCode))}.";
                break;

            case CrmRequirementTypes.Checklist:
                var pending = r.ChecklistTemplateId is { } tid ? f.PendingMandatoryChecklistItems.GetValueOrDefault(tid, -1) : -1;
                pass = pending == 0;
                defaultMessage = pending < 0 ? "Mẫu checklist không còn tồn tại hoặc chưa xuất bản." : $"Còn {pending} mục checklist bắt buộc chưa hoàn tất.";
                break;

            case CrmRequirementTypes.RequiredActivity:
                var min = r.MinCount ?? 1;
                var count = f.Activities.Count(a =>
                    (string.IsNullOrEmpty(r.ActivityType) || string.Equals(a.Channel, r.ActivityType, StringComparison.OrdinalIgnoreCase))
                    && (string.IsNullOrEmpty(r.ActivityOutcome) || a.Outcome.StartsWith(r.ActivityOutcome, StringComparison.OrdinalIgnoreCase)));
                pass = count >= min;
                defaultMessage = $"Cần ít nhất {min} hoạt động {r.ActivityType}{(string.IsNullOrEmpty(r.ActivityOutcome) ? "" : $" ({r.ActivityOutcome})")}; hiện có {count}.";
                break;

            case CrmRequirementTypes.IntakeOpen:
                pass = f.HasIntake && f.IntakeStatus == "Open";
                res.FieldCode = "IntakeId";
                res.FieldInputType = "Intake";
                defaultMessage = f.HasIntake ? $"Kỳ nhập học đang ở trạng thái {f.IntakeStatus}, cần kỳ đang mở tuyển." : "Chọn kỳ nhập học đang mở tuyển.";
                break;

            case CrmRequirementTypes.RequiredParticipant:
                if (!f.HouseholdLoaded)
                {
                    pass = r.ParticipantRole == "Parent" && f.SubmitterRelation == "Parent" ? true : null;
                    defaultMessage = pass == true ? "Phụ huynh là người liên hệ." : $"Chưa kiểm tra được vai trò {r.ParticipantRole} — không chặn.";
                    break;
                }
                var roleOk = f.ParticipantRoles.Contains(r.ParticipantRole ?? string.Empty);
                pass = roleOk && f.StudentHasName;
                defaultMessage = !f.StudentHasName
                    ? "Bổ sung họ tên đầy đủ của học sinh trong tab Gia đình."
                    : $"Bổ sung {ParticipantRoleLabel(r.ParticipantRole)} trong tab Gia đình.";
                // Tên học sinh thiếu luôn báo đúng nguyên nhân (thông báo cấu hình chỉ nói về vai trò)
                if (pass == false && !f.StudentHasName)
                {
                    res.Status = CrmGateStatuses.Fail;
                    res.Message = defaultMessage;
                    return res;
                }
                break;

            case CrmRequirementTypes.ConsentGranted:
                if (!f.ConsentLoaded)
                {
                    pass = null;
                    defaultMessage = $"Chưa kiểm tra được đồng ý {r.ConsentPurposeCode} — không chặn.";
                    break;
                }
                pass = r.ConsentPurposeCode is not null && f.GrantedPurposes.Contains(r.ConsentPurposeCode);
                defaultMessage = $"Cần ghi nhận khách đồng ý mục đích {r.ConsentPurposeCode} (panel Đồng ý liên lạc).";
                break;

            default:
                pass = null;
                defaultMessage = $"Loại điều kiện {r.RequirementType} chưa được hỗ trợ.";
                break;
        }

        res.Status = pass switch { true => CrmGateStatuses.Pass, false => CrmGateStatuses.Fail, null => CrmGateStatuses.Skipped };
        if (pass is null)
            res.IsBlocking = false;
        res.Message = pass == false && !string.IsNullOrWhiteSpace(r.Message) ? r.Message! : defaultMessage;
        return res;
    }

    public static string ParticipantRoleLabel(string? role) => role switch
    {
        "Parent" => "thông tin phụ huynh (bố / mẹ / người giám hộ)",
        "Payer" => "người chi trả",
        "LegalGuardian" => "người giám hộ hợp pháp",
        "DecisionMaker" => "người quyết định",
        "Student" => "họ tên học sinh",
        _ => $"vai trò {role}"
    };

    private static bool SameStage(string a, string b) => string.Equals(a?.Trim(), b?.Trim(), StringComparison.OrdinalIgnoreCase);
}
