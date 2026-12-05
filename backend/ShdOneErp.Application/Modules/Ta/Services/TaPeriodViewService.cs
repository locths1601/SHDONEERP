using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Màn kỳ công — phía đọc (ticket T30). Kiểm quyền ở tầng service theo pháp nhân, rồi đọc qua <see cref="ITaPeriodReadService"/>
/// (thủ tục đọc lại lọc theo quyền của từng dòng nên hai lớp kiểm tra độc lập nhau).
///  - Danh sách / chi tiết: <c>ta.timecard.view</c> (không có mã quyền xem kỳ riêng — Q-PERM-1, TBD – default applied).
///  - Kỳ đề xuất cho form tạo: <c>ta.period.manage</c>.
/// </summary>
public class TaPeriodViewService : ITaPeriodViewService
{
    public const string ViewPermission = "ta.timecard.view";
    public const string ManagePermission = TaPeriodWriteService.ManagePermission;

    private readonly ITaPeriodReadService _read;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaPeriodViewService(ITaPeriodReadService read, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _read = read;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public async Task<Result<PagedResult<TaPeriodDto>>> GetPagedAsync(TaPeriodQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<PagedResult<TaPeriodDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (query.LegalEntityId is { } legalEntityId && !await HasAsync(userId, ViewPermission, legalEntityId, ct))
            return Result<PagedResult<TaPeriodDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem kỳ công của pháp nhân này.");

        return Result<PagedResult<TaPeriodDto>>.Ok(await _read.GetPagedAsync(query, ct));
    }

    public async Task<Result<TaPeriodDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<TaPeriodDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var period = await _read.GetByIdAsync(id, ct);
        if (period == null) return Result<TaPeriodDto>.Fail("NOT_FOUND", "Không tìm thấy kỳ công, hoặc kỳ nằm ngoài phạm vi bạn được xem.");
        if (!await HasAsync(userId, ViewPermission, period.LegalEntityId, ct))
            return Result<TaPeriodDto>.Fail("FORBIDDEN", "Bạn không có quyền xem kỳ công của pháp nhân này.");
        return Result<TaPeriodDto>.Ok(period);
    }

    public async Task<Result<TaPeriodProposalDto>> GetProposalAsync(Guid legalEntityId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<TaPeriodProposalDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (legalEntityId == Guid.Empty || !await HasAsync(userId, ManagePermission, legalEntityId, ct))
            return Result<TaPeriodProposalDto>.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân này.");

        var context = await _read.GetCreateContextAsync(legalEntityId, ct);
        if (context == null) return Result<TaPeriodProposalDto>.Fail("NOT_FOUND", "Không tìm thấy pháp nhân.");

        var (from, to, code) = TaPeriodProposal.Propose(context.PeriodStartDay,
            context.LatestToDate is { } latest ? DateOnly.FromDateTime(latest) : null, TaClock.Today());
        return Result<TaPeriodProposalDto>.Ok(new TaPeriodProposalDto
        {
            LegalEntityId = legalEntityId,
            Code = code,
            FromDate = from.ToDateTime(TimeOnly.MinValue),
            ToDate = to.ToDateTime(TimeOnly.MinValue),
            PeriodStartDay = context.PeriodStartDay,
        });
    }

    private Task<bool> HasAsync(Guid userId, string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, userId, permission, legalEntityId, ct);
}
