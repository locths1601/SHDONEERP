using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure;
using ShdOneErp.Infrastructure.Extensions;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Guard cho các "điểm ghép" của module TA: một lát cắt TA mới chỉ THÊM file trong khu vực của mình
/// (không sửa file dùng chung). Các test này không cần sửa khi thêm lát cắt — chúng fail nếu lát cắt quên ghép.
/// </summary>
public class TaCompositionSeamTests
{
    private static readonly IConfiguration EmptyConfiguration = new ConfigurationBuilder().Build();

    [Theory]
    [InlineData(typeof(ITaSetupReadService), "ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.TaSetupReadService")]
    [InlineData(typeof(ITaSetupWriteService), "ShdOneErp.Application.Modules.Ta.Services.TaSetupWriteService")]
    [InlineData(typeof(ITaScheduleReadService), "ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.TaScheduleReadService")]
    [InlineData(typeof(ITaScheduleWriteService), "ShdOneErp.Application.Modules.Ta.Services.TaScheduleWriteService")]
    [InlineData(typeof(ITaCurrentEmployeeResolver), "ShdOneErp.Application.Modules.Ta.Shared.TaCurrentEmployeeResolver")]
    public void AddInfrastructure_RegistersTaService_OnceAndScoped(Type contract, string implementation)
    {
        var services = new ServiceCollection().AddInfrastructure(EmptyConfiguration);

        var descriptor = services.Should().ContainSingle(d => d.ServiceType == contract).Subject;
        descriptor.Lifetime.Should().Be(ServiceLifetime.Scoped);
        descriptor.ImplementationType!.FullName.Should().Be(implementation);
    }

    private static ShdOneErpDbContext CreateSqlServerContext()
        // Chỉ dựng model (tên bảng theo provider SQL Server); không mở kết nối.
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.NeverOpenedConnectionString).Options);

    [Fact]
    public void Model_MapsTheTa1Entities_ToTheTablesOfMigration0098()
    {
        using var context = CreateSqlServerContext();

        var tables = context.Model.GetEntityTypes()
            .Where(e => e.ClrType.Namespace == typeof(TaShift).Namespace)
            .Select(e => e.GetTableName());

        tables.Should().Contain(new[]
        {
            "Ta_LogRules", "Ta_LateEarlyRules", "Ta_GeneralRules", "Ta_OtScaleSets", "Ta_OtScaleLines", "Ta_Shifts", "Ta_ShiftPeriods",
            "Ta_DailyPatterns", "Ta_WeeklyPatterns", "Ta_LeaveTypes", "Ta_LegalEntitySettings", "Ta_ScheduleAssignments", "Ta_DailyOverrides"
        });
    }

    [Fact]
    public void Model_AppliesEveryTaEntityConfiguration_FoundInInfrastructure()
    {
        using var context = CreateSqlServerContext();

        var configured = typeof(ShdOneErpDbContext).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false })
            .SelectMany(t => t.GetInterfaces())
            .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEntityTypeConfiguration<>))
            .Select(i => i.GenericTypeArguments[0])
            .Where(entity => entity.Namespace == typeof(TaShift).Namespace)
            .ToList();
        var inModel = context.Model.GetEntityTypes().Where(e => e.ClrType.Namespace == typeof(TaShift).Namespace).ToList();

        configured.Should().NotBeEmpty();
        configured.Where(entity => context.Model.FindEntityType(entity) == null).Select(e => e.Name).Should().BeEmpty(
            "mọi IEntityTypeConfiguration<T> của entity TA phải được ApplyTaConfigurations áp vào model");
        inModel.Where(e => e.GetTableName()?.StartsWith("Ta_", StringComparison.Ordinal) != true).Select(e => e.ClrType.Name).Should().BeEmpty(
            "entity TA chưa có cấu hình (hoặc lớp cấu hình thiếu constructor public không tham số) sẽ rơi về tên bảng mặc định");
    }

    [Fact]
    public void AddTaModule_RegistersEveryServiceContract_DeclaredInTheTaInterfacesNamespace()
    {
        var services = new ServiceCollection().AddTaModule(EmptyConfiguration);

        var contracts = typeof(ITaSetupReadService).Assembly.GetTypes()
            .Where(t => t.IsInterface && t.Namespace == typeof(ITaSetupReadService).Namespace)
            .ToList();
        var registered = services.Select(d => d.ServiceType).ToHashSet();

        contracts.Should().NotBeEmpty();
        contracts.Where(c => !registered.Contains(c)).Select(c => c.Name).Should().BeEmpty(
            "mỗi interface dịch vụ trong Modules/Ta/Interfaces phải được đăng ký bởi một ITaAreaRegistration của khu vực đó");
    }
}
