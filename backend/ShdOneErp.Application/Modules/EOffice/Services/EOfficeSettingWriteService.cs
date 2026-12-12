using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.DTOs;
using ShdOneErp.Application.Modules.EOffice.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Services;

/// <summary>
/// Ghi cài đặt chung Văn phòng số theo pháp nhân (EO-01). Cần quyền <c>eoffice.setting.manage</c> TẠI pháp nhân đó;
/// lần lưu đầu tạo bản ghi, các lần sau bắt buộc gửi đúng rowversion đang lưu.
/// </summary>
public class EOfficeSettingWriteService : IEOfficeSettingWriteService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public EOfficeSettingWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public async Task<Result> SaveLegalEntitySettingAsync(Guid legalEntityId, SaveEOfficeLegalEntitySettingRequest request,
        CancellationToken ct = default)
    {
        var userId = _currentUser.UserId;
        if (legalEntityId == Guid.Empty
            || !await EOfficePermissions.HasAsync(_permissionResolver, userId, EOfficePermissions.SettingManage, legalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.SettingManage} tại pháp nhân này.");

        if (!await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId, ct))
            return Result.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var values = new EOfficeLegalEntitySettingValues(request.UnitAbbreviation, request.RoomBookingStartMinutes, request.RoomBookingEndMinutes,
            request.NewsfeedRequireApproval, request.NewsfeedAllowComments, request.NewsfeedApproverSelfPublish,
            request.CalendarReminderMinutes, request.CalendarAttendanceOpenMinutes);
        var existing = await _context.EOfficeLegalEntitySettings.FirstOrDefaultAsync(x => x.LegalEntityId == legalEntityId, ct);
        if (existing == null)
        {
            _context.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(legalEntityId, values, userId));
        }
        else
        {
            var concurrency = EOfficeConcurrency.Check(existing.RowVersion, request.RowVersionBase64);
            if (concurrency != null) return concurrency;
            existing.Update(values, userId);
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
        }
        catch (DbUpdateException ex) when (existing == null && EOfficeConcurrency.IsDuplicateKey(ex))
        {
            // Người khác vừa lưu cài đặt lần đầu cho pháp nhân này (unique theo LegalEntityId).
            return Result.Fail(EOfficeConcurrency.ConflictCode, "Cài đặt của pháp nhân vừa được người khác lưu. Vui lòng tải lại trang.");
        }

        return Result.Ok("Đã lưu cài đặt Văn phòng số của pháp nhân.");
    }
}
