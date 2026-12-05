using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// Đánh giá quy tắc trùng cho lead CRM (FEAT-34, CR-PARTY-01) — C# thuần, không truy cập DB.
/// Dùng chung bảng Party_DuplicateRules với HRM: ngữ cảnh CRM_LEAD_*, nhóm tìm CrmLead (cùng khối) / CrmLeadOtherBU.
/// - Nhóm CrmLead chỉ gồm lead còn mở (New / Assigned / Contacted / Qualified); lead đã đóng cùng số → lead mới là tái tiếp cận.
/// - Tiêu chí hỗ trợ trên lead: Phone (E.164), Email. Cửa sổ "@Nd" so với mốc tương tác gần nhất (hoặc ngày tạo).
/// </summary>
public static class CrmDuplicateEvaluator
{
    public static readonly IReadOnlySet<string> ActiveStatuses = new HashSet<string>
    {
        CrmLeadStatuses.New, CrmLeadStatuses.Assigned, CrmLeadStatuses.Contacted, CrmLeadStatuses.Qualified
    };

    public sealed record Match(
        CrmLeadDuplicateCandidate Candidate,
        string Group,
        string Action,
        IReadOnlyList<PartyDuplicateRule> Rules,
        IReadOnlyList<string> MatchedFields);

    public static IReadOnlyList<Match> Evaluate(
        IEnumerable<PartyDuplicateRule> rules,
        string context,
        Guid legalEntityId,
        Guid businessUnitId,
        string? phoneE164,
        string? email,
        DateTime nowUtc,
        IEnumerable<CrmLeadDuplicateCandidate> candidates)
    {
        var applicable = rules
            .Where(r => r.IsActive && r.AppliesToList.Contains(context))
            .Select(r => (Rule: r, Action: r.EffectiveAction(legalEntityId)))
            .Where(x => x.Action != DuplicateActions.Off)
            .OrderBy(x => x.Rule.SortOrder)
            .ToList();
        var normalizedEmail = string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();

        var result = new List<Match>();
        foreach (var c in candidates)
        {
            string group;
            if (c.BusinessUnitId == businessUnitId)
            {
                if (!ActiveStatuses.Contains(c.Status)) continue;
                group = DuplicatePersonGroups.CrmLead;
            }
            else
            {
                group = DuplicatePersonGroups.CrmLeadOtherBu;
            }

            var reference = c.LastInteractedAtUtc ?? c.CreatedAtUtc;
            var hits = applicable
                .Where(x => x.Rule.SearchInList.Contains(group)
                            && x.Rule.ParsedCriteria.Count > 0
                            && x.Rule.ParsedCriteria.All(cr => Matches(c, cr.Name, phoneE164, normalizedEmail)
                                                               && (cr.WindowDays is not { } days || reference >= nowUtc.AddDays(-days))))
                .ToList();
            if (hits.Count == 0) continue;

            var action = hits.Select(h => h.Action).Aggregate(DuplicateActions.Off, DuplicateActions.Strongest);
            var fields = new List<string>();
            if (Matches(c, DuplicateCriteria.Phone, phoneE164, normalizedEmail)) fields.Add("SĐT");
            if (Matches(c, DuplicateCriteria.Email, phoneE164, normalizedEmail)) fields.Add("Email");
            result.Add(new Match(c, group, action, hits.Select(h => h.Rule).ToList(), fields));
        }

        return result
            .OrderBy(m => m.Group == DuplicatePersonGroups.CrmLead ? 0 : 1)
            .ThenByDescending(m => DuplicateActions.Rank(m.Action))
            .ThenByDescending(m => m.Candidate.LastInteractedAtUtc ?? m.Candidate.CreatedAtUtc)
            .ToList();
    }

    /// <summary>Mức mạnh nhất trong một nhóm.</summary>
    public static string StrongestAction(IEnumerable<Match> matches, string group) =>
        matches.Where(m => m.Group == group).Select(m => m.Action).Aggregate(DuplicateActions.Off, DuplicateActions.Strongest);

    private static bool Matches(CrmLeadDuplicateCandidate c, string criterion, string? phoneE164, string? email) => criterion switch
    {
        DuplicateCriteria.Phone => phoneE164 is not null && c.PhoneE164 is not null && c.PhoneE164 == phoneE164,
        DuplicateCriteria.Email => email is not null && c.Email is not null && string.Equals(c.Email, email, StringComparison.OrdinalIgnoreCase),
        _ => false // Họ tên / CCCD / ngày sinh chưa có trên lead ở Phase A (participant là A5)
    };
}
