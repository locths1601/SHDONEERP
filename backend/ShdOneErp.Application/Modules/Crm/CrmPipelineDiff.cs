namespace ShdOneErp.Application.Modules.Crm;

/// <summary>So sánh hai phiên bản pipeline theo stage / điều kiện / bước chuyển / thiết lập (tab "Chờ xuất bản" có diff).</summary>
public static class CrmPipelineDiff
{
    public static List<CrmPipelineDiffLineDto> Compute(CrmPipelineVersionDocumentDto? before, CrmPipelineVersionDocumentDto after)
    {
        var lines = new List<CrmPipelineDiffLineDto>();
        void Add(string change, string area, string? stage, string description) =>
            lines.Add(new CrmPipelineDiffLineDto { Change = change, Area = area, StageCode = stage, Description = description });

        if (before is null)
        {
            foreach (var s in after.Stages)
                Add("Added", "Stage", s.StageCode, $"Stage {s.StageCode} — {s.Name} ({s.Category}, {s.DefaultProbability}%)");
            return lines;
        }

        if (before.TransitionMode != after.TransitionMode)
            Add("Changed", "Setting", null, $"Chế độ chuyển stage: {before.TransitionMode} → {after.TransitionMode}");
        if (before.FormVersionId != after.FormVersionId)
            Add("Changed", "Setting", null, "Đổi phiên bản biểu mẫu (layout) của pipeline");

        var oldStages = before.Stages.ToDictionary(s => s.StageCode);
        var newStages = after.Stages.ToDictionary(s => s.StageCode);
        foreach (var s in after.Stages.Where(s => !oldStages.ContainsKey(s.StageCode)))
            Add("Added", "Stage", s.StageCode, $"Thêm stage {s.StageCode} — {s.Name} ({s.Category}, {s.DefaultProbability}%)");
        foreach (var s in before.Stages.Where(s => !newStages.ContainsKey(s.StageCode)))
            Add("Removed", "Stage", s.StageCode, $"Bỏ stage {s.StageCode} — {s.Name}. Cơ hội đang ở stage này cần được ánh xạ khi chuyển dữ liệu.");
        foreach (var (code, n) in newStages)
        {
            if (!oldStages.TryGetValue(code, out var o)) continue;
            var changes = new List<string>();
            if (o.Name != n.Name) changes.Add($"tên \"{o.Name}\" → \"{n.Name}\"");
            if (o.Category != n.Category) changes.Add($"loại {o.Category} → {n.Category}");
            if (o.DefaultProbability != n.DefaultProbability) changes.Add($"xác suất {o.DefaultProbability}% → {n.DefaultProbability}%");
            if (o.DisplayOrder != n.DisplayOrder) changes.Add("thứ tự");
            if (o.IsInitial != n.IsInitial) changes.Add(n.IsInitial ? "thành stage khởi đầu" : "không còn là stage khởi đầu");
            if ((o.GuidanceMarkdown ?? "") != (n.GuidanceMarkdown ?? "")) changes.Add("hướng dẫn");
            if (!o.KeyFieldCodes.SequenceEqual(n.KeyFieldCodes)) changes.Add("trường chính");
            if (o.RottingDays != n.RottingDays) changes.Add("số ngày không hoạt động");
            if ((o.ColorToken ?? "") != (n.ColorToken ?? "")) changes.Add("màu");
            if (changes.Count > 0)
                Add("Changed", "Stage", code, $"Stage {code}: {string.Join(", ", changes)}");
        }

        var oldReq = before.Requirements.Select(ReqKey).ToHashSet();
        var newReq = after.Requirements.Select(ReqKey).ToHashSet();
        foreach (var r in after.Requirements.Where(r => !oldReq.Contains(ReqKey(r))))
            Add("Added", "Requirement", r.StageCode, $"Thêm điều kiện {ReqText(r)}");
        foreach (var r in before.Requirements.Where(r => !newReq.Contains(ReqKey(r))))
            Add("Removed", "Requirement", r.StageCode, $"Bỏ điều kiện {ReqText(r)}");

        if (after.TransitionMode == "Strict" || before.TransitionMode == "Strict")
        {
            var oldT = before.Transitions.Select(t => (t.FromStageCode, t.ToStageCode)).ToHashSet();
            var newT = after.Transitions.Select(t => (t.FromStageCode, t.ToStageCode)).ToHashSet();
            foreach (var t in newT.Except(oldT)) Add("Added", "Transition", t.FromStageCode, $"Cho phép chuyển {t.FromStageCode} → {t.ToStageCode}");
            foreach (var t in oldT.Except(newT)) Add("Removed", "Transition", t.FromStageCode, $"Bỏ bước chuyển {t.FromStageCode} → {t.ToStageCode}");
        }

        return lines;
    }

    private static string ReqKey(CrmStageRequirementDto r) =>
        $"{r.StageCode}|{r.Kind}|{r.RequirementType}|{r.FieldCode}|{r.ChecklistTemplateId}|{r.ActivityType}|{r.ActivityOutcome}|{r.MinCount}|{r.ParticipantRole}|{r.ConsentPurposeCode}|{r.IsBlocking}";

    private static string ReqText(CrmStageRequirementDto r)
    {
        var param = r.FieldCode ?? r.ActivityType ?? r.ParticipantRole ?? r.ConsentPurposeCode;
        return $"{(r.Kind == "Entry" ? "vào" : "ra")} {r.StageCode}: {r.RequirementType}"
               + (param is null ? "" : $" ({param})")
               + (r.IsBlocking ? "" : " — chỉ cảnh báo");
    }
}
