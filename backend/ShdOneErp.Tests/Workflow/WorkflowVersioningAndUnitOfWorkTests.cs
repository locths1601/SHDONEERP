using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Workflow;

/// <summary>
/// CRM Phase A — Sprint A0: CR-FND03-01 (unit-of-work), CR-FND03-03 (history payload),
/// và sửa lỗi versioning (instance phải chạy theo phiên bản đã ghim, không theo header mới nhất).
/// </summary>
public class WorkflowVersioningAndUnitOfWorkTests
{
    private const string SchemaV1 = @"{
        ""initialState"": ""OPEN"",
        ""states"": [
            { ""code"": ""OPEN"", ""name"": ""Mở"", ""stateType"": 1 },
            { ""code"": ""QUOTE"", ""name"": ""Báo giá"", ""stateType"": 2 },
            { ""code"": ""WON"", ""name"": ""Thắng"", ""stateType"": 3 }
        ],
        ""transitions"": [
            { ""fromState"": ""OPEN"", ""toState"": ""QUOTE"", ""action"": ""MOVE_QUOTE"", ""targetStatus"": 1 },
            { ""fromState"": ""QUOTE"", ""toState"": ""WON"", ""action"": ""WIN_WON"", ""targetStatus"": 2 }
        ]
    }";

    // v2 bỏ QUOTE, OPEN đi thẳng tới WON.
    private const string SchemaV2 = @"{
        ""initialState"": ""OPEN"",
        ""states"": [
            { ""code"": ""OPEN"", ""name"": ""Mở"", ""stateType"": 1 },
            { ""code"": ""WON"", ""name"": ""Thắng"", ""stateType"": 3 }
        ],
        ""transitions"": [
            { ""fromState"": ""OPEN"", ""toState"": ""WON"", ""action"": ""WIN_WON"", ""targetStatus"": 2 }
        ]
    }";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissionResolver = new();
    private readonly Guid _userId = Guid.NewGuid();

    public WorkflowVersioningAndUnitOfWorkTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _currentUser.Setup(u => u.IsAdmin).Returns(true);
    }

    private static ShdOneErpDbContext NewContext(string dbName) =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(dbName).Options);

    private WorkflowExecutionService Exec(ShdOneErpDbContext ctx) => new(ctx, _currentUser.Object, _permissionResolver.Object);
    private WorkflowDefinitionService Defs(ShdOneErpDbContext ctx) => new(ctx, _currentUser.Object);

    private static PublishWorkflowDefinitionVersionRequest Publish(string json) => new()
    {
        Code = "CRM_PL_TEST",
        Name = "Pipeline thử",
        EntityType = "CrmOpportunity",
        DefinitionJson = json
    };

    private static StartWorkflowRequest Start(string entityId, int? version = null) => new()
    {
        WorkflowCode = "CRM_PL_TEST",
        LegalEntityId = Guid.NewGuid(),
        EntityType = "CrmOpportunity",
        EntityId = entityId,
        DefinitionVersion = version
    };

    [Fact]
    public async Task PublishVersionAsync_FirstAndSecondPublish_CreatesImmutableVersions()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());

        var v1 = await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
        var v2 = await Defs(ctx).PublishVersionAsync(Publish(SchemaV2));

        v1.Success.Should().BeTrue();
        v2.Success.Should().BeTrue();
        v1.Data!.Version.Should().Be(1);
        v2.Data!.Version.Should().Be(2);
        v2.Data.DefinitionId.Should().Be(v1.Data.DefinitionId);

        var versions = await ctx.WorkflowDefinitionVersions.OrderBy(v => v.Version).ToListAsync();
        versions.Select(v => v.Version).Should().Equal(1, 2);
        versions[0].DefinitionJson.Should().Be(SchemaV1);

        var header = await ctx.WorkflowDefinitions.SingleAsync();
        header.Version.Should().Be(2);
        header.DefinitionJson.Should().Be(SchemaV2);
    }

    [Fact]
    public async Task PublishVersionAsync_InvalidSchema_FailsWithoutChanges()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());

        var result = await Defs(ctx).PublishVersionAsync(Publish("{ \"states\": [] }"));

        result.Success.Should().BeFalse();
        ctx.ChangeTracker.Entries().Should().BeEmpty();
    }

    [Fact]
    public async Task PublishVersionAsync_EntityTypeMismatch_Fails()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));

        var req = Publish(SchemaV2);
        req.EntityType = "CrmLead";
        var result = await Defs(ctx).PublishVersionAsync(req);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("WORKFLOW_ENTITY_TYPE_MISMATCH");
    }

    [Fact]
    public async Task PublishVersionAsync_LegacyHeaderWithoutVersionRows_SnapshotsCurrentVersionFirst()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        ctx.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_PL_TEST", "Cũ", "CrmOpportunity", "OPEN", SchemaV1));
        await ctx.SaveChangesAsync();

        var result = await Defs(ctx).PublishVersionAsync(Publish(SchemaV2));

        result.Data!.Version.Should().Be(2);
        var versions = await ctx.WorkflowDefinitionVersions.OrderBy(v => v.Version).ToListAsync();
        versions.Select(v => (v.Version, v.DefinitionJson)).Should().Equal((1, SchemaV1), (2, SchemaV2));
    }

    [Fact]
    public async Task ExecuteAction_InstancePinnedToV1_KeepsV1SchemaAfterV2Published()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
        var started = await Exec(ctx).StartAsync(Start("OPP-1"));
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV2));

        // Hành động chỉ có ở v1 vẫn hợp lệ với instance v1
        var moveV1 = await Exec(ctx).ExecuteActionAsync(started.Data, new ExecuteWorkflowActionRequest { Action = "MOVE_QUOTE" });
        moveV1.Success.Should().BeTrue(moveV1.Message);

        // Instance mới tạo sau khi publish v2 dùng v2
        var startedV2 = await Exec(ctx).StartAsync(Start("OPP-2"));
        var instanceV2 = await ctx.WorkflowInstances.SingleAsync(i => i.Id == startedV2.Data);
        instanceV2.DefinitionVersion.Should().Be(2);
        var moveV2 = await Exec(ctx).ExecuteActionAsync(startedV2.Data, new ExecuteWorkflowActionRequest { Action = "MOVE_QUOTE" });
        moveV2.ErrorCode.Should().Be("INVALID_TRANSITION");
    }

    [Fact]
    public async Task StartAsync_ExplicitUnpublishedVersion_Fails()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));

        var result = await Exec(ctx).StartAsync(Start("OPP-1", version: 7));

        result.ErrorCode.Should().Be("WORKFLOW_VERSION_NOT_FOUND");
    }

    [Fact]
    public async Task GetAvailableTransitions_UsesPinnedVersion()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
        var started = await Exec(ctx).StartAsync(Start("OPP-1"));
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV2));

        var transitions = await Exec(ctx).GetAvailableTransitionsAsync(started.Data);

        transitions.Select(t => t.Action).Should().Equal("MOVE_QUOTE");
    }

    [Fact]
    public async Task PrepareActionAsync_DoesNotSave_CallerSavesWithOwnChanges()
    {
        var dbName = Guid.NewGuid().ToString();
        Guid instanceId;
        using (var ctx = NewContext(dbName))
        {
            await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
            instanceId = (await Exec(ctx).StartAsync(Start("OPP-1"))).Data;
        }

        using (var ctx = NewContext(dbName))
        {
            var prepared = await Exec(ctx).PrepareActionAsync(instanceId, new ExecuteWorkflowActionRequest
            {
                Action = "MOVE_QUOTE",
                HistoryPayloadJson = "{\"gate\":\"pass\"}"
            });

            prepared.Success.Should().BeTrue();
            prepared.Data!.FromState.Should().Be("OPEN");
            prepared.Data.ToState.Should().Be("QUOTE");

            // Chưa lưu: context khác vẫn thấy trạng thái cũ
            using (var other = NewContext(dbName))
            {
                (await other.WorkflowInstances.SingleAsync()).CurrentState.Should().Be("OPEN");
                (await other.WorkflowHistories.CountAsync()).Should().Be(1);
            }

            await ctx.SaveChangesAsync();
        }

        using (var ctx = NewContext(dbName))
        {
            var instance = await ctx.WorkflowInstances.SingleAsync();
            instance.CurrentState.Should().Be("QUOTE");
            instance.PayloadJson.Should().BeNull("HistoryPayloadJson không được ghi đè payload của instance");

            var history = await ctx.WorkflowHistories.SingleAsync(h => h.Action == "MOVE_QUOTE");
            history.PayloadJson.Should().Be("{\"gate\":\"pass\"}");
        }
    }

    [Fact]
    public async Task PrepareActionAsync_InvalidAction_LeavesContextUntouched()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
        var instanceId = (await Exec(ctx).StartAsync(Start("OPP-1"))).Data;
        ctx.ChangeTracker.Clear();

        var prepared = await Exec(ctx).PrepareActionAsync(instanceId, new ExecuteWorkflowActionRequest { Action = "WIN_WON" });

        prepared.ErrorCode.Should().Be("INVALID_TRANSITION");
        ctx.ChangeTracker.Entries()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .Should().BeEmpty();
    }

    [Fact]
    public async Task PrepareStartAsync_DoesNotSave()
    {
        var dbName = Guid.NewGuid().ToString();
        using var ctx = NewContext(dbName);
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));

        var prepared = await Exec(ctx).PrepareStartAsync(Start("OPP-1"));

        prepared.Success.Should().BeTrue();
        prepared.Data!.Status.Should().Be(WorkflowStatus.Pending);
        using var other = NewContext(dbName);
        (await other.WorkflowInstances.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task ExecuteAction_InvalidRowVersionFormat_ReturnsValidationError()
    {
        using var ctx = NewContext(Guid.NewGuid().ToString());
        await Defs(ctx).PublishVersionAsync(Publish(SchemaV1));
        var instanceId = (await Exec(ctx).StartAsync(Start("OPP-1"))).Data;

        var result = await Exec(ctx).ExecuteActionAsync(instanceId,
            new ExecuteWorkflowActionRequest { Action = "MOVE_QUOTE", RowVersionBase64 = "not-base64!!" });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
