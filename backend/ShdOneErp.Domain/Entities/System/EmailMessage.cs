using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

public static class EmailMessageStatuses
{
    public const string Pending = "Pending";
    public const string Sent = "Sent";
    /// <summary>Đã ghi ra thư mục nhận thử (chưa cấu hình SMTP).</summary>
    public const string Dropped = "Dropped";
    public const string Failed = "Failed";
    /// <summary>Không gửi được vì người nhận không có email.</summary>
    public const string Skipped = "Skipped";
    /// <summary>Quản trị hủy khi mail chưa gửi.</summary>
    public const string Cancelled = "Cancelled";

    /// <summary>Trạng thái được "Gửi lại": lỗi hết lượt thử, hoặc mới ghi ra thư mục thử (chưa cấu hình SMTP).</summary>
    public static readonly string[] Resendable = { Failed, Dropped };
}

/// <summary>
/// Hàng đợi email (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 9): ghi cùng giao dịch với nghiệp vụ, job nền gửi và thử lại.
/// </summary>
public class EmailMessage : BaseEntity
{
    public const int MaxAttempts = 5;

    public string ToAddress { get; private set; } = string.Empty;
    public string? ToName { get; private set; }
    public Guid? ToUserId { get; private set; }
    public string Subject { get; private set; } = string.Empty;
    public string BodyHtml { get; private set; } = string.Empty;
    /// <summary>Loại mail, VD OFFBOARDING_APPROVAL_REQUEST.</summary>
    public string Category { get; private set; } = string.Empty;
    public string? RelatedEntityType { get; private set; }
    public Guid? RelatedEntityId { get; private set; }
    public string Status { get; private set; } = EmailMessageStatuses.Pending;
    public int Attempts { get; private set; }
    public string? LastError { get; private set; }
    public DateTime? SentAtUtc { get; private set; }
    public DateTime? NextAttemptAtUtc { get; private set; }

    private EmailMessage() { }

    public EmailMessage(string? toAddress, string? toName, Guid? toUserId, string subject, string bodyHtml, string category,
        string? relatedEntityType, Guid? relatedEntityId)
    {
        if (string.IsNullOrWhiteSpace(subject)) throw new BusinessRuleViolationException("EMAIL_SUBJECT_REQUIRED", "Thiếu tiêu đề email.");
        ToAddress = toAddress?.Trim() ?? string.Empty;
        ToName = toName;
        ToUserId = toUserId;
        Subject = subject.Trim();
        BodyHtml = bodyHtml;
        Category = category;
        RelatedEntityType = relatedEntityType;
        RelatedEntityId = relatedEntityId;
        if (string.IsNullOrWhiteSpace(ToAddress))
        {
            Status = EmailMessageStatuses.Skipped;
            LastError = "Người nhận không có địa chỉ email.";
        }
    }

    public void MarkSent(bool dropped)
    {
        Status = dropped ? EmailMessageStatuses.Dropped : EmailMessageStatuses.Sent;
        Attempts++;
        SentAtUtc = DateTime.UtcNow;
        LastError = null;
        NextAttemptAtUtc = null;
        MarkUpdated();
    }

    public void MarkFailed(string error)
    {
        Attempts++;
        LastError = error.Length > 1000 ? error[..1000] : error;
        if (Attempts >= MaxAttempts) Status = EmailMessageStatuses.Failed;
        else NextAttemptAtUtc = DateTime.UtcNow.AddMinutes(Math.Pow(2, Attempts));
        MarkUpdated();
    }

    /// <summary>Quản trị bấm "Gửi lại" (chỉ mail lỗi hoặc mới ghi ra thư mục thử).</summary>
    public void Requeue()
    {
        if (string.IsNullOrWhiteSpace(ToAddress))
            throw new BusinessRuleViolationException("EMAIL_NO_RECIPIENT", "Mail không có địa chỉ người nhận — không gửi lại được.");
        if (!EmailMessageStatuses.Resendable.Contains(Status))
            throw new BusinessRuleViolationException("EMAIL_NOT_RESENDABLE", "Chỉ gửi lại được mail gửi lỗi hoặc mới ghi ra thư mục thử.");
        Status = EmailMessageStatuses.Pending;
        Attempts = 0;
        LastError = null;
        NextAttemptAtUtc = null;
        MarkUpdated();
    }

    /// <summary>Quản trị hủy mail chưa gửi (đang chờ / đang thử lại).</summary>
    public void Cancel(string reason)
    {
        if (Status != EmailMessageStatuses.Pending)
            throw new BusinessRuleViolationException("EMAIL_NOT_PENDING", "Chỉ hủy được mail đang chờ gửi.");
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("EMAIL_CANCEL_REASON_REQUIRED", "Nhập lý do hủy mail.");
        Status = EmailMessageStatuses.Cancelled;
        NextAttemptAtUtc = null;
        var text = $"Đã hủy: {reason.Trim()}";
        LastError = text.Length > 1000 ? text[..1000] : text;
        MarkUpdated();
    }
}
