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

public class GeographyWriteServiceTests
{
    private readonly Mock<ICurrentUser> _currentUserMock;
    private readonly Mock<IPermissionResolver> _permissionResolverMock;

    public GeographyWriteServiceTests()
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

    private static void SetRowVersion<T>(T entity, string propertyName, byte[] version)
    {
        typeof(T).GetProperty(propertyName)!.SetValue(entity, version);
    }

    private static string Base64(params byte[] bytes) => Convert.ToBase64String(bytes);

    private async Task<(GeographyUnitType CountryType, GeographyUnitType ProvinceType)> SeedUnitTypesAsync(
        ShdOneErpDbContext context)
    {
        var countryType = new GeographyUnitType("COUNTRY", "Quốc gia");
        var provinceType = new GeographyUnitType("PROVINCE", "Tỉnh/Thành", countryType.Id, null, 1);
        context.GeographyUnitTypes.AddRange(countryType, provinceType);
        await context.SaveChangesAsync();
        return (countryType, provinceType);
    }

    // =========================================================================
    // Fail-closed 403 (AC05)
    // =========================================================================

    [Fact]
    public async Task CreateSource_WithoutPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographySourceRequest { Code = "ISO", Name = "ISO 3166-1" };

        var result = await service.CreateSourceAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task CreateUnit_WithoutPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "VN",
            Name = "Việt Nam",
            UnitTypeId = Guid.NewGuid()
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task UpdateUnit_WithoutPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Tên mới",
            RowVersion = Base64(1, 2, 3, 4, 5, 6, 7, 8)
        };

        var result = await service.UpdateUnitAsync(Guid.NewGuid(), request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task MergeUnit_WithoutPermission_ReturnsForbidden()
    {
        using var context = CreateInMemoryDbContext();
        DenyAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new MergeGeographyUnitRequest
        {
            MergedIntoUnitId = Guid.NewGuid(),
            RowVersion = Base64(1, 2, 3, 4, 5, 6, 7, 8)
        };

        var result = await service.MergeUnitAsync(Guid.NewGuid(), request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    // =========================================================================
    // Mã trùng (AC02 / duplicate code)
    // =========================================================================

    [Fact]
    public async Task CreateSource_DuplicateCode_ReturnsDuplicateCode()
    {
        using var context = CreateInMemoryDbContext();
        context.GeographySources.Add(new GeographySource("ISO", "ISO 3166-1"));
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographySourceRequest { Code = "iso", Name = "ISO trùng mã" };

        var result = await service.CreateSourceAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task CreateUnit_DuplicateCodeInSameCountry_ReturnsDuplicateCode()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var existing = new GeographyUnit(provinceType.Id, "HN", country.Id);
        context.GeographyUnits.Add(existing);
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "hn",
            Name = "Hà Nội trùng mã",
            UnitTypeId = provinceType.Id,
            CountryId = country.Id
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task CreateUnit_SameCodeInDifferentCountry_IsAllowed()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var countryA = new GeographyUnit(countryType.Id, "VN");
        var countryB = new GeographyUnit(countryType.Id, "JP");
        context.GeographyUnits.AddRange(countryA, countryB);
        await context.SaveChangesAsync();

        var existing = new GeographyUnit(provinceType.Id, "01", countryA.Id);
        context.GeographyUnits.Add(existing);
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "01",
            Name = "Mã 01 ở quốc gia khác",
            UnitTypeId = provinceType.Id,
            CountryId = countryB.Id
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeTrue();
    }

    // =========================================================================
    // Vòng lặp phân cấp (AC03)
    // =========================================================================

    [Fact]
    public async Task UpdateUnit_SelfParent_ReturnsCannotParentSelf()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var unit = new GeographyUnit(provinceType.Id, "HN", country.Id);
        SetRowVersion(unit, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        context.GeographyUnits.Add(unit);
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Hà Nội",
            ParentUnitId = unit.Id,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.UpdateUnitAsync(unit.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CANNOT_PARENT_SELF");
    }

    [Fact]
    public async Task UpdateUnit_CyclicHierarchy_ReturnsCyclicHierarchy()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        // A -> B -> C
        var unitA = new GeographyUnit(provinceType.Id, "A", country.Id);
        context.GeographyUnits.Add(unitA);
        await context.SaveChangesAsync();

        var unitB = new GeographyUnit(provinceType.Id, "B", country.Id, unitA.Id);
        context.GeographyUnits.Add(unitB);
        await context.SaveChangesAsync();

        var unitC = new GeographyUnit(provinceType.Id, "C", country.Id, unitB.Id);
        context.GeographyUnits.Add(unitC);
        await context.SaveChangesAsync();

        SetRowVersion(unitA, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "A cập nhật",
            ParentUnitId = unitC.Id,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.UpdateUnitAsync(unitA.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CYCLIC_HIERARCHY");
    }

    [Fact]
    public async Task MergeUnit_TargetIsDescendant_ReturnsCyclicHierarchy()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var parent = new GeographyUnit(provinceType.Id, "P", country.Id);
        context.GeographyUnits.Add(parent);
        await context.SaveChangesAsync();

        var child = new GeographyUnit(provinceType.Id, "C", country.Id, parent.Id);
        context.GeographyUnits.Add(child);
        await context.SaveChangesAsync();

        SetRowVersion(parent, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new MergeGeographyUnitRequest
        {
            MergedIntoUnitId = child.Id,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.MergeUnitAsync(parent.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CYCLIC_HIERARCHY");
    }

    [Fact]
    public async Task UpdateUnitType_CyclicHierarchy_ReturnsCyclicHierarchy()
    {
        using var context = CreateInMemoryDbContext();

        var typeA = new GeographyUnitType("A", "Loại A");
        context.GeographyUnitTypes.Add(typeA);
        await context.SaveChangesAsync();

        var typeB = new GeographyUnitType("B", "Loại B", typeA.Id);
        context.GeographyUnitTypes.Add(typeB);
        await context.SaveChangesAsync();

        SetRowVersion(typeA, nameof(GeographyUnitType.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitTypeRequest
        {
            Name = "Loại A cập nhật",
            ParentTypeId = typeB.Id,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.UpdateUnitTypeAsync(typeA.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CYCLIC_HIERARCHY");
    }

    // =========================================================================
    // Phiên bản hiệu lực (AC02)
    // =========================================================================

    [Fact]
    public async Task UpdateUnit_Rename_ClosesCurrentVersionAndCreatesNewOne()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var unit = new GeographyUnit(provinceType.Id, "HN", country.Id);
        context.GeographyUnits.Add(unit);
        var version1 = new GeographyUnitVersion(unit.Id, 1, "Hà Nội", DateTime.UtcNow.AddDays(-30));
        context.GeographyUnitVersions.Add(version1);
        await context.SaveChangesAsync();

        SetRowVersion(unit, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Hà Nội mới",
            EffectiveFromUtc = DateTime.UtcNow,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.UpdateUnitAsync(unit.Id, request);

        result.Success.Should().BeTrue();

        var versions = await context.GeographyUnitVersions
            .Where(v => v.UnitId == unit.Id)
            .OrderBy(v => v.VersionNo)
            .ToListAsync();

        versions.Should().HaveCount(2);

        // Version cũ KHÔNG bị sửa: chỉ được đóng hiệu lực.
        versions[0].Name.Should().Be("Hà Nội");
        versions[0].EffectiveToUtc.Should().NotBeNull();

        // Version mới có VersionNo + 1.
        versions[1].VersionNo.Should().Be(2);
        versions[1].Name.Should().Be("Hà Nội mới");
        versions[1].EffectiveToUtc.Should().BeNull();
        versions[1].ChangeType.Should().Be("RENAME");
    }

    [Fact]
    public async Task UpdateUnit_SameName_DoesNotCreateNewVersion()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var unit = new GeographyUnit(provinceType.Id, "HN", country.Id);
        context.GeographyUnits.Add(unit);
        context.GeographyUnitVersions.Add(new GeographyUnitVersion(unit.Id, 1, "Hà Nội", DateTime.UtcNow.AddDays(-30)));
        await context.SaveChangesAsync();

        SetRowVersion(unit, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Hà Nội",
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.UpdateUnitAsync(unit.Id, request);

        result.Success.Should().BeTrue();

        var versionCount = await context.GeographyUnitVersions.CountAsync(v => v.UnitId == unit.Id);
        versionCount.Should().Be(1);
    }

    [Fact]
    public async Task MergeUnit_ClosesCurrentVersion_AndKeepsHistoricalAddress()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var source = new GeographyUnit(provinceType.Id, "OLD", country.Id);
        var target = new GeographyUnit(provinceType.Id, "NEW", country.Id);
        context.GeographyUnits.AddRange(source, target);
        await context.SaveChangesAsync();

        context.GeographyUnitVersions.Add(new GeographyUnitVersion(source.Id, 1, "Tên cũ", DateTime.UtcNow.AddDays(-30)));
        context.GeographyUnitVersions.Add(new GeographyUnitVersion(target.Id, 1, "Tên đích", DateTime.UtcNow.AddDays(-30)));
        await context.SaveChangesAsync();

        SetRowVersion(source, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new MergeGeographyUnitRequest
        {
            MergedIntoUnitId = target.Id,
            EffectiveFromUtc = DateTime.UtcNow,
            RowVersion = Base64(1, 1, 1, 1)
        };

        var result = await service.MergeUnitAsync(source.Id, request);

        result.Success.Should().BeTrue();

        // Bản ghi gốc không bị xóa -> lịch sử địa chỉ được giữ.
        var stillExists = await context.GeographyUnits.AnyAsync(u => u.Id == source.Id);
        stillExists.Should().BeTrue();

        var merged = await context.GeographyUnits.FindAsync(source.Id);
        merged!.MergedIntoUnitId.Should().Be(target.Id);
        merged.IsActive.Should().BeFalse();

        var versions = await context.GeographyUnitVersions
            .Where(v => v.UnitId == source.Id)
            .OrderBy(v => v.VersionNo)
            .ToListAsync();

        versions.Should().HaveCount(2);
        versions[0].Name.Should().Be("Tên cũ");
        versions[0].EffectiveToUtc.Should().NotBeNull();
        versions[1].VersionNo.Should().Be(2);
        versions[1].ChangeType.Should().Be("MERGE");
    }

    // =========================================================================
    // Concurrency 409
    // =========================================================================

    [Fact]
    public async Task UpdateUnit_MismatchedRowVersion_ReturnsConcurrencyConflict()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var unit = new GeographyUnit(provinceType.Id, "HN", country.Id);
        context.GeographyUnits.Add(unit);
        context.GeographyUnitVersions.Add(new GeographyUnitVersion(unit.Id, 1, "Hà Nội", DateTime.UtcNow.AddDays(-30)));
        await context.SaveChangesAsync();

        SetRowVersion(unit, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Hà Nội mới",
            RowVersion = Base64(9, 9, 9, 9) // Phiên bản không khớp
        };

        var result = await service.UpdateUnitAsync(unit.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task DeactivateUnit_MismatchedRowVersion_ReturnsConcurrencyConflict()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, _) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        SetRowVersion(country, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new ChangeGeographyUnitStatusRequest { RowVersion = Base64(9, 9, 9, 9) };

        var result = await service.DeactivateUnitAsync(country.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task UpdateUnit_RenameOnly_StaleRowVersion_ReturnsConcurrencyConflict()
    {
        // Hồi quy: khi chỉ tạo thêm dòng version (đổi tên) mà bảng gốc không đổi,
        // EF Core không phát sinh UPDATE nên concurrency token của EF không được kiểm tra.
        // Write service phải so sánh RowVersion tường minh để vẫn fail-closed 409.
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var unit = new GeographyUnit(provinceType.Id, "HN", country.Id);
        context.GeographyUnits.Add(unit);
        context.GeographyUnitVersions.Add(new GeographyUnitVersion(unit.Id, 1, "Hà Nội", DateTime.UtcNow.AddDays(-30)));
        await context.SaveChangesAsync();

        SetRowVersion(unit, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographyUnitRequest
        {
            Name = "Hà Nội đã đổi tên",
            RowVersion = Base64(9, 9, 9, 9) // Phiên bản cũ
        };

        var result = await service.UpdateUnitAsync(unit.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");

        // Không được tạo version mới khi phiên bản không khớp.
        (await context.GeographyUnitVersions.CountAsync(v => v.UnitId == unit.Id)).Should().Be(1);
    }

    [Fact]
    public async Task MergeUnit_StaleRowVersion_ReturnsConcurrencyConflict()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);

        var country = new GeographyUnit(countryType.Id, "VN");
        context.GeographyUnits.Add(country);
        await context.SaveChangesAsync();

        var source = new GeographyUnit(provinceType.Id, "OLD", country.Id);
        var target = new GeographyUnit(provinceType.Id, "NEW", country.Id);
        context.GeographyUnits.AddRange(source, target);
        await context.SaveChangesAsync();

        context.GeographyUnitVersions.Add(new GeographyUnitVersion(source.Id, 1, "Tên cũ", DateTime.UtcNow.AddDays(-30)));
        await context.SaveChangesAsync();

        SetRowVersion(source, nameof(GeographyUnit.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new MergeGeographyUnitRequest
        {
            MergedIntoUnitId = target.Id,
            RowVersion = Base64(9, 9, 9, 9)
        };

        var result = await service.MergeUnitAsync(source.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task UpdateSource_StaleRowVersion_ReturnsConcurrencyConflict()
    {
        using var context = CreateInMemoryDbContext();
        var source = new GeographySource("ISO", "ISO 3166-1");
        context.GeographySources.Add(source);
        await context.SaveChangesAsync();

        SetRowVersion(source, nameof(GeographySource.RowVersion), new byte[] { 1, 1, 1, 1 });
        await context.SaveChangesAsync();
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new UpdateGeographySourceRequest
        {
            Name = "Tên mới",
            RowVersion = Base64(9, 9, 9, 9)
        };

        var result = await service.UpdateSourceAsync(source.Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    // =========================================================================
    // Tạo mới thành công
    // =========================================================================

    [Fact]
    public async Task CreateUnit_ValidRequest_CreatesUnitAndInitialVersion()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, provinceType) = await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "VN",
            Name = "Việt Nam",
            UnitTypeId = countryType.Id
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeTrue();
        result.Data.Should().NotBeEmpty();

        var unit = await context.GeographyUnits.FindAsync(result.Data);
        unit.Should().NotBeNull();
        unit!.Code.Should().Be("VN");
        unit.CountryId.Should().BeNull();

        var versions = await context.GeographyUnitVersions.Where(v => v.UnitId == unit.Id).ToListAsync();
        versions.Should().HaveCount(1);
        versions[0].VersionNo.Should().Be(1);
        versions[0].Name.Should().Be("Việt Nam");
    }

    [Fact]
    public async Task CreateUnit_ChildUnitWithoutCountryOrParent_ReturnsCountryRequired()
    {
        using var context = CreateInMemoryDbContext();
        var (_, provinceType) = await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "HN",
            Name = "Hà Nội",
            UnitTypeId = provinceType.Id
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("COUNTRY_REQUIRED");
    }

    [Fact]
    public async Task CreateUnit_InvalidCode_ReturnsValidationError()
    {
        using var context = CreateInMemoryDbContext();
        var (countryType, _) = await SeedUnitTypesAsync(context);
        AllowAllPermissions();

        var service = new GeographyWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);
        var request = new CreateGeographyUnitRequest
        {
            Code = "Hà Nội",
            Name = "Hà Nội",
            UnitTypeId = countryType.Id
        };

        var result = await service.CreateUnitAsync(request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
