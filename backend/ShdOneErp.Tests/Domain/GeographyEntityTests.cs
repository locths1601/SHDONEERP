using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;
using Xunit;

namespace ShdOneErp.Tests.Domain;

public class GeographyEntityTests
{
    private readonly Guid _unitTypeId = Guid.NewGuid();

    // =========================================================================
    // GeographySource
    // =========================================================================

    [Fact]
    public void GeographySource_ValidParameters_NormalizesCodeAndDefaults()
    {
        var source = new GeographySource(" iso ", "ISO 3166-1", "Danh mục mã quốc gia", "https://example.org");

        source.Id.Should().NotBeEmpty();
        source.Code.Should().Be("ISO");
        source.Name.Should().Be("ISO 3166-1");
        source.Description.Should().Be("Danh mục mã quốc gia");
        source.SourceUrl.Should().Be("https://example.org");
        source.IsActive.Should().BeTrue();
        source.UpdatedAtUtc.Should().BeNull();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void GeographySource_EmptyCode_Throws(string? code)
    {
        var act = () => new GeographySource(code!, "Tên nguồn");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Mã nguồn dữ liệu địa lý không được để trống*");
    }

    [Fact]
    public void GeographySource_DeactivateThenActivate_TogglesIsActive()
    {
        var source = new GeographySource("SRC", "Nguồn");

        source.Deactivate();
        source.IsActive.Should().BeFalse();
        source.UpdatedAtUtc.Should().NotBeNull();

        source.Activate();
        source.IsActive.Should().BeTrue();
    }

    // =========================================================================
    // GeographyUnitType
    // =========================================================================

    [Fact]
    public void GeographyUnitType_NullParentType_MeansCountryLevel()
    {
        var unitType = new GeographyUnitType("COUNTRY", "Quốc gia");

        unitType.Code.Should().Be("COUNTRY");
        unitType.ParentTypeId.Should().BeNull();
        unitType.IsActive.Should().BeTrue();
        unitType.SortOrder.Should().Be(0);
    }

    [Fact]
    public void GeographyUnitType_WithParentType_IsNotCountryLevel()
    {
        var parentId = Guid.NewGuid();
        var unitType = new GeographyUnitType("PROVINCE", "Tỉnh/Thành", parentId, null, 2);

        unitType.ParentTypeId.Should().Be(parentId);
        unitType.SortOrder.Should().Be(2);
    }

    [Fact]
    public void GeographyUnitType_ParentTypeIdEqualsSelf_Throws()
    {
        var unitType = new GeographyUnitType("PROVINCE", "Tỉnh/Thành");
        var act = () => unitType.UpdateDetails("Tỉnh/Thành", unitType.Id, null, 1);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*không thể làm cha chính nó*");
    }

    // =========================================================================
    // GeographyUnit
    // =========================================================================

    [Fact]
    public void GeographyUnit_CountryLevel_HasNullCountryAndParent()
    {
        var unit = new GeographyUnit(_unitTypeId, " vn ");

        unit.Code.Should().Be("VN");
        unit.CountryId.Should().BeNull();
        unit.ParentUnitId.Should().BeNull();
        unit.IsActive.Should().BeTrue();
        unit.MergedIntoUnitId.Should().BeNull();
    }

    [Fact]
    public void GeographyUnit_ChildUnit_KeepsCountryAndParent()
    {
        var countryId = Guid.NewGuid();
        var parentId = Guid.NewGuid();

        var unit = new GeographyUnit(_unitTypeId, "HN", countryId, parentId);

        unit.CountryId.Should().Be(countryId);
        unit.ParentUnitId.Should().Be(parentId);
    }

    [Fact]
    public void GeographyUnit_EmptyCode_Throws()
    {
        var act = () => new GeographyUnit(_unitTypeId, "  ");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Mã đơn vị địa lý không được để trống*");
    }

    [Fact]
    public void GeographyUnit_EmptyUnitTypeId_Throws()
    {
        var act = () => new GeographyUnit(Guid.Empty, "VN");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Định danh loại đơn vị địa lý không hợp lệ*");
    }

    [Fact]
    public void GeographyUnit_ChangeParent_ToItself_Throws()
    {
        var unit = new GeographyUnit(_unitTypeId, "VN");
        var act = () => unit.ChangeParent(unit.Id);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*không thể làm cha chính nó*");
    }

    [Fact]
    public void GeographyUnit_MergeInto_SetsMergedTargetAndDeactivates()
    {
        var unit = new GeographyUnit(_unitTypeId, "OLD");
        var targetId = Guid.NewGuid();

        unit.MergeInto(targetId);

        unit.MergedIntoUnitId.Should().Be(targetId);
        unit.IsActive.Should().BeFalse();
        unit.UpdatedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public void GeographyUnit_MergeIntoItself_Throws()
    {
        var unit = new GeographyUnit(_unitTypeId, "OLD");
        var act = () => unit.MergeInto(unit.Id);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*không thể sáp nhập vào chính nó*");
    }

    [Fact]
    public void GeographyUnit_CodeIsImmutable_AfterCreation()
    {
        var unit = new GeographyUnit(_unitTypeId, "VN");

        // Mã là bất biến: không có public setter, Write service cũng không bao giờ gán lại Code khi update.
        var codeProperty = typeof(GeographyUnit).GetProperty(nameof(GeographyUnit.Code))!;
        codeProperty.GetSetMethod(nonPublic: false).Should().BeNull();
        unit.Code.Should().Be("VN");
    }

    // =========================================================================
    // GeographyUnitVersion (AC02)
    // =========================================================================

    [Fact]
    public void GeographyUnitVersion_NewVersion_HasOpenEffectiveRange()
    {
        var unitId = Guid.NewGuid();
        var from = DateTime.UtcNow.AddDays(-1);

        var version = new GeographyUnitVersion(unitId, 1, "Tên cũ", from, null, "v1", "CREATE");

        version.VersionNo.Should().Be(1);
        version.Name.Should().Be("Tên cũ");
        version.EffectiveFromUtc.Should().Be(from);
        version.EffectiveToUtc.Should().BeNull();
        version.ChangeType.Should().Be("CREATE");
        version.SourceVersion.Should().Be("v1");
    }

    [Fact]
    public void GeographyUnitVersion_Close_SetsEffectiveToUtc()
    {
        var version = new GeographyUnitVersion(Guid.NewGuid(), 1, "Tên cũ", DateTime.UtcNow.AddDays(-10));

        version.Close(DateTime.UtcNow);

        version.EffectiveToUtc.Should().NotBeNull();
        version.UpdatedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public void GeographyUnitVersion_CloseTwice_Throws()
    {
        var version = new GeographyUnitVersion(Guid.NewGuid(), 1, "Tên cũ", DateTime.UtcNow.AddDays(-10));
        version.Close(DateTime.UtcNow);

        var act = () => version.Close(DateTime.UtcNow.AddDays(1));
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*đã được đóng hiệu lực trước đó*");
    }

    [Fact]
    public void GeographyUnitVersion_CloseBeforeEffectiveFrom_Throws()
    {
        var from = DateTime.UtcNow;
        var version = new GeographyUnitVersion(Guid.NewGuid(), 1, "Tên", from);

        var act = () => version.Close(from.AddTicks(-1));
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu*");
    }

    [Fact]
    public void GeographyUnitVersion_InvalidVersionNo_Throws()
    {
        var act = () => new GeographyUnitVersion(Guid.NewGuid(), 0, "Tên");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Số phiên bản phải bắt đầu từ 1*");
    }

    [Fact]
    public void GeographyUnitVersion_EmptyName_Throws()
    {
        var act = () => new GeographyUnitVersion(Guid.NewGuid(), 1, "  ");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Tên đơn vị địa lý không được để trống*");
    }

    // =========================================================================
    // GeographyImportBatch / GeographyImportRow
    // =========================================================================

    [Fact]
    public void GeographyImportBatch_NewBatch_IsInPreviewStatus()
    {
        var batch = new GeographyImportBatch("geo.csv", "hash123", null, Guid.NewGuid());

        batch.Status.Should().Be("PREVIEW");
        batch.IsCommitted.Should().BeFalse();
        batch.CommittedAtUtc.Should().BeNull();
        batch.TotalRows.Should().Be(0);
    }

    [Fact]
    public void GeographyImportBatch_EmptyFileName_Throws()
    {
        var act = () => new GeographyImportBatch("  ", "hash123");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Tên tệp import không được để trống*");
    }

    [Fact]
    public void GeographyImportBatch_MarkCommitted_SetsStatusAndTimestamp()
    {
        var batch = new GeographyImportBatch("geo.csv", "hash123");
        batch.SetCounts(10, 3, 2, 4, 1);
        batch.MarkCommitted();

        batch.Status.Should().Be("COMMITTED");
        batch.IsCommitted.Should().BeTrue();
        batch.CommittedAtUtc.Should().NotBeNull();
        batch.TotalRows.Should().Be(10);
        batch.CreateCount.Should().Be(3);
        batch.UpdateCount.Should().Be(2);
        batch.UnchangedCount.Should().Be(4);
        batch.ErrorCount.Should().Be(1);
    }

    [Fact]
    public void GeographyImportRow_EmptyBatchId_Throws()
    {
        var act = () => new GeographyImportRow(Guid.Empty, 1, "CREATE", "VN", "Việt Nam");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Định danh batch import không hợp lệ*");
    }

    [Fact]
    public void GeographyImportRow_InvalidRowNumber_Throws()
    {
        var act = () => new GeographyImportRow(Guid.NewGuid(), 0, "CREATE", "VN", "Việt Nam");
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Số dòng import phải bắt đầu từ 1*");
    }

    [Fact]
    public void GeographyImportRow_SetAction_StoresErrorMessage()
    {
        var row = new GeographyImportRow(Guid.NewGuid(), 3, "CREATE", "VN", "Việt Nam");

        row.SetAction("ERROR", "Mã bị trùng.");

        row.Action.Should().Be("ERROR");
        row.ErrorMessage.Should().Be("Mã bị trùng.");
        row.UpdatedAtUtc.Should().NotBeNull();
    }
}
