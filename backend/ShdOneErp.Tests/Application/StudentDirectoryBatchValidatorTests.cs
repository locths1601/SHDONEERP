using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test cho lỗi batch của module Danh bạ Học viên (STUDENT-DIR-01).
///
/// Lỗi gốc: <see cref="StudentBatchRequestValidator"/> dùng
/// <c>RuleForEach(x =&gt; x.Rows).SetValidator(new StudentProfileRequestValidator())</c>.
/// Vì validator này được chạy tự động ở tầng MVC model binding
/// (<c>AddFluentValidationAutoValidation</c>), chỉ cần MỘT dòng không hợp lệ
/// là toàn bộ request bị MVC chặn ở trạng thái 400 TRƯỚC khi vào controller,
/// vi phạm BR12/BR13 (mỗi dòng là 1 transaction độc lập =&gt; partial success).
///
/// Hành vi đúng theo contract:
/// - Lỗi ở tầng BATCH (thiếu IdempotencyKey, không có dòng nào, vượt quá 500 dòng)
///   =&gt; chặn cả request (400 BATCH_TOO_LARGE / VALIDATION_ERROR).
/// - Lỗi ở tầng DÒNG (thiếu FirstName, ...) =&gt; KHÔNG được chặn cả request;
///   phải được áp dụng riêng cho từng dòng và trả về trong kết quả theo dòng.
/// </summary>
public class StudentDirectoryBatchValidatorTests
{
    private static StudentBatchRequest BuildRequest(params StudentBatchRowRequest[] rows)
    {
        return new StudentBatchRequest
        {
            IdempotencyKey = "test-key-001",
            Rows = rows.ToList(),
        };
    }

    private static StudentBatchRowRequest ValidRow(int rowIndex = 0) => new()
    {
        RowIndex = rowIndex,
        FirstName = "Nguyen",
        LastName = "Van A",
        DateOfBirth = "2000-01-15",
        Gender = "Male",
        Nationality = "Việt Nam",
        PhoneNumber = "0901234567",
        Email = "nguyen.vana@example.vn",
        IdentificationType = "CitizenId",
        IdentificationNumber = "001099001111",
        LegalEntityId = Guid.Parse("C0000000-0000-0000-0000-000000000001"),
        BusinessUnitId = Guid.Parse("B0000000-0000-0000-0000-000000000001"),
    };

    [Fact]
    public async Task BatchValidator_AllRowsValid_IsValid()
    {
        var request = BuildRequest(ValidRow(0), ValidRow(1));

        var result = await new StudentBatchRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public async Task BatchValidator_OneInvalidRow_DoesNotInvalidateWholeRequest()
    {
        // BR12/BR13: một dòng sai KHÔNG được làm hỏng cả batch.
        var invalidRow = ValidRow(1);
        invalidRow.FirstName = string.Empty;

        var request = BuildRequest(ValidRow(0), invalidRow);

        var result = await new StudentBatchRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeTrue(
            because: "lỗi ở tầng dòng phải được xử lý riêng theo từng dòng (partial success), không chặn cả request");
    }

    [Fact]
    public async Task BatchValidator_MissingIdempotencyKey_IsInvalid()
    {
        var request = BuildRequest(ValidRow(0));
        request.IdempotencyKey = string.Empty;

        var result = await new StudentBatchRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(StudentBatchRequest.IdempotencyKey));
    }

    [Fact]
    public async Task BatchValidator_EmptyRows_IsInvalid()
    {
        var request = BuildRequest();

        var result = await new StudentBatchRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(StudentBatchRequest.Rows));
    }

    [Fact]
    public async Task BatchValidator_TooManyRows_IsInvalid()
    {
        var rows = Enumerable.Range(0, StudentBatchRequestValidator.MaxRowsPerRequest + 1)
            .Select(i => ValidRow(i))
            .ToArray();

        var request = BuildRequest(rows);

        var result = await new StudentBatchRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(StudentBatchRequest.Rows));
    }

    [Fact]
    public async Task ProfileValidator_InvalidRow_IsReportedOnItsOwnField()
    {
        // Đảm bảo validator cấp dòng vẫn bắt được lỗi khi được áp dụng thủ công
        // (write service gọi validator này cho từng dòng trong vòng lặp batch).
        var invalidRow = ValidRow(1);
        invalidRow.FirstName = string.Empty;

        var request = new CreateStudentDirectoryRequest
        {
            FirstName = invalidRow.FirstName,
            LastName = invalidRow.LastName,
            DateOfBirth = DateTime.Parse(invalidRow.DateOfBirth, System.Globalization.CultureInfo.InvariantCulture),
            Gender = invalidRow.Gender,
            Nationality = invalidRow.Nationality,
            PhoneNumber = invalidRow.PhoneNumber,
            Email = invalidRow.Email,
            IdentificationType = invalidRow.IdentificationType,
            IdentificationNumber = invalidRow.IdentificationNumber,
            LegalEntityId = invalidRow.LegalEntityId,
            BusinessUnitId = invalidRow.BusinessUnitId,
        };

        var result = await new StudentProfileRequestValidator().ValidateAsync(request);

        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == nameof(CreateStudentDirectoryRequest.FirstName));
    }
}
