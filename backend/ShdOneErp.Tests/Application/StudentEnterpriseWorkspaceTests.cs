using System.Text;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class StudentEnterpriseWorkspaceTests
{
    private static ShdOneErpDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;
        return new ShdOneErpDbContext(options);
    }

    private static Mock<ICurrentUser> BuildUser(Guid userId, string username = "tester", bool isAdmin = false)
    {
        var mock = new Mock<ICurrentUser>();
        mock.SetupGet(u => u.UserId).Returns(userId);
        mock.SetupGet(u => u.Username).Returns(username);
        mock.SetupGet(u => u.IsAuthenticated).Returns(true);
        mock.SetupGet(u => u.IsAdmin).Returns(isAdmin);
        return mock;
    }

    [Fact]
    public void ExcelHelper_XlsxAndCsvRoundTrip_PreservesVietnameseAndLeadingZeros_AndEscapesFormulas()
    {
        var headers = new[] { "Mã HV", "Họ tên", "Số điện thoại", "Ghi chú" };
        var rows = new List<IReadOnlyList<string?>>
        {
            new[] { "HV001", "Nguyễn Thị Hồng Nhung", "0912345678", "Bình thường" },
            new[] { "HV002", "Trần Văn Ân", "0987654321", "=CMD|'/C calc'!A0" }
        };

        var xlsxBytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("DuLieu", headers, rows));

        StudentExcelPackageHelper.IsZipSignature(xlsxBytes).Should().BeTrue();

        using var xlsxStream = new MemoryStream(xlsxBytes);
        var parsedXlsx = StudentExcelPackageHelper.ParseFile(xlsxStream, "test.xlsx");
        parsedXlsx.Headers.Should().BeEquivalentTo(headers);
        parsedXlsx.Rows.Should().HaveCount(2);
        parsedXlsx.Rows[0]["Họ tên"].Should().Be("Nguyễn Thị Hồng Nhung");
        parsedXlsx.Rows[0]["Số điện thoại"].Should().Be("0912345678");
        parsedXlsx.Rows[1]["Ghi chú"].Should().StartWith("'=CMD", because: "Excel formula injection phải bị vô hiệu hóa");

        var csvBytes = StudentExcelPackageHelper.BuildCsv(headers, rows);
        csvBytes[..3].Should().Equal(Encoding.UTF8.GetPreamble());
        using var csvStream = new MemoryStream(csvBytes);
        var parsedCsv = StudentExcelPackageHelper.ParseFile(csvStream, "test.csv");
        parsedCsv.Rows.Should().HaveCount(2);
        parsedCsv.Rows[0]["Số điện thoại"].Should().Be("0912345678");
        parsedCsv.Rows[1]["Họ tên"].Should().Be("Trần Văn Ân");
    }

    [Fact]
    public async Task WorkspaceViews_AreStrictlyIsolatedPerUser_AndMaintainSingleDefault()
    {
        await using var db = CreateInMemoryDbContext();
        var userA = Guid.Parse("AAAAAAAA-0000-0000-0000-000000000001");
        var userB = Guid.Parse("BBBBBBBB-0000-0000-0000-000000000002");

        var permMock = new Mock<IPermissionResolver>();
        var storageMock = new Mock<IDocumentStorageService>();
        var optsMock = new Mock<IStudentDirectoryUploadOptions>();

        var serviceUserA = new StudentDirectoryWriteService(db, BuildUser(userA, "user.a").Object, permMock.Object, storageMock.Object, optsMock.Object);
        var serviceUserB = new StudentDirectoryWriteService(db, BuildUser(userB, "user.b").Object, permMock.Object, storageMock.Object, optsMock.Object);

        var v1 = await serviceUserA.CreateWorkspaceViewAsync(new SaveUserWorkspaceViewRequest
        {
            Name = "Học viên HCM cần xử lý",
            ConfigJson = "{\"status\":\"Active\"}",
            IsDefault = true
        });
        v1.Success.Should().BeTrue();
        v1.Data!.IsDefault.Should().BeTrue();

        // Tạo view thứ 2 với IsDefault = true => view 1 phải tự bỏ IsDefault
        var v2 = await serviceUserA.CreateWorkspaceViewAsync(new SaveUserWorkspaceViewRequest
        {
            Name = "Hồ sơ chưa phân công",
            ConfigJson = "{\"hasSalesOwner\":false}",
            IsDefault = true
        });
        v2.Success.Should().BeTrue();

        var view1Entity = await db.UserWorkspaceViews.FirstAsync(x => x.Id == v1.Data.Id);
        view1Entity.IsDefault.Should().BeFalse();

        // User B không được sửa hoặc xoá view của User A
        var updateForbidden = await serviceUserB.UpdateWorkspaceViewAsync(v1.Data.Id, new SaveUserWorkspaceViewRequest
        {
            Name = "Hack",
            ConfigJson = "{}"
        });
        updateForbidden.Success.Should().BeFalse();
        updateForbidden.ErrorCode.Should().Be("FORBIDDEN");

        var deleteForbidden = await serviceUserB.DeleteWorkspaceViewAsync(v1.Data.Id);
        deleteForbidden.Success.Should().BeFalse();
        deleteForbidden.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task BulkAssignSales_EnforcesScopePerStudent_AndValidatesActiveEmployee_AndWritesAudit()
    {
        await using var db = CreateInMemoryDbContext();
        var userId = Guid.NewGuid();
        var allowedLe = Guid.NewGuid();
        var forbiddenLe = Guid.NewGuid();

        // Seed 2 học viên ở 2 pháp nhân khác nhau
        var sAllowedParty = new Party(PartyType.Person, "HV-ALLOW-1");
        var sAllowedPerson = new Person(sAllowedParty.Id, "An", "Nguyễn Văn", null, "Male");
        var sAllowedProfile = new StudentProfile(sAllowedParty.Id, allowedLe);
        db.Parties.Add(sAllowedParty);
        db.Persons.Add(sAllowedPerson);
        db.StudentProfiles.Add(sAllowedProfile);

        var sForbiddenParty = new Party(PartyType.Person, "HV-FORBID-1");
        var sForbiddenPerson = new Person(sForbiddenParty.Id, "Bình", "Trần Thị", null, "Female");
        var sForbiddenProfile = new StudentProfile(sForbiddenParty.Id, forbiddenLe);
        db.Parties.Add(sForbiddenParty);
        db.Persons.Add(sForbiddenPerson);
        db.StudentProfiles.Add(sForbiddenProfile);

        // Seed Active Employee
        var empParty = new Party(PartyType.Person, "EMP-01");
        var activeSales = new Employee(
            employeeCode: "SAL-001",
            partyId: empParty.Id,
            userId: Guid.NewGuid(),
            legalEntityId: allowedLe,
            businessUnitId: null,
            branchId: null,
            department: "Sales",
            jobTitle: "Tư vấn viên",
            employeeRoleType: "Salesman",
            employmentType: "FullTime",
            directManagerEmployeeId: null,
            joinedDate: null,
            status: "Active",
            isSalesman: true,
            maxActiveLeads: 50,
            isAutoLeadAssigned: true,
            notes: null);
        db.Parties.Add(empParty);
        db.Employees.Add(activeSales);
        await db.SaveChangesAsync();

        var permMock = new Mock<IPermissionResolver>();
        permMock.Setup(p => p.HasAnyScopePermissionAsync(userId, StudentDirectoryWriteService.PermissionManage, It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        permMock.Setup(p => p.HasGlobalPermissionAsync(userId, StudentDirectoryWriteService.PermissionManage, It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
        permMock.Setup(p => p.HasPermissionAsync(userId, StudentDirectoryWriteService.PermissionManage, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .Returns((Guid _, string _, Guid? leId, Guid? _, Guid? _, CancellationToken _) => Task.FromResult(leId == allowedLe));

        var auditMock = new Mock<IAuditLogService>();

        var writeService = new StudentDirectoryWriteService(
            db,
            BuildUser(userId, "manager").Object,
            permMock.Object,
            new Mock<IDocumentStorageService>().Object,
            new Mock<IStudentDirectoryUploadOptions>().Object,
            auditMock.Object);

        var result = await writeService.BulkAssignSalesAsync(new BulkAssignSalesRequest
        {
            SalesOwnerEmployeeId = activeSales.Id,
            Items = new List<BulkSelectionTargetItem>
            {
                new() { PartyId = sAllowedParty.Id },
                new() { PartyId = sForbiddenParty.Id }
            }
        });

        result.Success.Should().BeTrue();
        result.Data!.Total.Should().Be(2);
        result.Data.Succeeded.Should().Be(1);
        result.Data.Failed.Should().Be(1);
        result.Data.Results.Should().ContainSingle(r => r.PartyId == sForbiddenParty.Id && r.ErrorCode == "UNAUTHORIZED_SCOPE");

        var updatedAllowed = await db.StudentProfiles.FirstAsync(p => p.PartyId == sAllowedParty.Id);
        updatedAllowed.SalesOwnerEmployeeId.Should().Be(activeSales.Id);

        var untouchedForbidden = await db.StudentProfiles.FirstAsync(p => p.PartyId == sForbiddenParty.Id);
        untouchedForbidden.SalesOwnerEmployeeId.Should().BeNull();

        auditMock.Verify(a => a.LogAsync(
            It.Is<AuditLogEntry>(e => e.Action == "StudentDirectory.BulkAssignSales"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ImportExportService_FailClosedPermissions_AndPreviewDetectsDuplicatesAndErrors()
    {
        await using var db = CreateInMemoryDbContext();
        var userId = Guid.NewGuid();
        var leId = Guid.NewGuid();

        db.LegalEntities.Add(new LegalEntity("LE-SHD", "SHD Education", "0101010101"));
        var existingParty = new Party(PartyType.Person, "STU-EXIST-01");
        existingParty.AddContactMethod(ContactType.Phone, "0909111222", isPrimary: true);
        db.Parties.Add(existingParty);
        await db.SaveChangesAsync();

        var permMock = new Mock<IPermissionResolver>();
        permMock.Setup(p => p.HasAnyScopePermissionAsync(userId, StudentDirectoryImportExportService.PermissionImport, It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
        permMock.Setup(p => p.HasAnyScopePermissionAsync(userId, StudentDirectoryImportExportService.PermissionExport, It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        var readMock = new Mock<IStudentDirectoryReadService>();
        var writeMock = new Mock<IStudentDirectoryWriteService>();

        var service = new StudentDirectoryImportExportService(
            db, BuildUser(userId).Object, permMock.Object, readMock.Object, writeMock.Object);

        // Chưa có quyền export/import => FORBIDDEN
        var exportDenied = await service.ExportAsync(new StudentExportRequest());
        exportDenied.Success.Should().BeFalse();
        exportDenied.ErrorCode.Should().Be("FORBIDDEN");

        // Cấp quyền import trên phạm vi LE
        var realLeId = (await db.LegalEntities.FirstAsync()).Id;
        permMock.Setup(p => p.HasPermissionAsync(userId, StudentDirectoryImportExportService.PermissionImport, realLeId, null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var preview = await service.PreviewImportAsync(new StudentImportPreviewRequest
        {
            LegalEntityId = realLeId,
            ColumnMappings = new Dictionary<string, string>
            {
                ["Họ và tên"] = "fullName",
                ["Số điện thoại"] = "phoneNumber",
                ["Email"] = "email",
                ["Ngày sinh"] = "dateOfBirth"
            },
            Rows = new List<Dictionary<string, string>>
            {
                // Dòng 1 hợp lệ
                new() { ["Họ và tên"] = "Lê Thị Mai", ["Số điện thoại"] = "0912000111", ["Email"] = "mai@example.com", ["Ngày sinh"] = "10/02/2003" },
                // Dòng 2 trùng SĐT với DB
                new() { ["Họ và tên"] = "Phạm Văn Nam", ["Số điện thoại"] = "0909111222", ["Email"] = "nam@example.com", ["Ngày sinh"] = "12/05/2004" },
                // Dòng 3 lỗi email + ngày sinh tương lai
                new() { ["Họ và tên"] = "Hoàng Lỗi", ["Số điện thoại"] = "0912333444", ["Email"] = "email-sai", ["Ngày sinh"] = "01/01/2099" }
            }
        });

        preview.Success.Should().BeTrue();
        preview.Data!.Total.Should().Be(3);
        preview.Data.ValidCount.Should().Be(1);
        preview.Data.DuplicateCount.Should().Be(1);
        preview.Data.ErrorCount.Should().Be(1);
        preview.Data.Rows[1].IsDuplicate.Should().BeTrue();
        preview.Data.Rows[2].Errors.Should().HaveCount(2);

        // Template tải xuống phải là .xlsx hợp lệ có 2 sheet
        var templateBytes = service.GenerateImportTemplate();
        StudentExcelPackageHelper.IsZipSignature(templateBytes).Should().BeTrue();
        using var templateStream = new MemoryStream(templateBytes);
        var parsedTemplate = StudentExcelPackageHelper.ParseFile(templateStream, "template.xlsx");
        parsedTemplate.Rows.Should().HaveCount(1);
    }
}
