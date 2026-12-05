using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T37 — đổi ca hàng loạt (màn hình và nhập Excel) ghi theo từng lô tối đa 1.000 ngày, không tách một nhân viên ra
/// hai lô, mỗi lô một lần lưu riêng và có kết quả riêng. Lô bị người khác tranh chấp không kéo các lô còn lại.
/// DbContext gắn <see cref="AuditSaveChangesInterceptor"/> như production để kiểm cả số dòng nhật ký.
/// </summary>
public class TaDailyOverrideChunkingTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly FailingSaves _failingSaves = new();

    public TaDailyOverrideChunkingTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
    }

    /// <summary>Làm lần SaveChanges thứ N (đếm từ lúc <see cref="Arm"/>) thất bại như khi người khác vừa sửa cùng dòng.</summary>
    private sealed class FailingSaves : SaveChangesInterceptor
    {
        private HashSet<int> _failOn = new();
        private int _saves;

        public void Arm(params int[] saveNumbers)
        {
            _failOn = saveNumbers.ToHashSet();
            _saves = 0;
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (_failOn.Contains(++_saves)) throw new DbUpdateConcurrencyException("Người khác vừa đổi ca (giả lập).");
            return ValueTask.FromResult(result);
        }
    }

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object), _failingSaves).Options;
        return new ShdOneErpDbContext(options);
    }

    private TaScheduleWriteService Schedule(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private TaDailyOverrideImportService Import(ShdOneErpDbContext c)
        => new(c, _currentUser.Object, _permissions.Object, Mock.Of<ITaScheduleReadService>());

    /// <summary>Nhân viên NV001… của pháp nhân thử + một mẫu ngày dùng chung "HC"; trả về id nhân viên theo thứ tự mã.</summary>
    private async Task<(List<Guid> Employees, Guid Pattern)> SeedAsync(ShdOneErpDbContext c, int employeeCount)
    {
        var pattern = new TaDailyPattern(null, "HC", "Hành chính", null, false, _userId);
        c.TaDailyPatterns.Add(pattern);
        var employees = Enumerable.Range(1, employeeCount).Select(i => new Employee($"NV{i:000}", Guid.NewGuid(), null, _le, null, null,
            "Phòng thử", "Nhân viên", "Other", "FullTime", null, new DateTime(2024, 1, 1), "Active", false, 0, false, null)).ToList();
        c.Employees.AddRange(employees);
        await c.SaveChangesAsync();
        return (employees.Select(e => e.Id).ToList(), pattern.Id);
    }

    /// <summary>01/01/2099 → 03/03/2099 = 62 ngày, đúng giới hạn của một lần đổi ca hàng loạt.</summary>
    private static BulkUpsertTaDailyOverridesRequest SixtyTwoDays(List<Guid> employees, Guid pattern) => new()
    {
        EmployeeIds = employees, FromDate = new DateTime(2099, 1, 1), ToDate = new DateTime(2099, 3, 3), DailyPatternId = pattern, Reason = "Đổi ca thử"
    };

    private static Task<int> OverrideAuditRowsAsync(ShdOneErpDbContext c)
        => c.AuditLogs.AsNoTracking().CountAsync(a => a.EntityName == nameof(TaDailyOverride));

    [Fact]
    public async Task Bulk_LargerThanOneChunk_IsSavedChunkByChunk_AndReportsEachChunk()
    {
        await using var c = CreateContext();
        var (employees, pattern) = await SeedAsync(c, 40);

        var result = await Schedule(c).BulkUpsertDailyOverridesAsync(SixtyTwoDays(employees, pattern));

        result.Success.Should().BeTrue(result.Message);
        var data = result.Data!;
        // 40 nhân viên × 62 ngày = 2.480 ngày; 16 nhân viên là vừa một lô (992 ngày ≤ 1.000).
        data.Created.Should().Be(2480);
        data.Updated.Should().Be(0);
        data.Failed.Should().Be(0);
        data.Chunks.Select(k => k.Index).Should().Equal(1, 2, 3);
        data.Chunks.Select(k => k.Days).Should().Equal(992, 992, 496);
        data.Chunks.Select(k => k.Created).Should().Equal(992, 992, 496);
        data.Chunks.Should().OnlyContain(k => k.Saved && k.ErrorCode == null);
        data.Chunks.SelectMany(k => k.EmployeeIds).Should().Equal(employees, "mỗi nhân viên nằm trọn trong một lô, theo đúng thứ tự gửi lên");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(2480);
        (await OverrideAuditRowsAsync(c)).Should().Be(2480, "mỗi ngày đổi ca vẫn có một dòng nhật ký");
    }

    [Fact]
    public async Task Bulk_WhenOneChunkConflicts_KeepsTheOtherChunks_AndSaysWhoWasNotSaved()
    {
        await using var c = CreateContext();
        var (employees, pattern) = await SeedAsync(c, 40);
        _failingSaves.Arm(2); // lô thứ hai (nhân viên 17–32) bị người khác tranh chấp

        var result = await Schedule(c).BulkUpsertDailyOverridesAsync(SixtyTwoDays(employees, pattern));

        result.Success.Should().BeTrue("các lô lưu được vẫn được giữ");
        var data = result.Data!;
        data.Created.Should().Be(992 + 496);
        data.Failed.Should().Be(992);
        data.Chunks.Select(k => k.Saved).Should().Equal(true, false, true);
        var failed = data.Chunks[1];
        failed.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        failed.ErrorMessage.Should().NotBeNullOrWhiteSpace();
        failed.Created.Should().Be(0);
        failed.EmployeeIds.Should().Equal(employees.Skip(16).Take(16));
        result.Message.Should().Contain("992 ngày").And.Contain("16 nhân viên", "người dùng phải biết còn ai chưa được đổi ca");

        var savedEmployees = await c.TaDailyOverrides.AsNoTracking().Select(o => o.EmployeeId).Distinct().ToListAsync();
        savedEmployees.Should().BeEquivalentTo(employees.Take(16).Concat(employees.Skip(32)));
        (await c.TaDailyOverrides.CountAsync()).Should().Be(992 + 496, "lô lỗi không được lô sau ghi hộ");
        (await OverrideAuditRowsAsync(c)).Should().Be(992 + 496, "không có nhật ký cho ngày không được lưu");
    }

    [Fact]
    public async Task Bulk_AfterAPartialSave_TheSameRequestAgain_CompletesTheRest()
    {
        await using var c = CreateContext();
        var (employees, pattern) = await SeedAsync(c, 40);
        _failingSaves.Arm(2);
        await Schedule(c).BulkUpsertDailyOverridesAsync(SixtyTwoDays(employees, pattern));
        _failingSaves.Arm();

        var again = await Schedule(c).BulkUpsertDailyOverridesAsync(SixtyTwoDays(employees, pattern));

        again.Success.Should().BeTrue(again.Message);
        again.Data!.Failed.Should().Be(0);
        again.Data.Created.Should().Be(992, "chỉ lô chưa lưu lần trước là thêm mới");
        again.Data.Updated.Should().Be(992 + 496);
        (await c.TaDailyOverrides.CountAsync()).Should().Be(2480);
    }

    [Fact]
    public async Task Bulk_WhenEveryChunkConflicts_FailsAsAConflict_AndSavesNothing()
    {
        await using var c = CreateContext();
        var (employees, pattern) = await SeedAsync(c, 40);
        _failingSaves.Arm(1, 2, 3);

        var result = await Schedule(c).BulkUpsertDailyOverridesAsync(SixtyTwoDays(employees, pattern));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
        (await OverrideAuditRowsAsync(c)).Should().Be(0);
    }

    // ------------------------------------------------------------------ Nhập Excel dùng chung cách ghi theo lô

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(byte[] bytes) => _bytes = bytes;
        public string FileName => "doi-ca.xlsx";
        public string ContentType => "application/octet-stream";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    /// <summary>Tệp nhập: NV001…NV0nn, mỗi nhân viên đủ 62 ngày từ 01/01/2099, mẫu ngày "HC".</summary>
    private static IUploadedFile SixtyTwoDaysFile(int employeeCount)
    {
        var rows = from employee in Enumerable.Range(1, employeeCount)
                   from day in Enumerable.Range(0, 62)
                   select (IReadOnlyList<string?>)new[] { $"NV{employee:000}", new DateTime(2099, 1, 1).AddDays(day).ToString("dd/MM/yyyy"), "HC", "Nhập thử" };
        return new Upload(StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Đổi ca", new[] { "Mã NV *", "Ngày *", "Mã mẫu ngày *", "Lý do" }, rows.ToList())));
    }

    [Fact]
    public async Task ImportCommit_LargerThanOneChunk_IsSavedChunkByChunk_AndReportsEachChunk()
    {
        await using var c = CreateContext();
        var (employees, pattern) = await SeedAsync(c, 20);
        // Một ngày của NV001 đã được đổi ca bằng tay → tệp ghi đè.
        c.TaDailyOverrides.Add(new TaDailyOverride(employees[0], _le, new DateOnly(2099, 1, 1), pattern, TaDailyOverrideSources.Manual, "Đổi tay", _userId));
        await c.SaveChangesAsync();
        var auditBefore = await OverrideAuditRowsAsync(c);

        var result = await Import(c).CommitAsync(SixtyTwoDaysFile(20));

        result.Success.Should().BeTrue(result.Message);
        var data = result.Data!;
        data.Created.Should().Be(1239);
        data.Updated.Should().Be(1);
        data.Failed.Should().Be(0);
        data.Chunks.Select(k => k.Days).Should().Equal(992, 248);
        data.Chunks.Should().OnlyContain(k => k.Saved);
        data.Chunks.SelectMany(k => k.EmployeeIds).Should().Equal(employees);
        var rows = await c.TaDailyOverrides.AsNoTracking().ToListAsync();
        rows.Should().HaveCount(1240).And.OnlyContain(o => o.Source == TaDailyOverrideSources.Import && o.Reason == "Nhập thử");
        (await OverrideAuditRowsAsync(c) - auditBefore).Should().Be(1240);
    }

    [Fact]
    public async Task ImportCommit_WhenOneChunkConflicts_KeepsTheOtherChunk_AndSaysWhatWasNotSaved()
    {
        await using var c = CreateContext();
        var (employees, _) = await SeedAsync(c, 20);
        _failingSaves.Arm(1); // lô đầu (16 nhân viên) bị người khác tranh chấp

        var result = await Import(c).CommitAsync(SixtyTwoDaysFile(20));

        result.Success.Should().BeTrue("lô lưu được vẫn được giữ");
        result.Data!.Created.Should().Be(248);
        result.Data.Failed.Should().Be(992);
        result.Data.Chunks.Select(k => k.Saved).Should().Equal(false, true);
        result.Data.Chunks[0].ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        result.Message.Should().Contain("992 ngày").And.Contain("16 nhân viên");
        var savedEmployees = await c.TaDailyOverrides.AsNoTracking().Select(o => o.EmployeeId).Distinct().ToListAsync();
        savedEmployees.Should().BeEquivalentTo(employees.Skip(16));
    }

    [Fact]
    public async Task ImportCommit_WhenEveryChunkConflicts_FailsAsAConflict_AndSavesNothing()
    {
        await using var c = CreateContext();
        await SeedAsync(c, 20);
        _failingSaves.Arm(1, 2);

        var result = await Import(c).CommitAsync(SixtyTwoDaysFile(20));

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }
}
