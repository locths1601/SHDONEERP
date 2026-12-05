using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// Bộ quy tắc trùng CRM mặc định (§6.6) — trùng khớp seed của migration 0088. Chỉ dùng khi DB chưa có quy tắc CRM nào,
/// để hành vi không thấp hơn v1 (BR-CRM-001: cùng số, cùng khối, lead còn mở, tương tác trong 60 ngày).
/// </summary>
public static class CrmDuplicateDefaults
{
    public const int WindowDays = 60;

    public static IReadOnlyList<PartyDuplicateRule> Rules() => new List<PartyDuplicateRule>
    {
        new("CRM_LEAD_PHONE_SAME_BU", "CRM — trùng SĐT trong cùng khối", "Lead còn mở cùng khối, tương tác trong 60 ngày.",
            new[] { $"{DuplicateCriteria.Phone}@{WindowDays}d" }, DuplicateActions.Block, CrmDuplicatePermissions.DuplicateOverride, true,
            new[] { DuplicateContexts.CrmLeadIngest, DuplicateContexts.CrmLeadCreate }, new[] { DuplicatePersonGroups.CrmLead }, 110),
        new("CRM_LEAD_EMAIL_SAME_BU", "CRM — trùng email trong cùng khối", null,
            new[] { DuplicateCriteria.Email }, DuplicateActions.Warn, null, false,
            new[] { DuplicateContexts.CrmLeadIngest, DuplicateContexts.CrmLeadCreate }, new[] { DuplicatePersonGroups.CrmLead }, 120),
        new("CRM_LEAD_PHONE_OTHER_BU", "CRM — cùng SĐT ở khối khác", "Tạo lead riêng và liên kết cùng người (AS-A-11).",
            new[] { DuplicateCriteria.Phone }, DuplicateActions.Warn, null, false,
            new[] { DuplicateContexts.CrmLeadIngest, DuplicateContexts.CrmLeadCreate }, new[] { DuplicatePersonGroups.CrmLeadOtherBu }, 130)
    };
}
