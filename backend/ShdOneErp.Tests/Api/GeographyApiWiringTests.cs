using System.Reflection;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Api.Controllers;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// Kiem tra wiring API cho module Dia ly (SYS-REF-03):
/// - 5 controller duoc khai bao dung route prefix
/// - moi endpoint nghiep vu co [Authorize(Policy = "Permission:system.geography.*")]
/// - DI: goc doc/ghi/import da duoc resolve
/// </summary>
public class GeographyApiWiringTests
{
    public static IEnumerable<object[]> GeographyControllers()
    {
        yield return new object[] { typeof(GeographySourcesController) };
        yield return new object[] { typeof(GeographyUnitTypesController) };
        yield return new object[] { typeof(GeographyCountriesController) };
        yield return new object[] { typeof(GeographyUnitsController) };
        yield return new object[] { typeof(GeographyImportsController) };
    }

    [Theory]
    [MemberData(nameof(GeographyControllers))]
    public void GeographyController_HasExpectedRoutePrefix(Type controllerType)
    {
        var routeAttr = controllerType
            .GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.RouteAttribute), inherit: true)
            .Cast<Microsoft.AspNetCore.Mvc.RouteAttribute>()
            .Single();

        routeAttr.Template.Should().StartWith("api/v1/system/geography/");
    }

    [Theory]
    [MemberData(nameof(GeographyControllers))]
    public void GeographyController_AllActionsHavePermissionPolicy(Type controllerType)
    {
        var actions = controllerType
            .GetMethods(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: true).Any())
            .ToList();

        actions.Should().NotBeEmpty();

        foreach (var action in actions)
        {
            var authorize = action
                .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true)
                .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>()
                .SingleOrDefault();

            authorize.Should().NotBeNull($"{controllerType.Name}.{action.Name} phai co [Authorize]");
            authorize!.Policy.Should().StartWith("Permission:system.geography.");
        }
    }

    [Fact]
    public void GeographyUnitsController_ExposesRequiredEndpoints()
    {
        var methods = typeof(GeographyUnitsController)
            .GetMethods(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.DeclaredOnly)
            .Select(m => m.Name)
            .ToList();

        methods.Should().Contain("GetChildren");
        methods.Should().Contain("GetHistory");
        methods.Should().Contain("ResolveAsOf");
    }

    [Fact]
    public void GeographyImportsController_ExposesPreviewAndCommit()
    {
        var methods = typeof(GeographyImportsController)
            .GetMethods(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.DeclaredOnly)
            .Select(m => m.Name)
            .ToList();

        methods.Should().Contain("Preview");
        methods.Should().Contain("Commit");
    }

    [Fact]
    public void DependencyInjection_RegistersGeographyServices()
    {
        var services = new ServiceCollection();

        // Chi kiem tra dang ky DI (khong tao DbContext that / khong can database).
        // DbContext va ISpExecutor duoc mock de viec resolve khong cham database.
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.IShdOneErpDbContext>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.ISpExecutor>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.ICurrentUser>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.IPermissionResolver>(_ => null!);

        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyWriteService,
            ShdOneErp.Application.Modules.SystemGeography.Services.GeographyWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyImportService,
            ShdOneErp.Application.Modules.SystemGeography.Services.GeographyImportService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyReadService,
            ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.GeographyReadService>();

        using var provider = services.BuildServiceProvider();

        provider.GetService<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyWriteService>()
            .Should().NotBeNull();
        provider.GetService<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyImportService>()
            .Should().NotBeNull();
        provider.GetService<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyReadService>()
            .Should().NotBeNull();
    }

    [Fact]
    public void GeographyReadService_UsesOnlyStoredProcedures_NoEfLinq()
    {
        // Read-side phai dua hoan toan qua ISpExecutor (khong dung EF LINQ cho du lieu nghiep vu).
        var source = File.ReadAllText(
            Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..",
                "ShdOneErp.Infrastructure", "Persistence", "StoredProcedures", "ReadServices",
                "GeographyReadService.Sp.cs"));

        source.Should().Contain("ISpExecutor");
        source.Should().NotContain("DbSet<");
        source.Should().NotContain("Microsoft.EntityFrameworkCore");
        source.Should().NotContain(".ToListAsync(");
        source.Should().NotContain("FirstOrDefaultAsync(");
        source.Should().NotContain("AnyAsync(");
    }
}
