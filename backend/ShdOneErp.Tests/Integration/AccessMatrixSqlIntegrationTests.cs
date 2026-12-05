using System.Data;
using System.Text.Json;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Ma trận phân quyền (migration 20261127_0069): SP đọc chạy trên cùng giao dịch với dữ liệu thử, rollback cuối test.</summary>
[Collection("SqlServer")]
public class AccessMatrixSqlIntegrationTests
{
    private static string Resolve() => HrActionSqlIntegrationTests.Resolve();

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task AccessMatrix_ReadProcedures_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var admin = await conn.ExecuteScalarAsync<Guid>(
            @"SELECT TOP 1 m.[UserId] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: dbTx);
        var le = await conn.QuerySingleAsync<(Guid Id, string Name)>("SELECT TOP 1 [Id], [Name] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc]", transaction: dbTx);
        var approve = await conn.ExecuteScalarAsync<Guid>("SELECT [Id] FROM [dbo].[Identity_Permissions] WHERE [Code] = 'hrm.offboarding.approve'", transaction: dbTx);
        var tag = $"amx{Guid.NewGuid():N}"[..12];
        var groupId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc]) VALUES (@G, UPPER(@Tag), N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc]) VALUES (@G, @P, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Tag, @Tag + '@test.local', '', N'Người thử ' + @Tag, 1, 0, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc]) VALUES (NEWID(), @U, @G, @Le, SYSUTCDATETIME());",
            new { G = groupId, P = approve, U = userId, Le = le.Id, Tag = tag }, dbTx);

        // 1. Ma trận: quyền (phân loại), nhóm, grant
        using (var multi = await conn.QueryMultipleAsync("sp_Identity_AccessMatrix_Get", new { CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure))
        {
            var perms = (await multi.ReadAsync()).ToList();
            var groups = (await multi.ReadAsync()).ToList();
            var grants = (await multi.ReadAsync()).ToList();
            ((string)perms.Single(p => (string)p.Code == "hrm.offboarding.approve").Category).Should().Be("Business");
            ((string)perms.Single(p => (string)p.Code == "identity.user.view").Category).Should().Be("Functional");
            ((bool)perms.Single(p => (string)p.Code == "identity.user.view").IsIdentity).Should().BeTrue();
            ((string)perms.Single(p => (string)p.Code == "identity.user.view").ActionCode).Should().Be("view");
            perms.All(p => !string.IsNullOrEmpty((string)p.ModuleName)).Should().BeTrue();
            var g = groups.Single(x => (Guid)x.Id == groupId);
            ((int)g.MemberCount).Should().Be(1);
            ((byte[])g.RowVersion).Should().NotBeEmpty();
            grants.Any(x => (Guid)x.UserGroupId == groupId && (Guid)x.PermissionId == approve).Should().BeTrue();
        }
        using (var multi = await conn.QueryMultipleAsync("sp_Identity_AccessMatrix_Get", new { CurrentUserId = (Guid?)null }, dbTx, commandType: CommandType.StoredProcedure))
            (await multi.ReadAsync()).Should().BeEmpty();

        // 2. Phạm vi: user + membership dạng JSON (có tên pháp nhân)
        var p2 = new DynamicParameters(new { SearchTerm = tag, CurrentUserId = admin });
        p2.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var users = (await conn.QueryAsync("sp_Identity_AccessMatrix_GetMemberships", p2, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        p2.Get<int>("TotalCount").Should().Be(1);
        var json = JsonDocument.Parse((string)users[0].MembershipsJson).RootElement;
        json.GetArrayLength().Should().Be(1);
        json[0].GetProperty("userGroupId").GetGuid().Should().Be(groupId);
        json[0].GetProperty("scopeLegalEntityName").GetString().Should().Be(le.Name);

        var p3 = new DynamicParameters(new { SearchTerm = tag, CurrentUserId = userId }); // không có quyền nhóm → rỗng
        p3.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync("sp_Identity_AccessMatrix_GetMemberships", p3, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();

        // 3. Ai đang có quyền
        var holders = (await conn.QueryAsync("sp_Identity_Permission_GetHolders", new { PermissionId = approve, CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        holders.Any(h => (Guid)h.UserId == userId && (string)h.ScopeName == le.Name).Should().BeTrue();
        holders.Any(h => (Guid)h.UserId == admin && (string)h.GroupName != null).Should().BeTrue();

        await tx.RollbackAsync();
    }

    /// <summary>Review đợt 2 (I2, thiết kế §5.3): mã identity.* chỉ hiệu lực ở phạm vi Global — grant theo pháp nhân không đọc được ma trận.</summary>
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task ScopedIdentityGrants_CannotReadMatrix()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var le = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc]", transaction: dbTx);
        var tag = $"ams{Guid.NewGuid():N}"[..12];
        var groupId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc]) VALUES (@G, UPPER(@Tag), N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @G, [Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] WHERE [Code] IN ('identity.group.view','identity.permission.view');
              INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Tag, @Tag + '@test.local', '', N'Người thử', 1, 0, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc]) VALUES (NEWID(), @U, @G, @Le, SYSUTCDATETIME());",
            new { G = groupId, U = userId, Le = le, Tag = tag }, dbTx);
        var anyPermission = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Identity_Permissions]", transaction: dbTx);

        using (var multi = await conn.QueryMultipleAsync("sp_Identity_AccessMatrix_Get", new { CurrentUserId = userId }, dbTx, commandType: CommandType.StoredProcedure))
            (await multi.ReadAsync()).Should().BeEmpty();
        var p = new DynamicParameters(new { CurrentUserId = userId });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync("sp_Identity_AccessMatrix_GetMemberships", p, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();
        (await conn.QueryAsync("sp_Identity_Permission_GetHolders", new { PermissionId = anyPermission, CurrentUserId = userId }, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();

        await tx.RollbackAsync();
    }
}
