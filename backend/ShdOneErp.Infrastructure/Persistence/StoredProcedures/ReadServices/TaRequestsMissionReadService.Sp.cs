using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc đơn công tác qua SP (migration 20261205_0125).</summary>
public class TaMissionRequestReadService : ITaMissionRequestReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaMissionRequestReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaMissionRequestListItemDto>> GetPagedAsync(TaMissionRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaMissionRequestListItemDto>("sp_Ta_MissionRequest_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            MissionKind = Clean(q.MissionKind),
            Status = Clean(q.Status),
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaMissionRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_MissionRequest_GetById", async reader =>
        {
            var detail = await reader.ReadFirstOrDefaultAsync<TaMissionRequestDetailDto>();
            if (detail == null) return null;
            detail.Intervals = (await reader.ReadListAsync<TaMissionRequestIntervalDto>()).ToList();
            detail.History = (await reader.ReadListAsync<TaRequestHistoryDto>()).ToList();
            return detail;
        }, new { CurrentUserId = _currentUser.UserId, Id = id, AsHr = actor == TaRequestActor.Hr }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

/// <summary>Đọc phần dùng chung mọi loại đơn qua SP (migration 20261205_0126): "đơn của tôi" và tệp đính kèm của một đơn.</summary>
public class TaRequestSharedReadService : ITaMyRequestReadService, ITaRequestAttachmentListReader
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaRequestSharedReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<MyTaRequestListItemDto>> GetMineAsync(MyTaRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<MyTaRequestListItemDto>("sp_Ta_Request_GetMine", new
        {
            CurrentUserId = _currentUser.UserId,
            RequestType = Clean(q.RequestType),
            Status = Clean(q.Status),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<IReadOnlyList<TaRequestAttachmentFileDto>> GetListAsync(string requestType, Guid requestId, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaRequestAttachmentFileDto>("sp_Ta_Request_Attachment_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            RequestType = requestType,
            RequestId = requestId,
            AsHr = actor == TaRequestActor.Hr
        }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
