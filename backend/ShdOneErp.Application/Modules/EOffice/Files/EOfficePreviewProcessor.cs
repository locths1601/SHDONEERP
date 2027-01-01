using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.EOffice.Files;

/// <summary>
/// Kết quả chuyển đổi: luồng đọc bản xem và ảnh bìa. Đóng kết quả thì bộ chuyển đổi dọn thư mục tạm của nó.
/// </summary>
public sealed class EOfficeConversionResult : IAsyncDisposable
{
    private readonly Func<ValueTask>? _cleanup;

    public EOfficeConversionResult(Stream? preview, string? previewContentType, Stream? poster, Func<ValueTask>? cleanup = null)
    {
        Preview = preview;
        PreviewContentType = previewContentType;
        Poster = poster;
        _cleanup = cleanup;
    }

    public Stream? Preview { get; }
    public string? PreviewContentType { get; }
    public Stream? Poster { get; }

    public async ValueTask DisposeAsync()
    {
        if (Preview != null) await Preview.DisposeAsync();
        if (Poster != null) await Poster.DisposeAsync();
        if (_cleanup != null) await _cleanup();
    }
}

/// <summary>Lỗi chuyển đổi có mã (vd. thiếu chương trình chuyển đổi trên máy chủ).</summary>
public sealed class EOfficeConversionException : Exception
{
    public string Code { get; }
    public EOfficeConversionException(string code, string message) : base(message) => Code = code;
}

/// <summary>
/// Bộ chuyển đổi tệp sang bản xem trực tiếp (hạ tầng: LibreOffice, FFmpeg chạy trên máy chủ SHD — ADR-014).
/// Không gửi tệp ra dịch vụ ngoài.
/// </summary>
public interface IEOfficeFileConverter
{
    /// <summary>Máy chủ có chương trình chuyển đổi cho nhóm tệp này không.</summary>
    bool IsAvailableFor(string kind);

    /// <summary>
    /// Chuyển tệp gốc (<paramref name="original"/>, đuôi <paramref name="extension"/>) sang bản xem.
    /// Ném <see cref="EOfficeConversionException"/> khi không chuyển được.
    /// </summary>
    Task<EOfficeConversionResult> ConvertAsync(Stream original, string extension, string kind, CancellationToken ct = default);
}

/// <summary>
/// Xử lý hàng chờ bản xem (EO-M2): lấy tệp <c>Pending</c> cũ nhất, chuyển đổi, lưu bản xem và ảnh bìa vào Document Foundation.
/// Gọi từ worker nền, mỗi lần một scope DI. Nhiều instance cùng chạy là an toàn: nhận tệp bằng rowversion, ai lưu sau thì bỏ qua.
/// </summary>
public class EOfficePreviewProcessor
{
    public const int MaxAttempts = 3;
    public const string ConverterMissingCode = "CONVERTER_MISSING";

    private readonly IShdOneErpDbContext _context;
    private readonly IDocumentStorageService _storage;
    private readonly IEOfficeFileConverter _converter;

    public EOfficePreviewProcessor(IShdOneErpDbContext context, IDocumentStorageService storage, IEOfficeFileConverter converter)
    {
        _context = context;
        _storage = storage;
        _converter = converter;
    }

    /// <summary>Xử lý một tệp; <c>false</c> khi hàng chờ trống.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken ct = default)
    {
        var attachment = await _context.EOfficeAttachments
            .Where(a => a.PreviewStatus == EOfficePreviewStatuses.Pending)
            .OrderBy(a => a.CreatedAtUtc).ThenBy(a => a.Id)
            .FirstOrDefaultAsync(ct);
        if (attachment == null) return false;

        if (!_converter.IsAvailableFor(attachment.Kind))
        {
            attachment.MarkPreviewFailed($"{ConverterMissingCode}: máy chủ chưa cài chương trình chuyển đổi cho tệp {attachment.Kind}.");
            return await TrySaveAsync(ct) || true;
        }

        attachment.MarkPreviewProcessing();
        if (!await TrySaveAsync(ct)) return true; // instance khác đã nhận tệp này

        var stored = new List<StoredDocumentResult>();
        try
        {
            await using var original = await _storage.GetDocumentStreamForModuleAsync(attachment.DocumentId, EOfficeAttachment.DocumentType, ct)
                                       ?? throw new EOfficeConversionException("ORIGINAL_MISSING", "Tệp gốc không còn trong kho lưu trữ.");
            await using var output = await _converter.ConvertAsync(original, attachment.Extension, attachment.Kind, ct);

            Guid? previewId = null, posterId = null;
            var previewContentType = output.PreviewContentType ?? "application/octet-stream";
            if (output.Preview != null)
            {
                var doc = await StoreAsync(attachment, output.Preview, previewContentType, ct);
                stored.Add(doc);
                previewId = doc.DocumentId;
            }
            if (output.Poster != null)
            {
                var doc = await StoreAsync(attachment, output.Poster, "image/jpeg", ct);
                stored.Add(doc);
                posterId = doc.DocumentId;
            }
            if (previewId == null && posterId == null)
                throw new EOfficeConversionException("NO_OUTPUT", "Chuyển đổi không tạo ra bản xem.");

            attachment.MarkPreviewReady(previewId, previewId.HasValue ? previewContentType : null, posterId);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            foreach (var s in stored) await _storage.DiscardStoredBinaryAsync(s, CancellationToken.None);
            attachment.RequeuePreview();
            await TrySaveAsync(CancellationToken.None);
            throw;
        }
        catch (Exception ex)
        {
            foreach (var s in stored) await _storage.DiscardStoredBinaryAsync(s, CancellationToken.None);
            var code = ex is EOfficeConversionException ce ? ce.Code : "CONVERSION_ERROR";
            if (attachment.PreviewAttempts < MaxAttempts && ex is not EOfficeConversionException { Code: ConverterMissingCode })
                attachment.RequeuePreview();
            else
                attachment.MarkPreviewFailed($"{code}: {ex.Message}");
        }

        await TrySaveAsync(ct);
        return true;
    }

    /// <summary>Tệp kẹt ở <c>Processing</c> quá lâu (worker dừng giữa chừng): xếp hàng lại, hết lượt thử thì báo lỗi.</summary>
    public async Task<int> RecoverStaleAsync(TimeSpan staleAfter, CancellationToken ct = default)
    {
        var cutoff = DateTime.UtcNow - staleAfter;
        var stale = await _context.EOfficeAttachments
            .Where(a => a.PreviewStatus == EOfficePreviewStatuses.Processing && (a.UpdatedAtUtc ?? a.CreatedAtUtc) < cutoff)
            .ToListAsync(ct);
        foreach (var a in stale)
        {
            if (a.PreviewAttempts < MaxAttempts) a.RequeuePreview();
            else a.MarkPreviewFailed("TIMEOUT: chuyển đổi quá lâu.");
        }
        if (stale.Count > 0) await TrySaveAsync(ct);
        return stale.Count;
    }

    /// <summary>Máy chủ vừa được cài chương trình chuyển đổi: tệp từng lỗi vì thiếu chương trình được xếp hàng lại.</summary>
    public async Task<int> RequeueWhenConverterInstalledAsync(CancellationToken ct = default)
    {
        var failed = await _context.EOfficeAttachments
            .Where(a => a.PreviewStatus == EOfficePreviewStatuses.Failed && a.PreviewError != null && a.PreviewError.StartsWith(ConverterMissingCode))
            .ToListAsync(ct);
        var requeued = 0;
        foreach (var a in failed.Where(a => _converter.IsAvailableFor(a.Kind)))
        {
            a.RequeuePreview();
            requeued++;
        }
        if (requeued > 0) await TrySaveAsync(ct);
        return requeued;
    }

    private async Task<StoredDocumentResult> StoreAsync(EOfficeAttachment attachment, Stream stream, string contentType, CancellationToken ct)
    {
        var name = Path.GetFileNameWithoutExtension(attachment.FileName) + contentType switch
        {
            "application/pdf" => ".pdf", "video/mp4" => ".mp4", "image/jpeg" => ".jpg", _ => ".bin"
        };
        return await _storage.StoreDocumentAsync(stream, name, contentType, DataClassification.Internal, attachment.LegalEntityId,
            attachment.UploadedByUserId, partyId: null, EOfficeAttachment.DocumentType, ct);
    }

    private async Task<bool> TrySaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            return false;
        }
    }
}
