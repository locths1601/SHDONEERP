using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// Unit test cho các business rule của module Danh bạ Học viên (STUDENT-DIR-01).
/// Bao phủ BR01, BR02, BR03, BR06, BR07, BR10 và kiểm tra chữ ký tệp BR08.
/// </summary>
public class StudentDirectoryEntityTests
{
    private static readonly Guid LegalEntityId = Guid.NewGuid();
    private static readonly Guid PartyId = Guid.NewGuid();

    // =========================================================================
    // BR01 - 1 cá nhân = 1 PartyId
    // =========================================================================

    [Fact]
    public void StudentProfile_ValidParameters_SetsScopeAndDefaults()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.Id.Should().NotBeEmpty();
        profile.PartyId.Should().Be(PartyId);
        profile.LegalEntityId.Should().Be(LegalEntityId);
        profile.IsDeleted.Should().BeFalse();
        profile.LastContactDate.Should().BeNull();
    }

    [Fact]
    public void StudentProfile_EmptyPartyId_Throws()
    {
        var act = () => new StudentProfile(Guid.Empty, LegalEntityId);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Party*");
    }

    [Fact]
    public void StudentProfile_EmptyLegalEntityId_Throws()
    {
        var act = () => new StudentProfile(PartyId, Guid.Empty);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*pháp nhân*");
    }

    [Fact]
    public void StudentProfile_SoftDelete_MarksDeleted()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.SoftDelete();

        profile.IsDeleted.Should().BeTrue();
    }

    // =========================================================================
    // BR06 - Liên hệ khẩn cấp: tên + SĐT cùng có hoặc cùng trống
    // =========================================================================

    [Fact]
    public void StudentProfile_Update_WithNameOnlyPhone_Throws()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        var act = () => profile.Update(
            null, null, null, null, null, null, null,
            "Nguyễn Văn A", null,
            null, null,
            null, null, null, null);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Liên hệ khẩn cấp 1*");
    }

    [Fact]
    public void StudentProfile_Update_WithPhoneOnlyName_Throws()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        var act = () => profile.Update(
            null, null, null, null, null, null, null,
            null, "0912345678",
            null, null,
            null, null, null, null);

        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Liên hệ khẩn cấp 1*");
    }

    [Fact]
    public void StudentProfile_Update_WithCompleteEmergencyContacts_Succeeds()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.Update(
            null, null, null, null, null, null, null,
            "Nguyễn Văn A", "0912345678",
            "Trần Thị B", "0987654321",
            null, null, null, null);

        profile.EmergencyContact1Name.Should().Be("Nguyễn Văn A");
        profile.EmergencyContact1Phone.Should().Be("0912345678");
        profile.EmergencyContact2Name.Should().Be("Trần Thị B");
        profile.EmergencyContact2Phone.Should().Be("0987654321");
    }

    [Fact]
    public void StudentProfile_Update_WithBothEmptyEmergencyContacts_Succeeds()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.Update(
            null, null, null, null, null, null, null,
            null, null,
            null, null,
            null, null, null, null);

        profile.EmergencyContact1Name.Should().BeNull();
        profile.EmergencyContact2Phone.Should().BeNull();
    }

    // =========================================================================
    // BR06 - SĐT giữ nguyên số 0 đầu (luôn lưu dạng string)
    // =========================================================================

    [Fact]
    public void StudentProfile_Update_PhoneWithLeadingZero_KeepsLeadingZero()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.Update(
            null, null, null, null, null, null, null,
            "Nguyễn Văn A", "0912345678",
            null, null,
            null, null, null, null);

        profile.EmergencyContact1Phone.Should().Be("0912345678");
    }

    // =========================================================================
    // BR07 - LastContactDate nhập tay, không tự cập nhật
    // =========================================================================

    [Fact]
    public void StudentProfile_Update_WithoutLastContactDate_KeepsNull()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.Update(
            null, null, null, null, null, null, null,
            null, null, null, null,
            null, null, null, null);

        profile.LastContactDate.Should().BeNull();
    }

    [Fact]
    public void StudentProfile_Update_WithLastContactDate_StoresDateOnly()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);
        var input = new DateTime(2026, 11, 1, 15, 30, 45, DateTimeKind.Utc);

        profile.Update(
            null, null, null, null, null, null, input,
            null, null, null, null,
            null, null, null, null);

        profile.LastContactDate.Should().NotBeNull();
        profile.LastContactDate!.Value.TimeOfDay.Should().Be(TimeSpan.Zero);
        profile.LastContactDate!.Value.Date.Should().Be(new DateTime(2026, 11, 1));
    }

    [Fact]
    public void StudentProfile_SetLastContactDate_StoresDateOnly()
    {
        var profile = new StudentProfile(PartyId, LegalEntityId);

        profile.SetLastContactDate(new DateTime(2026, 11, 4, 8, 0, 0, DateTimeKind.Utc));

        profile.LastContactDate!.Value.Date.Should().Be(new DateTime(2026, 11, 4));
    }

    // =========================================================================
    // BR03 - StudentDocumentLink
    // =========================================================================

    [Fact]
    public void StudentDocumentLink_ValidParameters_DefaultsToStudentProfileCategory()
    {
        var linkedBy = Guid.NewGuid();

        var link = new StudentDocumentLink(PartyId, Guid.NewGuid(), linkedBy);

        link.Id.Should().NotBeEmpty();
        link.PartyId.Should().Be(PartyId);
        link.LinkedByUserId.Should().Be(linkedBy);
        link.DocumentCategory.Should().Be("StudentProfile");
        link.IsActive.Should().BeTrue();
    }

    [Fact]
    public void StudentDocumentLink_Deactivate_SetsIsActiveFalse()
    {
        var link = new StudentDocumentLink(PartyId, Guid.NewGuid(), Guid.NewGuid());

        link.Deactivate();

        link.IsActive.Should().BeFalse();
    }

    [Fact]
    public void StudentDocumentLink_EmptyDocumentId_Throws()
    {
        var act = () => new StudentDocumentLink(PartyId, Guid.Empty, Guid.NewGuid());

        act.Should().Throw<BusinessRuleViolationException>();
    }

    // =========================================================================
    // StudentAddress
    // =========================================================================

    [Fact]
    public void StudentAddress_ValidParameters_TrimsDetail()
    {
        var address = new StudentAddress(PartyId, StudentAddressType.Permanent, detail: "  12 Nguyễn Huệ  ");

        address.AddressType.Should().Be(StudentAddressType.Permanent);
        address.Detail.Should().Be("12 Nguyễn Huệ");
        address.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void StudentAddress_EmptyPartyId_Throws()
    {
        var act = () => new StudentAddress(Guid.Empty, StudentAddressType.Temporary);

        act.Should().Throw<BusinessRuleViolationException>();
    }

    // =========================================================================
    // BR08 - Kiểm tra chữ ký tệp (magic bytes)
    // =========================================================================

    [Theory]
    [InlineData(".pdf", new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x00, 0x00, 0x00 })]
    [InlineData(".docx", new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00 })]
    [InlineData(".doc", new byte[] { 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 })]
    public void StudentFileSignature_ValidSignature_ReturnsTrue(string extension, byte[] header)
    {
        StudentFileSignature.IsValid(extension, header).Should().BeTrue();
    }

    [Fact]
    public void StudentFileSignature_MismatchedSignature_ReturnsFalse()
    {
        // File .txt giả mạo đuôi .pdf
        var header = new byte[] { 0x48, 0x65, 0x6C, 0x6C, 0x6F, 0x00, 0x00, 0x00 };

        StudentFileSignature.IsValid(".pdf", header).Should().BeFalse();
    }

    [Fact]
    public void StudentFileSignature_UnsupportedExtension_ReturnsFalse()
    {
        var header = new byte[] { 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07 };

        StudentFileSignature.IsValid(".exe", header).Should().BeFalse();
    }

    [Fact]
    public void StudentFileSignature_EmptyHeader_ReturnsFalse()
    {
        StudentFileSignature.IsValid(".pdf", Array.Empty<byte>()).Should().BeFalse();
    }

    // =========================================================================
    // Validator - BR06 (Emergency contact pairing)
    // =========================================================================

    [Theory]
    [InlineData("Nguyễn Văn A", "0912345678", true)]
    [InlineData("", "", true)]
    [InlineData("   ", "   ", true)]
    [InlineData("Nguyễn Văn A", "", false)]
    [InlineData("", "0912345678", false)]
    public void StudentProfileRequestValidator_EmergencyContactPairing_BehavesAsExpected(
        string name, string phone, bool expected)
    {
        var validator = new StudentProfileRequestValidator();
        var request = new CreateStudentDirectoryRequest
        {
            FirstName = "Nguyễn",
            LastName = "Văn A",
            LegalEntityId = LegalEntityId,
            EmergencyContact1Name = name,
            EmergencyContact1Phone = phone
        };

        var result = validator.Validate(request);

        var hasEmergencyError = result.Errors.Any(e =>
            e.PropertyName.Contains("EmergencyContact1", StringComparison.Ordinal));

        hasEmergencyError.Should().Be(!expected);
    }

    // =========================================================================
    // Validator - BR10 (RowVersion bắt buộc khi cập nhật)
    // =========================================================================

    [Fact]
    public void UpdateStudentDirectoryRequestValidator_WithoutRowVersion_IsInvalid()
    {
        var validator = new UpdateStudentDirectoryRequestValidator();
        var request = new UpdateStudentDirectoryRequest
        {
            FirstName = "Nguyễn",
            LastName = "Văn A",
            LegalEntityId = LegalEntityId,
            RowVersion = null
        };

        var result = validator.Validate(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "RowVersion");
    }

    [Fact]
    public void UpdateStudentDirectoryRequestValidator_WithRowVersionAndCompleteContact_IsValid()
    {
        var validator = new UpdateStudentDirectoryRequestValidator();
        var request = new UpdateStudentDirectoryRequest
        {
            FirstName = "Nguyễn",
            LastName = "Văn A",
            LegalEntityId = LegalEntityId,
            RowVersion = Convert.ToBase64String(new byte[8]),
            EmergencyContact1Name = "Nguyễn Văn A",
            EmergencyContact1Phone = "0912345678"
        };

        var result = validator.Validate(request);

        result.IsValid.Should().BeTrue();
    }

    // =========================================================================
    // Validator - BR12/BR13 (giới hạn batch 500 dòng)
    // =========================================================================

    [Fact]
    public void StudentBatchRequestValidator_WithoutIdempotencyKey_IsInvalid()
    {
        var validator = new StudentBatchRequestValidator();
        var request = new StudentBatchRequest
        {
            IdempotencyKey = string.Empty,
            Rows = new List<StudentBatchRowRequest>
            {
                new() { RowIndex = 0, FirstName = "A", LastName = "B", LegalEntityId = LegalEntityId }
            }
        };

        var result = validator.Validate(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "IdempotencyKey");
    }

    [Fact]
    public void StudentBatchRequestValidator_WithMoreThan500Rows_IsInvalid()
    {
        var validator = new StudentBatchRequestValidator();
        var rows = Enumerable.Range(0, StudentBatchRequestValidator.MaxRowsPerRequest + 1)
            .Select(i => new StudentBatchRowRequest
            {
                RowIndex = i,
                FirstName = "A",
                LastName = "B",
                LegalEntityId = LegalEntityId
            })
            .ToList();

        var request = new StudentBatchRequest { IdempotencyKey = "key-1", Rows = rows };

        var result = validator.Validate(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "Rows");
    }

    [Fact]
    public void StudentBatchRequestValidator_WithExactly500Rows_IsValid()
    {
        var validator = new StudentBatchRequestValidator();
        var rows = Enumerable.Range(0, StudentBatchRequestValidator.MaxRowsPerRequest)
            .Select(i => new StudentBatchRowRequest
            {
                RowIndex = i,
                FirstName = "A",
                LastName = "B",
                LegalEntityId = LegalEntityId
            })
            .ToList();

        var request = new StudentBatchRequest { IdempotencyKey = "key-1", Rows = rows };

        var result = validator.Validate(request);

        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public void StudentBatchRequestValidator_WithEmptyRows_IsInvalid()
    {
        var validator = new StudentBatchRequestValidator();
        var request = new StudentBatchRequest { IdempotencyKey = "key-1", Rows = new List<StudentBatchRowRequest>() };

        var result = validator.Validate(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "Rows");
    }
}
