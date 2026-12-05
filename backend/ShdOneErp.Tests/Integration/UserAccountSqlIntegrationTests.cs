using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Application.Modules.Identity.Interfaces;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Quản trị tài khoản (migration 20261127_0068): SP đọc danh sách / chi tiết / tra cứu / ứng viên tạo hàng loạt
/// chạy trên CÙNG giao dịch với dữ liệu thử (user + hồ sơ thử tự tạo). Rollback cuối test — không để lại dữ liệu,
/// không đụng hồ sơ nhân viên thật.
/// </summary>
[Collection("SqlServer")]
public class UserAccountSqlIntegrationTests
{
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task UserAccount_ReadProcedures_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();

        var admin = await conn.ExecuteScalarAsync<Guid>(
            @"SELECT TOP 1 m.[UserId] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: dbTx);
        var tag = $"uat{Guid.NewGuid():N}"[..12];
        var activeId = Guid.NewGuid();
        var lockedId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@A, @Tag + 'a', @Tag + 'a@test.local', 'x', N'Thử A ' + @Tag, 1, 1, SYSUTCDATETIME()),
                     (@L, @Tag + 'b', @Tag + 'b@test.local', '',  N'Thử B ' + @Tag, 0, 0, SYSUTCDATETIME());
              UPDATE [dbo].[Identity_Users] SET [LockSource] = 'Admin', [LockReason] = N'Thử', [LockedAtUtc] = SYSUTCDATETIME() WHERE [Id] = @L;",
            new { A = activeId, L = lockedId, Tag = tag }, dbTx);

        // Hồ sơ thử chưa gắn tài khoản, có email công việc
        var legalEntityId = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc]", transaction: dbTx);
        var partyId = Guid.NewGuid();
        var employeeId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P, 'Person', @Tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'Nhân viên', N'THỬ ' + @Tag);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[WorkEmail])
              VALUES (@E, UPPER(@Tag), @P, @Le, N'Thử', N'Thử', 'Active', @Tag + '.work@test.local');",
            new { P = partyId, E = employeeId, Le = legalEntityId, Tag = tag }, dbTx);
        // Gắn user A vào hồ sơ thử thứ hai để kiểm tập hồ sơ ở GetById
        var party2 = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P, 'Person', @Tag + 'x');
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'Đã gắn', N'THỬ');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (NEWID(), UPPER(@Tag) + 'X', @P, @U, @Le, N'Thử', N'Thử', 'Active');",
            new { P = party2, U = activeId, Le = legalEntityId, Tag = tag }, dbTx);

        async Task<(List<dynamic> Rows, int Total)> Paged(object args)
        {
            var p = new DynamicParameters(args);
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = (await conn.QueryAsync("sp_Identity_User_GetPaged", p, dbTx, commandType: CommandType.StoredProcedure)).ToList();
            return (rows, p.Get<int>("TotalCount"));
        }

        // Lọc trạng thái + tìm kiếm; tổng số qua @TotalCount
        var locked = await Paged(new { SearchTerm = tag, Status = "Locked", CurrentUserId = admin });
        locked.Total.Should().Be(1);
        ((Guid)locked.Rows[0].Id).Should().Be(lockedId);
        ((bool)locked.Rows[0].HasPassword).Should().BeFalse();
        ((string)locked.Rows[0].LockSource).Should().Be("Admin");

        var mustChange = await Paged(new { SearchTerm = tag, Status = "MustChangePassword", CurrentUserId = admin });
        mustChange.Total.Should().Be(1);
        ((int)mustChange.Rows[0].EmployeeCount).Should().Be(1);

        // Tìm theo mã nhân viên đã gắn
        (await Paged(new { SearchTerm = tag.ToUpperInvariant() + "X", CurrentUserId = admin })).Total.Should().Be(1);

        // Sắp xếp whitelist; cột lạ → mặc định, không lỗi
        var sorted = await Paged(new { SearchTerm = tag, SortBy = "Username", SortOrder = "DESC", CurrentUserId = admin });
        sorted.Rows.Select(r => (string)r.Username).Should().Equal(tag + "b", tag + "a");
        (await Paged(new { SearchTerm = tag, SortBy = "PasswordHash; DROP TABLE x", CurrentUserId = admin })).Total.Should().Be(2);

        // Fail-closed: không có người gọi / người gọi không có quyền Global
        (await Paged(new { SearchTerm = tag })).Rows.Should().BeEmpty();
        (await Paged(new { SearchTerm = tag, CurrentUserId = activeId })).Rows.Should().BeEmpty();

        // Chi tiết: 3 tập kết quả
        using (var multi = await conn.QueryMultipleAsync("sp_Identity_User_GetById", new { Id = activeId, CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure))
        {
            var user = (await multi.ReadAsync()).Single();
            ((string)user.Username).Should().Be(tag + "a");
            ((byte[])user.RowVersion).Should().NotBeEmpty();
            (await multi.ReadAsync()).Should().ContainSingle();
            (await multi.ReadAsync()).Should().BeEmpty();
        }
        using (var multi = await conn.QueryMultipleAsync("sp_Identity_User_GetById", new { Id = activeId, CurrentUserId = activeId }, dbTx, commandType: CommandType.StoredProcedure))
            (await multi.ReadAsync()).Should().BeEmpty();

        // Tra cứu: chỉ user đang hoạt động
        var lookup = (await conn.QueryAsync("sp_Identity_User_Lookup", new { SearchTerm = tag, CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        lookup.Select(r => (Guid)r.Id).Should().Equal(activeId);
        (await conn.QueryAsync("sp_Identity_User_Lookup", new { SearchTerm = tag, CurrentUserId = activeId }, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();

        // Ứng viên tạo hàng loạt: hồ sơ chưa gắn, kèm cờ trùng
        var cp = new DynamicParameters(new { SearchTerm = tag, CurrentUserId = admin });
        cp.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var candidates = (await conn.QueryAsync("sp_Identity_User_GetBulkCandidates", cp, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        cp.Get<int>("TotalCount").Should().Be(1);
        ((Guid)candidates[0].EmployeeId).Should().Be(employeeId);
        ((bool)candidates[0].EmailInUse).Should().BeFalse();
        ((bool)candidates[0].UsernameInUse).Should().BeFalse();
        ((string)candidates[0].WorkEmail).Should().Be(tag + ".work@test.local");

        // Thông tin tài khoản trên hồ sơ
        var info = (await conn.QueryAsync("sp_Hrm_Employee_GetAccountInfo", new { EmployeeId = employeeId }, dbTx, commandType: CommandType.StoredProcedure)).Single();
        ((string)info.WorkEmail).Should().Be(tag + ".work@test.local");
        ((Guid?)info.UserId).Should().BeNull();

        await tx.RollbackAsync();
    }

    /// <summary>
    /// Hồi quy: tạo tài khoản + gắn hồ sơ trong CÙNG một SaveChanges phải chèn Identity_Users trước khi cập nhật
    /// Hrm_Employees.UserId (khóa ngoại FK_Hrm_Employees_User) — InMemory không bắt được lỗi thứ tự này.
    /// </summary>
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task CreateWithEmployee_AndBulkCreate_SaveOnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var admin = await conn.ExecuteScalarAsync<Guid>(
            @"SELECT TOP 1 m.[UserId] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: dbTx);
        var legalEntityId = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc]", transaction: dbTx);
        var tag = $"ubc{Guid.NewGuid():N}"[..12];
        var ids = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            var partyId = Guid.NewGuid();
            var employeeId = Guid.NewGuid();
            ids.Add(employeeId);
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'Thử', @Code);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[WorkEmail])
                  VALUES (@E, UPPER(@Code), @P, @Le, N'Thử', N'Thử', 'Active', @Code + '@test.local');",
                new { P = partyId, E = employeeId, Le = legalEntityId, Code = $"{tag}{i}" }, dbTx);
        }

        var current = new Mock<ICurrentUser>();
        current.Setup(c => c.UserId).Returns(admin);
        var resolver = new Mock<IPermissionResolver>();
        var cache = new Mock<IPermissionCacheInvalidator>();
        var service = new UserAccountWriteService(context, current.Object, new IdentityAdminGuard(context, current.Object, resolver.Object),
            new UserAccountLockService(context, cache.Object), new EmployeeAccountLinkService(context), new PasswordHasher(), cache.Object,
            new Mock<IUserGroupWriteService>().Object);

        var single = await service.CreateAsync(new CreateUserAccountRequest
        { Username = tag + "single", Email = tag + "single@test.local", FullName = "Thử", EmployeeId = ids[0], PasswordMode = PasswordModes.Temporary });
        single.Success.Should().BeTrue(single.Message);

        var bulk = await service.BulkCreateAsync(new BulkCreateAccountsRequest { EmployeeIds = { ids[1], ids[2] } });
        bulk.Success.Should().BeTrue(bulk.Message);
        bulk.Data!.Should().OnlyContain(r => r.Status == BulkCreateRowStatuses.Created);

        (await conn.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Hrm_Employees] WHERE [Id] IN @Ids AND [UserId] IS NOT NULL", new { Ids = ids }, dbTx))
            .Should().Be(3);

        await tx.RollbackAsync();
    }

    /// <summary>Review 27/11 Important #4: đăng nhập sai song song không được lách giới hạn 5 lần (đếm nguyên tử trên SQL).</summary>
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task ParallelWrongPasswords_StillTriggerLockout()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options;
        var hasher = new PasswordHasher();
        var tag = $"ulk{Guid.NewGuid():N}"[..12];
        var userId = Guid.NewGuid();
        await using (var setup = new ShdOneErpDbContext(options))
            await setup.Database.ExecuteSqlRawAsync(
                "INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc]) VALUES ({0},{1},{2},{3},N'Thử khóa tạm',1,0,SYSUTCDATETIME())",
                userId, tag, tag + "@test.local", hasher.HashPassword("Dung@MatKhau123"));
        try
        {
            var attempts = Enumerable.Range(0, 8).Select(async _ =>
            {
                await using var ctx = new ShdOneErpDbContext(options);
                var tokens = new Mock<ITokenService>();
                var resolver = new Mock<IPermissionResolver>();
                var service = new ShdOneErp.Infrastructure.Services.AuthService(ctx, hasher, tokens.Object, resolver.Object, Mock.Of<ICurrentUser>(),
                    new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build());
                return await service.LoginAsync(new ShdOneErp.Application.Modules.Identity.DTOs.LoginRequest { UsernameOrEmail = tag, Password = "Sai@MatKhau999" });
            });
            var results = await Task.WhenAll(attempts);

            results.Should().OnlyContain(r => r.ErrorCode == "INVALID_CREDENTIALS" || r.ErrorCode == "ACCOUNT_TEMPORARILY_LOCKED");
            await using var check = new ShdOneErpDbContext(options);
            (await check.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.LockoutEndUtc).SingleAsync())
                .Should().NotBeNull("8 lần sai đồng thời ≥ 5 → phải khóa tạm");
        }
        finally
        {
            await using var cleanup = new ShdOneErpDbContext(options);
            await cleanup.Database.ExecuteSqlRawAsync("DELETE FROM [dbo].[Identity_Users] WHERE [Id] = {0}", userId);
        }
    }
}
