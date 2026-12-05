using FluentAssertions;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Validators;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class GeographyValidationTests
{
    // =========================================================================
    // Mã địa lý
    // =========================================================================

    [Theory]
    [InlineData("VN")]
    [InlineData("HNOI_01")]
    [InlineData("a.b-c")]
    [InlineData("0012")]
    public void GeographyCodeRules_ValidCodes_AreAccepted(string code)
    {
        GeographyCodeRules.IsValidCode(code).Should().BeTrue();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    [InlineData("VN VN")]
    [InlineData("HNOI/01")]
    [InlineData("HNOI#01")]
    [InlineData("Hà Nội")]
    public void GeographyCodeRules_InvalidCodes_AreRejected(string? code)
    {
        GeographyCodeRules.IsValidCode(code).Should().BeFalse();
    }

    // =========================================================================
    // Nguồn dữ liệu
    // =========================================================================

    [Fact]
    public async Task CreateSource_ValidRequest_PassesValidation()
    {
        var validator = new CreateGeographySourceRequestValidator();
        var request = new CreateGeographySourceRequest
        {
            Code = "ISO",
            Name = "ISO 3166-1",
            Description = "Danh mục mã quốc gia"
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeTrue();
    }

    [Theory]
    [InlineData("", "Tên")]
    [InlineData("ISO", "")]
    [InlineData("IS O", "Tên")]
    public async Task CreateSource_InvalidRequest_FailsValidation(string code, string name)
    {
        var validator = new CreateGeographySourceRequestValidator();
        var request = new CreateGeographySourceRequest { Code = code, Name = name };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task UpdateSource_MissingRowVersion_FailsValidation()
    {
        var validator = new UpdateGeographySourceRequestValidator();
        var request = new UpdateGeographySourceRequest { Name = "Tên mới", RowVersion = string.Empty };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(UpdateGeographySourceRequest.RowVersion));
    }

    [Fact]
    public async Task ChangeSourceStatus_MissingRowVersion_FailsValidation()
    {
        var validator = new ChangeGeographySourceStatusRequestValidator();

        var result = await validator.ValidateAsync(new ChangeGeographySourceStatusRequest());

        result.IsValid.Should().BeFalse();
    }

    // =========================================================================
    // Loại đơn vị
    // =========================================================================

    [Fact]
    public async Task CreateUnitType_ValidRequest_PassesValidation()
    {
        var validator = new CreateGeographyUnitTypeRequestValidator();
        var request = new CreateGeographyUnitTypeRequest
        {
            Code = "PROVINCE",
            Name = "Tỉnh/Thành",
            SortOrder = 2
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public async Task CreateUnitType_NegativeSortOrder_FailsValidation()
    {
        var validator = new CreateGeographyUnitTypeRequestValidator();
        var request = new CreateGeographyUnitTypeRequest
        {
            Code = "PROVINCE",
            Name = "Tỉnh/Thành",
            SortOrder = -1
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task UpdateUnitType_MissingRowVersion_FailsValidation()
    {
        var validator = new UpdateGeographyUnitTypeRequestValidator();
        var request = new UpdateGeographyUnitTypeRequest { Name = "Tỉnh/Thành" };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(UpdateGeographyUnitTypeRequest.RowVersion));
    }

    // =========================================================================
    // Đơn vị địa lý
    // =========================================================================

    [Fact]
    public async Task CreateUnit_ValidRequest_PassesValidation()
    {
        var validator = new CreateGeographyUnitRequestValidator();
        var request = new CreateGeographyUnitRequest
        {
            Code = "VN",
            Name = "Việt Nam",
            UnitTypeId = Guid.NewGuid()
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public async Task CreateUnit_EmptyUnitTypeId_FailsValidation()
    {
        var validator = new CreateGeographyUnitRequestValidator();
        var request = new CreateGeographyUnitRequest
        {
            Code = "VN",
            Name = "Việt Nam",
            UnitTypeId = Guid.Empty
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(CreateGeographyUnitRequest.UnitTypeId));
    }

    [Fact]
    public async Task UpdateUnit_MissingRowVersion_FailsValidation()
    {
        var validator = new UpdateGeographyUnitRequestValidator();
        var request = new UpdateGeographyUnitRequest { Name = "Tên mới" };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(UpdateGeographyUnitRequest.RowVersion));
    }

    [Fact]
    public async Task MergeUnit_EmptyTarget_FailsValidation()
    {
        var validator = new MergeGeographyUnitRequestValidator();
        var request = new MergeGeographyUnitRequest
        {
            MergedIntoUnitId = Guid.Empty,
            RowVersion = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 })
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(MergeGeographyUnitRequest.MergedIntoUnitId));
    }

    // =========================================================================
    // Import
    // =========================================================================

    [Fact]
    public async Task ImportPreview_ValidRequest_PassesValidation()
    {
        var validator = new GeographyImportPreviewRequestValidator();
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = "Code,Name\r\nVN,Việt Nam\r\n"
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public async Task ImportPreview_EmptyContent_FailsValidation()
    {
        var validator = new GeographyImportPreviewRequestValidator();
        var request = new GeographyImportPreviewRequest { FileName = "geo.csv", Content = string.Empty };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task ImportPreview_OversizedContent_FailsValidation()
    {
        var validator = new GeographyImportPreviewRequestValidator();
        var request = new GeographyImportPreviewRequest
        {
            FileName = "geo.csv",
            Content = new string('A', 5_000_001)
        };

        var result = await validator.ValidateAsync(request);

        result.IsValid.Should().BeFalse();
    }
}
