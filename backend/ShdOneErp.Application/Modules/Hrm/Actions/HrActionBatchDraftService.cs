using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

/// <summary>Bản nháp đợt biến động hàng loạt (HRM_BULK_ACTION_P0_SPEC §3) — chỉ người tạo đọc / ghi.</summary>
public interface IHrActionBatchDraftService
{
    /// <summary>Nháp của tôi, mới nhất trước, tối đa <see cref="HrActionBatchDraftService.MaxListed"/>.</summary>
    Task<IReadOnlyList<HrActionBatchDraftSummaryDto>> ListMineAsync(CancellationToken ct = default);
    Task<Result<HrActionBatchDraftDto>> GetAsync(Guid draftId, CancellationToken ct = default);
    Task<Result<HrActionBatchDraftDto>> CreateAsync(SaveHrActionBatchDraftRequest request, CancellationToken ct = default);
    Task<Result<HrActionBatchDraftDto>> UpdateAsync(Guid draftId, UpdateHrActionBatchDraftRequest request, CancellationToken ct = default);
    Task<Result> DeleteAsync(Guid draftId, CancellationToken ct = default);
}

/// <summary>
/// Đọc qua Stored Procedures (Rule 15) lọc theo @CurrentUserId (fail closed); ghi qua EF.
/// Nháp của người khác được xử lý như không tồn tại (404 NOT_FOUND) — không lộ sự tồn tại.
/// </summary>
public class HrActionBatchDraftService : IHrActionBatchDraftService
{
    public const string SpGetMine = "sp_Hrm_HrActionBatchDraft_GetMine";
    public const string SpGetById = "sp_Hrm_HrActionBatchDraft_GetById";
    /// <summary>Số nháp tối đa liệt kê, cũng là số nháp tối đa một người được giữ.</summary>
    public const int MaxListed = 20;

    private readonly IShdOneErpDbContext _context;
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public HrActionBatchDraftService(IShdOneErpDbContext context, ISpExecutor sp, ICurrentUser currentUser)
    {
        _context = context;
        _sp = sp;
        _currentUser = currentUser;
    }

    private Guid? UserId => _currentUser.UserId;

    private static Result<HrActionBatchDraftDto> NotFound()
        => Result<HrActionBatchDraftDto>.Fail("NOT_FOUND", "Không tìm thấy bản nháp.");

    private static Result<HrActionBatchDraftDto> Unauthorized()
        => Result<HrActionBatchDraftDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn.");

    public async Task<IReadOnlyList<HrActionBatchDraftSummaryDto>> ListMineAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Array.Empty<HrActionBatchDraftSummaryDto>();
        var rows = await _sp.ExecuteStoredProcedureListAsync<HrActionBatchDraftSummaryDto>(
            SpGetMine, new { CurrentUserId = UserId.Value, Top = MaxListed }, ct);
        return rows.Count > MaxListed ? rows.Take(MaxListed).ToList() : rows;
    }

    public async Task<Result<HrActionBatchDraftDto>> GetAsync(Guid draftId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Unauthorized();
        var dto = await _sp.ExecuteStoredProcedureSingleAsync<HrActionBatchDraftDto>(
            SpGetById, new { Id = draftId, CurrentUserId = UserId.Value }, ct);
        return dto == null ? NotFound() : Result<HrActionBatchDraftDto>.Ok(dto);
    }

    public async Task<Result<HrActionBatchDraftDto>> CreateAsync(SaveHrActionBatchDraftRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Unauthorized();
        try
        {
            // Kiểm tra trên command handler (Rule 15 ngoại lệ validation).
            var count = await _context.HrActionBatchDrafts.CountAsync(x => x.OwnerUserId == UserId.Value, ct);
            if (count >= MaxListed)
                return Result<HrActionBatchDraftDto>.Fail("DRAFT_LIMIT", $"Bạn đã có {MaxListed} bản nháp đợt biến động. Hãy xóa bớt bản nháp cũ.");

            var draft = new HrActionBatchDraft(UserId.Value, request.Title, request.DecisionTypeId, request.SystemAction,
                request.Step, request.RowCount, request.PayloadJson ?? string.Empty);
            await _context.HrActionBatchDrafts.AddAsync(draft, ct);
            await _context.SaveChangesAsync(ct);
            return Result<HrActionBatchDraftDto>.Ok(ToDto(draft), "Đã lưu nháp.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<HrActionBatchDraftDto>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<HrActionBatchDraftDto>> UpdateAsync(Guid draftId, UpdateHrActionBatchDraftRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Unauthorized();
        if (request.RowVersion == null || request.RowVersion.Length == 0)
            return Result<HrActionBatchDraftDto>.Fail("ROW_VERSION_REQUIRED", "Thiếu rowVersion của bản nháp.");
        try
        {
            var draft = await _context.HrActionBatchDrafts.FirstOrDefaultAsync(x => x.Id == draftId && x.OwnerUserId == UserId.Value, ct);
            if (draft == null) return NotFound();
            if (!draft.RowVersion.AsSpan().SequenceEqual(request.RowVersion))
                return ConcurrencyConflict();

            draft.Update(request.Title, request.DecisionTypeId, request.SystemAction, request.Step, request.RowCount, request.PayloadJson ?? string.Empty);
            await _context.SaveChangesAsync(ct);
            return Result<HrActionBatchDraftDto>.Ok(ToDto(draft), "Đã lưu nháp.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<HrActionBatchDraftDto>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Bị ghi đè giữa lúc đọc và lúc lưu (tab khác / máy khác).
            return ConcurrencyConflict();
        }
    }

    public async Task<Result> DeleteAsync(Guid draftId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn.");
        var draft = await _context.HrActionBatchDrafts.FirstOrDefaultAsync(x => x.Id == draftId && x.OwnerUserId == UserId.Value, ct);
        if (draft == null) return Result.Fail("NOT_FOUND", "Không tìm thấy bản nháp.");
        _context.HrActionBatchDrafts.Remove(draft);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Bị sửa / xóa ở nơi khác giữa lúc đọc và lúc xóa → yêu cầu tải lại.
            return Result.Fail("CONCURRENCY_CONFLICT", "Bản nháp vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.");
        }
        return Result.Ok("Đã xóa bản nháp.");
    }

    private static Result<HrActionBatchDraftDto> ConcurrencyConflict()
        => Result<HrActionBatchDraftDto>.Fail("CONCURRENCY_CONFLICT", "Bản nháp đã được lưu ở nơi khác (tab hoặc máy khác). Hãy tải lại bản nháp mới nhất.");

    private static HrActionBatchDraftDto ToDto(HrActionBatchDraft d) => new()
    {
        Id = d.Id,
        Title = d.Title,
        DecisionTypeId = d.DecisionTypeId,
        SystemAction = d.SystemAction,
        Step = d.Step,
        RowCount = d.RowCount,
        PayloadJson = d.PayloadJson,
        RowVersion = d.RowVersion,
        UpdatedAtUtc = d.UpdatedAtUtc ?? d.CreatedAtUtc,
    };
}
