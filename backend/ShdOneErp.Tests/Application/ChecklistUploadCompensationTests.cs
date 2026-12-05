using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Entities.AdmissionVisa;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.DocumentStorage;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression BE-5: UploadChecklistDocumentAsync lưu Document (binary + Doc_Documents) rồi mới lưu link
/// không có transaction → link lỗi để lại Document/binary mồ côi. Sau fix: lỗi link → bù trừ binary,
/// không có link, lỗi gốc giữ nguyên (409 cho concurrency, ném lại cho lỗi khác).
/// </summary>
public class ChecklistUploadCompensationTests
{
    private static readonly Guid UserId = Guid.Parse("B5B5B5B5-0000-0000-0000-000000000001");
    private static readonly Guid AllowedLe = Guid.Parse("B5B5B5B5-0000-0000-0000-0000000000AA");
    private static readonly byte[] PdfBytes = { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x37, 0x0A, 0x25 };

    /// <summary>Ném lỗi ở lần SaveChanges thứ <c>failOnCall</c> (1-based).</summary>
    private sealed class FailingSaveInterceptor : SaveChangesInterceptor
    {
        private readonly int _failOnCall;
        private readonly Func<Exception> _error;
        private int _calls;
        public bool Armed { get; set; }

        public FailingSaveInterceptor(int failOnCall, Func<Exception> error)
        {
            _failOnCall = failOnCall;
            _error = error;
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Armed && ++_calls == _failOnCall) throw _error();
            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }

    private sealed class BytesUpload : IStudentDocumentUpload
    {
        private readonly byte[] _bytes;
        public BytesUpload(byte[] bytes) => _bytes = bytes;
        public string FileName => "passport.pdf";
        public string ContentType => "application/pdf";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static (ShdOneErpDbContext Db, FailingSaveInterceptor Interceptor) CreateDb(int failOnCall, Func<Exception> error)
    {
        var interceptor = new FailingSaveInterceptor(failOnCall, error);
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(interceptor)
            .Options);
        return (db, interceptor);
    }

    private static async Task<(StudentApplication App, ChecklistItem Item)> SeedAsync(ShdOneErpDbContext db)
    {
        var app = new StudentApplication("APP-BE5-" + Guid.NewGuid().ToString("N")[..6], Guid.NewGuid(), AllowedLe, "Korea", "2027-Spring", "D4-1");
        var item = app.AddChecklistItem("PASSPORT", "Hộ chiếu");
        db.StudentApplications.Add(app);
        await db.SaveChangesAsync();
        return (app, item);
    }

    private static ChecklistWriteService Service(ShdOneErpDbContext db, IDocumentStorageService storage)
    {
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        return new ChecklistWriteService(db, user.Object, perm.Object, storage);
    }

    private static Mock<IDocumentStorageService> MockStorage(StoredDocumentResult stored)
    {
        var storage = new Mock<IDocumentStorageService>();
        storage.Setup(s => s.StoreDocumentAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<DataClassification>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(stored);
        return storage;
    }

    [Fact]
    public async Task Upload_LinkSaveThrows_DiscardsStoredBinary_AndRethrows_WithoutLink()
    {
        var (db, interceptor) = CreateDb(1, () => new DbUpdateException("link insert failed"));
        await using var _ = db;
        var (app, item) = await SeedAsync(db);
        var stored = new StoredDocumentResult { DocumentId = Guid.NewGuid(), StoragePath = "2026/12/01/x_passport.pdf", FileSizeBytes = 10, Sha256Checksum = "abc" };
        var storage = MockStorage(stored);
        interceptor.Armed = true;

        var act = () => Service(db, storage.Object).UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(PdfBytes));

        await act.Should().ThrowAsync<DbUpdateException>();
        storage.Verify(s => s.DiscardStoredBinaryAsync(stored, It.IsAny<CancellationToken>()), Times.Once);
        interceptor.Armed = false;
        db.ChangeTracker.Clear();
        (await db.ApplicationDocumentLinks.CountAsync(l => l.DocumentId == stored.DocumentId)).Should().Be(0);
        (await db.ChecklistItems.SingleAsync(c => c.Id == item.Id)).Status.Should().NotBe("Uploaded");
    }

    [Fact]
    public async Task Upload_LinkSaveConcurrencyConflict_Returns409_AndDiscardsStoredBinary()
    {
        var (db, interceptor) = CreateDb(1, () => new DbUpdateConcurrencyException("stale item"));
        await using var _ = db;
        var (app, item) = await SeedAsync(db);
        var stored = new StoredDocumentResult { DocumentId = Guid.NewGuid(), StoragePath = "p", FileSizeBytes = 10, Sha256Checksum = "abc" };
        var storage = MockStorage(stored);
        interceptor.Armed = true;

        var result = await Service(db, storage.Object).UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(PdfBytes));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        storage.Verify(s => s.DiscardStoredBinaryAsync(stored, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Upload_StorageThrows_NoCompensation_AndNoLink()
    {
        var (db, _) = CreateDb(int.MaxValue, () => new Exception());
        await using var __ = db;
        var (app, item) = await SeedAsync(db);
        var storage = new Mock<IDocumentStorageService>();
        storage.Setup(s => s.StoreDocumentAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<DataClassification>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new IOException("disk full"));

        var act = () => Service(db, storage.Object).UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(PdfBytes));

        await act.Should().ThrowAsync<IOException>();
        storage.Verify(s => s.DiscardStoredBinaryAsync(It.IsAny<StoredDocumentResult>(), It.IsAny<CancellationToken>()), Times.Never);
        (await db.ApplicationDocumentLinks.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Upload_HappyPath_DoesNotCompensate()
    {
        var (db, _) = CreateDb(int.MaxValue, () => new Exception());
        await using var __ = db;
        var (app, item) = await SeedAsync(db);
        var stored = new StoredDocumentResult { DocumentId = Guid.NewGuid(), StoragePath = "p", FileSizeBytes = 10, Sha256Checksum = "abc" };
        var storage = MockStorage(stored);

        var result = await Service(db, storage.Object).UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(PdfBytes));

        result.Success.Should().BeTrue(result.Message);
        storage.Verify(s => s.DiscardStoredBinaryAsync(It.IsAny<StoredDocumentResult>(), It.IsAny<CancellationToken>()), Times.Never);
        (await db.ApplicationDocumentLinks.CountAsync(l => l.DocumentId == stored.DocumentId && l.ChecklistItemId == item.Id)).Should().Be(1);
    }

    [Fact]
    public async Task Upload_WithLocalStorage_LinkSaveFails_DeletesBinaryFromDisk()
    {
        var root = Path.Combine(Path.GetTempPath(), "shd-be5-" + Guid.NewGuid().ToString("N"));
        try
        {
            // Lần SaveChanges thứ 1 = Doc_Documents (trong storage), lần 2 = link → lỗi.
            var (db, interceptor) = CreateDb(2, () => new DbUpdateException("link insert failed"));
            await using var _ = db;
            var (app, item) = await SeedAsync(db);
            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:LocalPath"] = root })
                .Build();
            var storage = new LocalFileSystemDocumentStorageService(db, Mock.Of<IPermissionResolver>(), config);
            interceptor.Armed = true;

            var act = () => Service(db, storage).UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(PdfBytes));

            await act.Should().ThrowAsync<DbUpdateException>();
            Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Should().BeEmpty("binary đã ghi phải được bù trừ");
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task DiscardStoredBinary_RejectsPathOutsideStorageRoot()
    {
        var root = Path.Combine(Path.GetTempPath(), "shd-be5-" + Guid.NewGuid().ToString("N"));
        var outside = Path.Combine(Path.GetTempPath(), "shd-be5-outside-" + Guid.NewGuid().ToString("N") + ".txt");
        await File.WriteAllTextAsync(outside, "keep");
        try
        {
            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:LocalPath"] = root })
                .Build();
            var (db, _) = CreateDb(int.MaxValue, () => new Exception());
            await using var __ = db;
            var storage = new LocalFileSystemDocumentStorageService(db, Mock.Of<IPermissionResolver>(), config);

            await storage.DiscardStoredBinaryAsync(new StoredDocumentResult { StoragePath = "../" + Path.GetFileName(outside) });

            File.Exists(outside).Should().BeTrue();
        }
        finally
        {
            if (File.Exists(outside)) File.Delete(outside);
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }
}
