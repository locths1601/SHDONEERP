using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Đợt 3 SSO trên SQL Server thật (migration 0070) — mọi thay đổi rollback.</summary>
[Collection("SqlServer")]
public class SsoSqlIntegrationTests
{
    private static string Resolve() => HrActionSqlIntegrationTests.Resolve();

    private static ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task ExternalLogin_SavesAndShowsInReadProcedures_UniquePerSubject()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var admin = await conn.ExecuteScalarAsync<Guid>(
            @"SELECT TOP 1 m.[UserId] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: dbTx);

        var tag = $"sso{Guid.NewGuid():N}"[..12];
        var user = new User(tag, tag + "@test.local", string.Empty, "Thử SSO " + tag);
        context.Users.Add(user);
        var subject = $"tid-{tag}:oid-{tag}";
        context.UserExternalLogins.Add(new UserExternalLogin(user.Id, SsoProviders.Microsoft, subject, tag + "@shd.test", DateTime.UtcNow));
        context.RefreshTokens.Add(new RefreshToken(user.Id, "hash-" + tag, DateTime.UtcNow.AddDays(1), LoginMethods.Sso));
        await context.SaveChangesAsync();

        (await conn.ExecuteScalarAsync<string>("SELECT [LoginMethod] FROM [dbo].[Identity_RefreshTokens] WHERE [UserId] = @U", new { U = user.Id }, dbTx))
            .Should().Be(LoginMethods.Sso);

        var p = new DynamicParameters(new { SearchTerm = tag, CurrentUserId = admin });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var row = (await conn.QueryAsync("sp_Identity_User_GetPaged", p, dbTx, commandType: CommandType.StoredProcedure)).Single();
        ((bool)row.HasSso).Should().BeTrue();
        ((bool)row.HasPassword).Should().BeFalse();

        using (var multi = await conn.QueryMultipleAsync("sp_Identity_User_GetById", new { Id = user.Id, CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure))
        {
            (await multi.ReadAsync()).Should().ContainSingle();
            await multi.ReadAsync();
            await multi.ReadAsync();
            var links = (await multi.ReadAsync()).ToList();
            links.Should().ContainSingle();
            ((string)links[0].Provider).Should().Be(SsoProviders.Microsoft);
            ((string)links[0].EmailAtLink).Should().Be(tag + "@shd.test");
        }

        // Liên kết của chính mình: chỉ người đang đăng nhập, tài khoản khóa → rỗng
        (await conn.QueryAsync("sp_Identity_User_GetMyExternalLogins", new { CurrentUserId = user.Id }, dbTx, commandType: CommandType.StoredProcedure))
            .Should().ContainSingle();
        (await conn.QueryAsync("sp_Identity_User_GetMyExternalLogins", new { CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure))
            .Select(r => (string?)r.EmailAtLink).Should().NotContain(tag + "@shd.test");
        await conn.ExecuteAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @U", new { U = user.Id }, dbTx);
        (await conn.QueryAsync("sp_Identity_User_GetMyExternalLogins", new { CurrentUserId = user.Id }, dbTx, commandType: CommandType.StoredProcedure))
            .Should().BeEmpty();
        await conn.ExecuteAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 1 WHERE [Id] = @U", new { U = user.Id }, dbTx);

        // Cùng (Provider, Subject) cho user khác → vi phạm unique
        var other = new User(tag + "z", tag + "z@test.local", string.Empty, "Thử khác");
        context.Users.Add(other);
        context.UserExternalLogins.Add(new UserExternalLogin(other.Id, SsoProviders.Microsoft, subject, null, DateTime.UtcNow));
        var act = () => context.SaveChangesAsync();
        await act.Should().ThrowAsync<DbUpdateException>();

        await tx.RollbackAsync();
    }

    /// <summary>Tự tạo tài khoản từ hồ sơ trong 1 SaveChanges (user + gắn hồ sơ + ALL_STAFF + liên kết) — thứ tự FK trên SQL thật.</summary>
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task AutoCreateFromProfile_SavesOnSqlServer()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var tag = $"ssc{Guid.NewGuid():N}"[..12];
        var legalEntityId = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc]", transaction: dbTx);
        var partyId = Guid.NewGuid();
        var employeeId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P, 'Person', @Tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'SSO', N'THỬ ' + @Tag);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[WorkEmail])
              VALUES (@E, UPPER(@Tag), @P, @Le, N'Thử', N'Thử', 'Active', @Tag + '@shd.test');",
            new { P = partyId, E = employeeId, Le = legalEntityId, Tag = tag }, dbTx);

        var matcher = new SsoAccountMatcher(context, new EmployeeAccountLinkService(context), Mock.Of<IPermissionCacheInvalidator>());
        var result = await matcher.MatchAsync(new SsoIdentity(SsoProviders.Google, "sub-" + tag, tag + "@shd.test"), null);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().BeTrue();
        (await conn.ExecuteScalarAsync<Guid?>("SELECT [UserId] FROM [dbo].[Hrm_Employees] WHERE [Id] = @E", new { E = employeeId }, dbTx))
            .Should().Be(result.Data.UserId);
        (await conn.ExecuteScalarAsync<int>(
            @"SELECT COUNT(1) FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE m.[UserId] = @U AND g.[Code] = 'ALL_STAFF'", new { U = result.Data.UserId }, dbTx)).Should().Be(1);
        (await conn.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Identity_UserExternalLogins] WHERE [UserId] = @U", new { U = result.Data.UserId }, dbTx))
            .Should().Be(1);

        await tx.RollbackAsync();
    }
}
