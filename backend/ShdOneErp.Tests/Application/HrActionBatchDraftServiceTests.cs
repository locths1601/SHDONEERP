using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// HRM_BULK_ACTION_P0_SPEC §3 — bản nháp đợt biến động hàng loạt: chỉ chủ sở hữu đọc / ghi (người khác 404),
/// rowVersion lệch → CONCURRENCY_CONFLICT (409), PayloadJson &gt; 2 MB → DRAFT_TOO_LARGE, liệt kê tối đa 20.
/// </summary>
public class HrActionBatchDraftServiceTests
{
    private readonly Guid _owner = Guid.NewGuid();
    private readonly Guid _other = Guid.NewGuid();
    private Guid? _currentUserId;
    private readonly ShdOneErpDbContext _context;

    public HrActionBatchDraftServiceTests()
    {
        _currentUserId = _owner;
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    }

    /// <summary>Giả lập 2 SP đọc với đúng điều kiện lọc của migration 0085 (OwnerUserId = @CurrentUserId, fail closed).</summary>
    private sealed class FakeDraftSp : ISpExecutor
    {
        private readonly ShdOneErpDbContext _db;
        public List<(string Proc, IDictionary<string, object?> Args)> Calls { get; } = new();
        public FakeDraftSp(ShdOneErpDbContext db) => _db = db;

        private IDictionary<string, object?> Args(string proc, object? parameters)
        {
            var args = parameters!.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(parameters));
            Calls.Add((proc, args));
            return args;
        }

        public Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
        {
            procedureName.Should().Be(HrActionBatchDraftService.SpGetMine);
            var args = Args(procedureName, parameters);
            var user = args["CurrentUserId"] as Guid?;
            var top = Math.Clamp((int)args["Top"]!, 1, 20);
            IReadOnlyList<T> rows = _db.HrActionBatchDrafts.AsNoTracking()
                .Where(d => user != null && d.OwnerUserId == user)
                .OrderByDescending(d => d.UpdatedAtUtc ?? d.CreatedAtUtc)
                .Take(top)
                .Select(d => new HrActionBatchDraftSummaryDto
                {
                    Id = d.Id, Title = d.Title, DecisionTypeId = d.DecisionTypeId, SystemAction = d.SystemAction,
                    Step = d.Step, RowCount = d.RowCount, UpdatedAtUtc = d.UpdatedAtUtc ?? d.CreatedAtUtc,
                })
                .ToList().Cast<T>().ToList();
            return Task.FromResult(rows);
        }

        public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
        {
            procedureName.Should().Be(HrActionBatchDraftService.SpGetById);
            var args = Args(procedureName, parameters);
            var user = args["CurrentUserId"] as Guid?;
            var id = (Guid)args["Id"]!;
            var d = _db.HrActionBatchDrafts.AsNoTracking().FirstOrDefault(x => user != null && x.Id == id && x.OwnerUserId == user);
            object? dto = d == null ? null : new HrActionBatchDraftDto
            {
                Id = d.Id, Title = d.Title, DecisionTypeId = d.DecisionTypeId, SystemAction = d.SystemAction, Step = d.Step,
                RowCount = d.RowCount, PayloadJson = d.PayloadJson, RowVersion = d.RowVersion, UpdatedAtUtc = d.UpdatedAtUtc ?? d.CreatedAtUtc,
            };
            return Task.FromResult((T?)dto);
        }

        public Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc, object? parameters = null, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private HrActionBatchDraftService Service(FakeDraftSp? sp = null)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        return new HrActionBatchDraftService(_context, sp ?? new FakeDraftSp(_context), user.Object);
    }

    private static SaveHrActionBatchDraftRequest NewRequest(string title = "Điều chỉnh lương Q1", string payload = "{\"version\":1}") => new()
    {
        Title = title, SystemAction = "SalaryChange", Step = 2, RowCount = 15, PayloadJson = payload,
    };

    private static UpdateHrActionBatchDraftRequest UpdateRequest(byte[] rowVersion, string title = "Đổi tên") => new()
    {
        Title = title, SystemAction = "SalaryChange", Step = 3, RowCount = 16, PayloadJson = "{\"version\":1,\"x\":2}", RowVersion = rowVersion,
    };

    private async Task<HrActionBatchDraftDto> CreateAsync(string title = "Điều chỉnh lương Q1")
    {
        var created = await Service().CreateAsync(NewRequest(title));
        created.Success.Should().BeTrue(created.Message);
        return created.Data!;
    }

    /// <summary>InMemory không tự sinh rowversion — gán giá trị như SQL Server sẽ làm.</summary>
    private async Task SetStoredRowVersionAsync(Guid id, byte[] rowVersion)
    {
        var d = await _context.HrActionBatchDrafts.SingleAsync(x => x.Id == id);
        d.RowVersion = rowVersion;
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
    }

    [Fact]
    public async Task Create_ReturnsFullDraft_AndListIsReadViaStoredProcedureForOwner()
    {
        var sp = new FakeDraftSp(_context);
        var dto = await CreateAsync();
        dto.Title.Should().Be("Điều chỉnh lương Q1");
        dto.Step.Should().Be(2);
        dto.RowCount.Should().Be(15);
        dto.PayloadJson.Should().Be("{\"version\":1}");

        var list = await Service(sp).ListMineAsync();
        list.Should().ContainSingle(x => x.Id == dto.Id && x.Title == "Điều chỉnh lương Q1" && x.RowCount == 15);
        sp.Calls.Should().ContainSingle(c => c.Proc == HrActionBatchDraftService.SpGetMine && (Guid?)c.Args["CurrentUserId"] == _owner);

        var get = await Service(sp).GetAsync(dto.Id);
        get.Success.Should().BeTrue();
        get.Data!.PayloadJson.Should().Be("{\"version\":1}");
    }

    [Fact]
    public async Task OtherUser_CannotList_Get_Update_OrDelete_OwnersDraft()
    {
        var dto = await CreateAsync();

        _currentUserId = _other;
        (await Service().ListMineAsync()).Should().BeEmpty();
        (await Service().GetAsync(dto.Id)).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().UpdateAsync(dto.Id, UpdateRequest(dto.RowVersion.Length == 0 ? new byte[] { 1 } : dto.RowVersion))).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().DeleteAsync(dto.Id)).ErrorCode.Should().Be("NOT_FOUND");

        _currentUserId = _owner;
        var still = await Service().GetAsync(dto.Id);
        still.Success.Should().BeTrue("người khác không được sửa / xóa nháp của chủ sở hữu");
        still.Data!.Title.Should().Be("Điều chỉnh lương Q1");
    }

    [Fact]
    public async Task NoCurrentUser_FailsClosed()
    {
        var dto = await CreateAsync();
        _currentUserId = null;
        (await Service().ListMineAsync()).Should().BeEmpty();
        (await Service().GetAsync(dto.Id)).ErrorCode.Should().Be("UNAUTHORIZED");
        (await Service().CreateAsync(NewRequest())).ErrorCode.Should().Be("UNAUTHORIZED");
    }

    [Fact]
    public async Task Update_WithStaleRowVersion_ReturnsConcurrencyConflict()
    {
        var dto = await CreateAsync();
        await SetStoredRowVersionAsync(dto.Id, new byte[] { 0, 0, 0, 0, 0, 0, 0, 2 });

        var stale = await Service().UpdateAsync(dto.Id, UpdateRequest(new byte[] { 0, 0, 0, 0, 0, 0, 0, 1 }));
        stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        _context.ChangeTracker.Clear();
        (await Service().GetAsync(dto.Id)).Data!.Title.Should().Be("Điều chỉnh lương Q1", "bản bị từ chối không được ghi");

        var ok = await Service().UpdateAsync(dto.Id, UpdateRequest(new byte[] { 0, 0, 0, 0, 0, 0, 0, 2 }));
        ok.Success.Should().BeTrue(ok.Message);
        ok.Data!.Title.Should().Be("Đổi tên");
        ok.Data.Step.Should().Be(3);
    }

    [Fact]
    public async Task Update_WithoutRowVersion_IsRejected()
    {
        var dto = await CreateAsync();
        (await Service().UpdateAsync(dto.Id, UpdateRequest(Array.Empty<byte>()))).ErrorCode.Should().Be("ROW_VERSION_REQUIRED");
    }

    [Fact]
    public async Task Payload_Over2MB_IsRejectedOnCreateAndUpdate()
    {
        var tooBig = "\"" + new string('a', HrActionBatchDraft.MaxPayloadBytes) + "\"";
        (await Service().CreateAsync(NewRequest(payload: tooBig))).ErrorCode.Should().Be("DRAFT_TOO_LARGE");
        (await _context.HrActionBatchDrafts.CountAsync()).Should().Be(0);

        // Đếm theo byte UTF-8: 1 MB ký tự tiếng Việt có dấu (2–3 byte/ký tự) cũng vượt 2 MB.
        var vietnamese = new string('ệ', 1024 * 1024);
        (await Service().CreateAsync(NewRequest(payload: vietnamese))).ErrorCode.Should().Be("DRAFT_TOO_LARGE");

        var dto = await CreateAsync();
        await SetStoredRowVersionAsync(dto.Id, new byte[] { 9 });
        var update = UpdateRequest(new byte[] { 9 });
        update.PayloadJson = tooBig;
        (await Service().UpdateAsync(dto.Id, update)).ErrorCode.Should().Be("DRAFT_TOO_LARGE");

        var exactly = new string('a', HrActionBatchDraft.MaxPayloadBytes);
        (await Service().CreateAsync(NewRequest(payload: exactly))).Success.Should().BeTrue("đúng 2 MB vẫn được lưu");
    }

    [Fact]
    public async Task List_IsCappedAt20_NewestFirst_AndCreateBeyond20IsRejected()
    {
        for (var i = 0; i < HrActionBatchDraftService.MaxListed; i++)
            await CreateAsync($"Đợt {i:D2}");

        var list = await Service().ListMineAsync();
        list.Should().HaveCount(20);
        list.Select(x => x.UpdatedAtUtc).Should().BeInDescendingOrder();

        (await Service().CreateAsync(NewRequest())).ErrorCode.Should().Be("DRAFT_LIMIT");

        _currentUserId = _other;
        (await Service().CreateAsync(NewRequest())).Success.Should().BeTrue("giới hạn tính riêng từng người");
    }

    [Fact]
    public async Task Delete_ByOwner_RemovesDraft()
    {
        var dto = await CreateAsync();
        (await Service().DeleteAsync(dto.Id)).Success.Should().BeTrue();
        (await Service().ListMineAsync()).Should().BeEmpty();
        (await Service().DeleteAsync(dto.Id)).ErrorCode.Should().Be("NOT_FOUND");
    }
}
