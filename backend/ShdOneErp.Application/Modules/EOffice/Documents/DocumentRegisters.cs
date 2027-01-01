using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

/// <summary>Số văn bản theo trạng thái (ô đếm VT-L01). "Overdue" của văn bản đến đếm chồng lên trạng thái gốc.</summary>
public sealed class DocumentStatusCountDto
{
    public string Status { get; set; } = string.Empty;
    public int Count { get; set; }
}

/// <summary>Xuất sổ văn bản (VT-L04): một sổ, khoảng ngày (ngày đến / ngày ban hành) tối đa 366 ngày.</summary>
public sealed class DocumentRegisterQuery
{
    public Guid BookId { get; set; }
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
}

public sealed class IncomingRegisterRowDto
{
    public Guid Id { get; set; }
    public int Year { get; set; }
    public int IncomingNumber { get; set; }
    public DateTime ReceivedDate { get; set; }
    public string? Symbol { get; set; }
    public DateTime? SignedDate { get; set; }
    public string? IssuingAuthority { get; set; }
    public string? DocumentTypeName { get; set; }
    public string? Summary { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string Status { get; set; } = string.Empty;
    public DateTime? DueDate { get; set; }
    public bool IsOverdue { get; set; }
    public string? LeadName { get; set; }
    public int AttachmentCount { get; set; }
}

public sealed class OutgoingRegisterRowDto
{
    public Guid Id { get; set; }
    public int Year { get; set; }
    public int OutgoingNumber { get; set; }
    public string? Symbol { get; set; }
    public DateTime IssuedDate { get; set; }
    public string? DocumentTypeName { get; set; }
    public string? Summary { get; set; }
    public string? SignerName { get; set; }
    public string? ExternalRecipients { get; set; }
    public int InternalRecipientCount { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string? CreatedByName { get; set; }
    /// <summary>Issued, hoặc Numbered: đã cấp số, chưa có bản ký (PO 14/12/2026).</summary>
    public string Status { get; set; } = OutgoingDocumentStatuses.Issued;
}

public interface IDocumentRegisterReader
{
    Task<IReadOnlyList<DocumentStatusCountDto>> GetIncomingStatusCountsAsync(Guid userId, IncomingDocumentQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<DocumentStatusCountDto>> GetOutgoingStatusCountsAsync(Guid userId, OutgoingDocumentQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<IncomingRegisterRowDto>> GetIncomingRegisterAsync(Guid userId, Guid bookId, DateOnly from, DateOnly to, CancellationToken ct = default);
    Task<IReadOnlyList<OutgoingRegisterRowDto>> GetOutgoingRegisterAsync(Guid userId, Guid bookId, DateOnly from, DateOnly to, CancellationToken ct = default);
}

public interface IDocumentRegisterService
{
    Task<Result<IReadOnlyList<DocumentStatusCountDto>>> GetIncomingStatusCountsAsync(IncomingDocumentQuery query, CancellationToken ct = default);
    Task<Result<IReadOnlyList<DocumentStatusCountDto>>> GetOutgoingStatusCountsAsync(OutgoingDocumentQuery query, CancellationToken ct = default);
    Task<Result<DownloadedFile>> ExportIncomingAsync(DocumentRegisterQuery query, CancellationToken ct = default);
    Task<Result<DownloadedFile>> ExportOutgoingAsync(DocumentRegisterQuery query, CancellationToken ct = default);
}

/// <summary>
/// Ô đếm và xuất sổ văn bản (EO-07). Ô đếm và dữ liệu sổ chỉ gồm văn bản người dùng được thấy (SQL tính, VT-S01).
/// Xuất sổ cần thêm <c>eoffice.incoming_doc.export</c> / <c>eoffice.outgoing_doc.export</c> tại pháp nhân của sổ (rule 40: độc lập).
/// </summary>
public sealed class DocumentRegisterService : IDocumentRegisterService
{
    public const int MaxRangeDays = 366;
    private const string XlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private readonly IShdOneErpDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IDocumentRegisterReader _reader;

    public DocumentRegisterService(IShdOneErpDbContext db, ICurrentUser currentUser, IPermissionResolver permissions, IDocumentRegisterReader reader)
    {
        _db = db;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
    }

    public async Task<Result<IReadOnlyList<DocumentStatusCountDto>>> GetIncomingStatusCountsAsync(IncomingDocumentQuery query, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? Result<IReadOnlyList<DocumentStatusCountDto>>.Ok(await _reader.GetIncomingStatusCountsAsync(me, query, ct))
            : Result<IReadOnlyList<DocumentStatusCountDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    public async Task<Result<IReadOnlyList<DocumentStatusCountDto>>> GetOutgoingStatusCountsAsync(OutgoingDocumentQuery query, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? Result<IReadOnlyList<DocumentStatusCountDto>>.Ok(await _reader.GetOutgoingStatusCountsAsync(me, query, ct))
            : Result<IReadOnlyList<DocumentStatusCountDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    public async Task<Result<DownloadedFile>> ExportIncomingAsync(DocumentRegisterQuery query, CancellationToken ct = default)
    {
        var ready = await PrepareAsync(query, incoming: true, ct);
        if (!ready.Success) return Result<DownloadedFile>.Fail(ready.ErrorCode!, ready.Message!);
        var (me, book, from, to) = ready.Data;

        var rows = await _reader.GetIncomingRegisterAsync(me, book.Id, from, to, ct);
        var data = rows.Select(r => (IReadOnlyList<string?>)new[]
        {
            $"{r.IncomingNumber}/{r.Year}", Day(r.ReceivedDate), S(r.Symbol), Day(r.SignedDate), S(r.IssuingAuthority), S(r.DocumentTypeName),
            S(r.Summary), UrgencyLabel(r.Urgency), ConfidentialityLabel(r.Confidentiality), S(r.LeadName), Day(r.DueDate),
            r.IsOverdue ? "Quá hạn" : IncomingStatusLabel(r.Status), r.AttachmentCount.ToString(CultureInfo.InvariantCulture),
        }).ToList();
        var bytes = StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("Sổ văn bản đến",
            new[] { "Số đến", "Ngày đến", "Số ký hiệu", "Ngày ký", "Cơ quan ban hành", "Loại văn bản", "Trích yếu", "Độ khẩn", "Độ mật",
                "Người chủ trì", "Hạn xử lý", "Trạng thái", "Số tệp" }, data));
        return File(bytes, $"So_van_ban_den_{book.Code}_{from:yyyyMMdd}_{to:yyyyMMdd}.xlsx");
    }

    public async Task<Result<DownloadedFile>> ExportOutgoingAsync(DocumentRegisterQuery query, CancellationToken ct = default)
    {
        var ready = await PrepareAsync(query, incoming: false, ct);
        if (!ready.Success) return Result<DownloadedFile>.Fail(ready.ErrorCode!, ready.Message!);
        var (me, book, from, to) = ready.Data;

        var rows = await _reader.GetOutgoingRegisterAsync(me, book.Id, from, to, ct);
        var data = rows.Select(r => (IReadOnlyList<string?>)new[]
        {
            r.OutgoingNumber.ToString(CultureInfo.InvariantCulture), S(r.Symbol), Day(r.IssuedDate), S(r.DocumentTypeName), S(r.Summary),
            S(r.SignerName), S(r.ExternalRecipients),
            r.InternalRecipientCount > 0 ? r.InternalRecipientCount.ToString(CultureInfo.InvariantCulture) : null,
            UrgencyLabel(r.Urgency), ConfidentialityLabel(r.Confidentiality), S(r.CreatedByName),
            r.Status == OutgoingDocumentStatuses.Numbered ? "Đã cấp số, chưa phát hành" : null,
        }).ToList();
        var sheet = book.Kind == DocumentBookKinds.Internal ? "Sổ văn bản nội bộ" : "Sổ văn bản đi";
        var bytes = StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput(sheet,
            new[] { "Số", "Số ký hiệu", "Ngày ban hành", "Loại văn bản", "Trích yếu", "Người ký", "Nơi nhận ngoài", "Số người nhận nội bộ",
                "Độ khẩn", "Độ mật", "Người soạn", "Ghi chú" }, data));
        var prefix = book.Kind == DocumentBookKinds.Internal ? "So_van_ban_noi_bo" : "So_van_ban_di";
        return File(bytes, $"{prefix}_{book.Code}_{from:yyyyMMdd}_{to:yyyyMMdd}.xlsx");
    }

    private sealed record BookInfo(Guid Id, Guid LegalEntityId, string Kind, string Code);

    /// <summary>Kiểm sổ (đúng loại), khoảng ngày và quyền xuất tại pháp nhân của sổ.</summary>
    private async Task<Result<(Guid Me, BookInfo Book, DateOnly From, DateOnly To)>> PrepareAsync(DocumentRegisterQuery query, bool incoming, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } me) return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (query.BookId == Guid.Empty) return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", "Chọn sổ văn bản.");
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var to = query.ToDate ?? today;
        var from = query.FromDate ?? new DateOnly(to.Year, 1, 1);
        if (from > to) return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", "Từ ngày phải trước hoặc bằng đến ngày.");
        if (to.DayNumber - from.DayNumber + 1 > MaxRangeDays)
            return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", $"Mỗi lần xuất tối đa {MaxRangeDays} ngày.");

        var book = await _db.EOfficeDocumentBooks.AsNoTracking().Where(b => b.Id == query.BookId)
            .Select(b => new BookInfo(b.Id, b.LegalEntityId, b.Kind, b.Code)).FirstOrDefaultAsync(ct);
        var kindOk = book != null && (incoming ? book.Kind == DocumentBookKinds.Incoming : book.Kind != DocumentBookKinds.Incoming);
        if (!kindOk) return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("NOT_FOUND", "Không tìm thấy sổ văn bản.");

        var permission = incoming ? EOfficePermissions.IncomingDocExport : EOfficePermissions.OutgoingDocExport;
        if (!await EOfficePermissions.HasAsync(_permissions, me, permission, book!.LegalEntityId, ct))
            return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Fail("FORBIDDEN", $"Bạn không có quyền {permission} tại pháp nhân của sổ này.");
        return Result<(Guid, BookInfo, DateOnly, DateOnly)>.Ok((me, book, from, to));
    }

    private static Result<DownloadedFile> File(byte[] bytes, string name)
        => Result<DownloadedFile>.Ok(new DownloadedFile { Content = new MemoryStream(bytes), FileName = name, ContentType = XlsxType });

    private static string? S(string? v) => StudentExcelPackageHelper.SanitizeSpreadsheetFormula(v);
    private static string? Day(DateTime? d) => d?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);

    public static string UrgencyLabel(string v) => v switch
    {
        DocumentUrgencies.Urgent => "Khẩn",
        DocumentUrgencies.VeryUrgent => "Thượng khẩn",
        DocumentUrgencies.Flash => "Hỏa tốc",
        _ => "Thường",
    };

    public static string ConfidentialityLabel(string v) => v switch
    {
        DocumentConfidentialities.Confidential => "Mật",
        DocumentConfidentialities.Secret => "Tối mật",
        DocumentConfidentialities.TopSecret => "Tuyệt mật",
        _ => "Thường",
    };

    public static string IncomingStatusLabel(string v) => v switch
    {
        IncomingDocumentStatuses.AwaitingAssignment => "Chờ phân công",
        IncomingDocumentStatuses.InProgress => "Đang xử lý",
        IncomingDocumentStatuses.Completed => "Hoàn thành",
        _ => v,
    };
}
