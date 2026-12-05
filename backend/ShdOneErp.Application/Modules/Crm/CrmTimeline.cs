using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

// FEAT-27 (B6): dòng thời gian hợp nhất của lead / cơ hội — nguồn: nhật ký, điểm chạm, trạng thái (Wf_History), tin nhắn,
// đồng ý, SLA, hợp nhất, gia đình. Đọc qua sp_Crm_Timeline_Get (phạm vi như A5), che PII theo quyền ở service.

public static class CrmTimelineTypes
{
    public const string Call = "Call";
    public const string Meeting = "Meeting";
    public const string Zalo = "Zalo";
    public const string Note = "Note";
    public const string Touchpoint = "Touchpoint";
    public const string Status = "Status";
    public const string MessageOut = "MessageOut";
    public const string MessageIn = "MessageIn";
    public const string Consent = "Consent";
    public const string Sla = "Sla";
    public const string Merge = "Merge";
    public const string Household = "Household";

    public static readonly IReadOnlyList<string> All = new[] { Call, Meeting, Zalo, Note, Touchpoint, Status, MessageOut, MessageIn, Consent, Sla, Merge, Household };
}

public class CrmTimelineQuery
{
    public Guid? LeadId { get; set; }
    public Guid? OpportunityId { get; set; }

    /// <summary>Danh sách loại, phân tách dấu phẩy (Call,Meeting,…); trống = tất cả.</summary>
    public string? Types { get; set; }

    /// <summary>Con trỏ: lấy các mục xảy ra trước thời điểm này (UTC).</summary>
    public DateTime? Before { get; set; }
    public int PageSize { get; set; } = 30;
}

public class CrmTimelineItemDto
{
    public string Type { get; set; } = string.Empty;
    public DateTime OccurredAtUtc { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Detail { get; set; }

    /// <summary>Kênh / hành động / trạng thái tùy loại (PhoneCall, Sms, Grant, Delivered, …).</summary>
    public string? SubType { get; set; }
    public string? Status { get; set; }
    public Guid? ActorUserId { get; set; }
    public string? ActorName { get; set; }

    /// <summary>Bản ghi nguồn để mở chi tiết (CrmConsultationLog, CommMessage, CrmOpportunity, …).</summary>
    public string? RefType { get; set; }
    public Guid? RefId { get; set; }

    /// <summary>Cơ hội liên quan (mục trạng thái của cơ hội).</summary>
    public string? OpportunityCode { get; set; }

    /// <summary>Địa chỉ liên lạc (SĐT / email) — che nếu không có quyền xem PII.</summary>
    public string? Address { get; set; }
    public DateTime? FollowUpAtUtc { get; set; }
    public bool IsMasked { get; set; }
}

public class CrmTimelineScopeRow
{
    public Guid LeadId { get; set; }
    public Guid? AssignedToUserId { get; set; }
    public Guid LegalEntityId { get; set; }
    public Guid BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
}

public class CrmTimelinePageDto
{
    public Guid LeadId { get; set; }
    public List<CrmTimelineItemDto> Items { get; set; } = new();
    public bool HasMore { get; set; }

    /// <summary>Truyền vào Before để lấy trang kế.</summary>
    public DateTime? NextBefore { get; set; }
    public bool PiiMasked { get; set; }
}

public interface ICrmTimelineReadService
{
    /// <summary>Null nếu không thấy lead / cơ hội. Trả tối đa pageSize + 1 mục (để biết còn trang).</summary>
    Task<(CrmTimelineScopeRow Scope, IReadOnlyList<CrmTimelineItemDto> Items)?> GetAsync(Guid? leadId, Guid? opportunityId, string? types, DateTime? before,
        int take, CancellationToken ct = default);
}

public interface ICrmTimelineService
{
    Task<Result<CrmTimelinePageDto>> GetAsync(CrmTimelineQuery query, CancellationToken ct = default);
}

public class CrmTimelineService : ICrmTimelineService
{
    private readonly ICrmTimelineReadService _read;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public CrmTimelineService(ICrmTimelineReadService read, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _read = read;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result<CrmTimelinePageDto>> GetAsync(CrmTimelineQuery q, CancellationToken ct = default)
    {
        if (q.LeadId is null && q.OpportunityId is null) return Result<CrmTimelinePageDto>.Fail("VALIDATION_ERROR", "Chọn lead hoặc cơ hội.");
        var types = string.IsNullOrWhiteSpace(q.Types)
            ? null
            : string.Join(',', q.Types.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Where(t => CrmTimelineTypes.All.Contains(t)));
        var size = Math.Clamp(q.PageSize, 1, 100);
        var data = await _read.GetAsync(q.LeadId, q.OpportunityId, types, q.Before, size + 1, ct);
        if (data is null) return Result<CrmTimelinePageDto>.Fail("NOT_FOUND", "Không tìm thấy lead / cơ hội hoặc bạn không có quyền xem.");

        var (scope, rows) = data.Value;
        var canSeePii = _currentUser.IsAdmin
                        || (_currentUser.UserId is { } uid && (scope.AssignedToUserId == uid
                            || await _permissions.HasPermissionAsync(uid, CrmPermissions.PiiView, scope.LegalEntityId, scope.BusinessUnitId, scope.BranchId, ct)));
        var (items, hasMore, nextBefore) = Page(rows, size);
        if (!canSeePii)
            foreach (var i in items) Mask(i);
        return Result<CrmTimelinePageDto>.Ok(new CrmTimelinePageDto
        {
            LeadId = scope.LeadId, Items = items, HasMore = hasMore, NextBefore = nextBefore, PiiMasked = !canSeePii
        });
    }

    /// <summary>
    /// Cắt trang theo con trỏ thời gian (SP lọc <c>OccurredAtUtc &lt; @Before</c>). Nếu mục cuối trang trùng thời điểm với mục kế tiếp,
    /// bỏ các mục trùng đó khỏi trang này và đặt con trỏ = thời điểm đó + 1 tick → trang sau lấy đủ, không mất / không lặp.
    /// </summary>
    public static (List<CrmTimelineItemDto> Items, bool HasMore, DateTime? NextBefore) Page(IReadOnlyList<CrmTimelineItemDto> rows, int size)
    {
        var items = rows.Take(size).ToList();
        if (rows.Count <= size) return (items, false, null);
        var boundary = items[^1].OccurredAtUtc;
        if (rows[size].OccurredAtUtc == boundary)
        {
            var trimmed = items.Where(i => i.OccurredAtUtc != boundary).ToList();
            if (trimmed.Count > 0) return (trimmed, true, boundary.AddTicks(1));
        }
        return (items, true, boundary);
    }

    /// <summary>BR-CRM-015: không phụ trách + không có quyền PII → che địa chỉ liên lạc và nội dung tin nhắn.</summary>
    public static void Mask(CrmTimelineItemDto i)
    {
        if (!string.IsNullOrEmpty(i.Address))
        {
            var a = i.Address;
            var at = a.IndexOf('@');
            i.Address = at > 1 ? a[0] + new string('•', Math.Max(1, at - 2)) + a[(at - 1)..] : a.Length <= 4 ? a : new string('•', a.Length - 4) + a[^4..];
            i.IsMasked = true;
        }
        if (i.Type is CrmTimelineTypes.MessageOut or CrmTimelineTypes.MessageIn && !string.IsNullOrEmpty(i.Detail))
        {
            i.Detail = "Nội dung đã ẩn — cần phụ trách lead hoặc quyền xem thông tin cá nhân.";
            i.IsMasked = true;
        }
    }
}
