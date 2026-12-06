using System.Text.RegularExpressions;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Giá trị cài đặt chung Văn phòng số của một pháp nhân (SPEC – Nền tảng, Thiết lập, Tổng quan §2).</summary>
public sealed record EOfficeLegalEntitySettingValues(string? UnitAbbreviation, int RoomBookingStartMinutes, int RoomBookingEndMinutes,
    bool NewsfeedRequireApproval = true, bool NewsfeedAllowComments = true, bool NewsfeedApproverSelfPublish = true);

/// <summary>
/// Cài đặt chung Văn phòng số theo pháp nhân (EO-01): mã viết tắt đơn vị dùng trong số ký hiệu văn bản
/// (ví dụ <c>12/QĐ-SHD</c>) và khung giờ cho phép đặt phòng họp. Một pháp nhân có tối đa một bản ghi.
/// </summary>
public class EOfficeLegalEntitySetting : BaseEntity
{
    public const int DefaultRoomBookingStartMinutes = 7 * 60;
    public const int DefaultRoomBookingEndMinutes = 20 * 60;
    public const int UnitAbbreviationMaxLength = 20;

    // Chữ hoa, số, gạch ngang, gạch dưới; bắt đầu bằng chữ hoặc số. Không có "/" vì "/" ngăn số với ký hiệu.
    private static readonly Regex AbbreviationPattern = new("^[A-Z0-9][A-Z0-9_-]*$", RegexOptions.Compiled);

    public Guid LegalEntityId { get; private set; }
    public string? UnitAbbreviation { get; private set; }
    public int RoomBookingStartMinutes { get; private set; } = DefaultRoomBookingStartMinutes;
    public int RoomBookingEndMinutes { get; private set; } = DefaultRoomBookingEndMinutes;
    /// <summary>Bảng tin: bài phải được duyệt trước khi hiện (SPEC – Bảng tin §2). Tắt thì bài gửi đi là đăng ngay.</summary>
    public bool NewsfeedRequireApproval { get; private set; } = true;
    /// <summary>Bảng tin: cho phép bình luận trên toàn Bảng tin của pháp nhân (BT-S03).</summary>
    public bool NewsfeedAllowComments { get; private set; } = true;
    /// <summary>Bảng tin: người có quyền duyệt tự đăng thì bài lên luôn (TBD SPEC §2 — mặc định bật).</summary>
    public bool NewsfeedApproverSelfPublish { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private EOfficeLegalEntitySetting() { }

    public EOfficeLegalEntitySetting(Guid legalEntityId, EOfficeLegalEntitySettingValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(values);
    }

    public void Update(EOfficeLegalEntitySettingValues values, Guid? userId)
    {
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Chuẩn hoá mã viết tắt: bỏ khoảng trắng hai đầu, viết hoa; rỗng thành <c>null</c>.</summary>
    public static string? NormalizeAbbreviation(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed.ToUpperInvariant();
    }

    private void Apply(EOfficeLegalEntitySettingValues v)
    {
        var abbreviation = NormalizeAbbreviation(v.UnitAbbreviation);
        if (abbreviation != null && (abbreviation.Length > UnitAbbreviationMaxLength || !AbbreviationPattern.IsMatch(abbreviation)))
            throw new BusinessRuleViolationException("EOFFICE_INVALID_UNIT_ABBREVIATION",
                $"Mã viết tắt đơn vị chỉ gồm chữ không dấu, số, \"-\" hoặc \"_\", tối đa {UnitAbbreviationMaxLength} ký tự.");

        if (v.RoomBookingStartMinutes is < 0 or > 1439 || v.RoomBookingEndMinutes is < 1 or > 1440
            || v.RoomBookingEndMinutes <= v.RoomBookingStartMinutes)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_BOOKING_WINDOW",
                "Khung giờ đặt phòng không hợp lệ: giờ kết thúc phải sau giờ bắt đầu, trong cùng một ngày.");

        UnitAbbreviation = abbreviation;
        RoomBookingStartMinutes = v.RoomBookingStartMinutes;
        RoomBookingEndMinutes = v.RoomBookingEndMinutes;
        NewsfeedRequireApproval = v.NewsfeedRequireApproval;
        NewsfeedAllowComments = v.NewsfeedAllowComments;
        NewsfeedApproverSelfPublish = v.NewsfeedApproverSelfPublish;
    }
}
