using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Events;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T29 — cấp duyệt bổ sung trên SQL Server thật (migration 20261205_0169 / 0170): chuỗi cấp chốt vào Ta_RequestApprovalSteps
/// cùng transaction với đơn, phiên bản 2 của quy trình chuyển cấp, hộp "Chờ tôi duyệt" theo cấp, sự kiện duyệt chỉ phát ở cấp
/// cuối, và SP danh sách quy tắc theo quyền ta.setup.view / ta.setup.manage của pháp nhân.
/// Dùng chung "thế giới" thử của T19 (pháp nhân riêng, năm 2099, rollback cuối test).
/// </summary>
[Collection("SqlServer")]
public class TaApprovalLevelSqlIntegrationTests
{
    public sealed class ApprovalLevelDatabaseFactAttribute : FactAttribute
    {
        public ApprovalLevelDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.Ta_RequestApprovalSteps') IS NULL OR OBJECT_ID(N'dbo.sp_Ta_ApprovalLevelRule_GetPaged') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0169 / 0170 (cấp duyệt bổ sung).");
        }
    }

    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099: 4 ngày làm (thứ Tư lễ, cuối tuần nghỉ).
    private static readonly DateTime Mon = new(2099, 1, 5);
    private static readonly DateTime Sun = new(2099, 1, 11);

    [ApprovalLevelDatabaseFact]
    public async Task ALongLeave_GoesManagerThenDirector_AndIsApprovedOnlyAtTheLastLevel()
    {
        await using var world = await World.CreateAsync();
        var (director, directorUser) = await AddDirectorAsync(world);
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_ApprovalLevelRules] ([LegalEntityId],[RequestType],[ConditionType],[Threshold],[ApproverEmployeeId],[SortOrder])
              VALUES (@le, N'Leave', N'LeaveDaysAbove', 3, @director, 1)", new { le = world.LegalEntity, director });

        world.SignIn(world.EmployeeUser);
        var created = await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Sun, Unit = "Day" });
        created.Success.Should().BeTrue(created.Message);
        var id = created.Data!.Id;
        (await world.QueryAsync<Guid?>("SELECT [ApproverUserId] FROM [dbo].[Ta_RequestApprovalSteps] WHERE [RequestType] = N'Leave' AND [RequestId] = @id ORDER BY [LevelNo]", new { id }))
            .Should().Equal(world.ManagerUser, directorUser);

        // Cấp 1: quản lý thấy "cấp 1/2" và duyệt.
        world.SignIn(world.ManagerUser);
        (await world.Inbox.GetInboxAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = id, ApprovalLevel = 1, ApprovalLevelCount = 2 });
        var forManager = await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self);
        var first = await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = forManager!.RowVersionBase64 });
        first.Success.Should().BeTrue(first.Message);

        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");
        (await world.ScalarAsync<Guid?>(
            "SELECT i.[AssignedUserId] FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_LeaveRequests] r ON r.[WorkflowInstanceId] = i.[Id] WHERE r.[Id] = @id", new { id }))
            .Should().Be(directorUser);
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(0, "bảng công chỉ tính lại khi đơn được duyệt ở cấp cuối");
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty("đơn đã sang cấp 2");

        // Cấp 2: giám đốc thấy "cấp 2/2" kèm mô tả điều kiện, rồi duyệt bằng phiên bản dòng mới.
        world.SignIn(directorUser);
        (await world.Inbox.GetInboxAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestId = id, AssignedToMe = true, ApprovalLevel = 2, ApprovalLevelCount = 2, ApprovalLevelName = "Nghỉ trên 3 ngày" });
        var forDirector = await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self);
        forDirector.Should().BeEquivalentTo(new { CanDecide = true });
        (await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = forManager.RowVersionBase64 })).ErrorCode
            .Should().Be("CONCURRENCY_CONFLICT", "cấp 1 đã đổi phiên bản dòng của đơn");
        var second = await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forDirector!.RowVersionBase64 });
        second.Success.Should().BeTrue(second.Message);

        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await world.HistoryActionsAsync(id)).Should().Equal("Submit", "ApproveLevel", "Approve");
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self))!.History.Select(h => h.ActorUserId)
            .Should().Equal(world.EmployeeUser, world.ManagerUser, directorUser);
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1);
        (await world.QueryAsync<string>("SELECT [Status] FROM [dbo].[Ta_RequestApprovalSteps] WHERE [RequestId] = @id ORDER BY [LevelNo]", new { id }))
            .Should().Equal("Approved", "Approved");
    }

    [ApprovalLevelDatabaseFact]
    public async Task WithoutRules_ARequestStaysOneLevel_AndTheInboxShowsOneOfOne()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = (await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Sun, Unit = "Day" })).Data!.Id;

        (await world.ScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_RequestApprovalSteps] WHERE [RequestId] = @id", new { id })).Should().Be(0);
        world.SignIn(world.ManagerUser);
        (await world.Inbox.GetInboxAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(new { ApprovalLevel = 1, ApprovalLevelCount = 1, ApprovalLevelName = (string?)null });
    }

    [ApprovalLevelDatabaseFact]
    public async Task RuleList_IsScopedBySetupView_AndCanManageFollowsSetupManage()
    {
        await using var world = await World.CreateAsync();
        var (director, _) = await AddDirectorAsync(world);
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_ApprovalLevelRules] ([LegalEntityId],[RequestType],[ConditionType],[ApproverEmployeeId],[SortOrder],[Note])
              VALUES (@le, N'Mission', N'MissionOverseas', @director, 1, N'Đi nước ngoài');
              -- HrUser: xem + quản lý cấu hình; ManagerUser: chỉ xem.
              DECLARE @Manage UNIQUEIDENTIFIER = NEWID(), @View UNIQUEIDENTIFIER = NEWID();
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                  (@Manage, LEFT(CONVERT(NVARCHAR(36), @Manage), 20), N'Cấu hình TA thử', 'LegalEntity'),
                  (@View, LEFT(CONVERT(NVARCHAR(36), @View), 20), N'Xem cấu hình TA thử', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@hr, @Manage, @le), (@mgr, @View, @le);
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Manage, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN ('ta.setup.view', 'ta.setup.manage')
              UNION ALL SELECT @View, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = 'ta.setup.view';",
            new { le = world.LegalEntity, director, hr = world.HrUser, mgr = world.ManagerUser });

        var forHr = await RulesAsync(world, world.HrUser);
        forHr.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "Mission", ConditionType = "MissionOverseas", ApproverEmployeeId = (Guid?)director, ApproverHasNoAccount = false, CanManage = true
        });
        forHr[0].ApproverName.Should().NotBeNullOrWhiteSpace();
        (await RulesAsync(world, world.ManagerUser)).Should().ContainSingle().Which.CanManage.Should().BeFalse();
        (await RulesAsync(world, world.StrangerUser)).Should().BeEmpty();
        (await RulesAsync(world, world.EmployeeUser)).Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static Task<List<TaApprovalLevelRuleListItemDto>> RulesAsync(World world, Guid userId)
        => world.QueryAsync<TaApprovalLevelRuleListItemDto>(
            "EXEC [dbo].[sp_Ta_ApprovalLevelRule_GetPaged] @CurrentUserId = @userId, @LegalEntityId = @le", new { userId, le = world.LegalEntity });

    /// <summary>Giám đốc: nhân viên có tài khoản trong pháp nhân thử (không có quyền ta.* nào).</summary>
    private static async Task<(Guid Employee, Guid User)> AddDirectorAsync(World world)
    {
        var employee = Guid.NewGuid();
        var user = Guid.NewGuid();
        var party = Guid.NewGuid();
        var tag = $"GD{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName]) VALUES (@user, LOWER(@tag), LOWER(@tag) + '@thu.local', 'x', N'GĐ thử');
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@party, 'Person', @tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@party, N'Đốc', N'GIÁM ' + @tag);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@employee, @tag, @party, @user, @le, N'Ban GĐ', N'Giám đốc', 'Active');",
            new { employee, user, party, tag, le = world.LegalEntity });
        return (employee, user);
    }
}
