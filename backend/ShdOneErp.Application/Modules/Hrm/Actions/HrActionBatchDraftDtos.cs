namespace ShdOneErp.Application.Modules.Hrm.Actions;

// =====================================================================================
// Bản nháp đợt biến động hàng loạt — HRM_BULK_ACTION_P0_SPEC §3.
// Tên thuộc tính khớp cột trả về của sp_Hrm_HrActionBatchDraft_GetMine / _GetById (Dapper map theo tên).
// =====================================================================================

/// <summary>Một dòng trong danh sách nháp của tôi (GET /hrm/actions/bulk/drafts).</summary>
public class HrActionBatchDraftSummaryDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public Guid? DecisionTypeId { get; set; }
    public string? DecisionTypeName { get; set; }
    public string? SystemAction { get; set; }
    public int Step { get; set; }
    public int RowCount { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}

/// <summary>Bản nháp đầy đủ (GET /{id}, kết quả POST / PUT). <c>rowVersion</c> serialize thành chuỗi base64.</summary>
public class HrActionBatchDraftDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public Guid? DecisionTypeId { get; set; }
    public string? SystemAction { get; set; }
    public int Step { get; set; }
    public int RowCount { get; set; }
    public string PayloadJson { get; set; } = string.Empty;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public DateTime UpdatedAtUtc { get; set; }
}

/// <summary>Body POST: <c>{ title, decisionTypeId?, systemAction?, step, rowCount, payloadJson }</c>.</summary>
public class SaveHrActionBatchDraftRequest
{
    public string? Title { get; set; }
    public Guid? DecisionTypeId { get; set; }
    public string? SystemAction { get; set; }
    public int Step { get; set; } = 1;
    public int RowCount { get; set; }
    public string PayloadJson { get; set; } = string.Empty;
}

/// <summary>Body PUT: như POST + <c>rowVersion</c> (base64) — lệch → 409 CONCURRENCY_CONFLICT.</summary>
public class UpdateHrActionBatchDraftRequest : SaveHrActionBatchDraftRequest
{
    public byte[]? RowVersion { get; set; }
}
