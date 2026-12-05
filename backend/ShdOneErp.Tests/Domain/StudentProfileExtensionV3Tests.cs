using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;
using Xunit;

namespace ShdOneErp.Tests.Domain;

public class StudentProfileExtensionV3Tests
{
    private static readonly Guid TestPartyId = Guid.NewGuid();
    private static readonly Guid TestLegalEntityId = Guid.NewGuid();
    private static readonly Guid TestRelationshipId = Guid.NewGuid();

    [Fact]
    public void StudentProfile_UpdateExtendedInfo_SetsPropertiesCorrectly()
    {
        var profile = new StudentProfile(TestPartyId, TestLegalEntityId);
        var departureMonth = new DateTime(2027, 8, 15);
        var staffId = Guid.NewGuid();
        var salesId = Guid.NewGuid();

        profile.UpdateExtendedInfo(
            studyAbroadAspiration: "Du học Nhật Bản ngành CNTT",
            expectedDepartureMonth: departureMonth,
            processingStaffUserId: staffId,
            salesOwnerUserId: salesId,
            internalNotes: "Học viên tiềm năng, tiếng Nhật N3",
            graduationYear: 2024,
            highSchoolGpaGrade10: 8.5m,
            highSchoolGpaGrade11: 8.8m,
            highSchoolGpaGrade12: 9.1m);

        profile.StudyAbroadAspiration.Should().Be("Du học Nhật Bản ngành CNTT");
        profile.ExpectedDepartureMonth.Should().Be(new DateTime(2027, 8, 1)); // Quy ước ngày 01 đầu tháng
        profile.ProcessingStaffUserId.Should().Be(staffId);
        profile.SalesOwnerUserId.Should().Be(salesId);
        profile.InternalNotes.Should().Be("Học viên tiềm năng, tiếng Nhật N3");
        profile.GraduationYear.Should().Be(2024);
        profile.HighSchoolGpaGrade10.Should().Be(8.5m);
        profile.HighSchoolGpaGrade11.Should().Be(8.8m);
        profile.HighSchoolGpaGrade12.Should().Be(9.1m);
    }

    [Fact]
    public void StudentAcademicResult_ValidParameters_CreatesSuccessfully()
    {
        var result = new StudentAcademicResult(TestPartyId, "Đại học", 1, 3.6m, 4.0m);

        result.PartyId.Should().Be(TestPartyId);
        result.EducationLevel.Should().Be("Đại học");
        result.AcademicYear.Should().Be(1);
        result.Gpa.Should().Be(3.6m);
        result.GradingScale.Should().Be(4.0m);
        result.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void StudentAcademicResult_InvalidGpa_Throws()
    {
        var act = () => new StudentAcademicResult(TestPartyId, "Đại học", 1, 11.5m, 10.0m);
        act.Should().Throw<BusinessRuleViolationException>().WithMessage("*GPA*");
    }

    [Fact]
    public void StudentFamilyMember_ValidParameters_CreatesSuccessfully()
    {
        var member = new StudentFamilyMember(TestPartyId, "Nguyễn Văn Cha", TestRelationshipId, new DateTime(1975, 5, 20), "Kỹ sư", "Trụ cột gia đình");

        member.PartyId.Should().Be(TestPartyId);
        member.FullName.Should().Be("Nguyễn Văn Cha");
        member.RelationshipItemId.Should().Be(TestRelationshipId);
        member.DateOfBirth.Should().Be(new DateTime(1975, 5, 20));
        member.Occupation.Should().Be("Kỹ sư");
        member.Notes.Should().Be("Trụ cột gia đình");
        member.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void StudentFamilyMember_EmptyName_Throws()
    {
        var act = () => new StudentFamilyMember(TestPartyId, "", TestRelationshipId);
        act.Should().Throw<BusinessRuleViolationException>().WithMessage("*Họ tên*");
    }

    [Fact]
    public void StudentFamilyIncomePeriod_ValidParameters_NormalizesToFirstOfMonth()
    {
        var from = new DateTime(2025, 1, 15);
        var to = new DateTime(2025, 12, 28);
        var income = new StudentFamilyIncomePeriod(TestPartyId, 2025, from, to, 350000000m, "vnd");

        income.PartyId.Should().Be(TestPartyId);
        income.IncomeYear.Should().Be(2025);
        income.PeriodFromMonth.Should().Be(new DateTime(2025, 1, 1));
        income.PeriodToMonth.Should().Be(new DateTime(2025, 12, 1));
        income.TotalIncome.Should().Be(350000000m);
        income.CurrencyCode.Should().Be("VND");
        income.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void StudentFamilyIncomePeriod_FromAfterTo_Throws()
    {
        var from = new DateTime(2025, 12, 1);
        var to = new DateTime(2025, 1, 1);
        var act = () => new StudentFamilyIncomePeriod(TestPartyId, 2025, from, to, 100000000m);
        act.Should().Throw<BusinessRuleViolationException>().WithMessage("*bắt đầu*");
    }

    [Fact]
    public void StudentProfileRequestValidator_ExtensionFields_ValidatesRanges()
    {
        var validator = new StudentProfileRequestValidator();
        var request = new CreateStudentDirectoryRequest
        {
            FirstName = "Văn",
            LastName = "Nguyễn",
            LegalEntityId = TestLegalEntityId,
            GraduationYear = 1850, // Invalid < 1900
            HighSchoolGpaGrade10 = 11m // Invalid > 10
        };

        var result = validator.Validate(request);
        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "GraduationYear");
        result.Errors.Should().Contain(e => e.PropertyName == "HighSchoolGpaGrade10");
    }
}
