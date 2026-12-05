using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

public static class TaLogImportBatchStatuses
{
    public const string Committed = "Committed";
    public const string RolledBack = "RolledBack";
}

/// <summary>
/// Một lần nhập log chấm công từ tệp (spec §3.3, bảng Ta_LogImportBatches). Dòng được tạo lúc LƯU — xem trước không ghi gì.
/// Mỗi log nhập từ tệp trỏ về đợt nhập của nó (<see cref="TaAttendanceLog.ImportBatchId"/>). Bảng không có RowVersion /
/// UpdatedAtUtc: số dòng nhận được cộng dồn theo từng lô log đã ghi, trong cùng giao dịch với lô đó.
/// </summary>
public class TaLogImportBatch
{
    public const int FileNameMaxLength = 260;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid LegalEntityId { get; private set; }
    public string FileName { get; private set; } = string.Empty;
    public Guid? DocumentId { get; private set; }
    /// <summary>Số dòng dữ liệu của tệp.</summary>
    public int TotalRows { get; private set; }
    /// <summary>Số dòng đã thành log.</summary>
    public int AcceptedRows { get; private set; }
    /// <summary>Số dòng bị bỏ qua (mã lạ, trùng, ngoài thời gian làm việc, sai định dạng…).</summary>
    public int RejectedRows { get; private set; }
    public string Status { get; private set; } = TaLogImportBatchStatuses.Committed;
    /// <summary>Các dòng bị bỏ qua kèm lý do (JSON), để xem lại khi tệp gốc không còn.</summary>
    public string? ErrorsJson { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaLogImportBatch() { }

    /// <summary>Đợt nhập mới: chưa dòng nào được ghi nên mọi dòng đang tính là "bỏ qua" cho tới khi lô log của nó lưu xong.</summary>
    public TaLogImportBatch(Guid legalEntityId, string fileName, int totalRows, Guid createdByUserId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân của tệp log.");
        if (createdByUserId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_USER_REQUIRED", "Không xác định được người nhập.");
        if (totalRows < 0)
            throw new BusinessRuleViolationException("TA_IMPORT_ROWS_INVALID", "Số dòng của tệp không hợp lệ.");

        var name = string.IsNullOrWhiteSpace(fileName) ? "log.xlsx" : Path.GetFileName(fileName.Trim());
        LegalEntityId = legalEntityId;
        FileName = name.Length > FileNameMaxLength ? name[^FileNameMaxLength..] : name;
        TotalRows = totalRows;
        RejectedRows = totalRows;
        CreatedByUserId = createdByUserId;
    }

    /// <summary>Tổng số dòng đã thành log tính tới lô đang lưu; phần còn lại của tệp là số dòng bị bỏ qua.</summary>
    public void SetAccepted(int rows)
    {
        if (rows < 0 || rows > TotalRows)
            throw new BusinessRuleViolationException("TA_IMPORT_ROWS_INVALID", "Số dòng đã nhận vượt quá số dòng của tệp.");
        AcceptedRows = rows;
        RejectedRows = TotalRows - rows;
    }

    public void SetErrors(string? errorsJson) => ErrorsJson = string.IsNullOrWhiteSpace(errorsJson) ? null : errorsJson;
}
