using FluentValidation;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;

namespace ShdOneErp.Application.Modules.StudentDirectory.Validators;

/// <summary>
/// Validator dùng chung cho payload hồ sơ học viên (create / update / link-existing / batch).
/// BR06: liên hệ khẩn cấp phải đủ cả tên + số điện thoại, hoặc trống cả hai.
/// </summary>
public class StudentProfileRequestValidator : AbstractValidator<StudentProfileRequestBase>
{
    public StudentProfileRequestValidator()
    {
        RuleFor(x => x.FirstName)
            .NotEmpty().WithMessage("Tên không được để trống.")
            .MaximumLength(100).WithMessage("Tên không được vượt quá 100 ký tự.");

        RuleFor(x => x.LastName)
            .NotEmpty().WithMessage("Họ đệm không được để trống.")
            .MaximumLength(100).WithMessage("Họ đệm không được vượt quá 100 ký tự.");

        RuleFor(x => x.Code)
            .MaximumLength(50).WithMessage("Mã học viên không được vượt quá 50 ký tự.");

        RuleFor(x => x.PhoneNumber)
            .MaximumLength(50).WithMessage("Số điện thoại không được vượt quá 50 ký tự.");

        RuleFor(x => x.Email)
            .MaximumLength(250).WithMessage("Email không được vượt quá 250 ký tự.")
            .EmailAddress().WithMessage("Email không hợp lệ.")
            .When(x => !string.IsNullOrWhiteSpace(x.Email));

        RuleFor(x => x.AdditionalCertificates)
            .MaximumLength(2000).WithMessage("Chứng chỉ bổ sung không được vượt quá 2000 ký tự.");

        RuleFor(x => x.Notes)
            .MaximumLength(4000).WithMessage("Ghi chú không được vượt quá 4000 ký tự.");

        RuleFor(x => x.EmergencyContact1Name)
            .MaximumLength(200).WithMessage("Tên liên hệ khẩn cấp 1 không được vượt quá 200 ký tự.");

        RuleFor(x => x.EmergencyContact1Phone)
            .MaximumLength(50).WithMessage("Số điện thoại liên hệ khẩn cấp 1 không được vượt quá 50 ký tự.");

        RuleFor(x => x.EmergencyContact2Name)
            .MaximumLength(200).WithMessage("Tên liên hệ khẩn cấp 2 không được vượt quá 200 ký tự.");

        RuleFor(x => x.EmergencyContact2Phone)
            .MaximumLength(50).WithMessage("Số điện thoại liên hệ khẩn cấp 2 không được vượt quá 50 ký tự.");

        RuleFor(x => x.LegalEntityId)
            .NotEqual(Guid.Empty).WithMessage("Pháp nhân quản lý hồ sơ là bắt buộc.");

        // BR06: tên và số điện thoại cùng có hoặc cùng trống.
        RuleFor(x => x)
            .Must(x => IsEmergencyContactComplete(x.EmergencyContact1Name, x.EmergencyContact1Phone))
            .WithMessage("Liên hệ khẩn cấp 1: phải nhập cả tên và số điện thoại, hoặc để trống cả hai.")
            .WithName("EmergencyContact1");

        RuleFor(x => x)
            .Must(x => IsEmergencyContactComplete(x.EmergencyContact2Name, x.EmergencyContact2Phone))
            .WithMessage("Liên hệ khẩn cấp 2: phải nhập cả tên và số điện thoại, hoặc để trống cả hai.")
            .WithName("EmergencyContact2");

        RuleFor(x => x.PermanentAddress!)
            .SetValidator(new StudentAddressRequestValidator())
            .When(x => x.PermanentAddress is not null);

        RuleFor(x => x.TemporaryAddress!)
            .SetValidator(new StudentAddressRequestValidator())
            .When(x => x.TemporaryAddress is not null);

        // Mở rộng thông tin Extension V3
        RuleFor(x => x.GraduationYear)
            .InclusiveBetween(1900, 2100).WithMessage("Năm tốt nghiệp phải nằm trong khoảng từ 1900 đến 2100.")
            .When(x => x.GraduationYear.HasValue);

        RuleFor(x => x.HighSchoolGpaGrade10)
            .InclusiveBetween(0m, 10m).WithMessage("GPA lớp 10 phải từ 0 đến 10.")
            .When(x => x.HighSchoolGpaGrade10.HasValue);

        RuleFor(x => x.HighSchoolGpaGrade11)
            .InclusiveBetween(0m, 10m).WithMessage("GPA lớp 11 phải từ 0 đến 10.")
            .When(x => x.HighSchoolGpaGrade11.HasValue);

        RuleFor(x => x.HighSchoolGpaGrade12)
            .InclusiveBetween(0m, 10m).WithMessage("GPA lớp 12 phải từ 0 đến 10.")
            .When(x => x.HighSchoolGpaGrade12.HasValue);

        RuleForEach(x => x.AcademicResults)
            .SetValidator(new StudentAcademicResultDtoValidator())
            .When(x => x.AcademicResults is not null);

        RuleForEach(x => x.FamilyMembers)
            .SetValidator(new StudentFamilyMemberDtoValidator())
            .When(x => x.FamilyMembers is not null);

        RuleForEach(x => x.FamilyIncomePeriods)
            .SetValidator(new StudentFamilyIncomePeriodDtoValidator())
            .When(x => x.FamilyIncomePeriods is not null);
    }

    internal static bool IsEmergencyContactComplete(string? name, string? phone)
    {
        var hasName = !string.IsNullOrWhiteSpace(name);
        var hasPhone = !string.IsNullOrWhiteSpace(phone);
        return hasName == hasPhone;
    }
}

/// <summary>Validator cho payload địa chỉ.</summary>
public class StudentAddressRequestValidator : AbstractValidator<StudentAddressRequest>
{
    public StudentAddressRequestValidator()
    {
        RuleFor(x => x.Detail)
            .MaximumLength(500).WithMessage("Chi tiết địa chỉ không được vượt quá 500 ký tự.");
    }
}

/// <summary>Validator cho thao tác cập nhật - BR10 bắt buộc có RowVersion.</summary>
public class UpdateStudentDirectoryRequestValidator : AbstractValidator<UpdateStudentDirectoryRequest>
{
    public UpdateStudentDirectoryRequestValidator()
    {
        Include(new StudentProfileRequestValidator());

        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

/// <summary>Validator cho thao tác liên kết Party có sẵn - BR03.</summary>
public class LinkExistingStudentRequestValidator : AbstractValidator<LinkExistingStudentRequest>
{
    public LinkExistingStudentRequestValidator()
    {
        Include(new StudentProfileRequestValidator());

        RuleFor(x => x.PartyId)
            .NotEqual(Guid.Empty).WithMessage("Định danh Party cần liên kết là bắt buộc.");
    }
}

/// <summary>
/// Validator cho body batch (contract §3.2).
///
/// BR12/BR13: mỗi dòng là 1 transaction độc lập =&gt; partial success an toàn.
/// Vì vậy validator này CHỈ kiểm tra quy tắc ở tầng BATCH (idempotency key, số dòng).
/// Quy tắc ở tầng DÒNG (FirstName, LastName, ...) được áp dụng riêng cho từng dòng
/// trong vòng lặp của write service và trả về trong `results[]` của response.
///
/// Lưu ý: validator này được MVC chạy tự động ở tầng model binding
/// (<c>AddFluentValidationAutoValidation</c>). Nếu dùng
/// <c>RuleForEach(...).SetValidator(...)</c> thì MỘT dòng sai sẽ khiến cả request
/// trả 400 trước khi vào controller, phá vỡ semantics partial success.
/// </summary>
public class StudentBatchRequestValidator : AbstractValidator<StudentBatchRequest>
{
    /// <summary>Giới hạn số dòng cho 1 request batch.</summary>
    public const int MaxRowsPerRequest = 500;

    public StudentBatchRequestValidator()
    {
        RuleFor(x => x.IdempotencyKey)
            .NotEmpty().WithMessage("IdempotencyKey là bắt buộc cho request batch.")
            .MaximumLength(200).WithMessage("IdempotencyKey không được vượt quá 200 ký tự.");

        RuleFor(x => x.Rows)
            .NotEmpty().WithMessage("Danh sách dòng batch không được để trống.");

        RuleFor(x => x.Rows)
            .Must(rows => rows.Count <= MaxRowsPerRequest)
            .WithMessage($"Mỗi request batch tối đa {MaxRowsPerRequest} dòng.")
            .WithName("Rows");
    }
}

public class StudentAcademicResultDtoValidator : AbstractValidator<StudentAcademicResultDto>
{
    public StudentAcademicResultDtoValidator()
    {
        RuleFor(x => x.EducationLevel).NotEmpty().WithMessage("Bậc học không được để trống.");
        RuleFor(x => x.AcademicYear).InclusiveBetween(1, 10).WithMessage("Năm học phải từ 1 đến 10.");
        RuleFor(x => x.Gpa).GreaterThanOrEqualTo(0).WithMessage("GPA không được nhỏ hơn 0.");
    }
}

public class StudentFamilyMemberDtoValidator : AbstractValidator<StudentFamilyMemberDto>
{
    public StudentFamilyMemberDtoValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().WithMessage("Họ tên thành viên gia đình không được để trống.");
        RuleFor(x => x.RelationshipItemId).NotEqual(Guid.Empty).WithMessage("Mối quan hệ không được để trống.");
    }
}

public class StudentFamilyIncomePeriodDtoValidator : AbstractValidator<StudentFamilyIncomePeriodDto>
{
    public StudentFamilyIncomePeriodDtoValidator()
    {
        RuleFor(x => x.TotalIncome).GreaterThanOrEqualTo(0).WithMessage("Tổng thu nhập không được âm.");
        RuleFor(x => x)
            .Must(x => x.PeriodFromMonth <= x.PeriodToMonth)
            .WithMessage("Từ tháng không được sau Đến tháng.");
    }
}

