using System.Text.Json;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

// ================================================================== Ảnh chụp câu hỏi (lưu trong Hrm_ExitInterviews.QuestionsJson)

public class ExitInterviewOptionDto
{
    public string Code { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    /// <summary>Giá trị số của lựa chọn (thang 1–5) — dùng tính điểm trung bình.</summary>
    public string? Value { get; set; }
}

public class ExitInterviewQuestionDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    /// <summary>TEXT, TEXTAREA, NUMBER, DATE, BOOLEAN, SELECT, RADIO, MULTISELECT (như biểu mẫu động).</summary>
    public string ControlType { get; set; } = "TEXT";
    public bool Required { get; set; }
    public int DisplayOrder { get; set; }
    public string? MetricCode { get; set; }
    public string? MetricKind { get; set; }
    public List<ExitInterviewOptionDto> Options { get; set; } = new();
}

// ================================================================== Danh sách / chi tiết (HR)

public class ExitInterviewListQuery
{
    public Guid? LegalEntityId { get; set; }
    public string? Status { get; set; }
    public string? SearchTerm { get; set; }
    public DateTime? DueFrom { get; set; }
    public DateTime? DueTo { get; set; }
    /// <summary>Chỉ phiếu chưa xong đã quá hạn điền.</summary>
    public bool OverdueOnly { get; set; }
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class ExitInterviewListItemDto
{
    public Guid Id { get; set; }
    public Guid OffboardingCaseId { get; set; }
    public string CaseNumber { get; set; } = string.Empty;
    public string CaseStatus { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? Department { get; set; }
    public string? JobTitle { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string? TemplateName { get; set; }
    public int? FormVersionNo { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime DueDate { get; set; }
    public DateTime LastDay { get; set; }
    public string ReasonName { get; set; } = string.Empty;
    public string? ReasonGroupName { get; set; }
    public int ReminderCount { get; set; }
    public DateTime? LastRemindedAtUtc { get; set; }
    public DateTime? InvitedAtUtc { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
    public bool IsOverdue { get; set; }
    public bool HasUserAccount { get; set; }
    public bool AccountLocked { get; set; }
}

/// <summary>Dòng đọc từ sp_Hrm_ExitInterview_GetById (chưa gắn quyền của người xem).</summary>
public class ExitInterviewRow : ExitInterviewListItemDto
{
    public Guid? TemplateId { get; set; }
    public string? FormCode { get; set; }
    public string QuestionsJson { get; set; } = "[]";
    public string? AnswersJson { get; set; }
    public string? DeclineReason { get; set; }
    public string? HrNote { get; set; }
    public string? WaiveReason { get; set; }
    public string? ClosedByName { get; set; }
    public Guid? EmployeeUserId { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class ExitInterviewDto : ExitInterviewListItemDto
{
    public string? FormCode { get; set; }
    public List<ExitInterviewQuestionDto> Questions { get; set; } = new();
    public Dictionary<string, JsonElement> Answers { get; set; } = new();
    public string? DeclineReason { get; set; }
    public string? HrNote { get; set; }
    public string? WaiveReason { get; set; }
    public string? ClosedByName { get; set; }
    public bool CanRemind { get; set; }
    public bool CanExtend { get; set; }
    public bool CanWaive { get; set; }
    public bool CanComplete { get; set; }
    public bool CanEditNote { get; set; }
    public string? RowVersionBase64 { get; set; }
}

// ================================================================== Nhân viên tự điền

public class MyExitInterviewDto
{
    public Guid Id { get; set; }
    public string CaseNumber { get; set; } = string.Empty;
    public string? TemplateName { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime DueDate { get; set; }
    public DateTime LastDay { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public bool CanRespond { get; set; }
    public bool IsOverdue { get; set; }
    public List<ExitInterviewQuestionDto> Questions { get; set; } = new();
    /// <summary>Câu trả lời của chính nhân viên — ẩn sau khi HR hoàn tất (khóa).</summary>
    public Dictionary<string, JsonElement> Answers { get; set; } = new();
    public string? DeclineReason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class SubmitExitInterviewRequest
{
    public Dictionary<string, JsonElement> Answers { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public class ExitInterviewReasonRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class ExtendExitInterviewRequest
{
    public DateTime DueDate { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class ExitInterviewNoteRequest
{
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

// ================================================================== Báo cáo phân tích nghỉ việc

public class ExitInterviewReportQuery
{
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? ReasonGroupId { get; set; }
}

public class ExitReportSummaryRow
{
    public int LeftCount { get; set; }
    public int VoluntaryCount { get; set; }
    public int RegrettableCount { get; set; }
    public int InterviewRequired { get; set; }
    public int InterviewAnswered { get; set; }
    public int InterviewDeclined { get; set; }
    public int InterviewWaived { get; set; }
    public int InterviewOpen { get; set; }
}

public class ExitReportCountRow
{
    public string? Code { get; set; }
    public string Label { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class ExitReportMetricRow
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ValueKind { get; set; } = string.Empty;
    public int Responses { get; set; }
    public decimal? Average { get; set; }
    public int YesCount { get; set; }
}

public class ExitInterviewReportDto
{
    public DateTime From { get; set; }
    public DateTime To { get; set; }
    public ExitReportSummaryRow Summary { get; set; } = new();
    public decimal? RegrettableRate { get; set; }
    public decimal? ResponseRate { get; set; }
    /// <summary>Lý do nghỉ việc theo danh mục HR (hồ sơ nghỉ việc).</summary>
    public List<ExitReportCountRow> TerminationReasons { get; set; } = new();
    public List<ExitReportCountRow> ReasonGroups { get; set; } = new();
    /// <summary>Lý do chính do nhân viên tự chọn trong phiếu (chỉ tiêu REASON_PRIMARY).</summary>
    public List<ExitReportCountRow> PrimaryReasons { get; set; } = new();
    public List<ExitReportMetricRow> Metrics { get; set; } = new();
}

// ================================================================== Thiết lập mẫu / chỉ tiêu

public class ExitInterviewMetricDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ValueKind { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
}

public class SaveExitInterviewMetricRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ValueKind { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class ExitInterviewTemplateQuestionDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ControlType { get; set; } = "TEXT";
    public bool Required { get; set; }
    public Guid? CatalogId { get; set; }
    public string? CatalogName { get; set; }
    public int DisplayOrder { get; set; }
    public string? MetricCode { get; set; }
}

public class ExitInterviewTemplateDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string FormCode { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? ReasonGroupId { get; set; }
    public string? ReasonGroupName { get; set; }
    public int Priority { get; set; }
    public bool IsActive { get; set; }
    public int? PublishedVersionNo { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public int InterviewCount { get; set; }
    public string? RowVersionBase64 { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersion { get; set; }
    public List<ExitInterviewTemplateQuestionDto> Questions { get; set; } = new();
}

public class SaveExitInterviewTemplateRequest
{
    /// <summary>Chỉ dùng khi tạo mới.</summary>
    public string? Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? ReasonGroupId { get; set; }
    public int Priority { get; set; } = 100;
    public bool IsActive { get; set; } = true;
    public List<ExitInterviewTemplateQuestionDto> Questions { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public class ExitInterviewChoiceCatalogDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int ItemCount { get; set; }
}
