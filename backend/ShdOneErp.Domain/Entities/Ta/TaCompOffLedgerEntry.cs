using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

public static class TaCompOffSourceTypes
{
    /// <summary>Phút nghỉ bù sinh từ OT nghỉ bù đã duyệt (một dòng cho mỗi đơn OT × ngày công) — hệ thống ghi khi tính công.</summary>
    public const string Ot = "Ot";
    /// <summary>Phút nghỉ bù đã dùng qua đơn nghỉ loại "trừ sổ nghỉ bù" đã duyệt (một dòng cho mỗi đơn × ngày) — hệ thống ghi khi tính công.</summary>
    public const string LeaveUse = "LeaveUse";
    /// <summary>HR điều chỉnh tay (+ / −), bắt buộc ghi chú.</summary>
    public const string Adjust = "Adjust";
    /// <summary>Hết hạn — v1 KHÔNG tự trừ (TA-DEC-02); giá trị có sẵn trong CHECK của bảng.</summary>
    public const string Expire = "Expire";

    public static readonly IReadOnlyList<string> All = new[] { Ot, LeaveUse, Adjust, Expire };

    /// <summary>Dòng do tính công ghi và giữ đúng: luôn có nguồn, mỗi (loại, nguồn, ngày) tối đa một dòng.</summary>
    public static bool IsPosted(string sourceType) => sourceType is Ot or LeaveUse;
}

/// <summary>
/// Một dòng sổ nghỉ bù (<c>Ta_CompOffLedger</c>, spec §3.4, D9, ticket T26). Số dư của nhân viên = Σ <see cref="Minutes"/>.
///
/// Bẫy schema S6 (sổ chỉ-thêm nhưng duy nhất theo (Ot, đơn, ngày)) — quy tắc đã chọn:
///  - Dòng <see cref="TaCompOffSourceTypes.Ot"/> / <see cref="TaCompOffSourceTypes.LeaveUse"/> là HÌNH CHIẾU của bảng công: lần tính lại
///    của ngày đó GHI ĐÈ TẠI CHỖ số phút của đúng một dòng (<see cref="Repost"/>, ghi <see cref="UpdatedAtUtc"/>) và XOÁ dòng khi số phút
///    về 0 (đơn bị hủy, không còn OT). Không bao giờ có dòng thứ hai hay dòng bù trừ cho cùng (loại, nguồn, ngày).
///  - Dòng <see cref="TaCompOffSourceTypes.Adjust"/> của HR là chỉ-thêm: tính lại không đụng tới; sửa sai bằng một dòng điều chỉnh khác.
/// Không phải BaseEntity: bảng không có RowVersion (không có thao tác sửa nào của người dùng cần chống ghi đè).
/// </summary>
public class TaCompOffLedgerEntry
{
    public const int NoteMaxLength = 500;
    /// <summary>Một dòng điều chỉnh tối đa 1.000 giờ.</summary>
    public const int MaxAdjustMinutes = 60_000;

    public Guid Id { get; private set; }
    public Guid EmployeeId { get; private set; }
    /// <summary>Pháp nhân của lần tính / của nhân viên lúc điều chỉnh — phạm vi kiểm quyền của dòng.</summary>
    public Guid LegalEntityId { get; private set; }
    /// <summary>Ngày công sinh / dùng phút; ngày hiệu lực của dòng điều chỉnh.</summary>
    public DateOnly EntryDate { get; private set; }
    /// <summary>+ phát sinh / − sử dụng, điều chỉnh. Khác 0 (CHECK của bảng).</summary>
    public int Minutes { get; private set; }
    public string SourceType { get; private set; } = TaCompOffSourceTypes.Adjust;
    /// <summary>Đơn OT (<see cref="TaCompOffSourceTypes.Ot"/>) hoặc đơn nghỉ (<see cref="TaCompOffSourceTypes.LeaveUse"/>); NULL với dòng điều chỉnh.</summary>
    public Guid? SourceId { get; private set; }
    /// <summary>Hạn dùng của dòng cộng (theo <c>CompOffExpiryMonths</c> của pháp nhân); NULL = không hết hạn. V1 chỉ cảnh báo.</summary>
    public DateOnly? ExpireDate { get; private set; }
    public string? Note { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; }
    /// <summary>Lần tính lại gần nhất đã ghi đè số phút của dòng (chỉ dòng hệ thống ghi).</summary>
    public DateTime? UpdatedAtUtc { get; private set; }

    private TaCompOffLedgerEntry() { }

    /// <summary>Hạn dùng của một dòng cộng ghi ngày <paramref name="entryDate"/>: 0 tháng = không hết hạn.</summary>
    public static DateOnly? ExpireDateFor(DateOnly entryDate, int expiryMonths) => expiryMonths > 0 ? entryDate.AddMonths(expiryMonths) : null;

    /// <summary>Dòng hệ thống ghi khi tính công (<see cref="TaCompOffSourceTypes.Ot"/> / <see cref="TaCompOffSourceTypes.LeaveUse"/>).</summary>
    public static TaCompOffLedgerEntry Posted(string sourceType, Guid sourceId, Guid employeeId, Guid legalEntityId, DateOnly entryDate, int minutes,
        DateOnly? expireDate, Guid? userId, DateTime nowUtc)
    {
        if (!TaCompOffSourceTypes.IsPosted(sourceType))
            throw new BusinessRuleViolationException("TA_COMP_OFF_INVALID_SOURCE", "Chỉ dòng OT hoặc dòng dùng nghỉ bù được ghi khi tính công.");
        if (sourceId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_COMP_OFF_SOURCE_REQUIRED", "Dòng sổ nghỉ bù do tính công ghi phải có đơn nguồn.");
        var entry = Create(employeeId, legalEntityId, entryDate, minutes, userId, nowUtc);
        entry.SourceType = sourceType;
        entry.SourceId = sourceId;
        entry.ExpireDate = minutes > 0 ? expireDate : null;
        return entry;
    }

    /// <summary>HR điều chỉnh tay: số phút khác 0, tối đa <see cref="MaxAdjustMinutes"/> mỗi chiều, ghi chú bắt buộc.</summary>
    public static TaCompOffLedgerEntry Adjustment(Guid employeeId, Guid legalEntityId, DateOnly entryDate, int minutes, string? note,
        DateOnly? expireDate, Guid? userId, DateTime nowUtc)
    {
        if (AdjustMinutesError(minutes) is { } minutesError)
            throw new BusinessRuleViolationException("TA_COMP_OFF_INVALID_MINUTES", minutesError);
        if (NoteError(note) is { } noteError)
            throw new BusinessRuleViolationException("TA_COMP_OFF_NOTE_REQUIRED", noteError);
        var entry = Create(employeeId, legalEntityId, entryDate, minutes, userId, nowUtc);
        entry.SourceType = TaCompOffSourceTypes.Adjust;
        entry.Note = note!.Trim();
        entry.ExpireDate = minutes > 0 ? expireDate : null;
        return entry;
    }

    /// <summary>Tính lại cùng (loại, nguồn, ngày) ra số khác: ghi đè tại chỗ. Số 0 không ghi được — người gọi xoá dòng.</summary>
    public void Repost(int minutes, DateOnly? expireDate, DateTime nowUtc)
    {
        if (!TaCompOffSourceTypes.IsPosted(SourceType))
            throw new BusinessRuleViolationException("TA_COMP_OFF_ADJUST_IMMUTABLE", "Dòng điều chỉnh của HR không được ghi đè; hãy thêm một dòng điều chỉnh khác.");
        if (minutes == 0)
            throw new BusinessRuleViolationException("TA_COMP_OFF_ZERO", "Dòng sổ nghỉ bù về 0 phải được xoá, không ghi 0.");
        Minutes = minutes;
        ExpireDate = minutes > 0 ? expireDate : null;
        UpdatedAtUtc = nowUtc;
    }

    public static string? AdjustMinutesError(int minutes)
        => minutes == 0 || Math.Abs(minutes) > MaxAdjustMinutes
            ? $"Số phút điều chỉnh phải khác 0 và không quá {MaxAdjustMinutes:N0} phút ({MaxAdjustMinutes / 60:N0} giờ) mỗi chiều."
            : null;

    public static string? NoteError(string? note)
    {
        if (string.IsNullOrWhiteSpace(note)) return "Phải ghi lý do điều chỉnh sổ nghỉ bù.";
        return note.Trim().Length > NoteMaxLength ? $"Ghi chú tối đa {NoteMaxLength} ký tự." : null;
    }

    private static TaCompOffLedgerEntry Create(Guid employeeId, Guid legalEntityId, DateOnly entryDate, int minutes, Guid? userId, DateTime nowUtc)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        if (minutes == 0)
            throw new BusinessRuleViolationException("TA_COMP_OFF_ZERO", "Dòng sổ nghỉ bù phải khác 0 phút.");
        return new TaCompOffLedgerEntry
        {
            Id = Guid.NewGuid(),
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            EntryDate = entryDate,
            Minutes = minutes,
            CreatedByUserId = userId,
            CreatedAtUtc = nowUtc,
        };
    }
}
