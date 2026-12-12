namespace ShdOneErp.Application.Modules.EOffice.DTOs;

/// <summary>
/// Một dòng cài đặt chung Văn phòng số: mỗi pháp nhân người dùng được quản lý một dòng.
/// Pháp nhân chưa lưu cài đặt có <see cref="HasSetting"/> = false và mang giá trị mặc định.
/// </summary>
public class EOfficeLegalEntitySettingDto
{
    public Guid LegalEntityId { get; set; }
    public string LegalEntityCode { get; set; } = string.Empty;
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? Id { get; set; }
    public bool HasSetting { get; set; }
    public string? UnitAbbreviation { get; set; }
    public int RoomBookingStartMinutes { get; set; }
    public int RoomBookingEndMinutes { get; set; }
    public bool NewsfeedRequireApproval { get; set; } = true;
    public bool NewsfeedAllowComments { get; set; } = true;
    public bool NewsfeedApproverSelfPublish { get; set; } = true;
    public int CalendarReminderMinutes { get; set; } = 15;
    public int CalendarAttendanceOpenMinutes { get; set; } = 30;
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Lưu cài đặt chung của một pháp nhân (tạo nếu chưa có). RowVersion bắt buộc khi đã có bản ghi.</summary>
public class SaveEOfficeLegalEntitySettingRequest
{
    public string? UnitAbbreviation { get; set; }
    public int RoomBookingStartMinutes { get; set; } = 7 * 60;
    public int RoomBookingEndMinutes { get; set; } = 20 * 60;
    public bool NewsfeedRequireApproval { get; set; } = true;
    public bool NewsfeedAllowComments { get; set; } = true;
    public bool NewsfeedApproverSelfPublish { get; set; } = true;
    /// <summary>Nhắc lịch trước giờ (phút, 0 = không nhắc). Mặc định 15.</summary>
    public int CalendarReminderMinutes { get; set; } = 15;
    /// <summary>Mở điểm danh trước giờ bắt đầu (phút). Mặc định 30.</summary>
    public int CalendarAttendanceOpenMinutes { get; set; } = 30;
    public string? RowVersionBase64 { get; set; }
}
