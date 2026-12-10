using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-M1 — migration 20261210_0197: phiên tải chỉ người tải đọc được; tệp đọc theo mã và theo chủ (đúng thứ tự);
/// ràng buộc nhóm tệp / trạng thái bản xem ở DB. Dữ liệu seed trong một transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class EOfficeFileSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261210_0197 (EOffice files).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_Attachment_GetByOwner') IS NULL THEN 0 ELSE 1 END";

    public sealed class EOfficeFilesFactAttribute : FactAttribute
    {
        public EOfficeFilesFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class SessionRow
    {
        public Guid Id { get; set; }
        public Guid UserId { get; set; }
        public string FileName { get; set; } = string.Empty;
        public int TotalChunks { get; set; }
        public string Status { get; set; } = string.Empty;
    }

    public sealed class AttachmentRow
    {
        public Guid Id { get; set; }
        public Guid? OwnerId { get; set; }
        public string FileName { get; set; } = string.Empty;
        public string Kind { get; set; } = string.Empty;
        public string PreviewStatus { get; set; } = string.Empty;
        public int SortOrder { get; set; }
        public Guid UploadedByUserId { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "EF" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid Uploader { get; } = Guid.NewGuid();
        public Guid Other { get; } = Guid.NewGuid();
        public Guid Document { get; } = Guid.NewGuid();

        private Fixture(SqlConnection connection, SqlTransaction transaction)
        {
            Connection = connection;
            Transaction = transaction;
        }

        public static async Task<Fixture> CreateAsync()
        {
            var connection = new SqlConnection(TestDatabase.ConnectionString);
            await connection.OpenAsync();
            var f = new Fixture(connection, (SqlTransaction)await connection.BeginTransactionAsync());
            await f.ExecAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN tệp ' + @Tag);
                  INSERT INTO [dbo].[Doc_Documents] ([Id],[LegalEntityId],[Title],[DocumentType],[OwnerUserId],[StoragePath],[OriginalFileName],
                      [ContentType],[FileSizeBytes],[Sha256Checksum])
                  VALUES (@Document, @Le, N'a.pdf', N'EOfficeAttachment', @Uploader, N'x/a.pdf', N'a.pdf', N'application/pdf', 10, N'abc');",
                new { f.Le, f.Tag, f.Uploader, f.Document });
            return f;
        }

        public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

        public Task<IEnumerable<T>> SpAsync<T>(string name, object args)
            => Connection.QueryAsync<T>(name, args, Transaction, commandType: System.Data.CommandType.StoredProcedure);

        public Task<int> InsertAttachmentAsync(Guid id, Guid? ownerId, int sortOrder, string kind = "Pdf", string previewStatus = "Ready")
            => ExecAsync(
                @"INSERT INTO [dbo].[EOffice_Attachments] ([Id],[LegalEntityId],[OwnerType],[OwnerId],[DocumentId],[FileName],[Extension],[ContentType],
                      [Kind],[SizeBytes],[PreviewStatus],[SortOrder],[UploadedByUserId])
                  VALUES (@Id, @Le, N'TestOwner', @OwnerId, @Document, N'f' + CAST(@SortOrder AS NVARCHAR(5)) + N'.pdf', N'.pdf', N'application/pdf',
                      @Kind, 10, @PreviewStatus, @SortOrder, @Uploader);",
                new { Id = id, Le, OwnerId = ownerId, Document, SortOrder = sortOrder, Kind = kind, PreviewStatus = previewStatus, Uploader });

        public async ValueTask DisposeAsync()
        {
            try { await Transaction.RollbackAsync(); }
            catch (InvalidOperationException) { /* transaction đã kết thúc */ }
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [EOfficeFilesFact]
    public async Task UploadSession_IsReadableOnlyByItsUploader()
    {
        await using var f = await Fixture.CreateAsync();
        var id = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[EOffice_UploadSessions] ([Id],[LegalEntityId],[OwnerType],[UserId],[FileName],[Extension],[ContentType],[Kind],
                  [TotalBytes],[ChunkSizeBytes],[TotalChunks],[ExpiresAtUtc])
              VALUES (@Id, @Le, N'TestOwner', @Uploader, N'clip.mp4', N'.mp4', N'video/mp4', N'Video', 11, 5, 3, DATEADD(HOUR, 1, SYSUTCDATETIME()));",
            new { Id = id, f.Le, f.Uploader });

        var mine = (await f.SpAsync<SessionRow>("dbo.sp_EOffice_UploadSession_GetById", new { Id = id, CurrentUserId = f.Uploader })).Single();
        mine.Should().BeEquivalentTo(new { Id = id, UserId = f.Uploader, FileName = "clip.mp4", TotalChunks = 3, Status = "Open" });
        (await f.SpAsync<SessionRow>("dbo.sp_EOffice_UploadSession_GetById", new { Id = id, CurrentUserId = f.Other })).Should().BeEmpty();
        (await f.SpAsync<SessionRow>("dbo.sp_EOffice_UploadSession_GetById", new { Id = id, CurrentUserId = (Guid?)null })).Should().BeEmpty();
    }

    [EOfficeFilesFact]
    public async Task Attachments_ByIdAndByOwner_InSortOrder_UnattachedFilesAreNotListedUnderAnyOwner()
    {
        await using var f = await Fixture.CreateAsync();
        var owner = Guid.NewGuid();
        var (a, b, loose) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await f.InsertAttachmentAsync(a, owner, 1);
        await f.InsertAttachmentAsync(b, owner, 0, kind: "Office", previewStatus: "Pending");
        await f.InsertAttachmentAsync(loose, null, 0);

        var list = (await f.SpAsync<AttachmentRow>("dbo.sp_EOffice_Attachment_GetByOwner", new { OwnerType = "TestOwner", OwnerId = owner })).ToList();
        list.Select(x => x.Id).Should().Equal(b, a);
        list[0].Should().BeEquivalentTo(new { Kind = "Office", PreviewStatus = "Pending", SortOrder = 0, UploadedByUserId = f.Uploader });
        (await f.SpAsync<AttachmentRow>("dbo.sp_EOffice_Attachment_GetByOwner", new { OwnerType = "OtherOwner", OwnerId = owner })).Should().BeEmpty();

        var single = (await f.SpAsync<AttachmentRow>("dbo.sp_EOffice_Attachment_GetById", new { Id = loose })).Single();
        single.OwnerId.Should().BeNull();
    }

    [EOfficeFilesFact]
    public async Task Constraints_RejectUnknownKindsAndPreviewStatuses()
    {
        await using var f = await Fixture.CreateAsync();
        var badKind = async () => await f.InsertAttachmentAsync(Guid.NewGuid(), null, 0, kind: "Executable");
        await badKind.Should().ThrowAsync<SqlException>().Where(e => e.Message.Contains("CK_EOffice_Attachments_Kind"));
    }

    [EOfficeFilesFact]
    public async Task Constraints_RejectUnknownPreviewStatus()
    {
        await using var f = await Fixture.CreateAsync();
        var badStatus = async () => await f.InsertAttachmentAsync(Guid.NewGuid(), null, 0, previewStatus: "Whatever");
        await badStatus.Should().ThrowAsync<SqlException>().Where(e => e.Message.Contains("CK_EOffice_Attachments_PreviewStatus"));
    }
}
