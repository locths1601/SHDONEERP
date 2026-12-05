using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// Kiểm tra wiring API cho module Danh bạ Học viên (STUDENT-DIR-01):
/// - route prefix đúng
/// - mọi endpoint có policy phân quyền rõ ràng (deny-by-default)
/// - endpoint đọc dùng đúng mã quyền, endpoint ghi dùng đúng mã quyền
/// - service đọc/ghi đã được đăng ký trong DI
/// </summary>
public class StudentDirectoryApiWiringTests
{
    public static IEnumerable<object[]> StudentControllers()
    {
        yield return new object[] { typeof(StudentsController) };
    }

    [Theory]
    [MemberData(nameof(StudentControllers))]
    public void StudentController_HasExpectedRoutePrefix(Type controllerType)
    {
        var routeAttr = controllerType
            .GetCustomAttributes(typeof(RouteAttribute), inherit: true)
            .Cast<RouteAttribute>()
            .Single();

        routeAttr.Template.Should().Be("api/v1/students");
    }

    [Theory]
    [MemberData(nameof(StudentControllers))]
    public void StudentController_AllActionsHavePermissionPolicy(Type controllerType)
    {
        var actions = controllerType
            .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: true).Any())
            .ToList();

        actions.Should().NotBeEmpty();

        foreach (var action in actions)
        {
            var authorize = action
                .GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true)
                .Cast<AuthorizeAttribute>()
                .SingleOrDefault();

            authorize.Should().NotBeNull(
                because: $"endpoint '{action.Name}' phải khai báo [Authorize] rõ ràng (deny-by-default)");

            authorize!.Policy.Should().StartWith("Permission:student.directory.");
        }
    }

    [Fact]
    public void StudentsController_ControllerLevelAuthorize_IsPresent()
    {
        var authorize = typeof(StudentsController)
            .GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true)
            .Cast<AuthorizeAttribute>()
            .SingleOrDefault();

        authorize.Should().NotBeNull();
    }

    [Theory]
    [InlineData("GetPaged", "Permission:student.directory.view")]
    [InlineData("Lookup", "Permission:student.directory.view")]
    [InlineData("GetById", "Permission:student.directory.view")]
    [InlineData("GetDocuments", "Permission:student.directory.view")]
    [InlineData("DownloadDocument", "Permission:student.directory.view")]
    [InlineData("GetStats", "Permission:student.directory.view")]
    [InlineData("GetOrgFilters", "Permission:student.directory.view")]
    [InlineData("GetQuickView360", "Permission:student.directory.view")]
    [InlineData("GetDuplicates", "Permission:student.directory.view")]
    [InlineData("GetWorkspaceViews", "Permission:student.directory.view")]
    [InlineData("CreateWorkspaceView", "Permission:student.directory.view")]
    [InlineData("UpdateWorkspaceView", "Permission:student.directory.view")]
    [InlineData("DeleteWorkspaceView", "Permission:student.directory.view")]
    [InlineData("BulkQualityCheck", "Permission:student.directory.view")]
    public void StudentsController_ReadEndpoints_UseViewPermission(string methodName, string expectedPolicy)
    {
        var method = typeof(StudentsController).GetMethod(methodName,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);

        method.Should().NotBeNull();

        var authorize = method!
            .GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true)
            .Cast<AuthorizeAttribute>()
            .Single();

        authorize.Policy.Should().Be(expectedPolicy);
    }

    [Theory]
    [InlineData("Create", "Permission:student.directory.manage")]
    [InlineData("Update", "Permission:student.directory.manage")]
    [InlineData("LinkExisting", "Permission:student.directory.manage")]
    [InlineData("BatchCreate", "Permission:student.directory.manage")]
    [InlineData("BatchUpdate", "Permission:student.directory.manage")]
    [InlineData("UploadDocuments", "Permission:student.directory.manage")]
    [InlineData("UnlinkDocument", "Permission:student.directory.manage")]
    [InlineData("BulkAssignSales", "Permission:student.directory.manage")]
    [InlineData("BulkUpdateStatus", "Permission:student.directory.manage")]
    [InlineData("ExportStudents", "Permission:student.directory.export")]
    [InlineData("DownloadImportTemplate", "Permission:student.directory.import")]
    [InlineData("ParseImportFile", "Permission:student.directory.import")]
    [InlineData("PreviewImport", "Permission:student.directory.import")]
    [InlineData("CommitImport", "Permission:student.directory.import")]
    public void StudentsController_WriteEndpoints_UseManagePermission(string methodName, string expectedPolicy)
    {
        var method = typeof(StudentsController).GetMethod(methodName,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);

        method.Should().NotBeNull();

        var authorize = method!
            .GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true)
            .Cast<AuthorizeAttribute>()
            .Single();

        authorize.Policy.Should().Be(expectedPolicy);
    }

    [Fact]
    public void StudentsController_ExposesAllContractEndpoints()
    {
        var endpoints = typeof(StudentsController)
            .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: true).Any())
            .Select(m => m.Name)
            .ToList();

        endpoints.Should().Contain(new[]
        {
            "GetPaged", "Lookup", "GetById", "GetDocuments",
            "Create", "Update", "LinkExisting", "BatchCreate", "BatchUpdate",
            "UploadDocuments", "UnlinkDocument", "DownloadDocument",
            "GetStats", "GetOrgFilters", "GetQuickView360", "GetDuplicates",
            "GetWorkspaceViews", "CreateWorkspaceView", "UpdateWorkspaceView", "DeleteWorkspaceView",
            "BulkAssignSales", "BulkUpdateStatus", "BulkQualityCheck",
            "ExportStudents", "DownloadImportTemplate", "ParseImportFile", "PreviewImport", "CommitImport"
        });
    }

    [Fact]
    public void StudentDirectoryServices_AreRegisteredInDependencyInjection()
    {
        var services = new ServiceCollection();

        // Chỉ kiểm tra đăng ký DI (không tạo DbContext thật / không cần database).
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.IShdOneErpDbContext>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.ISpExecutor>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.ICurrentUser>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.IPermissionResolver>(_ => null!);
        services.AddScoped<ShdOneErp.Application.Common.Interfaces.IDocumentStorageService>(_ => null!);
        services.AddSingleton<IConfiguration>(
            new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build());

        services.AddScoped<IStudentDirectoryUploadOptions,
            ShdOneErp.Infrastructure.Services.StudentDirectory.StudentDirectoryUploadOptions>();
        services.AddScoped<IStudentDirectoryWriteService,
            ShdOneErp.Application.Modules.StudentDirectory.Services.StudentDirectoryWriteService>();
        services.AddScoped<IStudentDirectoryReadService,
            ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.StudentDirectoryReadService>();
        services.AddScoped<IStudentDirectoryTransferService,
            ShdOneErp.Application.Modules.StudentDirectory.Services.StudentDirectoryImportExportService>();

        using var provider = services.BuildServiceProvider();

        provider.GetService<IStudentDirectoryReadService>().Should().NotBeNull();
        provider.GetService<IStudentDirectoryWriteService>().Should().NotBeNull();
        provider.GetService<IStudentDirectoryTransferService>().Should().NotBeNull();
        provider.GetService<IStudentDirectoryUploadOptions>().Should().NotBeNull();
    }

    [Fact]
    public void StudentDirectoryUploadOptions_Defaults_AreSafe()
    {
        var options = new ShdOneErp.Infrastructure.Services.StudentDirectory.StudentDirectoryUploadOptions(
            new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build());

        options.MaxFileSizeBytes.Should().Be(10 * 1024 * 1024);
        options.MaxFilesPerRequest.Should().Be(10);
        options.AllowedExtensions.Should().BeEquivalentTo(new[] { ".doc", ".docx", ".pdf" });
    }

    [Fact]
    public void StudentDirectoryUploadOptions_ReadsConfigurationOverride()
    {
        var configuration = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DocumentUpload:StudentProfile:MaxFileSizeBytes"] = "2048",
                ["DocumentUpload:StudentProfile:MaxFilesPerRequest"] = "3",
                ["DocumentUpload:StudentProfile:AllowedExtensions:0"] = ".pdf",
            })
            .Build();

        var options = new ShdOneErp.Infrastructure.Services.StudentDirectory.StudentDirectoryUploadOptions(configuration);

        options.MaxFileSizeBytes.Should().Be(2048);
        options.MaxFilesPerRequest.Should().Be(3);
        options.AllowedExtensions.Should().BeEquivalentTo(new[] { ".pdf" });
    }
}
