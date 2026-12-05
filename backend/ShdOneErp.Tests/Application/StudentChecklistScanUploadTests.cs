using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Chủ sản phẩm 05/12/2026: bản scan hạng mục checklist nhận thêm ảnh JPG/PNG (xem trực tiếp ở trang xem file).
/// Tab tài liệu học viên vẫn chỉ nhận định dạng cấu hình (.doc/.docx/.pdf). Ảnh vẫn phải đúng chữ ký tệp.
/// </summary>
public class StudentChecklistScanUploadTests
{
    private static readonly byte[] Jpeg = { 0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46 };
    private static readonly byte[] Png = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00 };
    private static readonly byte[] Text = "Hello world, not an image"u8.ToArray();

    [Theory]
    [InlineData("Passport.jpg", "image/jpeg")]
    [InlineData("Passport.JPEG", "image/jpeg")]
    [InlineData("Passport.png", "image/png")]
    public async Task ChecklistScan_AcceptsImages_AndStoresTheServerChosenContentType(string fileName, string expectedType)
    {
        var bytes = fileName.EndsWith("png", StringComparison.OrdinalIgnoreCase) ? Png : Jpeg;
        var (service, partyId, storage) = await BuildAsync();

        // Client khai báo sai kiểu nội dung: máy chủ không tin, lưu theo phần mở rộng đã kiểm chữ ký.
        var result = await service.UploadChecklistScanAsync(partyId, new BytesUpload(fileName, "text/html", bytes));

        result.Success.Should().BeTrue(result.Message);
        storage.Verify(s => s.StoreDocumentAsync(It.IsAny<Stream>(), fileName, expectedType,
            It.IsAny<DataClassification>(), It.IsAny<Guid>(), It.IsAny<Guid>(), (Guid?)partyId,
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ChecklistScan_StillAcceptsPdf()
    {
        var (service, partyId, _) = await BuildAsync();

        var result = await service.UploadChecklistScanAsync(partyId,
            new BytesUpload("Passport.pdf", "application/pdf", "%PDF-1.7 test"u8.ToArray()));

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task ChecklistScan_RejectsAFakeImage_WhoseContentIsNotAnImage()
    {
        var (service, partyId, storage) = await BuildAsync();

        var result = await service.UploadChecklistScanAsync(partyId, new BytesUpload("Passport.jpg", "image/jpeg", Text));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("INVALID_FILE");
        storage.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("scan.svg")]
    [InlineData("scan.gif")]
    [InlineData("scan.webp")]
    public async Task ChecklistScan_RejectsOtherImageFormats(string fileName)
    {
        var (service, partyId, _) = await BuildAsync();

        var result = await service.UploadChecklistScanAsync(partyId, new BytesUpload(fileName, "image/png", Png));

        result.Success.Should().BeFalse();
        result.Message.Should().Contain(".jpg").And.Contain(".png");
    }

    [Fact]
    public async Task StudentDocumentsTab_StillRejectsImages()
    {
        var (service, partyId, _) = await BuildAsync();

        var result = await service.UploadDocumentsAsync(partyId, new[] { new BytesUpload("Passport.jpg", "image/jpeg", Jpeg) });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("INVALID_FILE");
    }

    [Theory]
    [InlineData(".jpg")]
    [InlineData(".jpeg")]
    [InlineData(".png")]
    public void Signature_RecognisesScanImages(string extension)
    {
        StudentFileSignature.IsValid(extension, extension == ".png" ? Png : Jpeg).Should().BeTrue();
        StudentFileSignature.IsValid(extension, Text).Should().BeFalse();
    }

    private static async Task<(StudentDirectoryWriteService Service, Guid PartyId, Mock<IDocumentStorageService> Storage)> BuildAsync()
    {
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase($"scan-upload-{Guid.NewGuid()}").Options);

        var legalEntityId = Guid.NewGuid();
        var party = new Party(PartyType.Person, "HV-SCAN-1");
        db.Parties.Add(party);
        db.StudentProfiles.Add(new StudentProfile(party.Id, legalEntityId));
        await db.SaveChangesAsync();

        var userId = Guid.NewGuid();
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(userId);
        user.SetupGet(u => u.Username).Returns("tester");
        user.SetupGet(u => u.IsAuthenticated).Returns(true);

        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(userId, StudentDirectoryWriteService.PermissionManage, legalEntityId,
                It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var storage = new Mock<IDocumentStorageService>();
        storage.Setup(s => s.StoreDocumentAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<DataClassification>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<Guid?>(),
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => new StoredDocumentResult { DocumentId = Guid.NewGuid(), FileSizeBytes = 10, Sha256Checksum = "abc" });

        var options = new Mock<IStudentDirectoryUploadOptions>();
        options.SetupGet(o => o.AllowedExtensions).Returns(new[] { ".doc", ".docx", ".pdf" });
        options.SetupGet(o => o.MaxFileSizeBytes).Returns(10 * 1024 * 1024);
        options.SetupGet(o => o.MaxFilesPerRequest).Returns(10);

        var service = new StudentDirectoryWriteService(db, user.Object, perm.Object, storage.Object, options.Object);
        return (service, party.Id, storage);
    }

    private sealed class BytesUpload : IStudentDocumentUpload
    {
        private readonly byte[] _bytes;
        public BytesUpload(string fileName, string contentType, byte[] bytes)
        {
            FileName = fileName;
            ContentType = contentType;
            _bytes = bytes;
        }
        public string FileName { get; }
        public string ContentType { get; }
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }
}
