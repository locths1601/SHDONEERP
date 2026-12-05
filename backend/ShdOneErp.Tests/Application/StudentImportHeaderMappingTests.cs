using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Gợi ý ánh xạ cột khi nhập học viên: tiêu đề cột Excel -> khoá trường hệ thống.
/// Lỗi gốc: "Họ và tên" bị ghép vào lastName vì alias "ho" là chuỗi con của "ho va ten".
/// </summary>
public class StudentImportHeaderMappingTests
{
    [Fact]
    public void FullNameHeader_MapsToFullName_NotLastName()
    {
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Họ và tên", "Số điện thoại", "Email", "Ngày sinh", "Giới tính" });

        result["Họ và tên"].Should().Be("fullName");
        result["Số điện thoại"].Should().Be("phoneNumber");
        result["Email"].Should().Be("email");
        result["Ngày sinh"].Should().Be("dateOfBirth");
        result["Giới tính"].Should().Be("gender");
    }

    [Fact]
    public void SeparateLastAndFirstNameHeaders_MapToTheirOwnFields()
    {
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Họ đệm", "Tên", "Mã học viên" });

        result["Họ đệm"].Should().Be("lastName");
        result["Tên"].Should().Be("firstName");
        result["Mã học viên"].Should().Be("code");
    }

    [Fact]
    public void ShortAliases_DoNotMatchInsideOtherWords()
    {
        // "ten" (firstName) không được khớp với "Tên trường"; "ho" không được khớp với "Hộ chiếu".
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Tên trường", "Số CCCD/CMND/Hộ chiếu", "Họ và tên" });

        result["Tên trường"].Should().Be("school");
        result["Số CCCD/CMND/Hộ chiếu"].Should().Be("identificationNumber");
        result["Họ và tên"].Should().Be("fullName");
    }

    [Fact]
    public void HintsInParentheses_AreIgnored_AndUnknownHeadersAreSkipped()
    {
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Ngày sinh (dd/MM/yyyy)", "Cột lạ không biết" });

        result["Ngày sinh (dd/MM/yyyy)"].Should().Be("dateOfBirth");
        result.Should().NotContainKey("Cột lạ không biết");
    }

    [Fact]
    public void SystemTemplateHeaders_AllMapToExpectedFields()
    {
        var expected = new Dictionary<string, string>
        {
            ["Mã học viên"] = "code",
            ["Họ đệm"] = "lastName",
            ["Tên"] = "firstName",
            ["Ngày sinh (dd/MM/yyyy)"] = "dateOfBirth",
            ["Giới tính (Nam/Nữ/Khác)"] = "gender",
            ["Số điện thoại"] = "phoneNumber",
            ["Email"] = "email",
            ["CCCD/CMND/Hộ chiếu"] = "identificationNumber",
            ["Quốc tịch"] = "nationality",
            ["Trình độ học vấn"] = "educationLevel",
            ["Bằng cấp"] = "degree",
            ["Tỉnh/Thành phố"] = "province",
            ["Phường/Xã"] = "ward",
            ["Địa chỉ chi tiết"] = "addressDetail",
            ["Mã Sales phụ trách"] = "salesOwnerCode",
            ["Mã cán bộ xử lý"] = "processingStaffCode",
            ["Ngày nhập học (dd/MM/yyyy)"] = "enrollmentDate",
            ["Trạng thái học viên"] = "trainingStatus",
            ["Nguyện vọng du học"] = "studyAbroadAspiration",
            ["Ngày liên hệ gần nhất (dd/MM/yyyy)"] = "lastContactDate",
            ["Kỳ bay dự kiến (MM/yyyy)"] = "expectedDepartureMonth",
            ["Ghi chú"] = "notes",
        };

        var result = StudentDirectoryImportExportService.SuggestMappings(expected.Keys.ToList());

        result.Should().BeEquivalentTo(expected);
    }

    [Fact]
    public void Batch2Headers_MapToNewFields_AndPassportDoesNotStealIdNumber()
    {
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Số CCCD", "Số hộ chiếu", "Ngày hết hạn hộ chiếu", "Kỳ nhập học", "Trường du học", "Số buổi nghỉ" });

        result["Số hộ chiếu"].Should().Be("passportNumber");
        result["Ngày hết hạn hộ chiếu"].Should().Be("passportExpiryDate");
        result["Kỳ nhập học"].Should().Be("intakeTerm");
        result["Trường du học"].Should().Be("targetSchool");
        result["Số buổi nghỉ"].Should().Be("highSchoolAbsentDays");
        result["Số CCCD"].Should().Be("identificationNumber");
    }

    [Fact]
    public void EachFieldIsAssignedAtMostOnce()
    {
        var result = StudentDirectoryImportExportService.SuggestMappings(
            new[] { "Email", "E-mail" });

        result.Values.Should().OnlyHaveUniqueItems();
        result.Values.Should().Contain("email");
    }
}
