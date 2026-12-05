using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>Trạng thái phiếu phỏng vấn nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 6.3).</summary>
public static class ExitInterviewStatuses
{
    /// <summary>Đã gửi phiếu — chờ nhân viên điền.</summary>
    public const string Pending = "Pending";
    /// <summary>Nhân viên đã gửi câu trả lời (sửa được tới khi HR hoàn tất hoặc qua hạn).</summary>
    public const string Submitted = "Submitted";
    /// <summary>HR xác nhận, khóa câu trả lời.</summary>
    public const string Completed = "Completed";
    /// <summary>Nhân viên từ chối trả lời.</summary>
    public const string Declined = "Declined";
    /// <summary>HR miễn phỏng vấn (bắt buộc lý do).</summary>
    public const string Waived = "Waived";
    /// <summary>Hồ sơ nghỉ việc bị hủy / bỏ yêu cầu phỏng vấn.</summary>
    public const string Cancelled = "Cancelled";

    /// <summary>Đã xong — hồ sơ nghỉ việc được đóng khi qua ngày làm việc cuối.</summary>
    public static readonly IReadOnlyList<string> Final = new[] { Completed, Declined, Waived, Cancelled };
    public static bool IsFinal(string status) => Final.Contains(status);
}

/// <summary>Kiểu giá trị của chỉ tiêu chuẩn — quyết định cách tổng hợp trong báo cáo.</summary>
public static class ExitInterviewMetricKinds
{
    /// <summary>Thang điểm 1–5 (trung bình).</summary>
    public const string Scale5 = "Scale5";
    /// <summary>Có / Không (tỷ lệ Có).</summary>
    public const string YesNo = "YesNo";
    /// <summary>Chọn một lựa chọn (đếm theo lựa chọn).</summary>
    public const string Choice = "Choice";
    /// <summary>Văn bản tự do (chỉ liệt kê).</summary>
    public const string Text = "Text";

    public static readonly IReadOnlyList<string> All = new[] { Scale5, YesNo, Choice, Text };
}

/// <summary>Chỉ tiêu chuẩn (REASON_PRIMARY, SAT_JOB…) — báo cáo đọc theo chỉ tiêu nên gộp được nhiều mẫu / phiên bản.</summary>
public class ExitInterviewMetric : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string ValueKind { get; private set; } = ExitInterviewMetricKinds.Scale5;
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;

    private ExitInterviewMetric() { }

    public ExitInterviewMetric(string code, string name, string valueKind, int sortOrder)
    {
        Code = NormalizeCode(code);
        Update(name, valueKind, sortOrder, true);
    }

    public void Update(string name, string valueKind, int sortOrder, bool isActive)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("METRIC_NAME_REQUIRED", "Hãy nhập tên chỉ tiêu.");
        if (!ExitInterviewMetricKinds.All.Contains(valueKind))
            throw new BusinessRuleViolationException("METRIC_KIND_INVALID", "Kiểu giá trị chỉ tiêu không hợp lệ.");
        Name = name.Trim();
        ValueKind = valueKind;
        SortOrder = sortOrder;
        IsActive = isActive;
        MarkUpdated();
    }

    public static string NormalizeCode(string code)
    {
        var c = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (c.Length is < 2 or > 40 || c.Any(ch => !(char.IsAsciiLetterOrDigit(ch) || ch == '_')))
            throw new BusinessRuleViolationException("METRIC_CODE_INVALID", "Mã chỉ tiêu gồm 2–40 ký tự chữ, số hoặc dấu gạch dưới.");
        return c;
    }
}

/// <summary>
/// Mẫu phỏng vấn nghỉ việc: câu hỏi nằm ở biểu mẫu động (System Forms, mã <see cref="FormCode"/> = loại đối tượng),
/// điều kiện áp dụng (pháp nhân, nhóm lý do nghỉ), độ ưu tiên và ánh xạ câu hỏi ↔ chỉ tiêu chuẩn.
/// </summary>
public class ExitInterviewTemplate : BaseEntity
{
    public const string FormCodePrefix = "HRM_EXIT_INTERVIEW_";

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string FormCode { get; private set; } = string.Empty;
    /// <summary>null = mọi pháp nhân.</summary>
    public Guid? LegalEntityId { get; private set; }
    /// <summary>null = mọi nhóm lý do nghỉ việc.</summary>
    public Guid? ReasonGroupId { get; private set; }
    /// <summary>Số nhỏ được chọn trước khi nhiều mẫu cùng khớp.</summary>
    public int Priority { get; private set; } = 100;
    public bool IsActive { get; private set; } = true;
    public string? Description { get; private set; }

    private readonly List<ExitInterviewTemplateField> _fields = new();
    public IReadOnlyCollection<ExitInterviewTemplateField> Fields => _fields.AsReadOnly();

    private ExitInterviewTemplate() { }

    public ExitInterviewTemplate(string code, string name)
    {
        Code = NormalizeCode(code);
        FormCode = FormCodePrefix + Code;
        Rename(name, null);
    }

    public void Rename(string name, string? description)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("TEMPLATE_NAME_REQUIRED", "Hãy nhập tên mẫu phỏng vấn.");
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        MarkUpdated();
    }

    public void SetConditions(Guid? legalEntityId, Guid? reasonGroupId, int priority, bool isActive)
    {
        LegalEntityId = legalEntityId;
        ReasonGroupId = reasonGroupId;
        Priority = priority;
        IsActive = isActive;
        MarkUpdated();
    }

    /// <summary>Ánh xạ câu hỏi (mã trường của biểu mẫu) → chỉ tiêu. Một chỉ tiêu chỉ gắn một câu hỏi trong mẫu.</summary>
    public IReadOnlyList<ExitInterviewTemplateField> ReplaceMapping(IEnumerable<(string FieldCode, string MetricCode)> mapping)
    {
        var items = mapping.Where(m => !string.IsNullOrWhiteSpace(m.FieldCode) && !string.IsNullOrWhiteSpace(m.MetricCode))
            .Select(m => new ExitInterviewTemplateField(Id, m.FieldCode.Trim().ToLowerInvariant(), m.MetricCode.Trim().ToUpperInvariant()))
            .ToList();
        var dup = items.GroupBy(i => i.MetricCode).FirstOrDefault(g => g.Count() > 1);
        if (dup != null)
            throw new BusinessRuleViolationException("METRIC_MAPPED_TWICE", $"Chỉ tiêu {dup.Key} đang gắn với nhiều câu hỏi — mỗi chỉ tiêu chỉ gắn một câu hỏi.");
        _fields.Clear();
        _fields.AddRange(items);
        MarkUpdated();
        return items;
    }

    public static string NormalizeCode(string code)
    {
        var c = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (c.Length is < 2 or > 30 || c.Any(ch => !(char.IsAsciiLetterOrDigit(ch) || ch == '_')))
            throw new BusinessRuleViolationException("TEMPLATE_CODE_INVALID", "Mã mẫu gồm 2–30 ký tự chữ, số hoặc dấu gạch dưới.");
        return c;
    }
}

public class ExitInterviewTemplateField
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid TemplateId { get; private set; }
    public string FieldCode { get; private set; } = string.Empty;
    public string MetricCode { get; private set; } = string.Empty;

    private ExitInterviewTemplateField() { }

    public ExitInterviewTemplateField(Guid templateId, string fieldCode, string metricCode)
    {
        TemplateId = templateId;
        FieldCode = fieldCode;
        MetricCode = metricCode;
    }
}

/// <summary>
/// Phiếu phỏng vấn nghỉ việc của một hồ sơ nghỉ việc. Chỉ nhân viên tự điền (PO 26/11/2026); HR xem, nhận xét nội bộ,
/// nhắc, gia hạn, miễn, hoàn tất. Câu hỏi được chụp lại lúc phát phiếu (<see cref="QuestionsJson"/>, kèm phiên bản biểu mẫu)
/// nên câu trả lời cũ luôn đọc đúng dù sau này sửa biểu mẫu.
/// </summary>
public class ExitInterview : BaseEntity
{
    public Guid OffboardingCaseId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public Guid? TemplateId { get; private set; }
    public string? TemplateName { get; private set; }
    public string? FormCode { get; private set; }
    public int? FormVersionNo { get; private set; }
    public string QuestionsJson { get; private set; } = "[]";
    public string? AnswersJson { get; private set; }
    public string Status { get; private set; } = ExitInterviewStatuses.Pending;
    public DateTime DueDate { get; private set; }
    public DateTime? InvitedAtUtc { get; private set; }
    public DateTime? LastRemindedAtUtc { get; private set; }
    public int ReminderCount { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public string? DeclineReason { get; private set; }
    /// <summary>Nhận xét nội bộ của HR — nhân viên không thấy.</summary>
    public string? HrNote { get; private set; }
    public Guid? ClosedByUserId { get; private set; }
    public DateTime? ClosedAtUtc { get; private set; }
    public string? WaiveReason { get; private set; }

    private ExitInterview() { }

    public ExitInterview(Guid offboardingCaseId, Guid employeeId, Guid legalEntityId, DateTime dueDate,
        Guid? templateId, string? templateName, string? formCode, int? formVersionNo, string questionsJson)
    {
        OffboardingCaseId = offboardingCaseId;
        EmployeeId = employeeId;
        LegalEntityId = legalEntityId;
        DueDate = dueDate.Date;
        TemplateId = templateId;
        TemplateName = templateName;
        FormCode = formCode;
        FormVersionNo = formVersionNo;
        QuestionsJson = string.IsNullOrWhiteSpace(questionsJson) ? "[]" : questionsJson;
        InvitedAtUtc = DateTime.UtcNow;
    }

    public bool IsFinal => ExitInterviewStatuses.IsFinal(Status);

    /// <summary>Nhân viên còn sửa / gửi được không (chưa khóa, chưa quá hạn).</summary>
    public bool CanRespond(DateTime today) =>
        Status is ExitInterviewStatuses.Pending or ExitInterviewStatuses.Submitted && today.Date <= DueDate;

    public void Submit(string answersJson, DateTime today)
    {
        if (!CanRespond(today))
            throw new BusinessRuleViolationException("EXIT_INTERVIEW_LOCKED",
                today.Date > DueDate && !IsFinal ? "Đã quá hạn điền phiếu — hãy liên hệ Phòng Nhân sự để được gia hạn." : "Phiếu đã khóa, không sửa được nữa.");
        AnswersJson = answersJson;
        Status = ExitInterviewStatuses.Submitted;
        SubmittedAtUtc = DateTime.UtcNow;
        DeclineReason = null;
        MarkUpdated();
    }

    public void Decline(string? reason, DateTime today)
    {
        if (!CanRespond(today)) throw new BusinessRuleViolationException("EXIT_INTERVIEW_LOCKED", "Phiếu đã khóa hoặc quá hạn.");
        Status = ExitInterviewStatuses.Declined;
        DeclineReason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        AnswersJson = null;
        ClosedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void Complete(Guid userId, string? note)
    {
        if (Status != ExitInterviewStatuses.Submitted)
            throw new BusinessRuleViolationException("EXIT_INTERVIEW_NOT_SUBMITTED", "Chỉ hoàn tất được phiếu nhân viên đã gửi.");
        Status = ExitInterviewStatuses.Completed;
        if (!string.IsNullOrWhiteSpace(note)) HrNote = note.Trim();
        ClosedByUserId = userId;
        ClosedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void Waive(Guid userId, string reason)
    {
        if (IsFinal) throw new BusinessRuleViolationException("EXIT_INTERVIEW_FINAL", "Phiếu đã kết thúc.");
        if (string.IsNullOrWhiteSpace(reason)) throw new BusinessRuleViolationException("WAIVE_REASON_REQUIRED", "Hãy ghi lý do miễn phỏng vấn.");
        Status = ExitInterviewStatuses.Waived;
        WaiveReason = reason.Trim();
        ClosedByUserId = userId;
        ClosedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    /// <summary>Hồ sơ nghỉ việc bị hủy / HR bỏ yêu cầu phỏng vấn.</summary>
    public void Cancel(string reason)
    {
        if (IsFinal && Status != ExitInterviewStatuses.Waived) return;
        Status = ExitInterviewStatuses.Cancelled;
        WaiveReason = reason;
        ClosedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void Extend(DateTime newDueDate, DateTime today)
    {
        if (IsFinal) throw new BusinessRuleViolationException("EXIT_INTERVIEW_FINAL", "Phiếu đã kết thúc, không gia hạn được.");
        if (newDueDate.Date < today.Date) throw new BusinessRuleViolationException("DUE_DATE_PAST", "Hạn điền mới không thể trước hôm nay.");
        DueDate = newDueDate.Date;
        MarkUpdated();
    }

    public void MarkReminded()
    {
        if (IsFinal) throw new BusinessRuleViolationException("EXIT_INTERVIEW_FINAL", "Phiếu đã kết thúc.");
        LastRemindedAtUtc = DateTime.UtcNow;
        ReminderCount++;
        MarkUpdated();
    }

    public void SetHrNote(string? note)
    {
        HrNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        MarkUpdated();
    }
}

/// <summary>Giá trị chuẩn hóa theo chỉ tiêu, tách ra khi nhân viên gửi phiếu — báo cáo chỉ đọc bảng này.</summary>
public class ExitInterviewMetricValue
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ExitInterviewId { get; private set; }
    public string MetricCode { get; private set; } = string.Empty;
    public string FieldCode { get; private set; } = string.Empty;
    public decimal? NumericValue { get; private set; }
    public string? OptionCode { get; private set; }
    public string? OptionLabel { get; private set; }
    public string? TextValue { get; private set; }

    private ExitInterviewMetricValue() { }

    public ExitInterviewMetricValue(Guid exitInterviewId, string metricCode, string fieldCode, decimal? numericValue,
        string? optionCode, string? optionLabel, string? textValue)
    {
        ExitInterviewId = exitInterviewId;
        MetricCode = metricCode;
        FieldCode = fieldCode;
        NumericValue = numericValue;
        OptionCode = optionCode;
        OptionLabel = optionLabel;
        TextValue = textValue is { Length: > 2000 } ? textValue[..2000] : textValue;
    }
}
