using System.Text;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.DocumentStorage;
using Xunit;

namespace ShdOneErp.Tests.Infrastructure;

/// <summary>
/// T22 — tải tệp đính kèm của đơn TA từ kho thật (thư mục tạm): người xem được đơn nhưng KHÔNG phải người tải tệp và không có
/// mã quyền nào (vd. quản lý trực tiếp) vẫn mở được tệp qua cửa "module đã tự kiểm quyền"; cửa đó chỉ mở đúng loại tài liệu.
/// </summary>
public sealed class TaRequestsAttachmentStorageTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"shd-ta-attach-{Guid.NewGuid():N}");
    private readonly ShdOneErpDbContext _c = new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Mock<IPermissionResolver> _permissions = new(); // không ai có quyền gì

    private LocalFileSystemDocumentStorageService Storage()
        => new(_c, _permissions.Object, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:LocalPath"] = _root }).Build());

    private async Task<Guid> StoreAsync(string documentType, Guid ownerUserId)
    {
        await using var content = new MemoryStream(Encoding.UTF8.GetBytes("giấy mời"));
        return (await Storage().StoreDocumentAsync(content, "giay-moi.pdf", "application/pdf", DataClassification.Confidential, Guid.NewGuid(), ownerUserId, null, documentType)).DocumentId;
    }

    [Fact]
    public async Task AModuleAuthorisedRead_OpensTheFile_ForSomeoneWhoIsNeitherTheUploaderNorAPermissionHolder()
    {
        var uploader = Guid.NewGuid();
        var approver = Guid.NewGuid();
        var documentId = await StoreAsync(TaRequestAttachmentService.DocumentType, uploader);

        // Cửa theo quyền: người duyệt không phải người tải và không có mã quyền → không mở được.
        (await Storage().GetDocumentStreamAsync(documentId, approver, "ta.mission_request.view")).Should().BeNull();

        await using var stream = await Storage().GetDocumentStreamForModuleAsync(documentId, TaRequestAttachmentService.DocumentType);
        stream.Should().NotBeNull();
        using var reader = new StreamReader(stream!, Encoding.UTF8);
        (await reader.ReadToEndAsync()).Should().Be("giấy mời");
    }

    [Fact]
    public async Task AModuleAuthorisedRead_NeverOpensADocumentOfAnotherType_OrADeletedOrUnknownOne()
    {
        var contract = await StoreAsync("Contract", Guid.NewGuid());
        var attachment = await StoreAsync(TaRequestAttachmentService.DocumentType, Guid.NewGuid());

        (await Storage().GetDocumentStreamForModuleAsync(contract, TaRequestAttachmentService.DocumentType)).Should().BeNull("module TA không mở được tài liệu của module khác");
        (await Storage().GetDocumentStreamForModuleAsync(attachment, "")).Should().BeNull();
        (await Storage().GetDocumentStreamForModuleAsync(Guid.NewGuid(), TaRequestAttachmentService.DocumentType)).Should().BeNull();

        (await _c.Documents.SingleAsync(d => d.Id == attachment)).SoftDelete();
        await _c.SaveChangesAsync();
        (await Storage().GetDocumentStreamForModuleAsync(attachment, TaRequestAttachmentService.DocumentType)).Should().BeNull();
    }

    public void Dispose()
    {
        _c.Dispose();
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }
}
