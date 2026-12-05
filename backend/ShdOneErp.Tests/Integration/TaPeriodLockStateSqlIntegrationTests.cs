using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using TaDatabaseFact = ShdOneErp.Tests.Integration.TaScheduleResolveSqlIntegrationTests.TaDatabaseFactAttribute;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T38 — trên SQL Server thật, khung ghi của <see cref="TaPeriodLockGuard.WriteAsync"/> giữ khóa CHIA SẺ trạng thái khóa kỳ của
/// pháp nhân trong suốt giao dịch ghi, còn thao tác khóa kỳ giữ khóa ĐỘC QUYỀN (TaPeriodWriteService): kỳ không thể chuyển sang
/// Locked giữa lần kiểm lại trong giao dịch và lúc commit, và một lần ghi phải chờ thao tác khóa kỳ xong rồi mới kiểm lại.
/// Mỗi bên một DbContext + kết nối riêng; không ghi dữ liệu nào.
/// </summary>
[Collection("SqlServer")]
public class TaPeriodLockStateSqlIntegrationTests
{
    private static readonly TimeSpan Short = TimeSpan.FromMilliseconds(300);

    [TaDatabaseFact]
    public async Task WhileAGuardedWriteRuns_ThePeriodCannotBeLocked_ButAnotherWriteOfTheSameLegalEntityCan()
    {
        var legalEntityId = Guid.NewGuid();
        await using var writer = NewContext();
        await using var locker = NewContext();
        await using var otherWriter = NewContext();
        bool? lockerGotIt = null, otherWriterGotIt = null;

        var result = await new TaPeriodLockGuard(writer).WriteAsync(new[] { legalEntityId }, async () =>
        {
            lockerGotIt = await TryHoldAsync(locker, legalEntityId, exclusive: true);
            otherWriterGotIt = await TryHoldAsync(otherWriter, legalEntityId, exclusive: false);
            return Result.Ok();
        });

        result.Success.Should().BeTrue();
        lockerGotIt.Should().BeFalse("thao tác khóa kỳ (độc quyền) phải chờ lần ghi đang chạy commit xong");
        otherWriterGotIt.Should().BeTrue("hai lần ghi cùng pháp nhân không chặn nhau");
        (await TryHoldAsync(locker, legalEntityId, exclusive: true)).Should().BeTrue("khóa được nhả khi giao dịch ghi kết thúc");
    }

    [TaDatabaseFact]
    public async Task AGuardedWrite_WaitsForALockInProgress_BeforeItsCheckRuns()
    {
        var legalEntityId = Guid.NewGuid();
        await using var locker = NewContext();
        await using var writer = NewContext();
        await using var lockTransaction = await locker.Database.BeginTransactionAsync();
        (await locker.HoldTaPeriodLockStateAsync(legalEntityId, exclusive: true, Short)).Should().BeTrue();
        var checkRan = false;

        var write = new TaPeriodLockGuard(writer).WriteAsync(new[] { legalEntityId }, () =>
        {
            checkRan = true;
            return Task.FromResult(Result.Ok());
        });
        await Task.Delay(Short);
        checkRan.Should().BeFalse("lần ghi chưa được kiểm lại khi thao tác khóa kỳ còn đang chạy");
        await lockTransaction.CommitAsync();

        (await write).Success.Should().BeTrue();
        checkRan.Should().BeTrue();
    }

    private static ShdOneErpDbContext NewContext() => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
        .UseSqlServer(TestDatabase.ConnectionString, sql => sql.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)).Options);

    /// <summary>Thử giữ khóa trạng thái khóa kỳ trong một giao dịch riêng rồi nhả ngay.</summary>
    private static async Task<bool> TryHoldAsync(ShdOneErpDbContext context, Guid legalEntityId, bool exclusive)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        var held = await context.HoldTaPeriodLockStateAsync(legalEntityId, exclusive, Short);
        await transaction.RollbackAsync();
        return held;
    }
}
