using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Common.Email;

// =====================================================================================
// DTO
// =====================================================================================

public class EmailMessageListQuery
{
    public string? Status { get; set; }
    public string? Category { get; set; }
    public string? SearchTerm { get; set; }
    public DateTime? CreatedFrom { get; set; }
    public DateTime? CreatedTo { get; set; }
    public Guid? RelatedEntityId { get; set; }
    /// <summary>CreatedAtUtc | SentAtUtc | Status | ToAddress | Subject | Category | Attempts (whitelist trong SP).</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class EmailMessageListItemDto
{
    public Guid Id { get; set; }
    public string ToAddress { get; set; } = string.Empty;
    public string? ToName { get; set; }
    public Guid? ToUserId { get; set; }
    public string Subject { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string? RelatedEntityType { get; set; }
    public Guid? RelatedEntityId { get; set; }
    public string Status { get; set; } = string.Empty;
    public int Attempts { get; set; }
    public string? LastError { get; set; }
    public DateTime? SentAtUtc { get; set; }
    public DateTime? NextAttemptAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class EmailMessageDetailDto : EmailMessageListItemDto
{
    public string? ToUserName { get; set; }
    public string BodyHtml { get; set; } = string.Empty;
    [JsonIgnore] public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion == null ? null : Convert.ToBase64String(RowVersion);
    public bool CanResend { get; set; }
    public bool CanCancel { get; set; }
}

public class EmailStatusCountDto
{
    public string Status { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class EmailCategoryCountDto
{
    public string Category { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class EmailQueueSummaryDto
{
    public List<EmailStatusCountDto> Statuses { get; set; } = new();
    public List<EmailCategoryCountDto> Categories { get; set; } = new();
    /// <summary>false = chưa cấu hình SMTP, mail đang được ghi ra thư mục nhận thử.</summary>
    public bool SmtpConfigured { get; set; }
    public int MaxAttempts { get; set; } = EmailMessage.MaxAttempts;
}

public class ResendEmailsRequest
{
    public List<Guid> Ids { get; set; } = new();
}

public class ResendEmailsResultDto
{
    public int Requeued { get; set; }
    public int Skipped { get; set; }
}

public class CancelEmailRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

// =====================================================================================
// Hợp đồng đọc (SP — migration 20261127_0067) + thông tin kênh gửi
// =====================================================================================

public interface IEmailMessageReadService
{
    Task<PagedResult<EmailMessageListItemDto>> GetPagedAsync(EmailMessageListQuery query, Guid currentUserId, CancellationToken ct = default);
    Task<EmailMessageDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<EmailQueueSummaryDto> GetSummaryAsync(Guid currentUserId, CancellationToken ct = default);
}

/// <summary>Kênh gửi mail đang dùng (Infrastructure đọc cấu hình <c>Email:Smtp</c>).</summary>
public interface IEmailDeliveryInfo
{
    bool SmtpConfigured { get; }
}

// =====================================================================================
// Service
// =====================================================================================

public interface IEmailAdminService
{
    Task<Result<PagedResult<EmailMessageListItemDto>>> ListAsync(EmailMessageListQuery query, CancellationToken ct = default);
    Task<Result<EmailMessageDetailDto>> GetAsync(Guid id, CancellationToken ct = default);
    Task<Result<EmailQueueSummaryDto>> SummaryAsync(CancellationToken ct = default);
    Task<Result<ResendEmailsResultDto>> ResendAsync(ResendEmailsRequest request, CancellationToken ct = default);
    Task<Result<EmailMessageDetailDto>> CancelAsync(Guid id, CancelEmailRequest request, CancellationToken ct = default);
    /// <summary>Số mail gửi lỗi (cho "Việc cần làm hôm nay"); null khi người dùng không có quyền xem.</summary>
    Task<int?> FailedCountAsync(CancellationToken ct = default);
}

/// <summary>
/// Quản trị hàng đợi email hệ thống. Hàng đợi chứa nội dung mail của mọi pháp nhân (thông tin nhân sự) nên chỉ cấp
/// cho quyền <b>toàn cục</b>: <c>system.email.view</c> (xem), <c>system.email.manage</c> (gửi lại / hủy).
/// </summary>
public class EmailAdminService : IEmailAdminService
{
    public const string ViewPermission = "system.email.view";
    public const string ManagePermission = "system.email.manage";
    public const int MaxBatch = 200;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IEmailMessageReadService _read;
    private readonly IEmailDeliveryInfo? _delivery;

    public EmailAdminService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IEmailMessageReadService read, IEmailDeliveryInfo? delivery = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _delivery = delivery;
    }

    private Guid? UserId => _currentUser.UserId;

    private async Task<bool> CanAsync(string permission, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasGlobalPermissionAsync(UserId.Value, permission, ct);

    private static Result<T> Forbidden<T>() => Result<T>.Fail("FORBIDDEN", "Cần quyền toàn hệ thống để quản trị hàng đợi email.");

    public async Task<Result<PagedResult<EmailMessageListItemDto>>> ListAsync(EmailMessageListQuery query, CancellationToken ct = default)
    {
        if (!await CanAsync(ViewPermission, ct)) return Forbidden<PagedResult<EmailMessageListItemDto>>();
        return Result<PagedResult<EmailMessageListItemDto>>.Ok(await _read.GetPagedAsync(query, UserId!.Value, ct));
    }

    public async Task<Result<EmailMessageDetailDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        if (!await CanAsync(ViewPermission, ct)) return Forbidden<EmailMessageDetailDto>();
        var dto = await _read.GetByIdAsync(id, ct);
        if (dto == null) return Result<EmailMessageDetailDto>.Fail("NOT_FOUND", "Không tìm thấy email.");
        var canManage = await CanAsync(ManagePermission, ct);
        dto.CanResend = canManage && !string.IsNullOrWhiteSpace(dto.ToAddress) && EmailMessageStatuses.Resendable.Contains(dto.Status);
        dto.CanCancel = canManage && dto.Status == EmailMessageStatuses.Pending;
        return Result<EmailMessageDetailDto>.Ok(dto);
    }

    public async Task<Result<EmailQueueSummaryDto>> SummaryAsync(CancellationToken ct = default)
    {
        if (!await CanAsync(ViewPermission, ct)) return Forbidden<EmailQueueSummaryDto>();
        var dto = await _read.GetSummaryAsync(UserId!.Value, ct);
        dto.SmtpConfigured = _delivery?.SmtpConfigured ?? false;
        return Result<EmailQueueSummaryDto>.Ok(dto);
    }

    public async Task<int?> FailedCountAsync(CancellationToken ct = default)
    {
        if (!await CanAsync(ViewPermission, ct)) return null;
        var dto = await _read.GetSummaryAsync(UserId!.Value, ct);
        return dto.Statuses.Where(s => s.Status == EmailMessageStatuses.Failed).Sum(s => s.Count);
    }

    public async Task<Result<ResendEmailsResultDto>> ResendAsync(ResendEmailsRequest request, CancellationToken ct = default)
    {
        if (!await CanAsync(ManagePermission, ct)) return Forbidden<ResendEmailsResultDto>();
        var ids = request.Ids.Distinct().ToList();
        if (ids.Count == 0) return Result<ResendEmailsResultDto>.Fail("VALIDATION_ERROR", "Chọn ít nhất một email.");
        if (ids.Count > MaxBatch) return Result<ResendEmailsResultDto>.Fail("VALIDATION_ERROR", $"Mỗi lần gửi lại tối đa {MaxBatch} email.");

        var messages = await _context.EmailMessages.Where(m => ids.Contains(m.Id)).ToListAsync(ct);
        var result = new ResendEmailsResultDto { Skipped = ids.Count - messages.Count };
        foreach (var m in messages)
        {
            try
            {
                m.Requeue();
                result.Requeued++;
            }
            catch (BusinessRuleViolationException)
            {
                result.Skipped++;
            }
        }
        if (result.Requeued > 0) await _context.SaveChangesAsync(ct);
        return Result<ResendEmailsResultDto>.Ok(result);
    }

    public async Task<Result<EmailMessageDetailDto>> CancelAsync(Guid id, CancelEmailRequest request, CancellationToken ct = default)
    {
        if (!await CanAsync(ManagePermission, ct)) return Forbidden<EmailMessageDetailDto>();
        var m = await _context.EmailMessages.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (m == null) return Result<EmailMessageDetailDto>.Fail("NOT_FOUND", "Không tìm thấy email.");
        if (!string.IsNullOrWhiteSpace(request.RowVersionBase64) && !SameVersion(m.RowVersion, request.RowVersionBase64))
            return Result<EmailMessageDetailDto>.Fail("CONCURRENCY_CONFLICT", "Email vừa thay đổi trạng thái (có thể đã được gửi) — tải lại để xem.");
        try
        {
            m.Cancel(request.Reason ?? string.Empty);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<EmailMessageDetailDto>.Fail(ex.Code ?? "EMAIL_NOT_PENDING", ex.Message);
        }
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<EmailMessageDetailDto>.Fail("CONCURRENCY_CONFLICT", "Email vừa được job gửi xử lý — tải lại để xem trạng thái mới.");
        }
        return await GetAsync(id, ct);
    }

    private static bool SameVersion(byte[] current, string base64)
    {
        if (current.Length == 0) return true; // InMemory test: không có rowversion
        try { return current.SequenceEqual(Convert.FromBase64String(base64)); }
        catch (FormatException) { return false; }
    }
}
