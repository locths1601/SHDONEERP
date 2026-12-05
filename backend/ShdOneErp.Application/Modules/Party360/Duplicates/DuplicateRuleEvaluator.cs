using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Application.Modules.Party360.Duplicates;

/// <summary>
/// Đánh giá quy tắc trùng trên danh sách ứng viên (C# thuần, không truy cập DB — dễ kiểm thử).
/// SQL chỉ tìm ứng viên khớp ít nhất một trường và báo cờ khớp từng tiêu chí; mọi chính sách
/// (tiêu chí nào phải cùng khớp, Chặn/Cảnh báo/Tắt, ngữ cảnh, nhóm người, ghi đè pháp nhân) nằm ở đây.
/// </summary>
public static class DuplicateRuleEvaluator
{
    public sealed record EvaluatedMatch(DuplicateCandidateRow Candidate, string Group, string Action, IReadOnlyList<PartyDuplicateRule> Rules);

    public static IReadOnlyList<EvaluatedMatch> Evaluate(
        IEnumerable<PartyDuplicateRule> rules,
        string context,
        Guid? legalEntityId,
        IEnumerable<DuplicateCandidateRow> candidates)
    {
        var applicable = rules
            .Where(r => r.IsActive && r.AppliesToList.Contains(context))
            .Select(r => (Rule: r, Action: r.EffectiveAction(legalEntityId)))
            .Where(x => x.Action != DuplicateActions.Off)
            .OrderBy(x => x.Rule.SortOrder)
            .ToList();

        var result = new List<EvaluatedMatch>();
        foreach (var candidate in candidates)
        {
            var group = ClassifyGroup(candidate);
            var hits = applicable
                .Where(x => x.Rule.SearchInList.Contains(group) && x.Rule.ParsedCriteria.All(c => Matches(candidate, c.Name)))
                .ToList();
            if (hits.Count == 0) continue;

            var action = hits.Select(h => h.Action).Aggregate(DuplicateActions.Off, DuplicateActions.Strongest);
            result.Add(new EvaluatedMatch(candidate, group, action, hits.Select(h => h.Rule).ToList()));
        }

        return result
            .OrderByDescending(m => DuplicateActions.Rank(m.Action))
            .ThenByDescending(m => m.Rules.Count)
            .ToList();
    }

    public static string ClassifyGroup(DuplicateCandidateRow row)
    {
        if (row.EmployeeId.HasValue)
            return row.HasEffectiveEmployment ? DuplicatePersonGroups.EmployeeActive : DuplicatePersonGroups.EmployeeFormer;
        if (row.IsStudent) return DuplicatePersonGroups.Student;
        if (row.IsRelative) return DuplicatePersonGroups.Parent;
        return DuplicatePersonGroups.Other;
    }

    public static bool Matches(DuplicateCandidateRow row, string criterion) => criterion switch
    {
        DuplicateCriteria.IdNumber => row.MatchIdNumber,
        DuplicateCriteria.FullName => row.MatchFullName,
        DuplicateCriteria.DateOfBirth => row.MatchDateOfBirth,
        DuplicateCriteria.BirthYear => row.MatchBirthYear,
        DuplicateCriteria.Phone => row.MatchPhone,
        DuplicateCriteria.Email => row.MatchEmail,
        _ => false,
    };

    /// <summary>Tên trường đã khớp, bằng lời thường cho người dùng.</summary>
    public static IReadOnlyList<string> MatchedFieldLabels(DuplicateCandidateRow row)
    {
        var labels = new List<string>();
        if (row.MatchIdNumber) labels.Add("CCCD");
        if (row.MatchFullName && row.MatchDateOfBirth) labels.Add("Họ tên + Ngày sinh");
        else if (row.MatchFullName && row.MatchBirthYear) labels.Add("Họ tên + Năm sinh");
        else if (row.MatchFullName) labels.Add("Họ tên");
        if (row.MatchPhone) labels.Add("SĐT");
        if (row.MatchEmail) labels.Add("Email");
        return labels;
    }
}
