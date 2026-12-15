using System.Data;
using System.Data.Common;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T10 — nhập đổi ca từ Excel trên SQL Server thật:
///  1. Tệp đã lưu hiện đúng trên "Bảng phân ca" (sp_Ta_Schedule_Roster_GetPaged) và "Lịch nhân viên"
///     (sp_Ta_Schedule_GetResolved): ca của mẫu ngày trong tệp, nguồn đổi ca = Import.
///  2. sp_Ta_Schedule_ImportPattern_GetList (migration 20261205_0107) chỉ trả mẫu ngày đang dùng mà người gọi được
///     nhập: quyền ta.schedule.import theo pháp nhân; chỉ có ta.schedule.edit thì không thấy gì.
///  3. sp_Ta_Schedule_GridPattern_GetList (migration 20261207_0190, lưới sửa của Bảng phân ca) là bản đối xứng theo
///     quyền ta.schedule.edit: chỉ có ta.schedule.import thì không thấy gì.
/// Dữ liệu thử tự tạo (pháp nhân, người dùng, nhóm quyền riêng, năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaDailyOverrideImportSqlIntegrationTests
{
    public sealed class ImportDatabaseFactAttribute : FactAttribute
    {
        public ImportDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_ImportPattern_GetList') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0107 (sp_Ta_Schedule_ImportPattern_GetList).");
        }
    }

    public sealed class GridEditDatabaseFactAttribute : FactAttribute
    {
        public GridEditDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_GridPattern_GetList') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261207_0190 (sp_Ta_Schedule_GridPattern_GetList).");
        }
    }

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(byte[] bytes) => _bytes = bytes;
        public string FileName => "doi-ca.xlsx";
        public string ContentType => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static IUploadedFile Xlsx(params string?[][] rows) => new Upload(StudentExcelPackageHelper.BuildXlsx(
        new StudentExcelPackageHelper.ExcelSheetInput("Đổi ca", new[] { "Mã NV *", "Ngày *", "Mã mẫu ngày *", "Lý do" },
            rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    /// <summary>Người dùng thử + nhóm quyền phạm vi pháp nhân, thành viên tại <paramref name="legalEntityId"/>, với đúng các mã quyền đã cho.</summary>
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
        var granted = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Identity_UserGroupPermissions] WHERE [UserGroupId] = @Group", new { Group = group }, tx);
        granted.Should().Be(permissionCodes.Length, "các mã quyền ta.schedule.* phải có sẵn từ migration 0099");
        return user;
    }

    [ImportDatabaseFact]
    public async Task CommittedImport_IsWhatTheRosterAndTheResolvedScheduleShow()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();

        var tag = $"TI{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag, Le = Guid.NewGuid(), Party = Guid.NewGuid(), Emp = Guid.NewGuid(), Employment = Guid.NewGuid(),
            ShiftDay = Guid.NewGuid(), ShiftNight = Guid.NewGuid(), DWork = Guid.NewGuid(), DOff = Guid.NewGuid(), DNight = Guid.NewGuid(), Weekly = Guid.NewGuid()
        };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN nhập ' + @Tag);
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'An', N'Nhập');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@Emp, @Tag, @Party, @Le, N'Thử', N'NV', 'Active');
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2098-01-01', 1);

              INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@ShiftDay, @Le, @Tag + 'S', N'Ca ngày thử'), (@ShiftNight, @Le, @Tag + 'N', N'Ca đêm thử');
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired]) VALUES
                  (NEWID(), @ShiftDay, 1, 480, 1020, 1, 1, 1), (NEWID(), @ShiftNight, 1, 1320, 1800, 1, 1, 1);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES
                  (@DWork, @Le, @Tag + 'W', N'Đi làm', @ShiftDay, 1), (@DOff, @Le, @Tag + 'F', N'Nghỉ', NULL, 0), (@DNight, @Le, @Tag + 'D', N'Ca đêm', @ShiftNight, 1);
              INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
              VALUES (@Weekly, @Le, @Tag + 'K', N'T2–T6', @DWork, @DWork, @DWork, @DWork, @DWork, @DOff, @DOff);
              INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom]) VALUES (NEWID(), N'LegalEntity', @Le, @Le, @Weekly, '2099-01-01');
              -- Thứ 2 02/03/2099 đã được đổi ca bằng tay sang ngày nghỉ → tệp nhập sẽ ghi đè.
              INSERT INTO [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason]) VALUES (NEWID(), @Emp, @Le, '2099-03-02', @DOff, N'Manual', N'Nghỉ bù');",
            ids, tx);
        var viewer = await AddUserAsync(conn, tx, tag + "V", ids.Le, "ta.schedule.view");

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(viewer);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), TaDailyOverrideImportService.ImportPermission, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), TaDailyOverrideImportService.ImportPermission, ids.Le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var service = new TaDailyOverrideImportService(context, currentUser.Object, permissions.Object, Mock.Of<ITaScheduleReadService>());

        var result = await service.CommitAsync(Xlsx(
            new[] { tag, "02/03/2099", tag + "D", "Trực đêm" },      // Thứ 2: đang nghỉ bù (đổi tay) → ca đêm
            new[] { tag, "07/03/2099", tag + "W", "Làm bù thứ 7" })); // Thứ 7: ngày nghỉ của mẫu tuần → đi làm

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().Be(1);
        result.Data.Updated.Should().Be(1);

        // ---- Bảng phân ca
        var rosterArgs = new DynamicParameters(new
        {
            CurrentUserId = viewer, LegalEntityId = ids.Le, FromDate = new DateTime(2099, 3, 2), ToDate = new DateTime(2099, 3, 8), PageNumber = 1, PageSize = 25
        });
        rosterArgs.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var roster = (await conn.QueryAsync("sp_Ta_Schedule_Roster_GetPaged", rosterArgs, tx, commandType: CommandType.StoredProcedure)).ToList();
        roster.Should().ContainSingle();
        var days = System.Text.Json.JsonDocument.Parse((string)roster[0].DaysJson).RootElement;
        string? Text(int dayIndex, string property)
            => days[dayIndex].GetProperty(property).ValueKind == System.Text.Json.JsonValueKind.Null ? null : days[dayIndex].GetProperty(property).GetString();

        Text(0, "source").Should().Be("DailyOverride");
        Text(0, "overrideSource").Should().Be("Import", "đổi ca có sẵn bị tệp ghi đè thì nguồn thành Import");
        Text(0, "overrideReason").Should().Be("Trực đêm");
        Text(0, "shiftCode").Should().Be(tag + "N");
        days[0].GetProperty("startOffsetMinutes").GetInt32().Should().Be(1320);
        Text(1, "source").Should().Be("LegalEntity", "ngày không có trong tệp vẫn theo gán lịch");
        Text(1, "shiftCode").Should().Be(tag + "S");
        Text(5, "source").Should().Be("DailyOverride");
        Text(5, "overrideSource").Should().Be("Import");
        Text(5, "shiftCode").Should().Be(tag + "S");
        Text(5, "dayType").Should().Be("Workday");
        Text(6, "dayType").Should().Be("Weekend");

        // ---- Lịch nhân viên (lịch đã resolve)
        var resolved = (await conn.QueryAsync("sp_Ta_Schedule_GetResolved",
                new { CurrentUserId = viewer, EmployeeId = ids.Emp, FromDate = new DateTime(2099, 3, 2), ToDate = new DateTime(2099, 3, 8) },
                tx, commandType: CommandType.StoredProcedure))
            .ToDictionary(r => ((DateTime)r.WorkDate).Day);
        resolved.Should().HaveCount(7);
        ((string)resolved[2].Source).Should().Be("DailyOverride");
        ((string)resolved[2].OverrideSource).Should().Be("Import");
        ((string)resolved[2].DailyPatternCode).Should().Be(tag + "D");
        ((string)resolved[2].ShiftCode).Should().Be(tag + "N");
        ((string)resolved[7].OverrideSource).Should().Be("Import");
        ((string)resolved[7].DailyPatternCode).Should().Be(tag + "W");
        ((string)resolved[3].Source).Should().Be("LegalEntity");

        await efTx.RollbackAsync();
    }

    private sealed class PatternRow
    {
        public Guid Id { get; set; }
        public Guid? LegalEntityId { get; set; }
        public string? LegalEntityName { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string? ShiftCode { get; set; }
        public int? StartOffsetMinutes { get; set; }
        public int? EndOffsetMinutes { get; set; }
    }

    [ImportDatabaseFact]
    public async Task ImportPatternList_ReturnsOnlyActivePatterns_OfLegalEntitiesWhereTheUserMayImport()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();

        var tag = $"TP{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag, LeA = Guid.NewGuid(), LeB = Guid.NewGuid(), Shift = Guid.NewGuid(),
            Shared = Guid.NewGuid(), OwnA = Guid.NewGuid(), InactiveA = Guid.NewGuid(), OwnB = Guid.NewGuid()
        };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Shift, @LeA, @Tag + 'S', N'Ca thử');
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired]) VALUES
                  (NEWID(), @Shift, 1, 480, 720, 1, 1, 1), (NEWID(), @Shift, 2, 780, 1020, 1, 1, 1);
              -- Khoảng OT sau ca không tính vào giờ ca (quyết định PO 2026-12-05, migration 0101)
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex])
              VALUES (NEWID(), @Shift, 3, 1020, 1200, 1, 0, 0, 1);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift],[IsActive]) VALUES
                  (@Shared, NULL, @Tag + '0', N'Nghỉ dùng chung', NULL, 0, 1),
                  (@OwnA, @LeA, @Tag + '1', N'Đi làm A', @Shift, 1, 1),
                  (@InactiveA, @LeA, @Tag + '2', N'Đã ngừng A', NULL, 0, 0),
                  (@OwnB, @LeB, @Tag + '3', N'Nghỉ B', NULL, 0, 1);",
            ids, tx);
        var importer = await AddUserAsync(conn, tx, tag + "I", ids.LeA, "ta.schedule.import");
        var editor = await AddUserAsync(conn, tx, tag + "E", ids.LeA, "ta.schedule.edit", "ta.schedule.view");

        async Task<List<PatternRow>> Patterns(Guid? userId)
            => (await conn.QueryAsync<PatternRow>("sp_Ta_Schedule_ImportPattern_GetList", new { CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure))
                .Where(p => p.Code.StartsWith(tag, StringComparison.Ordinal)).ToList(); // DB có thể có sẵn mẫu dùng chung khác

        var mine = await Patterns(importer);
        mine.Select(p => p.Code).Should().Equal(new[] { tag + "0", tag + "1" }, "mẫu dùng chung trước, rồi mẫu riêng của pháp nhân được nhập; bỏ mẫu đã ngừng và mẫu của pháp nhân khác");
        mine[0].LegalEntityId.Should().BeNull();
        mine[0].ShiftCode.Should().BeNull();
        mine[1].LegalEntityName.Should().Be("PN A " + tag);
        mine[1].ShiftCode.Should().Be(tag + "S");
        mine[1].StartOffsetMinutes.Should().Be(480);
        mine[1].EndOffsetMinutes.Should().Be(1020);

        (await Patterns(editor)).Should().BeEmpty("chỉ có ta.schedule.edit thì không có gì để nhập, kể cả mẫu dùng chung");
        (await Patterns(Guid.NewGuid())).Should().BeEmpty();
        (await Patterns(null)).Should().BeEmpty();

        await efTx.RollbackAsync();
    }

    [GridEditDatabaseFact]
    public async Task GridPatternList_ReturnsOnlyActivePatterns_OfLegalEntitiesWhereTheUserMayEdit()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();

        var tag = $"TG{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag, LeA = Guid.NewGuid(), LeB = Guid.NewGuid(), Shift = Guid.NewGuid(),
            Shared = Guid.NewGuid(), OwnA = Guid.NewGuid(), InactiveA = Guid.NewGuid(), OwnB = Guid.NewGuid()
        };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Shift, @LeA, @Tag + 'S', N'Ca thử');
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired]) VALUES
                  (NEWID(), @Shift, 1, 480, 720, 1, 1, 1), (NEWID(), @Shift, 2, 780, 1020, 1, 1, 1);
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex])
              VALUES (NEWID(), @Shift, 3, 1020, 1200, 1, 0, 0, 1);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift],[IsActive]) VALUES
                  (@Shared, NULL, @Tag + '0', N'Nghỉ dùng chung', NULL, 0, 1),
                  (@OwnA, @LeA, @Tag + '1', N'Đi làm A', @Shift, 1, 1),
                  (@InactiveA, @LeA, @Tag + '2', N'Đã ngừng A', NULL, 0, 0),
                  (@OwnB, @LeB, @Tag + '3', N'Nghỉ B', NULL, 0, 1);",
            ids, tx);
        var editor = await AddUserAsync(conn, tx, tag + "E", ids.LeA, "ta.schedule.edit");
        var importer = await AddUserAsync(conn, tx, tag + "I", ids.LeA, "ta.schedule.import", "ta.schedule.view");

        async Task<List<PatternRow>> Patterns(Guid? userId)
            => (await conn.QueryAsync<PatternRow>("sp_Ta_Schedule_GridPattern_GetList", new { CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure))
                .Where(p => p.Code.StartsWith(tag, StringComparison.Ordinal)).ToList(); // DB có thể có sẵn mẫu dùng chung khác

        var mine = await Patterns(editor);
        mine.Select(p => p.Code).Should().Equal(new[] { tag + "0", tag + "1" }, "mẫu dùng chung trước, rồi mẫu riêng của pháp nhân được sửa; bỏ mẫu đã ngừng và mẫu của pháp nhân khác");
        mine[0].LegalEntityId.Should().BeNull();
        mine[1].LegalEntityName.Should().Be("PN A " + tag);
        mine[1].ShiftCode.Should().Be(tag + "S");
        mine[1].StartOffsetMinutes.Should().Be(480);
        mine[1].EndOffsetMinutes.Should().Be(1020, "khoảng OT không tính vào giờ ca");

        (await Patterns(importer)).Should().BeEmpty("chỉ có ta.schedule.import thì không sửa được trên lưới, kể cả mẫu dùng chung (rule 40)");
        (await Patterns(Guid.NewGuid())).Should().BeEmpty();
        (await Patterns(null)).Should().BeEmpty();

        await efTx.RollbackAsync();
    }
}
