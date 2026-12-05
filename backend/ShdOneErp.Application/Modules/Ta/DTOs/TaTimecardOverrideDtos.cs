namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>
/// HR sửa tay một trường của ngày công (T32): <see cref="FieldName"/> = tên cột (danh sách cho phép ở
/// <c>TaTimecardOverrideFields</c>), lý do bắt buộc, <see cref="RowVersionBase64"/> = phiên bản ngày công người dùng đang xem.
/// </summary>
public record SetTaTimecardOverrideRequest
{
    public string FieldName { get; init; } = string.Empty;
    public decimal Value { get; init; }
    public string? Reason { get; init; }
    public string? RowVersionBase64 { get; init; }
}

/// <summary>Kết quả ghi / gỡ sửa tay: sửa tay vừa thêm (null khi gỡ).</summary>
public class TaTimecardOverrideResultDto
{
    public Guid TimecardDayId { get; set; }
    public Guid? OverrideId { get; set; }
}
