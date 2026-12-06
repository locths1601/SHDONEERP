using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.EOffice;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// EO-M1 — tải tệp theo từng phần và mở tệp đính kèm Văn phòng số: danh sách định dạng/dung lượng, quyền tải tại pháp nhân,
/// gửi lại phần tệp sau khi mất mạng, tệp chưa gắn chỉ người tải mở được, tệp đã gắn theo quyền xem chủ.
/// Kho tạm là kho thật trên một thư mục tạm; kho tài liệu là bản giả trong bộ nhớ.
/// </summary>
public sealed class EOfficeFileServiceTests : IDisposable
{
    private const string Owner = "TestOwner";
    private const string UploadPermission = "eoffice.test.create";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly InMemoryDocumentStorage _storage = new();
    private readonly FakeOwner _owner = new();
    private readonly DataProtectionEOfficeMediaTokens _tokens = new(new Microsoft.AspNetCore.DataProtection.EphemeralDataProtectionProvider());
    private readonly string _tempRoot = Path.Combine(Path.GetTempPath(), "eoffice-chunks-" + Guid.NewGuid().ToString("N"));
    private readonly LocalEOfficeUploadChunkStore _chunks;
    private readonly Guid _uploader = Guid.NewGuid();
    private readonly Guid _viewer = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private Guid _actingUser;

    public EOfficeFileServiceTests()
    {
        _actingUser = _uploader;
        _currentUser.Setup(u => u.UserId).Returns(() => _actingUser);
        _permissions.Setup(p => p.HasPermissionAsync(_uploader, UploadPermission, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _chunks = new LocalEOfficeUploadChunkStore(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["EOffice:UploadTempPath"] = _tempRoot }).Build());
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempRoot)) Directory.Delete(_tempRoot, recursive: true);
    }

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        var context = new ShdOneErpDbContext(options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private EOfficeFileService Service(ShdOneErpDbContext c)
        => new(c, _currentUser.Object, _permissions.Object, _storage, _chunks, new ContextReader(c), new IEOfficeAttachmentOwner[] { _owner }, _tokens);

    private static MemoryStream Bytes(int length, byte fill = 7) => new(Enumerable.Repeat(fill, length).ToArray());

    private async Task<EOfficeAttachmentDto> UploadAsync(EOfficeFileService svc, string fileName, int length)
    {
        var session = (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = fileName, SizeBytes = length })).Data!;
        for (var i = 0; i < session.TotalChunks; i++)
        {
            var size = (int)Math.Min(session.ChunkSizeBytes, length - (long)i * session.ChunkSizeBytes);
            (await svc.UploadChunkAsync(Owner, session.UploadId, i, Bytes(size, (byte)i), size)).Success.Should().BeTrue();
        }
        var completed = await svc.CompleteUploadAsync(Owner, session.UploadId);
        completed.Success.Should().BeTrue(completed.Message);
        return completed.Data!;
    }

    [Theory]
    [InlineData("anh.JPG", EOfficeFileKinds.Image, EOfficePreviewStatuses.Ready)]
    [InlineData("anh.heic", EOfficeFileKinds.Image, EOfficePreviewStatuses.Pending)]
    [InlineData("clip.mp4", EOfficeFileKinds.Video, EOfficePreviewStatuses.Ready)]
    [InlineData("clip.mov", EOfficeFileKinds.Video, EOfficePreviewStatuses.Pending)]
    [InlineData("quyet-dinh.pdf", EOfficeFileKinds.Pdf, EOfficePreviewStatuses.Ready)]
    [InlineData("bao-cao.docx", EOfficeFileKinds.Office, EOfficePreviewStatuses.Pending)]
    [InlineData("slide.pptx", EOfficeFileKinds.Office, EOfficePreviewStatuses.Pending)]
    [InlineData("du-lieu.zip", EOfficeFileKinds.Other, EOfficePreviewStatuses.NotApplicable)]
    public void Policy_ClassifiesByExtension_AndDecidesWhetherConversionIsNeeded(string fileName, string kind, string previewStatus)
    {
        var rule = EOfficeFilePolicy.Find(fileName);
        rule.Should().NotBeNull();
        rule!.Kind.Should().Be(kind);
        EOfficeFilePolicy.InitialPreviewStatus(rule).Should().Be(previewStatus);
    }

    [Theory]
    [InlineData("virus.exe")]
    [InlineData("script.js")]
    [InlineData("trang.html")]
    [InlineData("khong-duoi")]
    [InlineData("anh.jpg.exe")]
    public async Task Create_RefusesFileTypesOutsideTheList(string fileName)
    {
        await using var c = CreateContext();
        var result = await Service(c).CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = fileName, SizeBytes = 10 });
        result.ErrorCode.Should().Be("FILE_TYPE_NOT_ALLOWED");
        (await c.EOfficeUploadSessions.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Create_RefusesTooLargeFiles_BeforeAnyByteIsSent_VideoHasItsOwnLimit()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = EOfficeFilePolicy.DocumentMaxBytes + 1 }))
            .ErrorCode.Should().Be("FILE_TOO_LARGE");
        (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.mp4", SizeBytes = EOfficeFilePolicy.DocumentMaxBytes + 1 }))
            .Success.Should().BeTrue("video được tới 500 MB");
        (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.mp4", SizeBytes = EOfficeFilePolicy.VideoMaxBytes + 1 }))
            .ErrorCode.Should().Be("FILE_TOO_LARGE");
    }

    [Fact]
    public async Task Create_NeedsTheOwnersUploadPermissionAtThatLegalEntity_AndAKnownOwnerType()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _otherLe, FileName = "a.pdf", SizeBytes = 10 })).ErrorCode.Should().Be("FORBIDDEN");
        (await svc.CreateUploadAsync("UnknownOwner", new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = 10 })).ErrorCode.Should().Be("FORBIDDEN");
        _actingUser = _viewer;
        (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = 10 })).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task ChunkedUpload_AfterADroppedConnection_ResumesWithTheMissingChunks_AndStoresTheWholeFile()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var length = EOfficeFilePolicy.ChunkSizeBytes * 2 + 123;
        var session = (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "clip.mp4", SizeBytes = length })).Data!;
        session.TotalChunks.Should().Be(3);

        (await svc.UploadChunkAsync(Owner, session.UploadId, 0, Bytes(EOfficeFilePolicy.ChunkSizeBytes, 1), EOfficeFilePolicy.ChunkSizeBytes)).Success.Should().BeTrue();
        // Mất mạng giữa phần 1: chỉ đến được một nửa → không tính.
        (await svc.UploadChunkAsync(Owner, session.UploadId, 1, Bytes(1000, 2), null)).ErrorCode.Should().Be("INVALID_CHUNK");
        (await svc.UploadChunkAsync(Owner, session.UploadId, 2, Bytes(123, 3), 123)).Success.Should().BeTrue();

        var status = (await svc.GetUploadAsync(Owner, session.UploadId)).Data!;
        status.ReceivedChunks.Should().Equal(0, 2);
        (await svc.CompleteUploadAsync(Owner, session.UploadId)).ErrorCode.Should().Be("UPLOAD_INCOMPLETE");

        (await svc.UploadChunkAsync(Owner, session.UploadId, 1, Bytes(EOfficeFilePolicy.ChunkSizeBytes, 2), EOfficeFilePolicy.ChunkSizeBytes)).Success.Should().BeTrue();
        var attachment = (await svc.CompleteUploadAsync(Owner, session.UploadId)).Data!;

        attachment.Should().BeEquivalentTo(new
        {
            FileName = "clip.mp4", Kind = EOfficeFileKinds.Video, ContentType = "video/mp4", SizeBytes = (long)length,
            PreviewStatus = EOfficePreviewStatuses.Ready, OwnerId = (Guid?)null, UploadedByUserId = _uploader, LegalEntityId = _le
        });
        var stored = _storage.Files[attachment.DocumentId];
        stored.Length.Should().Be(length);
        stored[0].Should().Be(1);
        stored[EOfficeFilePolicy.ChunkSizeBytes].Should().Be(2);
        stored[^1].Should().Be(3);
        _storage.DocumentTypes[attachment.DocumentId].Should().Be(EOfficeAttachment.DocumentType);

        (await c.EOfficeUploadSessions.SingleAsync()).Status.Should().Be(EOfficeUploadStatuses.Completed);
        Directory.Exists(Path.Combine(_tempRoot, session.UploadId.ToString("N"))).Should().BeFalse("kho tạm được dọn sau khi hoàn tất");
        (await svc.CompleteUploadAsync(Owner, session.UploadId)).ErrorCode.Should().Be("NOT_FOUND", "phiên đã hoàn tất không dùng lại được");
    }

    [Fact]
    public async Task Chunk_LongerThanDeclared_IsRefused()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var session = (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = 100 })).Data!;
        (await svc.UploadChunkAsync(Owner, session.UploadId, 0, Bytes(101), null)).ErrorCode.Should().Be("INVALID_CHUNK");
        (await svc.UploadChunkAsync(Owner, session.UploadId, 1, Bytes(100), 100)).ErrorCode.Should().Be("INVALID_CHUNK");
        (await svc.GetUploadAsync(Owner, session.UploadId)).Data!.ReceivedChunks.Should().BeEmpty();
    }

    [Fact]
    public async Task UploadSession_BelongsToItsUploader_AndToItsOwnerType()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var session = (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = 10 })).Data!;

        (await svc.UploadChunkAsync("OtherOwner", session.UploadId, 0, Bytes(10), 10)).ErrorCode.Should().Be("NOT_FOUND");
        _actingUser = _viewer;
        (await svc.UploadChunkAsync(Owner, session.UploadId, 0, Bytes(10), 10)).ErrorCode.Should().Be("NOT_FOUND");
        (await svc.GetUploadAsync(Owner, session.UploadId)).ErrorCode.Should().Be("NOT_FOUND");
        (await svc.CancelUploadAsync(Owner, session.UploadId)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Cancel_ClosesTheSession_AndDropsReceivedChunks()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var session = (await svc.CreateUploadAsync(Owner, new CreateEOfficeUploadRequest { LegalEntityId = _le, FileName = "a.pdf", SizeBytes = 10 })).Data!;
        await svc.UploadChunkAsync(Owner, session.UploadId, 0, Bytes(10), 10);

        (await svc.CancelUploadAsync(Owner, session.UploadId)).Success.Should().BeTrue();
        (await c.EOfficeUploadSessions.SingleAsync()).Status.Should().Be(EOfficeUploadStatuses.Cancelled);
        (await svc.CompleteUploadAsync(Owner, session.UploadId)).ErrorCode.Should().Be("NOT_FOUND");
        _storage.Files.Should().BeEmpty();
    }

    [Fact]
    public async Task Open_UnattachedFile_OnlyTheUploader()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var attachment = await UploadAsync(svc, "a.pdf", 50);

        var mine = await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original);
        mine.Success.Should().BeTrue();
        mine.Data!.ContentType.Should().Be("application/pdf");
        mine.Data.Content.CanSeek.Should().BeTrue("phát theo HTTP Range cần luồng tua được");

        _actingUser = _viewer;
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Open_AttachedFile_FollowsTheOwnersViewRule_AndOtherOwnerTypesCannotOpenIt()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var attachment = await UploadAsync(svc, "a.pdf", 50);
        var ownerId = Guid.NewGuid();
        (await svc.SyncAsync(Owner, ownerId, _le, new[] { attachment.Id })).Success.Should().BeTrue();
        await c.SaveChangesAsync();

        _actingUser = _viewer;
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");
        _owner.Viewers.Add((_viewer, ownerId));
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original)).Success.Should().BeTrue();
        (await svc.OpenAsync("OtherOwner", attachment.Id, EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");

        _actingUser = _uploader;
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND",
            "đã gắn vào chủ thì quyền xem theo chủ, kể cả với người tải");
    }

    [Fact]
    public async Task Open_PreviewBeforeConversion_SaysNotReady()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var attachment = await UploadAsync(svc, "bao-cao.docx", 50);
        attachment.PreviewStatus.Should().Be(EOfficePreviewStatuses.Pending);
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Preview)).ErrorCode.Should().Be("PREVIEW_NOT_READY");
        (await svc.OpenAsync(Owner, attachment.Id, EOfficeFileVariant.Original)).Success.Should().BeTrue("vẫn tải được bản gốc");
    }

    [Fact]
    public async Task Sync_AttachesOrdersAndDetaches_ButOnlyFilesTheCallerUploadedForThatOwnerTypeAndLegalEntity()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var a = await UploadAsync(svc, "a.pdf", 10);
        var b = await UploadAsync(svc, "b.png", 10);
        var ownerId = Guid.NewGuid();

        (await svc.SyncAsync(Owner, ownerId, _le, new[] { b.Id, a.Id })).Success.Should().BeTrue();
        await c.SaveChangesAsync();
        (await c.EOfficeAttachments.SingleAsync(x => x.Id == b.Id)).SortOrder.Should().Be(0);
        (await c.EOfficeAttachments.SingleAsync(x => x.Id == a.Id)).SortOrder.Should().Be(1);

        (await svc.SyncAsync(Owner, ownerId, _le, new[] { a.Id })).Success.Should().BeTrue();
        await c.SaveChangesAsync();
        (await c.EOfficeAttachments.SingleAsync(x => x.Id == b.Id)).OwnerId.Should().BeNull();

        (await svc.SyncAsync(Owner, Guid.NewGuid(), _le, new[] { a.Id })).ErrorCode.Should().Be("INVALID_ATTACHMENTS", "tệp đã gắn chỗ khác");
        (await svc.SyncAsync(Owner, Guid.NewGuid(), _otherLe, new[] { b.Id })).ErrorCode.Should().Be("INVALID_ATTACHMENTS", "khác pháp nhân");
        (await svc.SyncAsync("OtherOwner", Guid.NewGuid(), _le, new[] { b.Id })).ErrorCode.Should().Be("INVALID_ATTACHMENTS", "khác loại chủ");
        (await svc.SyncAsync(Owner, Guid.NewGuid(), _le, new[] { b.Id, b.Id })).ErrorCode.Should().Be("INVALID_ATTACHMENTS");

        _actingUser = _viewer;
        (await svc.SyncAsync(Owner, Guid.NewGuid(), _le, new[] { b.Id })).ErrorCode.Should().Be("INVALID_ATTACHMENTS", "không phải người tải");
    }

    [Fact]
    public async Task MediaToken_IsBoundToItsUserAndFile_AndRechecksTheViewRight()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        var a = await UploadAsync(svc, "a.pdf", 50);
        var b = await UploadAsync(svc, "b.pdf", 50);
        var ownerId = Guid.NewGuid();
        await svc.SyncAsync(Owner, ownerId, _le, new[] { a.Id });
        await c.SaveChangesAsync();

        _actingUser = _viewer;
        (await svc.IssueMediaTokensAsync(Owner, new[] { a.Id, b.Id })).Should().BeEmpty("chưa được xem bài, và tệp b chưa gắn nên chỉ người tải xem");
        _owner.Viewers.Add((_viewer, ownerId));
        var tokens = await svc.IssueMediaTokensAsync(Owner, new[] { a.Id, b.Id, a.Id });
        tokens.Should().ContainSingle().Which.AttachmentId.Should().Be(a.Id);
        (await svc.IssueMediaTokensAsync("OtherOwner", new[] { a.Id })).Should().BeEmpty();

        _actingUser = Guid.NewGuid(); // URL mở ở đâu cũng là quyền của người được cấp, không phải người đang đăng nhập
        var opened = await svc.OpenWithMediaTokenAsync(tokens[0].Token, EOfficeFileVariant.Original);
        opened.Success.Should().BeTrue();
        opened.Data!.ContentType.Should().Be("application/pdf");

        _owner.Viewers.Clear(); // bị gỡ quyền xem sau khi đã nhận mã
        (await svc.OpenWithMediaTokenAsync(tokens[0].Token, EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");

        (await svc.OpenWithMediaTokenAsync(tokens[0].Token[..^2] + "xx", EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");
        (await svc.OpenWithMediaTokenAsync("khong-phai-ma", EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");
        (await svc.OpenWithMediaTokenAsync("", EOfficeFileVariant.Original)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public void MediaToken_Expires()
    {
        var token = _tokens.Issue(new EOfficeMediaGrant(_viewer, Owner, Guid.NewGuid()), TimeSpan.FromMilliseconds(-1));
        _tokens.Read(token).Should().BeNull();
        var valid = _tokens.Issue(new EOfficeMediaGrant(_viewer, Owner, Guid.NewGuid()), TimeSpan.FromMinutes(1));
        _tokens.Read(valid)!.UserId.Should().Be(_viewer);
    }

    // ---------------------------------------------------------------- bản giả

    private sealed class FakeOwner : IEOfficeAttachmentOwner
    {
        public HashSet<(Guid User, Guid Owner)> Viewers { get; } = new();
        public string OwnerType => Owner;
        public string UploadPermissionCode => UploadPermission;
        public Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default) => Task.FromResult(Viewers.Contains((userId, ownerId)));
    }

    /// <summary>Đọc từ DbContext thay cho SP (SP có test SQL riêng).</summary>
    private sealed class ContextReader : IEOfficeFileReader
    {
        private readonly ShdOneErpDbContext _c;
        public ContextReader(ShdOneErpDbContext c) => _c = c;

        public async Task<EOfficeUploadSessionRow?> GetUploadSessionAsync(Guid uploadId, Guid currentUserId, CancellationToken ct = default)
        {
            var s = await _c.EOfficeUploadSessions.AsNoTracking().FirstOrDefaultAsync(x => x.Id == uploadId && x.UserId == currentUserId, ct);
            return s == null ? null : new EOfficeUploadSessionRow
            {
                Id = s.Id, UserId = s.UserId, OwnerType = s.OwnerType, FileName = s.FileName, Kind = s.Kind, TotalBytes = s.TotalBytes,
                ChunkSizeBytes = s.ChunkSizeBytes, TotalChunks = s.TotalChunks, Status = s.Status, AttachmentId = s.AttachmentId, ExpiresAtUtc = s.ExpiresAtUtc
            };
        }

        public async Task<EOfficeAttachmentDto?> GetAttachmentAsync(Guid attachmentId, CancellationToken ct = default)
        {
            var a = await _c.EOfficeAttachments.AsNoTracking().FirstOrDefaultAsync(x => x.Id == attachmentId, ct);
            return a == null ? null : Map(a);
        }

        public async Task<IReadOnlyList<EOfficeAttachmentDto>> GetAttachmentsByOwnerAsync(string ownerType, Guid ownerId, CancellationToken ct = default)
            => (await _c.EOfficeAttachments.AsNoTracking().Where(x => x.OwnerType == ownerType && x.OwnerId == ownerId).OrderBy(x => x.SortOrder).ToListAsync(ct))
                .Select(Map).ToList();

        private static EOfficeAttachmentDto Map(EOfficeAttachment a) => new()
        {
            Id = a.Id, LegalEntityId = a.LegalEntityId, OwnerType = a.OwnerType, OwnerId = a.OwnerId, DocumentId = a.DocumentId, FileName = a.FileName,
            Extension = a.Extension, ContentType = a.ContentType, Kind = a.Kind, SizeBytes = a.SizeBytes, PreviewStatus = a.PreviewStatus,
            PreviewDocumentId = a.PreviewDocumentId, PreviewContentType = a.PreviewContentType, PosterDocumentId = a.PosterDocumentId,
            SortOrder = a.SortOrder, UploadedByUserId = a.UploadedByUserId, CreatedAtUtc = a.CreatedAtUtc
        };
    }
}
