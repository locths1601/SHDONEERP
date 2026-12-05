using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Asset;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Domain.Entities.Asset;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Integration;

[Collection("SqlServer")]
public class AssetSqlIntegrationTests
{
    private const string ConnectionString = "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=ssa;TrustServerCertificate=True;";

    private static string Resolve() =>
        Environment.GetEnvironmentVariable("SHD_TEST_DB_CONNECTION_STRING") is { Length: > 0 } s ? s : ConnectionString;

    private sealed class NoopAssetRead : IAssetReadService
    {
        public Task<IReadOnlyList<AssetCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<AssetCategoryDto>>(Array.Empty<AssetCategoryDto>());
        public Task<PagedResult<AssetListItemDto>> GetPagedAsync(AssetListQuery query, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
            => Task.FromResult(PagedResult<AssetListItemDto>.Empty());
        public Task<AssetDetailDto?> GetByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
            => Task.FromResult<AssetDetailDto?>(null);
        public Task<AssetDashboardSummaryDto> GetDashboardSummaryAsync(Guid? legalEntityId, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
            => Task.FromResult(new AssetDashboardSummaryDto());
        public Task<MyAssetsOverviewDto> GetMyOverviewAsync(Guid userId, CancellationToken ct = default)
            => Task.FromResult(new MyAssetsOverviewDto());
        public Task<PagedResult<AssetClearanceItemDto>> GetClearancesPagedAsync(AssetClearanceQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
            => Task.FromResult(PagedResult<AssetClearanceItemDto>.Empty());
        public Task<PagedResult<AssetRequestListItemDto>> GetRequestsPagedAsync(AssetRequestListQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
            => Task.FromResult(PagedResult<AssetRequestListItemDto>.Empty());
        public Task<AssetRequestDetailDto?> GetRequestByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, Guid? allowSelfEmployeeId, CancellationToken ct = default)
            => Task.FromResult<AssetRequestDetailDto?>(null);
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task AssetLifecycle_Concurrency_InterCompany_And_SpMasking_WorkOnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'Ast_Assets'").AnyAsync(v => v > 0))
            return;

        await using var tx = await context.Database.BeginTransactionAsync();
        var actor = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstOrDefaultAsync();
        if (actor == Guid.Empty) return;

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(actor);

        var perms = new Mock<IPermissionResolver>();
        perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        perms.Setup(p => p.GetUserPermissionsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<EffectivePermissionDto>
            {
                new() { PermissionCode = AssetWriteService.PermItemView, ScopeType = "Global" },
                new() { PermissionCode = AssetWriteService.PermClearanceManage, ScopeType = "Global" },
            });

        var service = new AssetWriteService(context, currentUser.Object, perms.Object, new NoopAssetRead());

        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var leA = new LegalEntity($"AA{suffix}", $"Asset Corp A {suffix}", status: EntityStatus.Active);
        var leB = new LegalEntity($"AB{suffix}", $"Asset Corp B {suffix}", status: EntityStatus.Active);
        context.LegalEntities.AddRange(leA, leB);

        var partyA = new Party(PartyType.Person, $"PA-{suffix}");
        var partyB = new Party(PartyType.Person, $"PB-{suffix}");
        context.Parties.AddRange(partyA, partyB);

        var empA = new Employee($"EMA{suffix}", partyA.Id, actor, leA.Id, null, null, "Phòng IT", "Chuyên viên", "Other", "FullTime", null, DateTime.UtcNow.Date.AddMonths(-1), "Active", false, 0, false, null);
        var empB = new Employee($"EMB{suffix}", partyB.Id, null, leB.Id, null, null, "Phòng Kinh doanh", "Chuyên viên", "Other", "FullTime", null, DateTime.UtcNow.Date.AddMonths(-1), "Active", false, 0, false, null);
        context.Employees.AddRange(empA, empB);

        var empRelA = new Employment(empA.Id, leA.Id, $"EA-{suffix}", "FullTime", EmploymentStatuses.Active, DateTime.UtcNow.Date.AddMonths(-1));
        var empRelB = new Employment(empB.Id, leB.Id, $"EB-{suffix}", "FullTime", EmploymentStatuses.Active, DateTime.UtcNow.Date.AddMonths(-1));
        context.Employments.AddRange(empRelA, empRelB);

        var laptopCat = await context.AssetCategories.AsNoTracking().FirstAsync(c => c.Code == "IT_LAPTOP");
        var chairCat = await context.AssetCategories.AsNoTracking().FirstAsync(c => c.Code == "OFFICE_FURNITURE");
        await context.SaveChangesAsync();

        // 1. Create Serialized asset
        var createLaptop = await service.CreateAssetAsync(new CreateAssetRequest
        {
            OwnerLegalEntityId = leA.Id,
            CategoryId = laptopCat.Id,
            Name = $"MacBook Test {suffix}",
            SerialNumber = $"SN-{suffix}",
            Condition = AssetConditions.New,
            TotalQty = 1,
            OriginalCost = 42_000_000m
        });
        createLaptop.Success.Should().BeTrue(createLaptop.Message);
        var laptop = await context.AssetItems.FirstAsync(a => a.Id == createLaptop.Data);
        var staleRv = Convert.ToBase64String(laptop.RowVersion);

        // 2. Inter-company violation (BR-AST-06)
        var crossLeAlloc = await service.AllocateAsync(new AllocateAssetRequest
        {
            AssetId = laptop.Id,
            CustodianType = AssetCustodianTypes.Employee,
            CustodianEmployeeId = empB.Id,
            AllocationType = AssetAllocationTypes.Assigned,
            Quantity = 1,
            RowVersionBase64 = staleRv
        });
        crossLeAlloc.Success.Should().BeFalse();
        crossLeAlloc.ErrorCode.Should().Be("INTERCOMPANY_VIOLATION");

        // 3. Valid allocation to empA
        var allocRes = await service.AllocateAsync(new AllocateAssetRequest
        {
            AssetId = laptop.Id,
            CustodianType = AssetCustodianTypes.Employee,
            CustodianEmployeeId = empA.Id,
            AllocationType = AssetAllocationTypes.Assigned,
            Quantity = 1,
            RowVersionBase64 = staleRv
        });
        allocRes.Success.Should().BeTrue(allocRes.Message);
        allocRes.Data!.RequiresConfirmation.Should().BeTrue();

        // 4. Stale RowVersion triggers CONCURRENCY_CONFLICT
        var doubleAlloc = await service.AllocateAsync(new AllocateAssetRequest
        {
            AssetId = laptop.Id,
            CustodianType = AssetCustodianTypes.Employee,
            CustodianEmployeeId = empA.Id,
            AllocationType = AssetAllocationTypes.Assigned,
            Quantity = 1,
            RowVersionBase64 = staleRv
        });
        doubleAlloc.Success.Should().BeFalse();
        doubleAlloc.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");

        // 5. Employee self-service confirm
        var allocEntity = await context.AssetAllocations.FirstAsync(a => a.Id == allocRes.Data.AllocationId);
        var confirmRes = await service.ConfirmMyAllocationAsync(allocEntity.Id, new ConfirmMyAssetRequest
        {
            Note = "Đã nhận đủ máy & sạc",
            RowVersionBase64 = Convert.ToBase64String(allocEntity.RowVersion)
        });
        confirmRes.Success.Should().BeTrue(confirmRes.Message);

        // 6. QuantityPooled partial allocate + partial return
        var createChairs = await service.CreateAssetAsync(new CreateAssetRequest
        {
            OwnerLegalEntityId = leA.Id,
            CategoryId = chairCat.Id,
            Name = $"Ghế Test {suffix}",
            Condition = AssetConditions.New,
            TotalQty = 10,
            OriginalCost = 1_500_000m
        });
        createChairs.Success.Should().BeTrue();
        var chairs = await context.AssetItems.FirstAsync(a => a.Id == createChairs.Data);
        var allocChairs = await service.AllocateAsync(new AllocateAssetRequest
        {
            AssetId = chairs.Id,
            CustodianType = AssetCustodianTypes.LocationRoom,
            LocationName = "Phòng họp 1",
            AllocationType = AssetAllocationTypes.Assigned,
            Quantity = 6,
            RowVersionBase64 = Convert.ToBase64String(chairs.RowVersion)
        });
        allocChairs.Success.Should().BeTrue();

        var chairAlloc = await context.AssetAllocations.FirstAsync(a => a.Id == allocChairs.Data!.AllocationId);
        var retChairs = await service.ReturnAsync(new ReturnAssetRequest
        {
            AllocationId = chairAlloc.Id,
            Quantity = 2,
            ReturnCondition = AssetConditions.Damaged,
            MoveToMaintenance = true,
            RowVersionBase64 = Convert.ToBase64String(chairAlloc.RowVersion)
        });
        retChairs.Success.Should().BeTrue();

        var reloadedChairs = await context.AssetItems.AsNoTracking().FirstAsync(a => a.Id == chairs.Id);
        reloadedChairs.AvailableQty.Should().Be(4);
        reloadedChairs.AllocatedQty.Should().Be(4);
        reloadedChairs.MaintenanceQty.Should().Be(2);

        // 7. Verify SP read-side on same DB transaction (RowVersionBase64 + Financial masking)
        var dbConn = context.Database.GetDbConnection();
        var dbTx = tx.GetDbTransaction();
        var p = new DynamicParameters(new
        {
            SearchTerm = suffix,
            LegalEntityId = leA.Id,
            IncludeFinancial = false,
            CurrentUserId = actor,
            ScopeAll = true,
            PageNumber = 1,
            PageSize = 10
        });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var spItems = (await dbConn.QueryAsync<AssetListItemDto>("sp_Asset_Item_GetPagedList", p, transaction: dbTx, commandType: CommandType.StoredProcedure)).ToList();
        spItems.Should().HaveCount(2);
        spItems.Should().OnlyContain(i => i.OriginalCost == null && !string.IsNullOrWhiteSpace(i.RowVersionBase64));
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task AssetRequestWorkflow_CreateApproveFulfill_And_SelfApprovalBlocked_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'Ast_AssetRequests'").AnyAsync(v => v > 0))
            return;

        await using var tx = await context.Database.BeginTransactionAsync();
        var users = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).Take(2).ToListAsync();
        if (users.Count == 0) return;
        var requesterUserId = users[0];
        var approverUserId = users.Count > 1 ? users[1] : users[0];

        var reqUser = new Mock<ICurrentUser>();
        reqUser.Setup(u => u.UserId).Returns(requesterUserId);
        reqUser.Setup(u => u.IsAdmin).Returns(false);

        var perms = new Mock<IPermissionResolver>();
        perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var requesterSvc = new AssetWriteService(context, reqUser.Object, perms.Object, new NoopAssetRead());

        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var le = new LegalEntity($"AR{suffix}", $"Asset Req Corp {suffix}", status: EntityStatus.Active);
        context.LegalEntities.Add(le);

        var party = new Party(PartyType.Person, $"PR-{suffix}");
        context.Parties.Add(party);

        var emp = new Employee($"EMR{suffix}", party.Id, requesterUserId, le.Id, null, null, "Phòng Kinh doanh", "Chuyên viên", "Other", "FullTime", null, DateTime.UtcNow.Date.AddMonths(-1), "Active", false, 0, false, null);
        context.Employees.Add(emp);
        context.Employments.Add(new Employment(emp.Id, le.Id, $"ER-{suffix}", "FullTime", EmploymentStatuses.Active, DateTime.UtcNow.Date.AddMonths(-1)));

        var laptopCat = await context.AssetCategories.AsNoTracking().FirstAsync(c => c.Code == "IT_LAPTOP");
        await context.SaveChangesAsync();

        var assetRes = await requesterSvc.CreateAssetAsync(new CreateAssetRequest
        {
            OwnerLegalEntityId = le.Id,
            CategoryId = laptopCat.Id,
            Name = $"Laptop Request Test {suffix}",
            SerialNumber = $"SNR-{suffix}",
            Condition = AssetConditions.New,
            TotalQty = 1
        });
        assetRes.Success.Should().BeTrue(assetRes.Message);
        var laptop = await context.AssetItems.FirstAsync(a => a.Id == assetRes.Data);

        // 1. Create Draft & Submit
        var createReq = await requesterSvc.CreateRequestAsync(new CreateAssetRequestDto
        {
            LegalEntityId = le.Id,
            RequestType = AssetRequestTypes.NewAllocation,
            Reason = "Cấp máy làm việc cho nhân sự mới",
            SubmitImmediately = false,
            Items = new List<CreateAssetRequestItemInput>
            {
                new() { CategoryId = laptopCat.Id, PreferredModelName = "Dell 16GB", RequestedQty = 1 }
            }
        });
        createReq.Success.Should().BeTrue(createReq.Message);

        var reqEntity = await context.AssetRequests.Include(r => r.Items).FirstAsync(r => r.Id == createReq.Data);
        reqEntity.Status.Should().Be(AssetRequestStatuses.Draft);

        var submitRes = await requesterSvc.SubmitRequestAsync(reqEntity.Id, Convert.ToBase64String(reqEntity.RowVersion));
        submitRes.Success.Should().BeTrue(submitRes.Message);

        // 2. Non-admin self-approval is blocked (BR-AST-10)
        var selfApprove = await requesterSvc.ApproveRequestAsync(reqEntity.Id, new DecideAssetRequestDto
        {
            RowVersionBase64 = Convert.ToBase64String(reqEntity.RowVersion)
        });
        selfApprove.Success.Should().BeFalse();
        selfApprove.ErrorCode.Should().Be("FORBIDDEN");

        // 3. Approver approves (if DB only had 1 user, simulate admin/distinct approver)
        var appUser = new Mock<ICurrentUser>();
        appUser.Setup(u => u.UserId).Returns(approverUserId);
        appUser.Setup(u => u.IsAdmin).Returns(approverUserId == requesterUserId);
        var approverSvc = new AssetWriteService(context, appUser.Object, perms.Object, new NoopAssetRead());

        var approveRes = await approverSvc.ApproveRequestAsync(reqEntity.Id, new DecideAssetRequestDto
        {
            Note = "Đồng ý cấp phát",
            RowVersionBase64 = Convert.ToBase64String(reqEntity.RowVersion)
        });
        approveRes.Success.Should().BeTrue(approveRes.Message);

        // 4. Warehouse fulfills item from stock -> Request becomes Fulfilled + Allocation linked
        var reqItem = reqEntity.Items.Single();
        var fulfillRes = await approverSvc.FulfillRequestItemAsync(reqEntity.Id, new FulfillAssetRequestDto
        {
            RequestItemId = reqItem.Id,
            AssetId = laptop.Id,
            Quantity = 1,
            AssetRowVersionBase64 = Convert.ToBase64String(laptop.RowVersion),
            RequestRowVersionBase64 = Convert.ToBase64String(reqEntity.RowVersion)
        });
        fulfillRes.Success.Should().BeTrue(fulfillRes.Message);

        var updatedReq = await context.AssetRequests.Include(r => r.Items).AsNoTracking().FirstAsync(r => r.Id == reqEntity.Id);
        updatedReq.Status.Should().Be(AssetRequestStatuses.Fulfilled);
        updatedReq.Items.Single().FulfilledQty.Should().Be(1);

        var alloc = await context.AssetAllocations.AsNoTracking().FirstAsync(a => a.Id == fulfillRes.Data!.AllocationId);
        alloc.RequestId.Should().Be(reqEntity.Id);
    }
}
