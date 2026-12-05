namespace ShdOneErp.Application.Modules.SystemForms.Services;

/// <summary>
/// Danh mục vị trí hiển thị (Surface) hợp lệ của trường biểu mẫu động.
/// CR-FORM-01 (CRM Phase A) bổ sung RECORD_PAGE, KANBAN_CARD, STAGE_POPUP.
/// </summary>
public static class FormSurfaces
{
    public const string Drawer = "DRAWER";
    public const string QuickEntryGrid = "QUICK_ENTRY_GRID";
    public const string RecordPage = "RECORD_PAGE";
    public const string KanbanCard = "KANBAN_CARD";
    public const string StagePopup = "STAGE_POPUP";

    /// <summary>Số trường tối đa hiển thị trên thẻ kanban (đặc tả CRM FEAT-26).</summary>
    public const int KanbanCardMaxFields = 4;

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        Drawer, QuickEntryGrid, RecordPage, KanbanCard, StagePopup
    };

    /// <summary>
    /// Kiểm tra tập vị trí của một phiên bản biểu mẫu. Trả về (mã lỗi, thông điệp) hoặc null nếu hợp lệ.
    /// </summary>
    public static (string Code, string Message)? Validate(IEnumerable<(string FieldCode, string Surface)> placements)
    {
        var list = placements.ToList();

        var unknown = list.Where(p => !All.Contains(p.Surface)).Select(p => $"{p.FieldCode}:{p.Surface}").Distinct().ToList();
        if (unknown.Count > 0)
            return ("INVALID_SURFACE", $"Vị trí hiển thị không hợp lệ: {string.Join(", ", unknown)}. Cho phép: {string.Join(", ", All)}.");

        var kanbanCount = list.Where(p => string.Equals(p.Surface, KanbanCard, StringComparison.OrdinalIgnoreCase))
            .Select(p => p.FieldCode).Distinct(StringComparer.OrdinalIgnoreCase).Count();
        if (kanbanCount > KanbanCardMaxFields)
            return ("FORM_PLACEMENT_LIMIT", $"Thẻ kanban chỉ hiển thị tối đa {KanbanCardMaxFields} trường (hiện có {kanbanCount}).");

        return null;
    }
}
