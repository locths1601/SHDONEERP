using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class GeographyImportTests
{
    private readonly Mock<ICurrentUser> _currentUserMock;
    private readonly Mock<IPermissionResolver> _permissionResolverMock;

    public GeographyImportTests()
    {
        _currentUserMock = new Mock<ICurrentUser>();
        _permissionResolverMock = new Mock<IPermissionResolver>();
    }

    private ShdOneErpDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        return new ShdOneErpDbContext(options);
    }

    private void DenyAllPermissions()
    {
        _currentUserMock.Setup(u => u.IsAdmin).Returns(false);
        _currentUserMock.Setup(u => u.UserId).Returns(Guid.NewGuid());
        _permissionResolverMock
            .Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), null, null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
    }

    private void AllowAllPermissions()
    {
        _currentUserMock.Setup(u => u.IsAdmin).Returns(true);
    }

    private async Task<(GeographyUnitType CountryType, GeographyUnitType ProvinceType)> SeedUnitTypesAsync(
        ShdOneErpDbContext context)
    {
        var countryType = new GeographyUnitType("COUNTRY", "Quốc gia");
        var provinceType = new GeographyUnitType("PROVINCE", "Tỉnh/Thành", countryType.Id, null, 1);
        context.GeographyUnitTypes.AddRange(countryType, provinceType);
        await context.SaveChangesAsync();
        return (countryType, provinceType);
    }

    private async Task<GeographyUnit> SeedCountryAsync(ShdOneErpDbContext context, GeographyUnitType countryType, string code, string name)
    {
        var country = new GeographyUnit(countryType.Id, code);
        context.GeographyUnits.Add(country);
        context.GeographyUnitVersions.Add(new GeographyUnitVersion(country.Id, 1, name, DateTime.UtcNow.AddDays(-10)));
        await context.SaveChangesAsync();
        return country;
    }

    // =========================================================================
    // Parser CSV
    // =========================================================================

    [Fact]
    public void CsvParser_ValidContent_ParsesRows()
    {
        const string csv = "Code,Name,ParentCode,UnitTypeCode,CountryCode\r\nVN,Việt Nam,,COUNTRY,\r\nHN,Hà Nội,VN,PROVINCE,VN\r\n";

        var rows = GeographyCsvParser.Parse(csv);

        rows.Should().HaveCount(2);
        rows[0].Code.Should().Be("VN");
        rows[0].Name.Should().Be("Việt Nam");
        rows[0].UnitTypeCode.Should().Be("COUNTRY");
        rows[1].Code.Should().Be("HN");
        rows[1].ParentCode.Should().Be("VN");
        rows[1].CountryCode.Should().Be("VN");
        rows[1].RowNumber.Should().Be(3);
    }

    [Fact]
    public void CsvParser_MissingHeader_ThrowsFormatException()
    {
        const string csv = "VN,Việt Nam\r\nHN,Hà Nội\r\n";

        var act = () => GeographyCsvParser.Parse(csv);

        act.Should().Throw<FormatException>()
            .WithMessage("*Code và Name*");
    }

    [Fact]
    public void CsvParser_EmptyContent_ReturnsEmptyList()
    {
        GeographyCsvParser.Parse(string.Empty).Should().BeEmpty();
    }

    [Fact]
    public void CsvParser_QuotedValues_AreUnescaped()
    {
        const string csv = "Code,Name\r\nVN,\"Việt Nam, Cộng hòa\"\r\n";

        var rows = GeographyCsvParser.Parse(csv);

        rows.Should().HaveCount(1);
        rows[0].Name.Should().Be("Việt Nam, Cộng hòa");
    }

    [Fact]
    public void ComputeSha256_IsDeterministicAndLowercase()
    {
        var hash1 = GeographyImportService.ComputeSha256("abc");
        var hash2 = GeographyImportService.ComputeSha256("abc");

        hash1.Should().Be(hash2);
        hash1.Should().Be(hash1.ToLowerInvariant());
        hash1.Should().HaveLength(64);
    }

    // =========================================================================
    // Fail-closed 403 (AC05)
    // =========================================================================

    [Fact]
    public async Task PreviewAsync_WithoutImportPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name\r\nVN,Việt Nam\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task CommitAsync_WithoutImportPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        var result = await service.CommitAsync(Guid.NewGuid());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    // =========================================================================
    // Preview: lỗi theo dòng (AC04)
    // =========================================================================

    [Fact]
    public async Task PreviewAsync_DuplicateCodeInFile_ReportsErrorPerRow()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,COUNTRY\r\nVN,Việt Nam trùng,COUNTRY\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeTrue();
        result.Data.Should().NotBeNull();
        result.Data!.HasErrors.Should().BeTrue();
        result.Data.ErrorCount.Should().Be(1);

        var errorRow = result.Data.Rows.Single(r => r.Action == "ERROR");
        errorRow.RowNumber.Should().Be(3);
        errorRow.ErrorMessage.Should().Contain("trùng");
    }

    [Fact]
    public async Task PreviewAsync_MissingParent_ReportsErrorPerRow()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,ParentCode,UnitTypeCode\r\nHN,Hà Nội,KHONG_TON_TAI,PROVINCE\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeTrue();
        result.Data!.ErrorCount.Should().Be(1);
        result.Data.Rows[0].ErrorMessage.Should().Contain("KHONG_TON_TAI");
    }

    [Fact]
    public async Task PreviewAsync_UnknownUnitType_ReportsErrorPerRow()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,LOAI_KHONG_CO\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeTrue();
        result.Data!.ErrorCount.Should().Be(1);
        result.Data.Rows[0].ErrorMessage.Should().Contain("LOAI_KHONG_CO");
    }

    [Fact]
    public async Task PreviewAsync_InvalidCsv_ReturnsInvalidCsv()
    {
        using var context = CreateInMemoryDbContext();
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "VN,Việt Nam\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("INVALID_CSV");
    }

    [Fact]
    public async Task PreviewAsync_EmptyFile_ReturnsEmptyFile()
    {
        using var context = CreateInMemoryDbContext();
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("EMPTY_FILE");
    }

    [Fact]
    public async Task PreviewAsync_DoesNotWriteBusinessData()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,COUNTRY\r\n"
        };

        var result = await service.PreviewAsync(request);

        result.Success.Should().BeTrue();

        // Preview chỉ ghi staging (batch + rows), KHÔNG tạo đơn vị địa lý.
        (await context.GeographyUnits.CountAsync()).Should().Be(0);
        (await context.GeographyUnitVersions.CountAsync()).Should().Be(0);
        (await context.GeographyImportBatches.CountAsync()).Should().Be(1);
        (await context.GeographyImportRows.CountAsync()).Should().Be(1);
    }

    // =========================================================================
    // Commit (AC04)
    // =========================================================================

    [Fact]
    public async Task CommitAsync_BatchWithErrorRows_WritesNothing()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,COUNTRY\r\nVN,Trùng mã,COUNTRY\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);
        preview.Success.Should().BeTrue();

        var commit = await service.CommitAsync(preview.Data!.BatchId);

        commit.Success.Should().BeFalse();
        commit.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");

        // Không ghi dữ liệu nghiệp vụ.
        (await context.GeographyUnits.CountAsync()).Should().Be(0);
        (await context.GeographyUnitVersions.CountAsync()).Should().Be(0);

        var batch = await context.GeographyImportBatches.FindAsync(preview.Data.BatchId);
        batch!.Status.Should().Be("PREVIEW");
        batch.CommittedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task CommitAsync_ValidBatch_CreatesUnitsAndVersions()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,ParentCode,UnitTypeCode\r\nVN,Việt Nam,,COUNTRY\r\nHN,Hà Nội,VN,PROVINCE\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);
        preview.Success.Should().BeTrue();
        preview.Data!.ErrorCount.Should().Be(0);
        preview.Data.CreateCount.Should().Be(2);

        var commit = await service.CommitAsync(preview.Data.BatchId);

        commit.Success.Should().BeTrue();
        commit.Data!.CreatedCount.Should().Be(2);
        commit.Data.AlreadyCommitted.Should().BeFalse();

        (await context.GeographyUnits.CountAsync()).Should().Be(2);
        (await context.GeographyUnitVersions.CountAsync()).Should().Be(2);

        var country = await context.GeographyUnits.FirstAsync(u => u.Code == "VN");
        country.CountryId.Should().BeNull();

        var province = await context.GeographyUnits.FirstAsync(u => u.Code == "HN");
        province.CountryId.Should().Be(country.Id);

        var batch = await context.GeographyImportBatches.FindAsync(preview.Data.BatchId);
        batch!.Status.Should().Be("COMMITTED");
        batch.CommittedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task CommitAsync_RetrySameBatch_IsDuplicateSafe()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,COUNTRY\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);
        var batchId = preview.Data!.BatchId;

        var first = await service.CommitAsync(batchId);
        first.Success.Should().BeTrue();

        var second = await service.CommitAsync(batchId);

        second.Success.Should().BeTrue();
        second.Data!.AlreadyCommitted.Should().BeTrue();

        // Không tạo bản ghi trùng.
        (await context.GeographyUnits.CountAsync()).Should().Be(1);
        (await context.GeographyUnitVersions.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task CommitAsync_ExistingUnitWithNewName_ClosesVersionAndCreatesNewOne()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, _) = await SeedUnitTypesAsync(context);
        await SeedCountryAsync(context, countryType, "VN", "Việt Nam cũ");
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam mới,COUNTRY\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);
        preview.Data!.UpdateCount.Should().Be(1);

        var commit = await service.CommitAsync(preview.Data.BatchId);
        commit.Success.Should().BeTrue();
        commit.Data!.UpdateCount.Should().Be(1);

        var versions = await context.GeographyUnitVersions
            .OrderBy(v => v.VersionNo)
            .ToListAsync();

        versions.Should().HaveCount(2);
        versions[0].Name.Should().Be("Việt Nam cũ");
        versions[0].EffectiveToUtc.Should().NotBeNull();
        versions[1].Name.Should().Be("Việt Nam mới");
        versions[1].EffectiveToUtc.Should().BeNull();

        // Không tạo đơn vị mới.
        (await context.GeographyUnits.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task CommitAsync_SameName_IsUnchanged()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, _) = await SeedUnitTypesAsync(context);
        await SeedCountryAsync(context, countryType, "VN", "Việt Nam");
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,UnitTypeCode\r\nVN,Việt Nam,COUNTRY\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);
        preview.Data!.UnchangedCount.Should().Be(1);

        var commit = await service.CommitAsync(preview.Data.BatchId);
        commit.Success.Should().BeTrue();
        commit.Data!.UnchangedCount.Should().Be(1);

        (await context.GeographyUnitVersions.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task CommitAsync_NotFoundBatch_ReturnsNotFound()
    {
        using var context = CreateInMemoryDbContext();
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        var result = await service.CommitAsync(Guid.NewGuid());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task PreviewAsync_ParentInSameFile_IsAccepted()
    {
        using var context = CreateInMemoryDbContext();
        await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyImportService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var previewRequest = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name,ParentCode,UnitTypeCode\r\nVN,Việt Nam,,COUNTRY\r\nHN,Hà Nội,VN,PROVINCE\r\n"
        };

        var preview = await service.PreviewAsync(previewRequest);

        preview.Success.Should().BeTrue();
        preview.Data!.ErrorCount.Should().Be(0);
        preview.Data.CreateCount.Should().Be(2);

        var commit = await service.CommitAsync(preview.Data.BatchId);
        commit.Success.Should().BeTrue();

        var country = await context.GeographyUnits.FirstAsync(u => u.Code == "VN");
        var province = await context.GeographyUnits.FirstAsync(u => u.Code == "HN");
        province.CountryId.Should().Be(country.Id);
    }
}
