using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.EOffice;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// EO-M2 — hàng chờ bản xem trực tiếp: chuyển đổi xong thì lưu bản xem + ảnh bìa; lỗi thì thử lại tối đa 3 lần rồi báo
/// "không xem trực tiếp được"; máy chủ chưa cài chương trình chuyển đổi thì báo ngay và tự xếp hàng lại khi đã cài.
/// Bộ chuyển đổi là bản giả; chuyển đổi thật bằng LibreOffice/FFmpeg cần máy chủ có cài (NOT_VERIFIED trên máy dev).
/// </summary>
public class EOfficePreviewProcessorTests
{
    private readonly InMemoryDocumentStorage _storage = new();
    private readonly FakeConverter _converter = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _uploader = Guid.NewGuid();

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private EOfficePreviewProcessor Processor(ShdOneErpDbContext c) => new(c, _storage, _converter);

    private async Task<EOfficeAttachment> AddAsync(ShdOneErpDbContext c, string fileName, string kind, string status = EOfficePreviewStatuses.Pending)
    {
        var stored = await _storage.StoreDocumentAsync(new MemoryStream(new byte[] { 1, 2, 3 }), fileName, "x", DataClassification.Internal, _le, _uploader,
            null, EOfficeAttachment.DocumentType);
        var a = new EOfficeAttachment(_le, "TestOwner", stored.DocumentId, fileName, Path.GetExtension(fileName), "x", kind, 3, status, _uploader);
        c.EOfficeAttachments.Add(a);
        await c.SaveChangesAsync();
        return a;
    }

    [Fact]
    public async Task Office_IsConvertedToPdf_AndStoredAsAnAttachmentDocument()
    {
        await using var c = CreateContext();
        var a = await AddAsync(c, "bao-cao.docx", EOfficeFileKinds.Office);

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();
        (await Processor(c).ProcessNextAsync()).Should().BeFalse("hàng chờ đã trống");

        var row = await c.EOfficeAttachments.SingleAsync();
        row.PreviewStatus.Should().Be(EOfficePreviewStatuses.Ready);
        row.PreviewContentType.Should().Be("application/pdf");
        row.PosterDocumentId.Should().BeNull();
        _storage.Files[row.PreviewDocumentId!.Value].Should().Equal((byte)'P');
        _storage.DocumentTypes[row.PreviewDocumentId.Value].Should().Be(EOfficeAttachment.DocumentType);
        _converter.Calls.Should().ContainSingle().Which.Should().Be((".docx", EOfficeFileKinds.Office, 3));
        a.Id.Should().Be(row.Id);
    }

    [Fact]
    public async Task Video_GetsAnMp4AndAPoster()
    {
        await using var c = CreateContext();
        await AddAsync(c, "clip.mov", EOfficeFileKinds.Video);
        await Processor(c).ProcessNextAsync();

        var row = await c.EOfficeAttachments.SingleAsync();
        row.PreviewContentType.Should().Be("video/mp4");
        row.PosterDocumentId.Should().NotBeNull();
        _storage.Files[row.PosterDocumentId!.Value].Should().Equal((byte)'J');
    }

    [Fact]
    public async Task ReadyAndNotApplicableFiles_AreNeverPickedUp()
    {
        await using var c = CreateContext();
        await AddAsync(c, "a.pdf", EOfficeFileKinds.Pdf, EOfficePreviewStatuses.Ready);
        await AddAsync(c, "a.zip", EOfficeFileKinds.Other, EOfficePreviewStatuses.NotApplicable);
        (await Processor(c).ProcessNextAsync()).Should().BeFalse();
        _converter.Calls.Should().BeEmpty();
    }

    [Fact]
    public async Task Failure_IsRetried_ThenReportedAsNotViewable_AndNothingIsLeftInStorage()
    {
        await using var c = CreateContext();
        await AddAsync(c, "hong.pptx", EOfficeFileKinds.Office);
        _converter.FailWith = new EOfficeConversionException("CONVERTER_ERROR", "tệp hỏng");

        for (var i = 1; i <= EOfficePreviewProcessor.MaxAttempts; i++)
        {
            (await Processor(c).ProcessNextAsync()).Should().BeTrue();
            var row = await c.EOfficeAttachments.SingleAsync();
            row.PreviewAttempts.Should().Be(i);
            row.PreviewStatus.Should().Be(i < EOfficePreviewProcessor.MaxAttempts ? EOfficePreviewStatuses.Pending : EOfficePreviewStatuses.Failed);
        }

        (await c.EOfficeAttachments.SingleAsync()).PreviewError.Should().StartWith("CONVERTER_ERROR");
        _storage.Files.Should().HaveCount(1, "chỉ còn tệp gốc");
        (await Processor(c).ProcessNextAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task MissingConverter_FailsAtOnce_ThenIsRequeuedOnceInstalled()
    {
        await using var c = CreateContext();
        await AddAsync(c, "bao-cao.docx", EOfficeFileKinds.Office);
        _converter.Available = false;

        await Processor(c).ProcessNextAsync();
        var row = await c.EOfficeAttachments.SingleAsync();
        row.PreviewStatus.Should().Be(EOfficePreviewStatuses.Failed);
        row.PreviewError.Should().StartWith(EOfficePreviewProcessor.ConverterMissingCode);
        _converter.Calls.Should().BeEmpty();

        (await Processor(c).RequeueWhenConverterInstalledAsync()).Should().Be(0, "vẫn chưa cài");
        _converter.Available = true;
        (await Processor(c).RequeueWhenConverterInstalledAsync()).Should().Be(1);
        await Processor(c).ProcessNextAsync();
        (await c.EOfficeAttachments.SingleAsync()).PreviewStatus.Should().Be(EOfficePreviewStatuses.Ready);
    }

    [Fact]
    public async Task StaleProcessing_IsRequeued()
    {
        await using var c = CreateContext();
        var a = await AddAsync(c, "bao-cao.docx", EOfficeFileKinds.Office);
        a.MarkPreviewProcessing();
        typeof(ShdOneErp.Domain.Common.BaseEntity).GetProperty("UpdatedAtUtc")!.SetValue(a, DateTime.UtcNow.AddHours(-5));
        await c.SaveChangesAsync();

        (await Processor(c).RecoverStaleAsync(TimeSpan.FromHours(2))).Should().Be(1);
        (await c.EOfficeAttachments.SingleAsync()).PreviewStatus.Should().Be(EOfficePreviewStatuses.Pending);
    }

    [Fact]
    public void ProcessConverter_WithoutConfiguredPrograms_HasNoConverter()
    {
        var converter = new ProcessEOfficeFileConverter(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [ProcessEOfficeFileConverter.LibreOfficePathKey] = @"C:\khong-co\soffice.exe",
            [ProcessEOfficeFileConverter.WorkPathKey] = Path.Combine(Path.GetTempPath(), "eoffice-conv-" + Guid.NewGuid().ToString("N"))
        }).Build());

        converter.IsAvailableFor(EOfficeFileKinds.Office).Should().BeFalse("tệp chương trình không tồn tại");
        converter.IsAvailableFor(EOfficeFileKinds.Video).Should().BeFalse();
        converter.IsAvailableFor(EOfficeFileKinds.Pdf).Should().BeFalse();
        var act = async () => await converter.ConvertAsync(new MemoryStream(new byte[] { 1 }), ".docx", EOfficeFileKinds.Office);
        act.Should().ThrowAsync<EOfficeConversionException>().Result.Which.Code.Should().Be(EOfficePreviewProcessor.ConverterMissingCode);
    }

    private sealed class FakeConverter : IEOfficeFileConverter
    {
        public bool Available { get; set; } = true;
        public Exception? FailWith { get; set; }
        public List<(string Extension, string Kind, long InputLength)> Calls { get; } = new();

        public bool IsAvailableFor(string kind) => Available && kind is EOfficeFileKinds.Office or EOfficeFileKinds.Video or EOfficeFileKinds.Image;

        public async Task<EOfficeConversionResult> ConvertAsync(Stream original, string extension, string kind, CancellationToken ct = default)
        {
            using var copy = new MemoryStream();
            await original.CopyToAsync(copy, ct);
            Calls.Add((extension, kind, copy.Length));
            if (FailWith != null) throw FailWith;
            return kind == EOfficeFileKinds.Video
                ? new EOfficeConversionResult(new MemoryStream(new[] { (byte)'M' }), "video/mp4", new MemoryStream(new[] { (byte)'J' }))
                : new EOfficeConversionResult(new MemoryStream(new[] { (byte)'P' }), "application/pdf", null);
        }
    }
}
