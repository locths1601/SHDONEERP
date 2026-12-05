using System.Data;
using System.Data.Common;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T06 — nhập log chấm công từ tệp trên SQL Server thật:
///  1. Lưu tệp qua service thật: một dòng Ta_LogImportBatches + log nguồn Import trỏ về đợt nhập (CHECK SourceRef), sự kiện
///     vào outbox; lưu lại chính tệp đó không sinh log trùng.
///  2. sp_Ta_Log_ImportBatch_GetPaged (migration 20261205_0130): lịch sử nhập, phạm vi fail-closed theo quyền ta.log.import.
///  3. Index duy nhất có lọc UX_Ta_AttendanceLogs_ActiveEmployeeMinute (migration 20261205_0129): hai log còn hiệu lực cùng
///     nhân viên, cùng phút bị SQL Server từ chối và <see cref="TaDbErrors.IsDuplicateKey"/> nhận ra lỗi đó; log đã hủy không tính.
/// Dữ liệu thử tự tạo (pháp nhân, người dùng, nhóm quyền riêng) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLogsImportSqlIntegrationTests
{
    public sealed class LogImportFactAttribute : FactAttribute
    {
        public LogImportFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                @"SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Log_ImportBatch_GetPaged') IS NULL
                         OR NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'UX_Ta_AttendanceLogs_ActiveEmployeeMinute') THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0129 / 0130 (index duy nhất của log, sp_Ta_Log_ImportBatch_GetPaged).");
        }
    }

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(byte[] bytes) => _bytes = bytes;
        public string FileName => "log-may-cham-cong.xlsx";
        public string ContentType => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static IUploadedFile Xlsx(params string?[][] rows) => new Upload(StudentExcelPackageHelper.BuildXlsx(
        new StudentExcelPackageHelper.ExcelSheetInput("Log chấm công", new[] { "Mã chấm công *", "Thời gian *" },
            rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    private sealed record Seed(string Tag, Guid LeA, Guid LeB, Guid EmpA, Guid EmpB, Guid Importer, Guid ViewerOnly, Guid ImporterB);

    private static async Task<Guid> AddUserAsync(DbConnection conn, DbTransaction tx, string tag, Guid legalEntityId, params string[] permissionCodes)
    {
        var user = Guid.NewGuid();
        var group = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc],[FailedLoginCount])
              VALUES (@User, @Tag, @Tag + '@test.local', 'x', N'Người thử ' + @Tag, 1, 0, SYSUTCDATETIME(), 0);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@Group, @Tag, N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
              VALUES (NEWID(), @User, @Group, @Le, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @Group, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN @Codes;",
            new { User = user, Group = group, Tag = tag, Le = legalEntityId, Codes = permissionCodes }, tx);
        (await conn.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Identity_UserGroupPermissions] WHERE [UserGroupId] = @Group", new { Group = group }, tx))
            .Should().Be(permissionCodes.Length, "các mã quyền ta.log.* phải có sẵn từ migration 0099");
        return user;
    }

    /// <summary>Hai pháp nhân, mỗi bên một nhân viên có mã chấm công 1001 (mã chỉ duy nhất trong một pháp nhân).</summary>
    private static async Task<Seed> SeedAsync(DbConnection conn, DbTransaction tx)
    {
        var tag = $"T6{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new { Tag = tag, LeA = Guid.NewGuid(), LeB = Guid.NewGuid(), EmpA = Guid.NewGuid(), EmpB = Guid.NewGuid(), PartyA = Guid.NewGuid(), PartyB = Guid.NewGuid() };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@PartyA, 'Person', @Tag + 'A'), (@PartyB, 'Person', @Tag + 'B');
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@PartyA, N'An', N'Tran'), (@PartyB, N'Binh', N'Le');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted]) VALUES
                  (@EmpA, @Tag + 'A', @PartyA, @LeA, N'Thử', N'NV', 'Active', 0), (@EmpB, @Tag + 'B', @PartyB, @LeB, N'Thử', N'NV', 'Active', 0);
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (NEWID(), @EmpA, @LeA, '2025-01-01', 1);
              INSERT INTO [dbo].[Ta_EmployeeTimeProfiles] ([EmployeeId],[LegalEntityId],[AttendanceCode]) VALUES (@EmpA, @LeA, N'1001'), (@EmpB, @LeB, N'1001');",
            ids, tx);
        return new Seed(tag, ids.LeA, ids.LeB, ids.EmpA, ids.EmpB,
            await AddUserAsync(conn, tx, tag + "I", ids.LeA, "ta.log.import"),
            await AddUserAsync(conn, tx, tag + "V", ids.LeA, "ta.log.view", "ta.log.create", "ta.log.delete", "ta.log.export"),
            await AddUserAsync(conn, tx, tag + "J", ids.LeB, "ta.log.import"));
    }

    private static ShdOneErpDbContext CreateContext(ICurrentUser currentUser)
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString)
            .AddInterceptors(new AuditSaveChangesInterceptor(currentUser))
            .Options);

    private static (Mock<ICurrentUser> User, Mock<IPermissionResolver> Permissions) Actor(Guid userId, params Guid[] importAt)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        user.Setup(u => u.Username).Returns("hr.thu");
        var permissions = new Mock<IPermissionResolver>();
        foreach (var le in importAt)
            permissions.Setup(p => p.HasPermissionAsync(userId, TaLogsImportService.ImportPermission, le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
        return (user, permissions);
    }

    private sealed record Page(IReadOnlyList<TaLogImportBatchRowDto> Rows, int TotalCount);

    private static async Task<Page> BatchesAsync(DbConnection conn, DbTransaction tx, Guid? userId, object? filters = null)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaLogImportBatchRowDto>("sp_Ta_Log_ImportBatch_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return new Page(rows, p.Get<int>("TotalCount"));
    }

    [LogImportFact]
    public async Task Commit_WritesTheBatchAndItsLogs_AndTheBatchHistoryShowsItOnlyToUsersWhoMayImportThere()
    {
        var actor = new Mock<ICurrentUser>();
        await using var context = CreateContext(actor.Object);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();
        var seed = await SeedAsync(conn, tx);
        actor.Setup(u => u.UserId).Returns(seed.Importer);
        actor.Setup(u => u.Username).Returns("hr.thu");
        var (_, permissions) = Actor(seed.Importer, seed.LeA);
        var service = new TaLogsImportService(context, actor.Object, permissions.Object);
        var file = Xlsx(
            new[] { "1001", "02/06/2025 08:03:40" },
            new[] { "1001", "02/06/2025 17:31" },
            new[] { "7777", "02/06/2025 08:00" },   // mã lạ
            new[] { "1001", "31/12/2024 08:00" });  // trước ngày vào làm

        var result = await service.CommitAsync(file, seed.LeA);

        result.Success.Should().BeTrue(result.Message);
        (result.Data!.TotalRows, result.Data.AcceptedRows, result.Data.RejectedRows).Should().Be((4, 2, 2));

        var logs = (await conn.QueryAsync<(Guid EmployeeId, Guid LegalEntityId, DateTime LogTime, string Source, Guid? ImportBatchId, string Status, Guid? CreatedByUserId)>(
            "SELECT [EmployeeId],[LegalEntityId],[LogTime],[Source],[ImportBatchId],[Status],[CreatedByUserId] FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] IN (@A, @B) ORDER BY [LogTime]",
            new { A = seed.EmpA, B = seed.EmpB }, tx)).ToList();
        logs.Select(l => l.LogTime).Should().Equal(new DateTime(2025, 6, 2, 8, 3, 0), new DateTime(2025, 6, 2, 17, 31, 0));
        logs.Should().OnlyContain(l => l.EmployeeId == seed.EmpA && l.LegalEntityId == seed.LeA && l.Source == "Import"
                                       && l.ImportBatchId == result.Data.BatchId && l.Status == "Active" && l.CreatedByUserId == seed.Importer,
            "mã 1001 của pháp nhân B không được khớp khi nhập cho pháp nhân A");
        (await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[System_OutboxMessages] WHERE [EventType] LIKE N'%TaAttendanceLogChangedEvent' AND [PayloadJson] LIKE @Emp",
            new { Emp = $"%{seed.EmpA}%" }, tx)).Should().Be(2, "mỗi log nhập phát một sự kiện log thay đổi");

        // ---- Lịch sử nhập: người có quyền nhập tại pháp nhân A thấy đợt nhập
        var history = await BatchesAsync(conn, tx, seed.Importer);
        history.TotalCount.Should().Be(1);
        var batch = history.Rows.Should().ContainSingle().Subject;
        batch.Id.Should().Be(result.Data.BatchId);
        batch.LegalEntityId.Should().Be(seed.LeA);
        batch.LegalEntityName.Should().Be("PN A " + seed.Tag);
        batch.FileName.Should().Be("log-may-cham-cong.xlsx");
        (batch.TotalRows, batch.AcceptedRows, batch.RejectedRows).Should().Be((4, 2, 2));
        batch.Status.Should().Be("Committed");
        batch.CreatedByUserId.Should().Be(seed.Importer);
        batch.CreatedByName.Should().Be("Người thử " + seed.Tag + "I");
        batch.ErrorsJson.Should().Contain("\"row\":4").And.Contain("UnknownCode").And.Contain("\"row\":5").And.Contain("OutsideEmployment");

        // ---- Fail-closed: có mọi quyền log khác nhưng không có quyền nhập; quyền nhập ở pháp nhân khác; không có user
        (await BatchesAsync(conn, tx, seed.ViewerOnly)).Should().BeEquivalentTo(new Page(Array.Empty<TaLogImportBatchRowDto>(), 0));
        (await BatchesAsync(conn, tx, seed.ImporterB)).TotalCount.Should().Be(0);
        (await BatchesAsync(conn, tx, null)).TotalCount.Should().Be(0);
        (await BatchesAsync(conn, tx, seed.Importer, new { LegalEntityId = seed.LeB })).TotalCount.Should().Be(0);
        (await BatchesAsync(conn, tx, seed.Importer, new { LegalEntityId = seed.LeA, SortBy = "AcceptedRows", SortOrder = "desc" })).TotalCount.Should().Be(1);

        // ---- Lưu lại chính tệp đó: không log mới, không đợt nhập mới
        var again = await service.CommitAsync(file, seed.LeA);
        again.ErrorCode.Should().Be("NOTHING_TO_IMPORT");
        (await conn.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] = @A", new { A = seed.EmpA }, tx)).Should().Be(2);
        (await BatchesAsync(conn, tx, seed.Importer)).TotalCount.Should().Be(1);

        await efTx.RollbackAsync();
    }

    [LogImportFact]
    public async Task BatchHistory_IsPaged_NewestFirst()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);
        for (var i = 1; i <= 3; i++)
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_LogImportBatches] ([LegalEntityId],[FileName],[TotalRows],[AcceptedRows],[RejectedRows],[CreatedByUserId],[CreatedAtUtc])
                  VALUES (@Le, @Name, 10, @Accepted, 10 - @Accepted, @User, DATEADD(MINUTE, @I, '2025-06-02T01:00:00'));",
                new { Le = seed.LeA, Name = $"tep-{i}.xlsx", Accepted = i, User = seed.Importer, I = i }, tx);

        var first = await BatchesAsync(conn, tx, seed.Importer, new { PageNumber = 1, PageSize = 2 });
        var second = await BatchesAsync(conn, tx, seed.Importer, new { PageNumber = 2, PageSize = 2 });
        var byAccepted = await BatchesAsync(conn, tx, seed.Importer, new { SortBy = "AcceptedRows", SortOrder = "asc" });
        var unknownSort = await BatchesAsync(conn, tx, seed.Importer, new { SortBy = "1; DROP TABLE x", SortOrder = "asc" });

        first.TotalCount.Should().Be(3);
        first.Rows.Select(r => r.FileName).Should().Equal("tep-3.xlsx", "tep-2.xlsx");
        second.Rows.Select(r => r.FileName).Should().Equal("tep-1.xlsx");
        byAccepted.Rows.Select(r => r.AcceptedRows).Should().Equal(1, 2, 3);
        unknownSort.Rows.Select(r => r.FileName).Should().Equal("tep-3.xlsx", "tep-2.xlsx", "tep-1.xlsx");
    }

    [LogImportFact]
    public async Task TwoActiveLogsOfTheSameEmployeeAndMinute_AreRefusedByTheDatabase_VoidedOnesDoNotCount()
    {
        var actor = new Mock<ICurrentUser>();
        await using var context = CreateContext(actor.Object);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();
        var seed = await SeedAsync(conn, tx);
        actor.Setup(u => u.UserId).Returns(seed.Importer);
        var minute = new DateTime(2025, 6, 2, 8, 3, 0);

        // Log đã hủy không chặn log mới đúng phút đó.
        var voided = TaAttendanceLog.CreateManual(seed.EmpA, seed.LeA, minute, seed.Importer);
        voided.Void("Nhập nhầm", seed.Importer);
        context.TaAttendanceLogs.Add(voided);
        context.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(seed.EmpA, seed.LeA, minute, seed.Importer));
        await context.SaveChangesAsync();
        context.ChangeTracker.Clear();

        // Lần ghi thứ hai lọt qua bước kiểm của ứng dụng (hai người cùng lúc) bị index duy nhất chặn.
        context.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(seed.EmpA, seed.LeA, minute.AddSeconds(30), seed.Importer));
        var save = async () => await context.SaveChangesAsync();

        var error = (await save.Should().ThrowAsync<DbUpdateException>()).Which;
        TaDbErrors.IsDuplicateKey(error).Should().BeTrue("các service ghi log dựa vào đây để báo DUPLICATE_LOG / bỏ qua dòng trùng");
        error.InnerException!.Message.Should().Contain(TaAttendanceLog.ActiveMinuteIndexName);
        context.ChangeTracker.Clear();
        (await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] = @A AND [Status] = N'Active'", new { A = seed.EmpA }, tx)).Should().Be(1);

        await efTx.RollbackAsync();
    }
}
