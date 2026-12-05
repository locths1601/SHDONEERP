using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Infrastructure.Services.Email;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Hàng đợi email qua Stored Procedures (migration 20261127_0067).</summary>
public class EmailMessageReadService : IEmailMessageReadService
{
    private readonly ISpExecutor _sp;

    public EmailMessageReadService(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<EmailMessageListItemDto>> GetPagedAsync(EmailMessageListQuery q, Guid currentUserId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<EmailMessageListItemDto>("sp_Sys_EmailMessage_GetPagedList", new
        {
            q.Status, q.Category, q.SearchTerm, CreatedFrom = q.CreatedFrom?.Date, CreatedTo = q.CreatedTo?.Date, q.RelatedEntityId,
            q.SortBy, q.SortOrder, PageNumber = Math.Max(1, q.PageNumber), PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId,
        }, cancellationToken: ct);

    public Task<EmailMessageDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<EmailMessageDetailDto>("sp_Sys_EmailMessage_GetById", new { Id = id }, ct);

    public Task<EmailQueueSummaryDto> GetSummaryAsync(Guid currentUserId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Sys_EmailMessage_GetSummary", async r => new EmailQueueSummaryDto
        {
            Statuses = (await r.ReadListAsync<EmailStatusCountDto>()).ToList(),
            Categories = (await r.ReadListAsync<EmailCategoryCountDto>()).ToList(),
        }, new { CurrentUserId = currentUserId }, ct);
}

/// <summary>Đọc cấu hình <c>Email:Smtp:Host</c>: chưa có → mail ghi ra thư mục nhận thử.</summary>
public class EmailDeliveryInfo : IEmailDeliveryInfo
{
    public EmailDeliveryInfo(IConfiguration configuration) => SmtpConfigured = EmailOptions.Load(configuration).HasSmtp;

    public bool SmtpConfigured { get; }
}
