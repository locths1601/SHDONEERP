using System.Text;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>
/// Bản nháp đợt biến động hàng loạt (HRM_BULK_ACTION_P0_SPEC §3, migration 20261201_0085).
/// Chỉ người tạo đọc / ghi. <see cref="PayloadJson"/> do FE quản lý
/// (<c>{ version: 1, request: BulkHrActionPreviewRequest, ui: {...} }</c>) — backend không diễn giải.
/// </summary>
public class HrActionBatchDraft : BaseEntity
{
    /// <summary>Giới hạn kích thước PayloadJson (UTF-8): 2 MB.</summary>
    public const int MaxPayloadBytes = 2 * 1024 * 1024;
    public const int MaxTitleLength = 300;
    public const int MaxSystemActionLength = 50;
    public const int MinStep = 1;
    public const int MaxStep = 4;
    public const string DefaultTitle = "Đợt biến động chưa đặt tên";

    public Guid OwnerUserId { get; private set; }
    public string Title { get; private set; } = DefaultTitle;
    public Guid? DecisionTypeId { get; private set; }
    public string? SystemAction { get; private set; }
    public int Step { get; private set; } = 1;
    public int RowCount { get; private set; }
    public string PayloadJson { get; private set; } = "{}";

    private HrActionBatchDraft() { }

    public HrActionBatchDraft(Guid ownerUserId, string? title, Guid? decisionTypeId, string? systemAction, int step, int rowCount, string payloadJson)
    {
        if (ownerUserId == Guid.Empty)
            throw new BusinessRuleViolationException("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn.");
        OwnerUserId = ownerUserId;
        Set(title, decisionTypeId, systemAction, step, rowCount, payloadJson);
        // Luôn có UpdatedAtUtc để danh sách "mới nhất trước" dùng được index (OwnerUserId, UpdatedAtUtc DESC).
        MarkUpdated();
    }

    public void Update(string? title, Guid? decisionTypeId, string? systemAction, int step, int rowCount, string payloadJson)
    {
        Set(title, decisionTypeId, systemAction, step, rowCount, payloadJson);
        MarkUpdated();
    }

    private void Set(string? title, Guid? decisionTypeId, string? systemAction, int step, int rowCount, string payloadJson)
    {
        if (string.IsNullOrWhiteSpace(payloadJson))
            throw new BusinessRuleViolationException("DRAFT_EMPTY", "Bản nháp trống.");
        if (Encoding.UTF8.GetByteCount(payloadJson) > MaxPayloadBytes)
            throw new BusinessRuleViolationException("DRAFT_TOO_LARGE", "Bản nháp vượt quá 2 MB. Hãy giảm số dòng của đợt.");
        if (step < MinStep || step > MaxStep)
            throw new BusinessRuleViolationException("DRAFT_INVALID", $"Bước của bản nháp phải từ {MinStep} đến {MaxStep}.");
        if (rowCount < 0)
            throw new BusinessRuleViolationException("DRAFT_INVALID", "Số dòng của bản nháp không hợp lệ.");

        var name = string.IsNullOrWhiteSpace(title) ? DefaultTitle : title.Trim();
        Title = name.Length > MaxTitleLength ? name[..MaxTitleLength] : name;
        DecisionTypeId = decisionTypeId == Guid.Empty ? null : decisionTypeId;
        var action = string.IsNullOrWhiteSpace(systemAction) ? null : systemAction.Trim();
        if (action is { Length: > MaxSystemActionLength })
            throw new BusinessRuleViolationException("DRAFT_INVALID", "Mã loại biến động không hợp lệ.");
        SystemAction = action;
        Step = step;
        RowCount = rowCount;
        PayloadJson = payloadJson;
    }
}
