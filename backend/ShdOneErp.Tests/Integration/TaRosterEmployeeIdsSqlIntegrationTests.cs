using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T40 — migration 20261206_0180: bảng phân ca nhận thêm danh sách nhân viên (<c>@EmployeeIds</c>, mảng JSON GUID) để lưới
/// nhập đổi ca nạp sẵn đúng các nhân viên vừa thêm. Phạm vi không đổi: id ngoài phạm vi của người dùng không trả về gì;
/// NULL = như cũ; danh sách rỗng hoặc chuỗi không phải JSON = không có dòng nào (fail closed).
/// Dữ liệu thử (pháp nhân riêng, năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaRosterEmployeeIdsSqlIntegrationTests
{
    public sealed class RosterEmployeeIdsFactAttribute : FactAttribute
    {
        public RosterEmployeeIdsFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                @"SELECT CASE WHEN EXISTS (SELECT 1 FROM sys.parameters
                                           WHERE [object_id] = OBJECT_ID(N'dbo.sp_Ta_Schedule_Roster_GetPaged') AND [name] = N'@EmployeeIds')
                              THEN 1 ELSE 0 END",
                "DB chưa chạy migration 20261206_0180 (sp_Ta_Schedule_Roster_GetPaged @EmployeeIds).");
        }
    }

    [RosterEmployeeIdsFact]
    public async Task Roster_EmployeeIds_ReturnsOnlyListedEmployees_InsideTheUsersScope()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();

        var admin = await conn.ExecuteScalarAsync<Guid?>(
            @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE g.[Code] = N'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: tx);
        admin.Should().NotBeNull("lane database phải có tài khoản quản trị từ seed");

        var tag = $"TE{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag, LeA = Guid.NewGuid(), LeB = Guid.NewGuid(),
            P1 = Guid.NewGuid(), P2 = Guid.NewGuid(), P3 = Guid.NewGuid(),
            E1 = Guid.NewGuid(), E2 = Guid.NewGuid(), E3 = Guid.NewGuid(),
            User = Guid.NewGuid(), Group = Guid.NewGuid()
        };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P1, 'Person', @Tag + '1'), (@P2, 'Person', @Tag + '2'), (@P3, 'Person', @Tag + '3');
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P1, N'An', N'Lưới'), (@P2, N'Bình', N'Lưới'), (@P3, N'Chi', N'Lưới');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status]) VALUES
                  (@E1, @Tag + '1', @P1, @LeA, N'Thử', N'NV', 'Active'),
                  (@E2, @Tag + '2', @P2, @LeA, N'Thử', N'NV', 'Active'),
                  (@E3, @Tag + '3', @P3, @LeB, N'Thử', N'NV', 'Active');
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES
                  (NEWID(), @E1, @LeA, '2098-01-01', 1), (NEWID(), @E2, @LeA, '2098-01-01', 1), (NEWID(), @E3, @LeB, '2098-01-01', 1);

              -- Người dùng chỉ được xem lịch ở pháp nhân A.
              INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc],[FailedLoginCount])
              VALUES (@User, @Tag, @Tag + '@test.local', 'x', N'Người thử ' + @Tag, 1, 0, SYSUTCDATETIME(), 0);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@Group, @Tag, N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
              VALUES (NEWID(), @User, @Group, @LeA, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @Group, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.schedule.view';",
            ids, tx);

        var from = new DateTime(2099, 3, 2);
        var to = new DateTime(2099, 3, 8);
        var sp = new TaTransactionSpExecutor(conn, tx);
        TaScheduleReadService ReadAs(Guid userId)
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(userId);
            return new TaScheduleReadService(sp, user.Object);
        }
        TaRosterQuery Query(List<Guid>? employeeIds, string? search = null) => new()
        {
            EmployeeIds = employeeIds, SearchTerm = search, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 100
        };

        // Người dùng của pháp nhân A xin E1 (trong phạm vi) và E3 (pháp nhân B): chỉ có E1, kèm đủ 7 ngày.
        var scoped = await ReadAs(ids.User).GetRosterAsync(Query(new List<Guid> { ids.E1, ids.E3 }));
        scoped.TotalItems.Should().Be(1);
        scoped.Items.Should().ContainSingle().Which.EmployeeId.Should().Be(ids.E1);
        scoped.Items[0].Days.Should().HaveCount(7);

        // Chỉ id ngoài phạm vi → không có gì.
        (await ReadAs(ids.User).GetRosterAsync(Query(new List<Guid> { ids.E3 }))).TotalItems.Should().Be(0);

        // Quản trị thấy cả hai; các bộ lọc khác vẫn áp dụng cùng danh sách.
        var both = await ReadAs(admin!.Value).GetRosterAsync(Query(new List<Guid> { ids.E1, ids.E3 }));
        both.Items.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { ids.E1, ids.E3 });
        var searched = await ReadAs(admin.Value).GetRosterAsync(Query(new List<Guid> { ids.E1, ids.E2 }, tag + "2"));
        searched.Items.Should().ContainSingle().Which.EmployeeId.Should().Be(ids.E2);

        // Không truyền danh sách → như cũ: mọi nhân viên của pháp nhân A trong phạm vi.
        var all = await ReadAs(ids.User).GetRosterAsync(new TaRosterQuery { LegalEntityId = ids.LeA, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 100 });
        all.Items.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { ids.E1, ids.E2 });

        // Gọi thẳng SP: mảng rỗng hoặc chuỗi không phải JSON → không có dòng nào.
        async Task<int> Total(string employeeIdsJson)
        {
            var p = new DynamicParameters(new { CurrentUserId = admin, LegalEntityId = ids.LeA, EmployeeIds = employeeIdsJson, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 100 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = (await conn.QueryAsync("sp_Ta_Schedule_Roster_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
            rows.Count.Should().Be(p.Get<int>("TotalCount"));
            return rows.Count;
        }
        (await Total("[]")).Should().Be(0);
        (await Total("khong-phai-json")).Should().Be(0);
        (await Total($"[\"{ids.E2}\", \"khong-phai-guid\"]")).Should().Be(1);

        await tx.RollbackAsync();
    }
}
