using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Api.Middlewares;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Services;
using ShdOneErp.Application.Modules.AdmissionVisa.Validators;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.AdmissionVisa;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression BE-2: BE-FLOW-1 (ma trận trạng thái), BE-UP-1 (upload/download checklist),
/// BE-CC-1 (rowversion Reset/Delete + DbUpdateConcurrencyException → 409).
/// </summary>
public class AdmissionHardeningTests
{
    private static readonly Guid UserId = Guid.Parse("B2B2B2B2-0000-0000-0000-000000000001");
    private static readonly Guid AllowedLe = Guid.Parse("B2B2B2B2-0000-0000-0000-0000000000AA");
    private static readonly Guid OtherLe = Guid.Parse("B2B2B2B2-0000-0000-0000-0000000000BB");

    private static readonly byte[] PdfBytes = { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x37, 0x0A, 0x25 };
    private static readonly byte[] PngBytes = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00 };

    private static StudentApplication NewApplication(Guid? legalEntityId = null) =>
        new("APP-TEST-" + Guid.NewGuid().ToString("N")[..6], Guid.NewGuid(), legalEntityId ?? AllowedLe, "Korea", "2027-Spring", "D4-1");

    // ------------------------------------------------------------------
    // BE-FLOW-1 — DOMAIN
    // ------------------------------------------------------------------

    [Fact]
    public void Status_DraftCannotJumpToAccepted()
    {
        var app = NewApplication();

        var act = () => app.UpdateStatus("Accepted");

        act.Should().Throw<BusinessRuleViolationException>()
            .Which.Code.Should().Be(StudentApplicationStatus.InvalidTransitionCode);
        app.Status.Should().Be(StudentApplicationStatus.Draft);
    }

    [Fact]
    public void Status_HappyPath_AndCanonicalCasing()
    {
        var app = NewApplication();
        app.UpdateStatus("submitted");
        app.Status.Should().Be("Submitted");
        app.UpdateStatus("UnderReview");
        app.UpdateStatus("ACCEPTED");
        app.Status.Should().Be("Accepted");
    }

    [Theory]
    [InlineData("")]
    [InlineData("Submitted")]
    [InlineData("Submitted,UnderReview")]
    public void Status_WithdrawAllowedFromNonTerminal(string path)
    {
        var app = NewApplication();
        foreach (var s in path.Split(',', StringSplitOptions.RemoveEmptyEntries)) app.UpdateStatus(s);

        app.UpdateStatus("Withdrawn");
        app.Status.Should().Be("Withdrawn");
    }

    [Theory]
    [InlineData("Accepted", "Withdrawn")]
    [InlineData("Rejected", "Submitted")]
    [InlineData("Rejected", "Draft")]
    public void Status_TerminalStatesAreFinal(string terminal, string next)
    {
        var app = NewApplication();
        app.UpdateStatus("Submitted");
        app.UpdateStatus("UnderReview");
        app.UpdateStatus(terminal);

        var act = () => app.UpdateStatus(next);
        act.Should().Throw<BusinessRuleViolationException>()
            .Which.Code.Should().Be(StudentApplicationStatus.InvalidTransitionCode);
    }

    [Fact]
    public void Status_WithdrawnIsTerminal_AndUnknownStatusRejected()
    {
        var app = NewApplication();
        app.UpdateStatus("Withdrawn");
        StudentApplicationStatus.IsTerminal(app.Status).Should().BeTrue();
        ((Action)(() => app.UpdateStatus("Draft"))).Should().Throw<BusinessRuleViolationException>();

        var fresh = NewApplication();
        ((Action)(() => fresh.UpdateStatus("Shipped"))).Should().Throw<BusinessRuleViolationException>()
            .Which.Code.Should().Be("INVALID_STATUS");
    }

    [Fact]
    public void Status_SameStatus_IsNoOp_UpdatesNotes()
    {
        var app = NewApplication();
        app.UpdateStatus("Draft", "ghi chú mới");
        app.Status.Should().Be("Draft");
        app.Notes.Should().Be("ghi chú mới");
    }

    // ------------------------------------------------------------------
    // Hạ tầng test service (EF InMemory)
    // ------------------------------------------------------------------

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static Mock<ICurrentUser> CurrentUser(Guid? userId = null)
    {
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(userId ?? UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        return user;
    }

    /// <summary>Chỉ cấp quyền trên <see cref="AllowedLe"/> (trừ khi allowAll).</summary>
    private static Mock<IPermissionResolver> Permissions(bool allowAll = false, bool denyAll = false)
    {
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string _, Guid? le, Guid? _, Guid? _, CancellationToken _) => !denyAll && (allowAll || le == AllowedLe));
        return perm;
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

    private static Mock<IDocumentStorageService> Storage(Guid? documentId = null)
    {
        var storage = new Mock<IDocumentStorageService>();
        storage.Setup(s => s.StoreDocumentAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<DataClassification>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StoredDocumentResult { DocumentId = documentId ?? Guid.NewGuid(), FileSizeBytes = 10, Sha256Checksum = "abc" });
        return storage;
    }

    private static ChecklistWriteService ChecklistService(ShdOneErpDbContext db, Mock<IPermissionResolver> perm, Mock<IDocumentStorageService> storage, Guid? userId = null) =>
        new(db, CurrentUser(userId).Object, perm.Object, storage.Object);

    private static StudentApplicationWriteService ApplicationService(ShdOneErpDbContext db, Mock<IPermissionResolver>? perm = null) =>
        new(db, CurrentUser().Object, (perm ?? Permissions()).Object);

    private static async Task<(StudentApplication App, ChecklistItem Item)> SeedAsync(ShdOneErpDbContext db, Guid? legalEntityId = null)
    {
        var app = NewApplication(legalEntityId);
        var item = app.AddChecklistItem("PASSPORT", "Hộ chiếu");
        db.StudentApplications.Add(app);
        await db.SaveChangesAsync();
        return (app, item);
    }

    // ------------------------------------------------------------------
    // BE-FLOW-1 — SERVICE
    // ------------------------------------------------------------------

    [Fact]
    public async Task UpdateStatusAsync_InvalidTransition_ReturnsCode_AndDoesNotPersist()
    {
        await using var db = CreateDb();
        var (app, _) = await SeedAsync(db);

        var result = await ApplicationService(db).UpdateStatusAsync(app.Id,
            new UpdateStudentApplicationStatusRequest { Status = "Accepted", RowVersion = "" }, UserId);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("ADMISSION_INVALID_STATUS_TRANSITION");
        (await db.StudentApplications.SingleAsync(a => a.Id == app.Id)).Status.Should().Be("Draft");
    }

    // ------------------------------------------------------------------
    // BE-CC-1 — rowversion Delete / Reset
    // ------------------------------------------------------------------

    [Fact]
    public async Task DeleteApplication_RequiresRowVersion_AndRejectsMismatch()
    {
        await using var db = CreateDb();
        var (app, _) = await SeedAsync(db);
        app.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        var svc = ApplicationService(db);

        var missing = await svc.DeleteApplicationAsync(app.Id, null, UserId);
        missing.ErrorCode.Should().Be("ROW_VERSION_REQUIRED");

        var stale = await svc.DeleteApplicationAsync(app.Id, Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 }), UserId);
        stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        app.IsDeleted.Should().BeFalse();

        var ok = await svc.DeleteApplicationAsync(app.Id, Convert.ToBase64String(app.RowVersion), UserId);
        ok.Success.Should().BeTrue(ok.Message);
        app.IsDeleted.Should().BeTrue();
    }

    [Fact]
    public async Task ResetChecklistItem_RejectsStaleRowVersion_ButToleratesMissingBody()
    {
        await using var db = CreateDb();
        var (_, item) = await SeedAsync(db);
        item.Verify(UserId);
        item.RowVersion = new byte[] { 1, 1, 1, 1, 1, 1, 1, 1 };
        await db.SaveChangesAsync();
        var svc = ChecklistService(db, Permissions(), Storage());

        var stale = await svc.ResetChecklistItemAsync(item.Id, new ResetChecklistItemRequest { RowVersion = Convert.ToBase64String(new byte[] { 2, 2, 2, 2, 2, 2, 2, 2 }) }, UserId);
        stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        item.Status.Should().Be("Verified");

        var ok = await svc.ResetChecklistItemAsync(item.Id, null, UserId);
        ok.Success.Should().BeTrue(ok.Message);
        item.Status.Should().Be("Pending");
    }

    [Fact]
    public async Task Middleware_MapsDbUpdateConcurrencyException_To409()
    {
        var middleware = new GlobalExceptionHandlerMiddleware(
            _ => throw new DbUpdateConcurrencyException("row changed"),
            NullLogger<GlobalExceptionHandlerMiddleware>.Instance);
        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        context.Response.StatusCode.Should().Be(StatusCodes.Status409Conflict);
        context.Response.Body.Position = 0;
        using var doc = await JsonDocument.ParseAsync(context.Response.Body);
        doc.RootElement.GetProperty("error").GetProperty("code").GetString().Should().Be("CONCURRENCY_CONFLICT");
    }

    // ------------------------------------------------------------------
    // BE-UP-1 — upload
    // ------------------------------------------------------------------

    [Fact]
    public async Task Upload_WithoutScope_IsForbidden_AndNothingStored()
    {
        await using var db = CreateDb();
        var (app, item) = await SeedAsync(db, OtherLe);
        var storage = Storage();

        var result = await ChecklistService(db, Permissions(), storage)
            .UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload("a.pdf", "application/pdf", PdfBytes));

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
        storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Upload_MissingApplication_IsForbidden_NotNotFound()
    {
        await using var db = CreateDb();
        var storage = Storage();

        var result = await ChecklistService(db, Permissions(allowAll: true), storage)
            .UploadChecklistDocumentAsync(Guid.NewGuid(), Guid.NewGuid(), new BytesUpload("a.pdf", "application/pdf", PdfBytes));

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
        storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Upload_ItemFromAnotherApplication_IsRejected_AndNothingStored()
    {
        await using var db = CreateDb();
        var (app, _) = await SeedAsync(db);
        var (_, foreignItem) = await SeedAsync(db);
        var storage = Storage();

        var result = await ChecklistService(db, Permissions(), storage)
            .UploadChecklistDocumentAsync(app.Id, foreignItem.Id, new BytesUpload("a.pdf", "application/pdf", PdfBytes));

        result.ErrorCode.Should().Be("NOT_FOUND");
        storage.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("fake.pdf", "application/pdf", "png", "INVALID_FILE_SIGNATURE")]
    [InlineData("run.exe", "application/octet-stream", "pdf", "INVALID_FILE_TYPE")]
    [InlineData("doc.pdf", "text/html", "pdf", "INVALID_FILE_TYPE")]
    [InlineData("empty.pdf", "application/pdf", "empty", "EMPTY_FILE")]
    public async Task Upload_InvalidFile_IsRejected_BeforeStorage(string fileName, string contentType, string payload, string expectedCode)
    {
        await using var db = CreateDb();
        var (app, item) = await SeedAsync(db);
        var storage = Storage();
        var bytes = payload switch { "png" => PngBytes, "pdf" => PdfBytes, _ => Array.Empty<byte>() };

        var result = await ChecklistService(db, Permissions(), storage)
            .UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload(fileName, contentType, bytes));

        result.ErrorCode.Should().Be(expectedCode);
        storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Upload_ValidPdf_StoresWithServerMime_AndLinksItem()
    {
        await using var db = CreateDb();
        var (app, item) = await SeedAsync(db);
        var documentId = Guid.NewGuid();
        var storage = Storage(documentId);

        var result = await ChecklistService(db, Permissions(), storage)
            .UploadChecklistDocumentAsync(app.Id, item.Id, new BytesUpload("passport.pdf", "application/octet-stream", PdfBytes));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.DocumentId.Should().Be(documentId);
        storage.Verify(s => s.StoreDocumentAsync(It.IsAny<Stream>(), "passport.pdf", "application/pdf",
            DataClassification.Confidential, AllowedLe, UserId, It.IsAny<CancellationToken>()), Times.Once);
        (await db.ApplicationDocumentLinks.CountAsync(l => l.DocumentId == documentId && l.ChecklistItemId == item.Id)).Should().Be(1);
        (await db.ChecklistItems.SingleAsync(c => c.Id == item.Id)).Status.Should().Be("Uploaded");
    }

    [Fact]
    public void FileValidator_AcceptsPngPortrait_AndRejectsOversize()
    {
        ChecklistFileValidator.Validate("photo.png", "image/png", PngBytes.Length, PngBytes).Should().BeNull();
        ChecklistFileValidator.Validate("big.pdf", "application/pdf", ChecklistFileValidator.MaxFileSizeBytes + 1, PdfBytes)!
            .Value.Code.Should().Be("FILE_TOO_LARGE");
    }

    // ------------------------------------------------------------------
    // BE-UP-1 — download
    // ------------------------------------------------------------------

    private static async Task<Document> SeedLinkedDocumentAsync(ShdOneErpDbContext db, Guid legalEntityId, bool link = true)
    {
        var (_, item) = await SeedAsync(db, legalEntityId);
        var document = new Document(legalEntityId, "passport.pdf", "ChecklistAttachment", DataClassification.Confidential,
            Guid.NewGuid(), "2026/11/30/x_passport.pdf", "passport.pdf", "application/pdf", 10, "abc");
        db.Documents.Add(document);
        if (link) db.ApplicationDocumentLinks.Add(item.LinkDocument(document.Id, UserId));
        await db.SaveChangesAsync();
        return document;
    }

    private static Mock<IDocumentStorageService> StreamingStorage()
    {
        var storage = new Mock<IDocumentStorageService>();
        storage.Setup(s => s.GetDocumentStreamAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => new MemoryStream(PdfBytes));
        return storage;
    }

    [Fact]
    public async Task Download_LinkedDocumentInScope_ReturnsStreamWithMetadata()
    {
        await using var db = CreateDb();
        var document = await SeedLinkedDocumentAsync(db, AllowedLe);

        var download = await ChecklistService(db, Permissions(), StreamingStorage()).OpenChecklistDocumentAsync(document.Id);

        download.Should().NotBeNull();
        download!.ContentType.Should().Be("application/pdf");
        download.FileName.Should().Be("passport.pdf");
    }

    [Fact]
    public async Task Download_OutOfScope_Missing_OrNotLinked_AllReturnNull()
    {
        await using var db = CreateDb();
        var outOfScope = await SeedLinkedDocumentAsync(db, OtherLe);
        var notLinked = await SeedLinkedDocumentAsync(db, AllowedLe, link: false);
        var storage = StreamingStorage();
        var svc = ChecklistService(db, Permissions(), storage);

        (await svc.OpenChecklistDocumentAsync(outOfScope.Id)).Should().BeNull();
        (await svc.OpenChecklistDocumentAsync(notLinked.Id)).Should().BeNull();
        (await svc.OpenChecklistDocumentAsync(Guid.NewGuid())).Should().BeNull();
        storage.Verify(s => s.GetDocumentStreamAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}
