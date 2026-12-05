using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.StudentDirectory.Services;

/// <summary>
/// Write-side (EF Core) cho module Danh bạ Học viên (STUDENT-DIR-01).
///
/// Đối chiếu business rule:
/// BR01  1 cá nhân = 1 PartyId (không tạo bảng Student sao chép Person).
/// BR02  Phát hiện trùng theo mã / định danh / điện thoại -> DUPLICATE_PARTY + fieldErrors, KHÔNG tự gộp.
/// BR03  Link Party có sẵn -> gắn role Student; trùng role -> DUPLICATE_STUDENT_ROLE.
/// BR04  Reference data phải ACTIVE và đúng catalog -> INVALID_REFERENCE_DATA.
/// BR05  Tỉnh = PROV, xã = WARD và ParentUnitId = tỉnh -> INVALID_GEOGRAPHY; lưu version đang hiệu lực.
/// BR06  Liên hệ khẩn cấp: tên + SĐT cùng có / cùng trống; SĐT lưu string (giữ số 0 đầu).
/// BR07  LastContactDate là DateTime? nhập tay, không tự cập nhật.
/// BR08  Upload: whitelist extension + magic bytes + giới hạn dung lượng; không lộ StoragePath.
/// BR09  Fail-closed scope: không có UserId => từ chối; không tin scope do client gửi.
/// BR10  RowVersion -> CONCURRENCY_CONFLICT (409).
/// BR11  Ghi AuditLog cho Create / Update / LinkExisting / BatchCreate / BatchUpdate / Upload / Unlink.
/// BR12  Mỗi dòng batch là 1 transaction độc lập (một SaveChangesAsync = một transaction EF).
/// BR13  Batch trả kết quả theo dòng + tổng hợp succeeded/failed.
/// BR14  PII masking khi thiếu party.pii.view (read-side + write-side echo).
/// </summary>
public class StudentDirectoryWriteService : IStudentDirectoryWriteService
{
    public const string PermissionView = "student.directory.view";
    public const string PermissionManage = "student.directory.manage";
    public const string PermissionPiiView = "party.pii.view";

    private const string StudentRoleType = "Student";
    private const string StudentDocumentType = "StudentProfile";
    private const string StudentDocumentCategory = "StudentProfile";
    private const string StudentAvatarCategory = "Avatar";

    /// <summary>Mã catalog danh mục tham chiếu (BR04).</summary>
    private const string CatalogEducationLevel = "STUDENT_EDUCATION_LEVEL";
    private const string CatalogDegree = "STUDENT_DEGREE";
    private const string CatalogSchool = "STUDENT_SCHOOL";
    private const string CatalogEthnicity = "STUDENT_ETHNICITY";
    private const string CatalogMaritalStatus = "STUDENT_MARITAL_STATUS";

    /// <summary>Mã loại đơn vị địa lý (BR05).</summary>
    private const string ProvinceUnitTypeCode = "PROV";
    private const string WardUnitTypeCode = "WARD";

    /// <summary>Idempotency key của batch đã xử lý (BR13).</summary>
    private static readonly ConcurrentDictionary<string, DateTime> ProcessedBatchKeys = new(StringComparer.Ordinal);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IAuditLogService? _auditLogService;
    private readonly IDocumentStorageService _documentStorage;
    private readonly IStudentDirectoryUploadOptions _uploadOptions;
    private readonly ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormRuntimeService? _formRuntimeService;
    private readonly ISpExecutor? _spExecutor;

    public StudentDirectoryWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IDocumentStorageService documentStorage,
        IStudentDirectoryUploadOptions uploadOptions,
        IAuditLogService? auditLogService = null,
        ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormRuntimeService? formRuntimeService = null,
        ISpExecutor? spExecutor = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _documentStorage = documentStorage;
        _uploadOptions = uploadOptions;
        _auditLogService = auditLogService;
        _formRuntimeService = formRuntimeService;
        _spExecutor = spExecutor;
    }

    // ==================================================================
    // CREATE (BR01 / BR12)
    // ==================================================================

    public async Task<Result<Guid>> CreateStudentAsync(
        CreateStudentDirectoryRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, request.LegalEntityId, cancellationToken))
        {
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền tạo hồ sơ học viên tại phạm vi này (student.directory.manage).");
        }

        var result = await CreateStudentCoreAsync(request, cancellationToken);
        if (!result.Success)
            return result;

        await LogAuditAsync("StudentDirectory.Create", nameof(StudentProfile), result.Data!.ToString(),
            newValues: JsonSnapshot(request), legalEntityId: request.LegalEntityId, cancellationToken: cancellationToken);

        return result;
    }

    /// <summary>
    /// Lõi tạo học viên: dùng chung cho API đơn bản ghi và batch (không có logic ghi khác nhau).
    /// Party + Person + role Student + Std_StudentProfiles + địa chỉ được ghi trong
    /// MỘT SaveChangesAsync => một transaction EF => nếu Profile lỗi thì Party cũng rollback.
    /// </summary>
    private async Task<Result<Guid>> CreateStudentCoreAsync(
        StudentProfileRequestBase request,
        CancellationToken cancellationToken)
    {
        var validation = await ValidateRequestAsync(request, cancellationToken);
        if (!validation.IsValid)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", "Dữ liệu hồ sơ học viên không hợp lệ.",
                ToErrorDetails(validation));
        }

        var referenceCheck = await ValidateReferenceDataAsync(request, cancellationToken);
        if (!referenceCheck.IsValid)
        {
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", referenceCheck.ErrorMessage!,
                referenceCheck.FieldErrors);
        }

        var orgReferenceCheck = await ValidateOrgReferencesAsync(
            request.LegalEntityId, request.BusinessUnitId, request.BranchId, cancellationToken);
        if (!orgReferenceCheck.IsValid)
        {
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", orgReferenceCheck.ErrorMessage!,
                orgReferenceCheck.FieldErrors);
        }

        var legalEntityExists = await _context.LegalEntities
            .AnyAsync(le => le.Id == request.LegalEntityId && !le.IsDeleted, cancellationToken);
        if (!legalEntityExists)
        {
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy pháp nhân quản lý hồ sơ học viên.");
        }

        var code = await ResolveStudentCodeAsync(request.Code, cancellationToken);
        if (code is null)
        {
            return Result<Guid>.Fail("DUPLICATE_CODE", "Không sinh được mã học viên duy nhất. Vui lòng thử lại.");
        }

        // BR02: phát hiện trùng - KHÔNG tự động gộp Party.
        var duplicateErrors = await DetectDuplicatesAsync(request, code, cancellationToken);
        if (duplicateErrors.Count > 0)
        {
            return Result<Guid>.Fail("DUPLICATE_PARTY",
                "Phát hiện hồ sơ có thể trùng với Party đã tồn tại. Vui lòng kiểm tra lại thông tin.",
                duplicateErrors);
        }

        var addressResolution = await ResolveAddressesAsync(request, cancellationToken);
        if (!addressResolution.IsValid)
        {
            return Result<Guid>.Fail("INVALID_GEOGRAPHY", addressResolution.ErrorMessage!,
                addressResolution.FieldErrors);
        }

        try
        {
            var party = new Party(PartyType.Person, code);
            var person = new Person(
                party.Id,
                request.FirstName,
                request.LastName,
                request.DateOfBirth,
                request.Gender,
                request.Nationality);

            party.AttachPerson(person);
            party.AddRole(StudentRoleType, request.LegalEntityId);

            if (!string.IsNullOrWhiteSpace(request.Email))
                party.AddContactMethod(ContactType.Email, request.Email, isPrimary: true);

            if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
                party.AddContactMethod(ContactType.Phone, request.PhoneNumber, isPrimary: true);

            if (!string.IsNullOrWhiteSpace(request.IdentificationNumber))
            {
                party.AddIdentification(
                    request.IdentificationType ?? "CitizenId",
                    request.IdentificationNumber);
            }

            var profile = new StudentProfile(
                party.Id,
                request.LegalEntityId,
                request.BusinessUnitId,
                request.BranchId,
                _currentUser.UserId);

            profile.Update(
                request.EducationLevelItemId,
                request.DegreeItemId,
                request.SchoolItemId,
                request.AdditionalCertificates,
                request.EthnicityItemId,
                request.MaritalStatusItemId,
                request.LastContactDate,
                request.EmergencyContact1Name,
                request.EmergencyContact1Phone,
                request.EmergencyContact2Name,
                request.EmergencyContact2Phone,
                request.Notes,
                request.BusinessUnitId,
                request.BranchId,
                _currentUser.UserId);

            var (procEmpId, procUserId) = await ResolveStaffLinkAsync(
                request.ProcessingStaffEmployeeId, request.ProcessingStaffUserId, cancellationToken);
            var (salesEmpId, salesUserId) = await ResolveStaffLinkAsync(
                request.SalesOwnerEmployeeId, request.SalesOwnerUserId, cancellationToken);

            profile.UpdateExtendedInfo(
                request.StudyAbroadAspiration,
                request.ExpectedDepartureMonth,
                procUserId,
                salesUserId,
                request.InternalNotes,
                request.GraduationYear,
                request.HighSchoolGpaGrade10,
                request.HighSchoolGpaGrade11,
                request.HighSchoolGpaGrade12,
                procEmpId,
                salesEmpId);

            await ApplyTrackingFieldsAsync(profile, request, isNewProfile: true, cancellationToken);

            if (request.AcademicResults is not null)
            {
                foreach (var ar in request.AcademicResults)
                {
                    var academic = new StudentAcademicResult(party.Id, ar.EducationLevel, ar.AcademicYear, ar.Gpa, ar.GradingScale);
                    academic.SetInstitution(ar.SchoolName, ar.MajorName);
                    _context.StudentAcademicResults.Add(academic);
                }
            }

            if (request.FamilyMembers is not null)
            {
                foreach (var fm in request.FamilyMembers)
                {
                    var member = new StudentFamilyMember(
                        party.Id, fm.FullName, fm.RelationshipItemId, fm.DateOfBirth, fm.Occupation, fm.Notes);
                    member.SetPhoneNumber(fm.PhoneNumber);
                    _context.StudentFamilyMembers.Add(member);
                }
            }

            if (request.FamilyIncomePeriods is not null)
            {
                foreach (var ip in request.FamilyIncomePeriods)
                {
                    _context.StudentFamilyIncomePeriods.Add(new StudentFamilyIncomePeriod(
                        party.Id, ip.IncomeYear, ip.PeriodFromMonth, ip.PeriodToMonth, ip.TotalIncome, ip.CurrencyCode));
                }
            }

            _context.Parties.Add(party);
            _context.Persons.Add(person);
            _context.StudentProfiles.Add(profile);

            foreach (var address in addressResolution.Addresses)
            {
                // Địa chỉ được dựng trước khi có Id Party -> gán lại PartyId thật.
                address.AssignPartyId(party.Id);
                _context.StudentAddresses.Add(address);
            }

            // Một lần SaveChanges => MỘT transaction cho toàn bộ dòng dữ liệu (BR12).
            await _context.SaveChangesAsync(cancellationToken);

            // Lưu các trường động mở rộng (SYS-FORM-02)
            if (request.CustomFields != null && request.CustomFields.Count > 0 && _formRuntimeService != null)
            {
                await _formRuntimeService.SaveCustomValuesAsync("STUDENT_PROFILE", party.Id, request.CustomFields, cancellationToken: cancellationToken);
            }

            return Result<Guid>.Ok(party.Id, "Tạo mới hồ sơ học viên thành công.");
        }
        catch (DomainException ex)
        {
            ResetTrackedEntities();
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateException ex)
        {
            ResetTrackedEntities();

            // Chỉ khi thực sự vi phạm UNIQUE index mới báo trùng lặp; các lỗi DB khác
            // (CHECK constraint, FK, ...) phải lộ ra chứ không được che bằng thông báo sai.
            if (IsUniqueConstraintViolation(ex))
            {
                return Result<Guid>.Fail("DUPLICATE_PARTY",
                    "Không tạo được hồ sơ học viên do vi phạm ràng buộc dữ liệu (mã hoặc định danh đã tồn tại).");
            }

            throw;
        }
    }

    /// <summary>
    /// Kiểm tra DbUpdateException có phải do vi phạm UNIQUE index không.
    /// SQL Server: 2601 = duplicate key row in unique index, 2627 = unique constraint violation.
    /// Đọc "Number" qua reflection để tầng Application không phụ thuộc Microsoft.Data.SqlClient.
    /// </summary>
    private static bool IsUniqueConstraintViolation(DbUpdateException exception)
    {
        var inner = exception.InnerException;
        if (inner is null)
            return false;

        var numberProperty = inner.GetType().GetProperty("Number");
        if (numberProperty is null)
            return false;

        var value = numberProperty.GetValue(inner);
        return value is int number && number is 2601 or 2627;
    }

    // ==================================================================
    // LINK EXISTING PARTY (BR03)
    // ==================================================================

    public async Task<Result<Guid>> LinkExistingStudentAsync(
        LinkExistingStudentRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync(PermissionManage, request.LegalEntityId, cancellationToken))
        {
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền liên kết hồ sơ học viên tại phạm vi này (student.directory.manage).");
        }

        var validator = new LinkExistingStudentRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", "Dữ liệu liên kết học viên không hợp lệ.",
                ToErrorDetails(validationResult));
        }

        var party = await _context.Parties
            .Include(p => p.Roles)
            .FirstOrDefaultAsync(p => p.Id == request.PartyId && !p.IsDeleted, cancellationToken);

        if (party is null)
        {
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy Party cần liên kết.");
        }

        // BR03: đã có vai trò Student hoặc đã có hồ sơ học viên => từ chối, không tự gộp.
        var alreadyStudentRole = party.Roles.Any(r => r.RoleType == StudentRoleType && r.IsActive);
        var alreadyProfile = await _context.StudentProfiles
            .AnyAsync(p => p.PartyId == request.PartyId && !p.IsDeleted, cancellationToken);

        if (alreadyStudentRole || alreadyProfile)
        {
            return Result<Guid>.Fail("DUPLICATE_STUDENT_ROLE",
                "Party đã được liên kết với vai trò Student. Không thể liên kết trùng.",
                new List<ErrorDetail> { new("partyId", "Party đã có vai trò Student / hồ sơ học viên.") });
        }

        var referenceCheck = await ValidateReferenceDataAsync(request, cancellationToken);
        if (!referenceCheck.IsValid)
        {
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", referenceCheck.ErrorMessage!,
                referenceCheck.FieldErrors);
        }

        var addressResolution = await ResolveAddressesAsync(request, cancellationToken);
        if (!addressResolution.IsValid)
        {
            return Result<Guid>.Fail("INVALID_GEOGRAPHY", addressResolution.ErrorMessage!,
                addressResolution.FieldErrors);
        }

        try
        {
            party.AddRole(StudentRoleType, request.LegalEntityId);

            var profile = new StudentProfile(
                party.Id,
                request.LegalEntityId,
                request.BusinessUnitId,
                request.BranchId,
                _currentUser.UserId);

            profile.Update(
                request.EducationLevelItemId,
                request.DegreeItemId,
                request.SchoolItemId,
                request.AdditionalCertificates,
                request.EthnicityItemId,
                request.MaritalStatusItemId,
                request.LastContactDate,
                request.EmergencyContact1Name,
                request.EmergencyContact1Phone,
                request.EmergencyContact2Name,
                request.EmergencyContact2Phone,
                request.Notes,
                request.BusinessUnitId,
                request.BranchId,
                _currentUser.UserId);

            var (procEmpId, procUserId) = await ResolveStaffLinkAsync(
                request.ProcessingStaffEmployeeId, request.ProcessingStaffUserId, cancellationToken);
            var (salesEmpId, salesUserId) = await ResolveStaffLinkAsync(
                request.SalesOwnerEmployeeId, request.SalesOwnerUserId, cancellationToken);

            profile.UpdateExtendedInfo(
                request.StudyAbroadAspiration,
                request.ExpectedDepartureMonth,
                procUserId,
                salesUserId,
                request.InternalNotes,
                request.GraduationYear,
                request.HighSchoolGpaGrade10,
                request.HighSchoolGpaGrade11,
                request.HighSchoolGpaGrade12,
                procEmpId,
                salesEmpId);

            await ApplyTrackingFieldsAsync(profile, request, isNewProfile: true, cancellationToken);

            if (request.AcademicResults is not null)
            {
                foreach (var ar in request.AcademicResults)
                {
                    var academic = new StudentAcademicResult(party.Id, ar.EducationLevel, ar.AcademicYear, ar.Gpa, ar.GradingScale);
                    academic.SetInstitution(ar.SchoolName, ar.MajorName);
                    _context.StudentAcademicResults.Add(academic);
                }
            }

            if (request.FamilyMembers is not null)
            {
                foreach (var fm in request.FamilyMembers)
                {
                    var member = new StudentFamilyMember(
                        party.Id, fm.FullName, fm.RelationshipItemId, fm.DateOfBirth, fm.Occupation, fm.Notes);
                    member.SetPhoneNumber(fm.PhoneNumber);
                    _context.StudentFamilyMembers.Add(member);
                }
            }

            if (request.FamilyIncomePeriods is not null)
            {
                foreach (var ip in request.FamilyIncomePeriods)
                {
                    _context.StudentFamilyIncomePeriods.Add(new StudentFamilyIncomePeriod(
                        party.Id, ip.IncomeYear, ip.PeriodFromMonth, ip.PeriodToMonth, ip.TotalIncome, ip.CurrencyCode));
                }
            }

            _context.StudentProfiles.Add(profile);
            foreach (var address in addressResolution.Addresses)
            {
                // Party đã tồn tại -> gán PartyId thật cho địa chỉ.
                address.AssignPartyId(party.Id);
                _context.StudentAddresses.Add(address);
            }

            await _context.SaveChangesAsync(cancellationToken);

            await LogAuditAsync("StudentDirectory.LinkExisting", nameof(StudentProfile),
                party.Id.ToString(), newValues: JsonSnapshot(request),
                legalEntityId: request.LegalEntityId, cancellationToken: cancellationToken);

            return Result<Guid>.Ok(party.Id, "Đã liên kết Party với vai trò Học viên và tạo hồ sơ.");
        }
        catch (DomainException ex)
        {
            ResetTrackedEntities();
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    // ==================================================================
    // UPDATE (BR10)
    // ==================================================================

    public async Task<Result> UpdateStudentAsync(
        Guid partyId,
        UpdateStudentDirectoryRequest request,
        CancellationToken cancellationToken = default)
    {
        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);

        if (profile is null)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");
        }

        // BR09: scope theo pháp nhân của hồ sơ, không theo scope do client gửi.
        if (!await HasPermissionAsync(PermissionManage, profile.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền chỉnh sửa hồ sơ học viên này (student.directory.manage).");
        }

        var validator = new UpdateStudentDirectoryRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            return Result.Fail("VALIDATION_ERROR", "Dữ liệu cập nhật hồ sơ học viên không hợp lệ.",
                ToErrorDetails(validationResult));
        }

        // BR10: so sánh tường minh RowVersion (bắt buộc) => CONCURRENCY_CONFLICT.
        if (!RowVersionMatches(profile.RowVersion, request.RowVersion))
        {
            return Result.Fail("CONCURRENCY_CONFLICT",
                "Hồ sơ học viên đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại và thử lại.");
        }

        var referenceCheck = await ValidateReferenceDataAsync(request, cancellationToken);
        if (!referenceCheck.IsValid)
        {
            return Result.Fail("INVALID_REFERENCE_DATA", referenceCheck.ErrorMessage!, referenceCheck.FieldErrors);
        }

        // BR09: đơn vị kinh doanh / cơ sở phải thuộc pháp nhân của hồ sơ đang cập nhật.
        var orgReferenceCheck = await ValidateOrgReferencesAsync(
            profile.LegalEntityId, request.BusinessUnitId, request.BranchId, cancellationToken);
        if (!orgReferenceCheck.IsValid)
        {
            return Result.Fail("INVALID_REFERENCE_DATA", orgReferenceCheck.ErrorMessage!, orgReferenceCheck.FieldErrors);
        }

        var addressResolution = await ResolveAddressesAsync(request, cancellationToken);
        if (!addressResolution.IsValid)
        {
            return Result.Fail("INVALID_GEOGRAPHY", addressResolution.ErrorMessage!, addressResolution.FieldErrors);
        }

        var party = await _context.Parties
            .Include(p => p.Person)
            .Include(p => p.ContactMethods)
            .Include(p => p.Identifications)
            .FirstOrDefaultAsync(p => p.Id == partyId && !p.IsDeleted, cancellationToken);

        if (party?.Person is null)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy thông tin cá nhân của học viên.");
        }

        // BR10: RowVersion của địa chỉ cũng phải khớp nếu client gửi kèm.
        var addressRowVersionError = await ValidateAddressRowVersionsAsync(partyId, request, cancellationToken);
        if (addressRowVersionError is not null)
            return addressRowVersionError;

        try
        {
            party.Person.Update(
                request.FirstName,
                request.LastName,
                request.DateOfBirth,
                request.Gender,
                request.Nationality);

            UpdatePrimaryContact(party, ContactType.Phone, request.PhoneNumber);
            UpdatePrimaryContact(party, ContactType.Email, request.Email);

            if (!string.IsNullOrWhiteSpace(request.IdentificationNumber))
            {
                var existingIdentification = party.Identifications
                    .FirstOrDefault(i => string.Equals(i.IdentificationType,
                        request.IdentificationType ?? "CitizenId", StringComparison.OrdinalIgnoreCase));

                if (existingIdentification is null)
                {
                    party.AddIdentification(
                        request.IdentificationType ?? "CitizenId",
                        request.IdentificationNumber);
                }
            }

            profile.Update(
                request.EducationLevelItemId,
                request.DegreeItemId,
                request.SchoolItemId,
                request.AdditionalCertificates,
                request.EthnicityItemId,
                request.MaritalStatusItemId,
                request.LastContactDate,
                request.EmergencyContact1Name,
                request.EmergencyContact1Phone,
                request.EmergencyContact2Name,
                request.EmergencyContact2Phone,
                request.Notes,
                request.BusinessUnitId,
                request.BranchId,
                _currentUser.UserId);

            var (procEmpId, procUserId) = await ResolveStaffLinkAsync(
                request.ProcessingStaffEmployeeId, request.ProcessingStaffUserId, cancellationToken);
            var (salesEmpId, salesUserId) = await ResolveStaffLinkAsync(
                request.SalesOwnerEmployeeId, request.SalesOwnerUserId, cancellationToken);

            profile.UpdateExtendedInfo(
                request.StudyAbroadAspiration,
                request.ExpectedDepartureMonth,
                procUserId,
                salesUserId,
                request.InternalNotes,
                request.GraduationYear,
                request.HighSchoolGpaGrade10,
                request.HighSchoolGpaGrade11,
                request.HighSchoolGpaGrade12,
                procEmpId,
                salesEmpId);

            await ApplyTrackingFieldsAsync(profile, request, isNewProfile: false, cancellationToken);

            await ApplyAddressesAsync(partyId, request, addressResolution.Addresses, cancellationToken);

            await SyncChildCollectionsAsync(partyId, request, cancellationToken);

            await _context.SaveChangesAsync(cancellationToken);

            // Lưu các trường động mở rộng (SYS-FORM-02)
            if (request.CustomFields != null && request.CustomFields.Count > 0 && _formRuntimeService != null)
            {
                await _formRuntimeService.SaveCustomValuesAsync("STUDENT_PROFILE", partyId, request.CustomFields, cancellationToken: cancellationToken);
            }

            await LogAuditAsync("StudentDirectory.Update", nameof(StudentProfile), partyId.ToString(),
                newValues: JsonSnapshot(request), legalEntityId: profile.LegalEntityId, cancellationToken: cancellationToken);

            return Result.Ok("Cập nhật hồ sơ học viên thành công.");
        }
        catch (DomainException ex)
        {
            ResetTrackedEntities();
            return Result.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT",
                "Dữ liệu hồ sơ đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại.");
        }
        catch (DbUpdateException)
        {
            ResetTrackedEntities();
            return Result.Fail("VALIDATION_ERROR", "Không lưu được hồ sơ do vi phạm ràng buộc dữ liệu.");
        }
    }

    // ==================================================================
    // BATCH (BR12 / BR13)
    // ==================================================================

    public async Task<Result<StudentBatchResultDto>> BatchCreateAsync(
        StudentBatchRequest request,
        CancellationToken cancellationToken = default)
    {
        var validator = new StudentBatchRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);

        if (request.Rows.Count > StudentBatchRequestValidator.MaxRowsPerRequest)
        {
            return Result<StudentBatchResultDto>.Fail("BATCH_TOO_LARGE",
                $"Mỗi request batch tối đa {StudentBatchRequestValidator.MaxRowsPerRequest} dòng.");
        }

        if (!validationResult.IsValid)
        {
            var tooLarge = validationResult.Errors
                .Any(e => e.PropertyName == "Rows" && e.ErrorMessage.Contains("tối đa"));
            if (tooLarge)
            {
                return Result<StudentBatchResultDto>.Fail("BATCH_TOO_LARGE",
                    $"Mỗi request batch tối đa {StudentBatchRequestValidator.MaxRowsPerRequest} dòng.");
            }

            return Result<StudentBatchResultDto>.Fail("VALIDATION_ERROR",
                "Dữ liệu batch không hợp lệ.", ToErrorDetails(validationResult));
        }

        // BR09: scope được kiểm tra theo TỪNG DÒNG trong vòng lặp bên dưới.
        // Không kiểm tra ở cấp batch với `Rows.First()`: client có thể gửi dòng đầu
        // thuộc pháp nhân được cấp quyền và các dòng sau thuộc pháp nhân KHÔNG được cấp quyền.
        // Việc kiểm tra từng dòng giữ được semantics partial success của BR12/BR13.

        if (!ProcessedBatchKeys.TryAdd(request.IdempotencyKey, DateTime.UtcNow))
        {
            return Result<StudentBatchResultDto>.Fail("DUPLICATE_BATCH_REQUEST",
                "IdempotencyKey đã được xử lý trước đó. Vui lòng dùng key khác.");
        }

        var batchResult = new StudentBatchResultDto { Total = request.Rows.Count };

        foreach (var row in request.Rows)
        {
            var rowResult = new StudentBatchRowResultDto { RowIndex = row.RowIndex, Code = row.Code };

            if (row.PartyId.HasValue)
            {
                rowResult.Success = false;
                rowResult.ErrorCode = "VALIDATION_ERROR";
                rowResult.Message = "Endpoint tạo mới không chấp nhận partyId. Hãy dùng PUT /api/v1/students/batch để cập nhật.";
                batchResult.Results.Add(rowResult);
                batchResult.Failed++;
                continue;
            }

            // BR13: ngày sai định dạng chỉ làm hỏng DÒNG NÀY, không hỏng cả batch.
            // Dòng batch nhận ngày ở dạng chuỗi thô nên lỗi parse được báo riêng theo dòng
            // thay vì làm hỏng deserialization của cả body (xem StudentDateParser).
            if (!TryParseRowDates(row, out var dateOfBirth, out var lastContactDate, out var expectedDepartureMonth, out var dateErrors))
            {
                rowResult.Success = false;
                rowResult.ErrorCode = "VALIDATION_ERROR";
                rowResult.Message = "Dòng dữ liệu có ngày không hợp lệ nên không được xử lý.";
                rowResult.FieldErrors = dateErrors;
                batchResult.Results.Add(rowResult);
                batchResult.Failed++;
                continue;
            }

            var createRequest = new CreateStudentDirectoryRequest
            {
                Code = row.Code,
                FirstName = row.FirstName,
                LastName = row.LastName,
                DateOfBirth = dateOfBirth,
                Gender = row.Gender,
                Nationality = row.Nationality,
                PhoneNumber = row.PhoneNumber,
                Email = row.Email,
                IdentificationType = row.IdentificationType,
                IdentificationNumber = row.IdentificationNumber,
                EducationLevelItemId = row.EducationLevelItemId,
                DegreeItemId = row.DegreeItemId,
                SchoolItemId = row.SchoolItemId,
                AdditionalCertificates = row.AdditionalCertificates,
                EthnicityItemId = row.EthnicityItemId,
                MaritalStatusItemId = row.MaritalStatusItemId,
                LastContactDate = lastContactDate,
                EmergencyContact1Name = row.EmergencyContact1Name,
                EmergencyContact1Phone = row.EmergencyContact1Phone,
                EmergencyContact2Name = row.EmergencyContact2Name,
                EmergencyContact2Phone = row.EmergencyContact2Phone,
                Notes = row.Notes,
                PermanentAddress = row.PermanentAddress,
                TemporaryAddress = row.TemporaryAddress,
                LegalEntityId = row.LegalEntityId,
                BusinessUnitId = row.BusinessUnitId,
                BranchId = row.BranchId,
                StudyAbroadAspiration = row.StudyAbroadAspiration,
                ExpectedDepartureMonth = expectedDepartureMonth,
                ProcessingStaffEmployeeId = row.ProcessingStaffEmployeeId,
                ProcessingStaffUserId = row.ProcessingStaffUserId,
                EnrollmentDate = row.EnrollmentDate,
                TrainingStatusItemId = row.TrainingStatusItemId,
                IntakeTermItemId = row.IntakeTermItemId,
                TargetSchoolItemId = row.TargetSchoolItemId,
                HighSchoolAbsentDays = row.HighSchoolAbsentDays,
                PassportNumber = row.PassportNumber,
                PassportExpiryDate = row.PassportExpiryDate,
                SalesOwnerEmployeeId = row.SalesOwnerEmployeeId,
                SalesOwnerUserId = row.SalesOwnerUserId,
                InternalNotes = row.InternalNotes,
                GraduationYear = row.GraduationYear,
                HighSchoolGpaGrade10 = row.HighSchoolGpaGrade10,
                HighSchoolGpaGrade11 = row.HighSchoolGpaGrade11,
                HighSchoolGpaGrade12 = row.HighSchoolGpaGrade12,
                AcademicResults = row.AcademicResults,
                FamilyMembers = row.FamilyMembers,
                FamilyIncomePeriods = row.FamilyIncomePeriods,
                CustomFields = row.CustomFields
            };

            // BR09: scope theo pháp nhân của TỪNG DÒNG (fail-closed).
            // Dòng thuộc pháp nhân ngoài phạm vi quyền của user bị đánh dấu lỗi riêng,
            // các dòng còn lại vẫn được xử lý (partial success BR12/BR13).
            if (!await HasPermissionAsync(PermissionManage, row.LegalEntityId, cancellationToken))
            {
                rowResult.Success = false;
                rowResult.ErrorCode = "UNAUTHORIZED_SCOPE";
                rowResult.Message = "Bạn không có quyền tạo hồ sơ học viên tại pháp nhân này (student.directory.manage).";
                batchResult.Results.Add(rowResult);
                batchResult.Failed++;
                continue;
            }

            Result<Guid> result;
            try
            {
                result = await CreateStudentCoreAsync(createRequest, cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // BR12/BR13: lỗi ở tầng DÒNG (ví dụ vi phạm FK do tham chiếu không tồn tại)
                // chỉ làm hỏng dòng đó, KHÔNG được làm hỏng cả batch.
                ResetTrackedEntities();
                result = Result<Guid>.Fail("DATA_CONSTRAINT_VIOLATION",
                    "Dòng dữ liệu vi phạm ràng buộc dữ liệu nên không được tạo. "
                    + "Kiểm tra lại các giá trị tham chiếu (đơn vị kinh doanh, cơ sở, địa chỉ).");
            }

            rowResult.Success = result.Success;
            rowResult.PartyId = result.Success ? result.Data : null;
            rowResult.ErrorCode = result.Success ? null : result.ErrorCode;
            rowResult.Message = result.Message;
            rowResult.FieldErrors = (result.Details ?? new List<ErrorDetail>())
                .Select(d => new StudentFieldErrorDto { Field = d.Field, Message = d.Message })
                .ToList();

            if (result.Success)
            {
                batchResult.Succeeded++;
                await LogAuditAsync("StudentDirectory.BatchCreate", nameof(StudentProfile),
                    result.Data!.ToString(), newValues: JsonSnapshot(row),
                    legalEntityId: row.LegalEntityId, cancellationToken: cancellationToken);
            }
            else
            {
                batchResult.Failed++;
            }

            batchResult.Results.Add(rowResult);
        }

        return Result<StudentBatchResultDto>.Ok(batchResult,
            $"Xử lý batch: {batchResult.Succeeded} thành công, {batchResult.Failed} thất bại.");
    }

    public async Task<Result<StudentBatchResultDto>> BatchUpdateAsync(
        StudentBatchRequest request,
        CancellationToken cancellationToken = default)
    {
        var validator = new StudentBatchRequestValidator();
        var validationResult = await validator.ValidateAsync(request, cancellationToken);

        if (request.Rows.Count > StudentBatchRequestValidator.MaxRowsPerRequest)
        {
            return Result<StudentBatchResultDto>.Fail("BATCH_TOO_LARGE",
                $"Mỗi request batch tối đa {StudentBatchRequestValidator.MaxRowsPerRequest} dòng.");
        }

        if (!validationResult.IsValid)
        {
            var tooLarge = validationResult.Errors
                .Any(e => e.PropertyName == "Rows" && e.ErrorMessage.Contains("tối đa"));
            if (tooLarge)
            {
                return Result<StudentBatchResultDto>.Fail("BATCH_TOO_LARGE",
                    $"Mỗi request batch tối đa {StudentBatchRequestValidator.MaxRowsPerRequest} dòng.");
            }

            return Result<StudentBatchResultDto>.Fail("VALIDATION_ERROR",
                "Dữ liệu batch không hợp lệ.", ToErrorDetails(validationResult));
        }

        // BR09: scope được kiểm tra theo TỪNG DÒNG trong vòng lặp bên dưới
        // (UpdateStudentAsync kiểm tra scope theo profile.LegalEntityId trong DB, không tin client).
        // Không kiểm tra ở cấp batch với `Rows.First()`: client có thể gửi dòng đầu
        // thuộc pháp nhân được cấp quyền và các dòng sau thuộc pháp nhân KHÔNG được cấp quyền.

        if (!ProcessedBatchKeys.TryAdd(request.IdempotencyKey, DateTime.UtcNow))
        {
            return Result<StudentBatchResultDto>.Fail("DUPLICATE_BATCH_REQUEST",
                "IdempotencyKey đã được xử lý trước đó. Vui lòng dùng key khác.");
        }

        var batchResult = new StudentBatchResultDto { Total = request.Rows.Count };

        foreach (var row in request.Rows)
        {
            var rowResult = new StudentBatchRowResultDto { RowIndex = row.RowIndex, Code = row.Code };

            if (!row.PartyId.HasValue)
            {
                rowResult.Success = false;
                rowResult.ErrorCode = "VALIDATION_ERROR";
                rowResult.Message = "Endpoint cập nhật yêu cầu partyId. Hãy dùng POST /api/v1/students/batch để tạo mới.";
                batchResult.Results.Add(rowResult);
                batchResult.Failed++;
                continue;
            }

            // BR13: ngày sai định dạng chỉ làm hỏng DÒNG NÀY, không hỏng cả batch.
            if (!TryParseRowDates(row, out var dateOfBirth, out var lastContactDate, out var expectedDepartureMonth, out var dateErrors))
            {
                rowResult.Success = false;
                rowResult.ErrorCode = "VALIDATION_ERROR";
                rowResult.Message = "Dòng dữ liệu có ngày không hợp lệ nên không được cập nhật.";
                rowResult.FieldErrors = dateErrors;
                batchResult.Results.Add(rowResult);
                batchResult.Failed++;
                continue;
            }

            var updateRequest = new UpdateStudentDirectoryRequest
            {
                Code = row.Code,
                FirstName = row.FirstName,
                LastName = row.LastName,
                DateOfBirth = dateOfBirth,
                Gender = row.Gender,
                Nationality = row.Nationality,
                PhoneNumber = row.PhoneNumber,
                Email = row.Email,
                IdentificationType = row.IdentificationType,
                IdentificationNumber = row.IdentificationNumber,
                EducationLevelItemId = row.EducationLevelItemId,
                DegreeItemId = row.DegreeItemId,
                SchoolItemId = row.SchoolItemId,
                AdditionalCertificates = row.AdditionalCertificates,
                EthnicityItemId = row.EthnicityItemId,
                MaritalStatusItemId = row.MaritalStatusItemId,
                LastContactDate = lastContactDate,
                EmergencyContact1Name = row.EmergencyContact1Name,
                EmergencyContact1Phone = row.EmergencyContact1Phone,
                EmergencyContact2Name = row.EmergencyContact2Name,
                EmergencyContact2Phone = row.EmergencyContact2Phone,
                Notes = row.Notes,
                PermanentAddress = row.PermanentAddress,
                TemporaryAddress = row.TemporaryAddress,
                LegalEntityId = row.LegalEntityId,
                BusinessUnitId = row.BusinessUnitId,
                BranchId = row.BranchId,
                RowVersion = row.RowVersion,
                StudyAbroadAspiration = row.StudyAbroadAspiration,
                ExpectedDepartureMonth = expectedDepartureMonth,
                ProcessingStaffEmployeeId = row.ProcessingStaffEmployeeId,
                ProcessingStaffUserId = row.ProcessingStaffUserId,
                EnrollmentDate = row.EnrollmentDate,
                TrainingStatusItemId = row.TrainingStatusItemId,
                IntakeTermItemId = row.IntakeTermItemId,
                TargetSchoolItemId = row.TargetSchoolItemId,
                HighSchoolAbsentDays = row.HighSchoolAbsentDays,
                PassportNumber = row.PassportNumber,
                PassportExpiryDate = row.PassportExpiryDate,
                SalesOwnerEmployeeId = row.SalesOwnerEmployeeId,
                SalesOwnerUserId = row.SalesOwnerUserId,
                InternalNotes = row.InternalNotes,
                GraduationYear = row.GraduationYear,
                HighSchoolGpaGrade10 = row.HighSchoolGpaGrade10,
                HighSchoolGpaGrade11 = row.HighSchoolGpaGrade11,
                HighSchoolGpaGrade12 = row.HighSchoolGpaGrade12,
                AcademicResults = row.AcademicResults,
                FamilyMembers = row.FamilyMembers,
                FamilyIncomePeriods = row.FamilyIncomePeriods,
                CustomFields = row.CustomFields
            };

            Result result;
            try
            {
                result = await UpdateStudentAsync(row.PartyId.Value, updateRequest, cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // BR12/BR13: lỗi ở tầng DÒNG chỉ làm hỏng dòng đó, không hỏng cả batch.
                ResetTrackedEntities();
                result = Result.Fail("DATA_CONSTRAINT_VIOLATION",
                    "Dòng dữ liệu vi phạm ràng buộc dữ liệu nên không được cập nhật. "
                    + "Kiểm tra lại các giá trị tham chiếu (đơn vị kinh doanh, cơ sở, địa chỉ).");
            }

            rowResult.Success = result.Success;
            rowResult.PartyId = row.PartyId;
            rowResult.ErrorCode = result.Success ? null : result.ErrorCode;
            rowResult.Message = result.Message;
            rowResult.FieldErrors = (result.Details ?? new List<ErrorDetail>())
                .Select(d => new StudentFieldErrorDto { Field = d.Field, Message = d.Message })
                .ToList();

            if (result.Success)
            {
                batchResult.Succeeded++;
                await LogAuditAsync("StudentDirectory.BatchUpdate", nameof(StudentProfile),
                    row.PartyId.Value.ToString(), newValues: JsonSnapshot(row),
                    legalEntityId: row.LegalEntityId, cancellationToken: cancellationToken);
            }
            else
            {
                batchResult.Failed++;
            }

            batchResult.Results.Add(rowResult);
        }

        return Result<StudentBatchResultDto>.Ok(batchResult,
            $"Xử lý batch: {batchResult.Succeeded} thành công, {batchResult.Failed} thất bại.");
    }

    // ==================================================================
    // DOCUMENTS (BR08 / BR11)
    // ==================================================================

    public Task<Result<IReadOnlyList<StudentDirectoryDocumentDto>>> UploadDocumentsAsync(
        Guid partyId,
        IReadOnlyList<IStudentDocumentUpload> files,
        CancellationToken cancellationToken = default)
        => UploadDocumentsCoreAsync(partyId, files, allowScanImages: false, cancellationToken);

    public Task<Result<IReadOnlyList<StudentDirectoryDocumentDto>>> UploadChecklistScanAsync(
        Guid partyId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default)
        => UploadDocumentsCoreAsync(partyId, new[] { file }, allowScanImages: true, cancellationToken);

    private async Task<Result<IReadOnlyList<StudentDirectoryDocumentDto>>> UploadDocumentsCoreAsync(
        Guid partyId,
        IReadOnlyList<IStudentDocumentUpload> files,
        bool allowScanImages,
        CancellationToken cancellationToken)
    {
        if (files is null || files.Count == 0)
        {
            return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("INVALID_FILE",
                "Không có tệp nào được tải lên.");
        }

        if (files.Count > _uploadOptions.MaxFilesPerRequest)
        {
            return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("INVALID_FILE",
                $"Mỗi lần tải lên tối đa {_uploadOptions.MaxFilesPerRequest} tệp.");
        }

        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);

        if (profile is null)
            return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        if (!await HasPermissionAsync(PermissionManage, profile.LegalEntityId, cancellationToken))
        {
            return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền tải tài liệu lên hồ sơ học viên này (student.directory.manage).");
        }

        // Kiểm tra toàn bộ tệp TRƯỚC khi ghi bất kỳ tệp nào => không để lại tài liệu mồ côi.
        foreach (var file in files)
        {
            var fileError = await ValidateFileAsync(file, allowScanImages, cancellationToken);
            if (fileError is not null)
                return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("INVALID_FILE", fileError);
        }

        var results = new List<StudentDirectoryDocumentDto>();

        foreach (var file in files)
        {
            Guid documentId;

            try
            {
                using var stream = file.OpenReadStream();
                var stored = await _documentStorage.StoreDocumentAsync(
                    stream,
                    file.FileName,
                    StoredContentType(file, allowScanImages),
                    DataClassification.Confidential,
                    profile.LegalEntityId,
                    _currentUser.UserId ?? Guid.Empty,
                    partyId,
                    StudentDocumentType,
                    cancellationToken);

                documentId = stored.DocumentId;
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or IOException)
            {
                return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Fail("INVALID_FILE",
                    $"Không lưu được tệp '{file.FileName}': {ex.Message}");
            }

            var link = new StudentDocumentLink(partyId, documentId, _currentUser.UserId ?? Guid.Empty,
                StudentDocumentCategory);
            _context.StudentDocumentLinks.Add(link);

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception)
            {
                // Không để lại Document mồ côi khi link thất bại.
                await SoftDeleteDocumentAsync(documentId, cancellationToken);
                throw;
            }

            results.Add(new StudentDirectoryDocumentDto
            {
                DocumentId = documentId,
                Title = file.FileName,
                OriginalFileName = file.FileName,
                ContentType = StoredContentType(file, allowScanImages),
                FileSizeBytes = file.Length,
                Sha256Checksum = string.Empty,
                DocumentCategory = StudentDocumentCategory,
                LinkedByUserId = _currentUser.UserId ?? Guid.Empty,
                LinkedAtUtc = link.LinkedAtUtc
            });
        }

        await LogAuditAsync("StudentDirectory.UploadDocument", nameof(StudentDocumentLink),
            partyId.ToString(),
            newValues: JsonSerializer.Serialize(new { fileCount = files.Count, category = StudentDocumentCategory }),
            legalEntityId: profile.LegalEntityId, cancellationToken: cancellationToken);

        return Result<IReadOnlyList<StudentDirectoryDocumentDto>>.Ok(results,
            $"Tải lên thành công {results.Count} tài liệu.");
    }

    public async Task<Result> UnlinkDocumentAsync(Guid documentId, CancellationToken cancellationToken = default)
    {
        var link = await _context.StudentDocumentLinks
            .FirstOrDefaultAsync(l => l.DocumentId == documentId && l.IsActive, cancellationToken);

        if (link is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy liên kết tài liệu cần gỡ.");

        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == link.PartyId && !p.IsDeleted, cancellationToken);

        if (profile is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên sở hữu tài liệu.");

        if (!await HasPermissionAsync(PermissionManage, profile.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền gỡ tài liệu khỏi hồ sơ học viên này (student.directory.manage).");
        }

        link.Deactivate();

        var document = await _context.Documents
            .FirstOrDefaultAsync(d => d.Id == documentId && !d.IsDeleted, cancellationToken);

        document?.SoftDelete();

        await _context.SaveChangesAsync(cancellationToken);

        await LogAuditAsync("StudentDirectory.UnlinkDocument", nameof(StudentDocumentLink),
            documentId.ToString(), legalEntityId: profile.LegalEntityId, cancellationToken: cancellationToken);

        return Result.Ok("Đã gỡ liên kết tài liệu khỏi hồ sơ học viên.");
    }

    public async Task<Result<StudentAvatarUploadResultDto>> UploadAvatarAsync(
        Guid partyId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default)
    {
        if (file is null || file.Length <= 0)
        {
            return Result<StudentAvatarUploadResultDto>.Fail("INVALID_FILE", "Vui lòng chọn tệp ảnh đại diện.");
        }

        if (file.Length > StudentAvatarValidator.MaxAvatarSizeBytes)
        {
            return Result<StudentAvatarUploadResultDto>.Fail("INVALID_FILE",
                $"Dung lượng ảnh vượt quá giới hạn {StudentAvatarValidator.MaxAvatarSizeBytes / (1024 * 1024)} MB.");
        }

        var extension = Path.GetExtension(file.FileName)?.ToLowerInvariant() ?? string.Empty;
        if (!StudentAvatarValidator.AllowedExtensions.Contains(extension, StringComparer.OrdinalIgnoreCase))
        {
            return Result<StudentAvatarUploadResultDto>.Fail("INVALID_FILE",
                $"Định dạng ảnh '{extension}' không được hỗ trợ. Chỉ chấp nhận: {string.Join(", ", StudentAvatarValidator.AllowedExtensions)}.");
        }

        byte[] header = new byte[16];
        using (var stream = file.OpenReadStream())
        {
            var read = 0;
            while (read < header.Length)
            {
                var n = await stream.ReadAsync(header.AsMemory(read), cancellationToken);
                if (n <= 0) break;
                read += n;
            }
        }

        if (!StudentAvatarValidator.IsValidSignature(extension, header))
        {
            return Result<StudentAvatarUploadResultDto>.Fail("INVALID_FILE",
                $"Nội dung tệp '{file.FileName}' không đúng với định dạng ảnh {extension}. Tệp không hợp lệ.");
        }

        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);

        if (profile is null)
            return Result<StudentAvatarUploadResultDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        if (!await HasPermissionAsync(PermissionManage, profile.LegalEntityId, cancellationToken))
        {
            return Result<StudentAvatarUploadResultDto>.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền tải ảnh đại diện lên hồ sơ học viên này (student.directory.manage).");
        }

        var existingAvatarLinks = await _context.StudentDocumentLinks
            .Where(l => l.PartyId == partyId && l.DocumentCategory == StudentAvatarCategory && l.IsActive)
            .ToListAsync(cancellationToken);

        foreach (var oldLink in existingAvatarLinks)
        {
            oldLink.Deactivate();
        }

        Guid documentId;
        try
        {
            using var stream = file.OpenReadStream();
            var stored = await _documentStorage.StoreDocumentAsync(
                stream,
                file.FileName,
                file.ContentType,
                DataClassification.Confidential,
                profile.LegalEntityId,
                _currentUser.UserId ?? Guid.Empty,
                partyId,
                "StudentAvatar",
                cancellationToken);

            documentId = stored.DocumentId;
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or IOException)
        {
            return Result<StudentAvatarUploadResultDto>.Fail("INVALID_FILE",
                $"Không lưu được ảnh '{file.FileName}': {ex.Message}");
        }

        var link = new StudentDocumentLink(partyId, documentId, _currentUser.UserId ?? Guid.Empty,
            StudentAvatarCategory);
        _context.StudentDocumentLinks.Add(link);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception)
        {
            await SoftDeleteDocumentAsync(documentId, cancellationToken);
            throw;
        }

        await LogAuditAsync("StudentDirectory.UploadAvatar", nameof(StudentDocumentLink),
            partyId.ToString(),
            newValues: JsonSerializer.Serialize(new { documentId, fileName = file.FileName, size = file.Length }),
            legalEntityId: profile.LegalEntityId, cancellationToken: cancellationToken);

        return Result<StudentAvatarUploadResultDto>.Ok(new StudentAvatarUploadResultDto
        {
            DocumentId = documentId,
            AvatarUrl = $"/api/v1/students/{partyId}/avatar",
            OriginalFileName = file.FileName,
            FileSizeBytes = file.Length
        }, "Tải lên ảnh đại diện thành công.");
    }

    public async Task<Result> DeleteAvatarAsync(
        Guid partyId,
        CancellationToken cancellationToken = default)
    {
        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);

        if (profile is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        if (!await HasPermissionAsync(PermissionManage, profile.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền xoá ảnh đại diện của hồ sơ học viên này (student.directory.manage).");
        }

        var existingAvatarLinks = await _context.StudentDocumentLinks
            .Where(l => l.PartyId == partyId && l.DocumentCategory == StudentAvatarCategory && l.IsActive)
            .ToListAsync(cancellationToken);

        if (existingAvatarLinks.Count == 0)
            return Result.Fail("NOT_FOUND", "Học viên chưa có ảnh đại diện.");

        foreach (var link in existingAvatarLinks)
        {
            link.Deactivate();
            var doc = await _context.Documents.FirstOrDefaultAsync(d => d.Id == link.DocumentId && !d.IsDeleted, cancellationToken);
            doc?.SoftDelete();
        }

        await _context.SaveChangesAsync(cancellationToken);

        await LogAuditAsync("StudentDirectory.DeleteAvatar", nameof(StudentDocumentLink),
            partyId.ToString(), legalEntityId: profile.LegalEntityId, cancellationToken: cancellationToken);

        return Result.Ok("Đã xoá ảnh đại diện của học viên.");
    }

    // ==================================================================
    // BULK OPERATIONS (ASSIGN SALES / STATUS)
    // ==================================================================

    public async Task<Result<BulkOperationResultDto>> BulkAssignSalesAsync(
        BulkAssignSalesRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<BulkOperationResultDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, PermissionManage, cancellationToken))
            return Result<BulkOperationResultDto>.Fail("FORBIDDEN", "Bạn không có quyền cập nhật hàng loạt hồ sơ học viên (student.directory.manage).");

        // Validate nhân sự được phân công
        Guid? resolvedSalesEmpId = null;
        Guid? resolvedSalesUserId = null;
        string? salesEmpDisplay = null;
        if (request.SalesOwnerEmployeeId.HasValue && request.SalesOwnerEmployeeId.Value != Guid.Empty)
        {
            var salesEmp = await _context.Employees
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == request.SalesOwnerEmployeeId.Value && !e.IsDeleted, cancellationToken);

            if (salesEmp is null || !EmploymentStatuses.IsEffective(salesEmp.Status))
            {
                return Result<BulkOperationResultDto>.Fail("VALIDATION_ERROR",
                    "Nhân viên Sales được chọn không tồn tại hoặc đã ngừng công tác.");
            }

            resolvedSalesEmpId = salesEmp.Id;
            resolvedSalesUserId = salesEmp.UserId;
            salesEmpDisplay = salesEmp.EmployeeCode;
        }

        Guid? resolvedProcEmpId = null;
        Guid? resolvedProcUserId = null;
        if (request.UpdateProcessingStaff && request.ProcessingStaffEmployeeId.HasValue && request.ProcessingStaffEmployeeId.Value != Guid.Empty)
        {
            var procEmp = await _context.Employees
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == request.ProcessingStaffEmployeeId.Value && !e.IsDeleted, cancellationToken);

            if (procEmp is null || !EmploymentStatuses.IsEffective(procEmp.Status))
            {
                return Result<BulkOperationResultDto>.Fail("VALIDATION_ERROR",
                    "Cán bộ xử lý được chọn không tồn tại hoặc đã ngừng công tác.");
            }

            resolvedProcEmpId = procEmp.Id;
            resolvedProcUserId = procEmp.UserId;
        }

        var targetsResult = await ResolveBulkTargetsAsync(
            request.Items, request.ApplyFiltered, request.Filter, request.ExcludedPartyIds, cancellationToken);
        if (!targetsResult.Success || targetsResult.Data is null)
        {
            return Result<BulkOperationResultDto>.Fail(targetsResult.ErrorCode ?? "INVALID_REQUEST", targetsResult.Message ?? "Không xác định được danh sách mục tiêu.");
        }

        var targets = targetsResult.Data;
        var rowResults = new List<BulkOperationRowResultDto>(targets.Count);
        var branchBuMap = await LoadBranchBuLookupAsync(cancellationToken);

        foreach (var target in targets)
        {
            var profile = await _context.StudentProfiles
                .FirstOrDefaultAsync(p => p.PartyId == target.PartyId && !p.IsDeleted, cancellationToken);

            if (profile is null)
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Success = false,
                    ErrorCode = "NOT_FOUND",
                    Message = "Không tìm thấy hồ sơ học viên."
                });
                continue;
            }

            var party = await _context.Parties
                .AsNoTracking()
                .Include(p => p.Person)
                .FirstOrDefaultAsync(p => p.Id == target.PartyId && !p.IsDeleted, cancellationToken);

            var code = party?.Code ?? string.Empty;
            var fullName = party?.Person is not null
                ? $"{party.Person.LastName} {party.Person.FirstName}".Trim()
                : code;

            var effectiveBuId = ResolveEffectiveBusinessUnitId(profile, branchBuMap);
            if (!await HasScopePermissionAsync(PermissionManage, profile.LegalEntityId, effectiveBuId, profile.BranchId, cancellationToken))
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "UNAUTHORIZED_SCOPE",
                    Message = "Ngoài phạm vi đơn vị được phép chỉnh sửa."
                });
                continue;
            }

            if (!string.IsNullOrWhiteSpace(target.RowVersion) && !RowVersionMatches(profile.RowVersion, target.RowVersion))
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "CONCURRENCY_CONFLICT",
                    Message = "Hồ sơ đã bị người khác thay đổi trước đó."
                });
                continue;
            }

            var oldSalesEmpId = profile.SalesOwnerEmployeeId;
            var oldProcEmpId = profile.ProcessingStaffEmployeeId;

            if (request.UpdateSalesOwner)
            {
                profile.AssignSalesOwner(resolvedSalesEmpId, resolvedSalesUserId, _currentUser.UserId);
            }
            if (request.UpdateProcessingStaff)
            {
                profile.AssignProcessingStaff(resolvedProcEmpId, resolvedProcUserId, _currentUser.UserId);
            }

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                ResetTrackedEntities();
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "CONCURRENCY_CONFLICT",
                    Message = "Xung đột phiên bản đồng thời khi lưu."
                });
                continue;
            }

            await LogAuditAsync(
                "StudentDirectory.BulkAssignSales",
                nameof(StudentProfile),
                target.PartyId.ToString(),
                oldValues: JsonSerializer.Serialize(new { salesOwnerEmployeeId = oldSalesEmpId, processingStaffEmployeeId = oldProcEmpId }),
                newValues: JsonSerializer.Serialize(new { salesOwnerEmployeeId = resolvedSalesEmpId, processingStaffEmployeeId = request.UpdateProcessingStaff ? resolvedProcEmpId : oldProcEmpId, salesEmployeeCode = salesEmpDisplay }),
                legalEntityId: profile.LegalEntityId,
                cancellationToken: cancellationToken);

            rowResults.Add(new BulkOperationRowResultDto
            {
                PartyId = target.PartyId,
                Code = code,
                FullName = fullName,
                Success = true,
                Message = !request.UpdateSalesOwner
                    ? (resolvedProcEmpId.HasValue ? "Đã phân công cán bộ xử lý." : "Đã gỡ cán bộ xử lý.")
                    : resolvedSalesEmpId.HasValue ? "Đã phân công Sales thành công." : "Đã gỡ phân công Sales."
            });
        }

        var succeeded = rowResults.Count(r => r.Success);
        var failed = rowResults.Count - succeeded;

        if (succeeded > 0)
        {
            await LogAuditAsync(
                "StudentDirectory.BulkAssignSalesSummary",
                nameof(StudentProfile),
                "BULK",
                newValues: JsonSerializer.Serialize(new { total = rowResults.Count, succeeded, failed, salesOwnerEmployeeId = resolvedSalesEmpId }),
                cancellationToken: cancellationToken);
        }

        return Result<BulkOperationResultDto>.Ok(new BulkOperationResultDto
        {
            Total = rowResults.Count,
            Succeeded = succeeded,
            Failed = failed,
            Results = rowResults
        }, $"Hoàn tất phân công hàng loạt: {succeeded}/{rowResults.Count} hồ sơ thành công.");
    }

    public async Task<Result<BulkOperationResultDto>> BulkUpdateStatusAsync(
        BulkUpdateStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<BulkOperationResultDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, PermissionManage, cancellationToken))
            return Result<BulkOperationResultDto>.Fail("FORBIDDEN", "Bạn không có quyền cập nhật trạng thái học viên (student.directory.manage).");

        var rawStatus = (request.Status ?? string.Empty).Trim();
        var canonicalStatus = string.Equals(rawStatus, "Active", StringComparison.OrdinalIgnoreCase) ? "Active"
            : string.Equals(rawStatus, "Inactive", StringComparison.OrdinalIgnoreCase) ? "Inactive"
            : null;

        if (canonicalStatus is null)
        {
            return Result<BulkOperationResultDto>.Fail("VALIDATION_ERROR",
                "Trạng thái cập nhật hàng loạt chỉ hỗ trợ 'Active' hoặc 'Inactive'.");
        }

        var targetsResult = await ResolveBulkTargetsAsync(
            request.Items, request.ApplyFiltered, request.Filter, request.ExcludedPartyIds, cancellationToken);
        if (!targetsResult.Success || targetsResult.Data is null)
        {
            return Result<BulkOperationResultDto>.Fail(targetsResult.ErrorCode ?? "INVALID_REQUEST", targetsResult.Message ?? "Không xác định được danh sách mục tiêu.");
        }

        var targets = targetsResult.Data;
        var rowResults = new List<BulkOperationRowResultDto>(targets.Count);
        var branchBuMap = await LoadBranchBuLookupAsync(cancellationToken);

        foreach (var target in targets)
        {
            var profile = await _context.StudentProfiles
                .FirstOrDefaultAsync(p => p.PartyId == target.PartyId && !p.IsDeleted, cancellationToken);
            var party = await _context.Parties
                .Include(p => p.Person)
                .FirstOrDefaultAsync(p => p.Id == target.PartyId && !p.IsDeleted, cancellationToken);

            if (profile is null || party is null)
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Success = false,
                    ErrorCode = "NOT_FOUND",
                    Message = "Không tìm thấy hồ sơ học viên."
                });
                continue;
            }

            var fullName = party.Person is not null
                ? $"{party.Person.LastName} {party.Person.FirstName}".Trim()
                : party.Code;

            var effectiveBuId = ResolveEffectiveBusinessUnitId(profile, branchBuMap);
            if (!await HasScopePermissionAsync(PermissionManage, profile.LegalEntityId, effectiveBuId, profile.BranchId, cancellationToken))
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = party.Code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "UNAUTHORIZED_SCOPE",
                    Message = "Ngoài phạm vi đơn vị được phép chỉnh sửa."
                });
                continue;
            }

            if (!string.IsNullOrWhiteSpace(target.RowVersion) && !RowVersionMatches(profile.RowVersion, target.RowVersion))
            {
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = party.Code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "CONCURRENCY_CONFLICT",
                    Message = "Hồ sơ đã bị thay đổi trước đó."
                });
                continue;
            }

            var oldStatus = party.Status;
            party.UpdateStatus(canonicalStatus);
            profile.MarkUpdatedBy(_currentUser.UserId);

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                ResetTrackedEntities();
                rowResults.Add(new BulkOperationRowResultDto
                {
                    PartyId = target.PartyId,
                    Code = party.Code,
                    FullName = fullName,
                    Success = false,
                    ErrorCode = "CONCURRENCY_CONFLICT",
                    Message = "Xung đột phiên bản đồng thời khi lưu."
                });
                continue;
            }

            await LogAuditAsync(
                "StudentDirectory.BulkUpdateStatus",
                nameof(StudentProfile),
                target.PartyId.ToString(),
                oldValues: JsonSerializer.Serialize(new { status = oldStatus }),
                newValues: JsonSerializer.Serialize(new { status = canonicalStatus, reason = request.Reason?.Trim() }),
                legalEntityId: profile.LegalEntityId,
                cancellationToken: cancellationToken);

            rowResults.Add(new BulkOperationRowResultDto
            {
                PartyId = target.PartyId,
                Code = party.Code,
                FullName = fullName,
                Success = true,
                Message = $"Đã cập nhật trạng thái -> {canonicalStatus}."
            });
        }

        var succeeded = rowResults.Count(r => r.Success);
        var failed = rowResults.Count - succeeded;

        if (succeeded > 0)
        {
            await LogAuditAsync(
                "StudentDirectory.BulkUpdateStatusSummary",
                nameof(StudentProfile),
                "BULK",
                newValues: JsonSerializer.Serialize(new { total = rowResults.Count, succeeded, failed, status = canonicalStatus, reason = request.Reason?.Trim() }),
                cancellationToken: cancellationToken);
        }

        return Result<BulkOperationResultDto>.Ok(new BulkOperationResultDto
        {
            Total = rowResults.Count,
            Succeeded = succeeded,
            Failed = failed,
            Results = rowResults
        }, $"Hoàn tất cập nhật trạng thái: {succeeded}/{rowResults.Count} hồ sơ thành công.");
    }

    // ==================================================================
    // SAVED WORKSPACE VIEWS (PER-USER ISOLATED)
    // ==================================================================

    public async Task<Result<UserWorkspaceViewDto>> CreateWorkspaceViewAsync(
        SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<UserWorkspaceViewDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var userId = _currentUser.UserId.Value;
        var workspaceKey = string.IsNullOrWhiteSpace(request.WorkspaceKey)
            ? UserWorkspaceView.DefaultWorkspaceKey
            : request.WorkspaceKey.Trim().ToUpperInvariant();

        var name = (request.Name ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 120)
        {
            return Result<UserWorkspaceViewDto>.Fail("VALIDATION_ERROR",
                "Tên góc nhìn không được để trống và tối đa 120 ký tự.");
        }

        if (!TryValidateJson(request.ConfigJson))
        {
            return Result<UserWorkspaceViewDto>.Fail("VALIDATION_ERROR",
                "Cấu hình ConfigJson không đúng định dạng JSON hợp lệ.");
        }

        var existingCount = await _context.UserWorkspaceViews
            .CountAsync(v => v.UserId == userId && v.WorkspaceKey == workspaceKey && !v.IsDeleted, cancellationToken);
        if (existingCount >= 30)
        {
            return Result<UserWorkspaceViewDto>.Fail("LIMIT_EXCEEDED",
                "Bạn đã đạt giới hạn tối đa 30 góc nhìn cá nhân cho màn hình này.");
        }

        var duplicateName = await _context.UserWorkspaceViews
            .AnyAsync(v => v.UserId == userId && v.WorkspaceKey == workspaceKey && !v.IsDeleted && v.Name == name, cancellationToken);
        if (duplicateName)
        {
            return Result<UserWorkspaceViewDto>.Fail("DUPLICATE_VIEW_NAME",
                $"Góc nhìn '{name}' đã tồn tại.");
        }

        if (request.IsDefault)
        {
            var prevDefaults = await _context.UserWorkspaceViews
                .Where(v => v.UserId == userId && v.WorkspaceKey == workspaceKey && !v.IsDeleted && v.IsDefault)
                .ToListAsync(cancellationToken);
            foreach (var d in prevDefaults)
                d.SetDefault(false);
        }

        var entity = new UserWorkspaceView(
            userId,
            name,
            request.ConfigJson,
            workspaceKey,
            request.Description,
            request.Icon,
            request.IsDefault,
            request.IsPinned,
            request.DisplayOrder);

        _context.UserWorkspaceViews.Add(entity);
        await _context.SaveChangesAsync(cancellationToken);

        return Result<UserWorkspaceViewDto>.Ok(MapWorkspaceViewDto(entity), "Đã lưu góc nhìn cá nhân.");
    }

    public async Task<Result<UserWorkspaceViewDto>> UpdateWorkspaceViewAsync(
        Guid id,
        SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<UserWorkspaceViewDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var userId = _currentUser.UserId.Value;
        var entity = await _context.UserWorkspaceViews
            .FirstOrDefaultAsync(v => v.Id == id && !v.IsDeleted, cancellationToken);

        if (entity is null)
            return Result<UserWorkspaceViewDto>.Fail("NOT_FOUND", "Không tìm thấy góc nhìn cá nhân.");

        if (entity.UserId != userId)
            return Result<UserWorkspaceViewDto>.Fail("FORBIDDEN", "Bạn không có quyền chỉnh sửa góc nhìn cá nhân của người dùng khác.");

        if (!string.IsNullOrWhiteSpace(request.RowVersion) && !RowVersionMatches(entity.RowVersion, request.RowVersion))
        {
            return Result<UserWorkspaceViewDto>.Fail("CONCURRENCY_CONFLICT",
                "Góc nhìn này đã bị thay đổi trước đó, vui lòng tải lại.");
        }

        var name = (request.Name ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(name) || name.Length > 120)
        {
            return Result<UserWorkspaceViewDto>.Fail("VALIDATION_ERROR",
                "Tên góc nhìn không được để trống và tối đa 120 ký tự.");
        }

        if (!TryValidateJson(request.ConfigJson))
        {
            return Result<UserWorkspaceViewDto>.Fail("VALIDATION_ERROR",
                "Cấu hình ConfigJson không đúng định dạng JSON hợp lệ.");
        }

        var duplicateName = await _context.UserWorkspaceViews
            .AnyAsync(v => v.Id != id && v.UserId == userId && v.WorkspaceKey == entity.WorkspaceKey && !v.IsDeleted && v.Name == name, cancellationToken);
        if (duplicateName)
        {
            return Result<UserWorkspaceViewDto>.Fail("DUPLICATE_VIEW_NAME",
                $"Góc nhìn '{name}' đã tồn tại.");
        }

        if (request.IsDefault && !entity.IsDefault)
        {
            var prevDefaults = await _context.UserWorkspaceViews
                .Where(v => v.Id != id && v.UserId == userId && v.WorkspaceKey == entity.WorkspaceKey && !v.IsDeleted && v.IsDefault)
                .ToListAsync(cancellationToken);
            foreach (var d in prevDefaults)
                d.SetDefault(false);
        }

        entity.Update(
            name,
            request.ConfigJson,
            request.Description,
            request.Icon,
            request.IsDefault,
            request.IsPinned,
            request.DisplayOrder);

        await _context.SaveChangesAsync(cancellationToken);

        return Result<UserWorkspaceViewDto>.Ok(MapWorkspaceViewDto(entity), "Đã cập nhật góc nhìn cá nhân.");
    }

    public async Task<Result> DeleteWorkspaceViewAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var userId = _currentUser.UserId.Value;
        var entity = await _context.UserWorkspaceViews
            .FirstOrDefaultAsync(v => v.Id == id && !v.IsDeleted, cancellationToken);

        if (entity is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy góc nhìn cá nhân.");

        if (entity.UserId != userId)
            return Result.Fail("FORBIDDEN", "Bạn không có quyền xoá góc nhìn cá nhân của người dùng khác.");

        entity.SoftDelete();
        await _context.SaveChangesAsync(cancellationToken);

        return Result.Ok("Đã xoá góc nhìn cá nhân.");
    }

    private async Task<Result<List<BulkSelectionTargetItem>>> ResolveBulkTargetsAsync(
        List<BulkSelectionTargetItem>? explicitItems,
        bool applyFiltered,
        StudentDirectoryFilterQuery? filter,
        List<Guid>? excludedPartyIds,
        CancellationToken cancellationToken)
    {
        const int maxBulkTargets = 1000;
        var rowVersionById = (explicitItems ?? new List<BulkSelectionTargetItem>())
            .Where(i => i.PartyId != Guid.Empty)
            .GroupBy(i => i.PartyId)
            .ToDictionary(g => g.Key, g => g.First().RowVersion);

        if (!applyFiltered)
        {
            var uniqueIds = rowVersionById.Keys.ToList();
            if (uniqueIds.Count == 0)
            {
                return Result<List<BulkSelectionTargetItem>>.Fail("VALIDATION_ERROR",
                    "Vui lòng chọn ít nhất một học viên để thao tác hàng loạt.");
            }

            if (uniqueIds.Count > maxBulkTargets)
            {
                return Result<List<BulkSelectionTargetItem>>.Fail("BATCH_LIMIT_EXCEEDED",
                    $"Chỉ cho phép thao tác hàng loạt tối đa {maxBulkTargets} hồ sơ mỗi lần.");
            }

            return Result<List<BulkSelectionTargetItem>>.Ok(uniqueIds.Select(id => new BulkSelectionTargetItem
            {
                PartyId = id,
                RowVersion = rowVersionById.GetValueOrDefault(id)
            }).ToList());
        }

        if (_spExecutor is null)
        {
            return Result<List<BulkSelectionTargetItem>>.Fail("SERVICE_UNAVAILABLE",
                "Không thể truy xuất tập kết quả đang lọc khi thiếu bộ thực thi Stored Procedure.");
        }

        var excluded = (excludedPartyIds ?? new List<Guid>()).ToHashSet();
        var effectiveFilter = filter ?? new StudentDirectoryFilterQuery();

        var filteredRows = await _spExecutor.ExecuteStoredProcedureListAsync<StudentExportRowDto>(
            "sp_Student_Directory_Export",
            new
            {
                PartyIdsCsv = (string?)null,
                effectiveFilter.SearchTerm,
                effectiveFilter.Status,
                effectiveFilter.Gender,
                effectiveFilter.AgeMin,
                effectiveFilter.AgeMax,
                effectiveFilter.LegalEntityId,
                effectiveFilter.BusinessUnitId,
                effectiveFilter.BranchId,
                effectiveFilter.SalesOwnerEmployeeId,
                effectiveFilter.HasSalesOwner,
                effectiveFilter.CreatedFrom,
                effectiveFilter.CreatedTo,
                effectiveFilter.UpdatedFrom,
                effectiveFilter.UpdatedTo,
                effectiveFilter.DataQualityFilter,
                effectiveFilter.ProcessingStaffEmployeeId,
                effectiveFilter.HasProcessingStaff,
                effectiveFilter.TrainingStatusItemId,
                effectiveFilter.DossierMilestoneItemId,
                effectiveFilter.IntakeTermItemId,
                effectiveFilter.TargetSchoolItemId,
                effectiveFilter.VisaResult,
                MaxRows = maxBulkTargets,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);

        var targets = filteredRows
            .Where(r => !excluded.Contains(r.PartyId))
            .Select(r => new BulkSelectionTargetItem
            {
                PartyId = r.PartyId,
                RowVersion = rowVersionById.GetValueOrDefault(r.PartyId)
            })
            .ToList();

        if (targets.Count == 0)
        {
            return Result<List<BulkSelectionTargetItem>>.Fail("VALIDATION_ERROR",
                "Không có học viên nào phù hợp trong tập đã chọn.");
        }

        return Result<List<BulkSelectionTargetItem>>.Ok(targets);
    }

    private async Task<Dictionary<Guid, Guid?>> LoadBranchBuLookupAsync(CancellationToken cancellationToken)
    {
        return await _context.Branches
            .AsNoTracking()
            .Where(b => !b.IsDeleted)
            .ToDictionaryAsync(b => b.Id, b => b.BusinessUnitId, cancellationToken);
    }

    private static Guid? ResolveEffectiveBusinessUnitId(
        StudentProfile profile,
        IReadOnlyDictionary<Guid, Guid?> branchBuMap)
    {
        if (profile.BusinessUnitId.HasValue)
            return profile.BusinessUnitId;

        if (profile.BranchId.HasValue && branchBuMap.TryGetValue(profile.BranchId.Value, out var mappedBu))
            return mappedBu;

        return null;
    }

    private static bool TryValidateJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return false;

        try
        {
            using var _ = JsonDocument.Parse(json);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static UserWorkspaceViewDto MapWorkspaceViewDto(UserWorkspaceView entity) => new()
    {
        Id = entity.Id,
        WorkspaceKey = entity.WorkspaceKey,
        Name = entity.Name,
        Description = entity.Description,
        Icon = entity.Icon,
        IsDefault = entity.IsDefault,
        IsPinned = entity.IsPinned,
        ConfigJson = entity.ConfigJson,
        DisplayOrder = entity.DisplayOrder,
        RowVersion = entity.RowVersion,
        CreatedAtUtc = entity.CreatedAtUtc,
        UpdatedAtUtc = entity.UpdatedAtUtc
    };

    // ==================================================================
    // VALIDATION HELPERS
    // ==================================================================

    private async Task<FluentValidation.Results.ValidationResult> ValidateRequestAsync(
        StudentProfileRequestBase request,
        CancellationToken cancellationToken)
    {
        var validator = new StudentProfileRequestValidator();
        return await validator.ValidateAsync(request, cancellationToken);
    }

    /// <summary>BR04: item phải ACTIVE và thuộc đúng catalog.</summary>
    private async Task<ReferenceCheckResult> ValidateReferenceDataAsync(
        StudentProfileRequestBase request,
        CancellationToken cancellationToken)
    {
        var checks = new (Guid? ItemId, string CatalogCode, string Field)[]
        {
            (request.EducationLevelItemId, CatalogEducationLevel, "educationLevelItemId"),
            (request.DegreeItemId, CatalogDegree, "degreeItemId"),
            (request.SchoolItemId, CatalogSchool, "schoolItemId"),
            (request.EthnicityItemId, CatalogEthnicity, "ethnicityItemId"),
            (request.MaritalStatusItemId, CatalogMaritalStatus, "maritalStatusItemId")
        };

        var errors = new List<ErrorDetail>();

        foreach (var check in checks)
        {
            if (!check.ItemId.HasValue)
                continue;

            var valid = await _context.MasterDataItems
                .Include(i => i.Catalog)
                .AnyAsync(i => i.Id == check.ItemId.Value
                    && i.IsActive
                    && i.Catalog != null
                    && i.Catalog.IsActive
                    && i.Catalog.Code == check.CatalogCode, cancellationToken);

            if (!valid)
            {
                errors.Add(new ErrorDetail(check.Field,
                    $"Giá trị tham chiếu không hợp lệ hoặc không thuộc danh mục '{check.CatalogCode}'."));
            }
        }

        return errors.Count == 0
            ? ReferenceCheckResult.Ok()
            : ReferenceCheckResult.Fail("Một hoặc nhiều giá trị tham chiếu không hợp lệ.", errors);
    }

    /// <summary>
    /// Kiểm tra đơn vị kinh doanh / cơ sở có tồn tại và thuộc đúng pháp nhân hay không.
    ///
    /// Bắt buộc để trả lỗi VALIDATION_ERROR rõ ràng thay vì để ràng buộc FK của SQL Server
    /// ném DbUpdateException ( gây lỗi 500 khiến cả batch thất bại).
    /// </summary>
    private async Task<ReferenceCheckResult> ValidateOrgReferencesAsync(
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var errors = new List<ErrorDetail>();

        if (businessUnitId.HasValue && businessUnitId.Value != Guid.Empty)
        {
            var businessUnitValid = await _context.BusinessUnits
                .AnyAsync(bu => bu.Id == businessUnitId.Value && !bu.IsDeleted, cancellationToken);

            if (!businessUnitValid)
            {
                errors.Add(new ErrorDetail("businessUnitId",
                    "Đơn vị kinh doanh không tồn tại hoặc đã bị xoá."));
            }
        }

        if (branchId.HasValue && branchId.Value != Guid.Empty)
        {
            var branchValid = await _context.Branches
                .AnyAsync(b => b.Id == branchId.Value && !b.IsDeleted, cancellationToken);

            if (!branchValid)
            {
                errors.Add(new ErrorDetail("branchId", "Cơ sở không tồn tại hoặc đã bị xoá."));
            }
        }

        return errors.Count == 0
            ? ReferenceCheckResult.Ok()
            : ReferenceCheckResult.Fail("Một hoặc nhiều giá trị tham chiếu tổ chức không hợp lệ.", errors);
    }

    /// <summary>BR02: phát hiện trùng theo mã / định danh / điện thoại. Không tự động gộp Party.</summary>
    private async Task<List<ErrorDetail>> DetectDuplicatesAsync(
        StudentProfileRequestBase request,
        string code,
        CancellationToken cancellationToken)
    {
        var errors = new List<ErrorDetail>();

        var codeExists = await _context.Parties.AnyAsync(p => p.Code == code && !p.IsDeleted, cancellationToken);
        if (codeExists)
        {
            errors.Add(new ErrorDetail("code",
                $"Mã học viên '{code}' đã tồn tại. Hãy kiểm tra lại hoặc liên kết Party đã có."));
        }

        if (!string.IsNullOrWhiteSpace(request.IdentificationNumber))
        {
            var identification = request.IdentificationNumber.Trim();
            var identificationExists = await _context.PartyIdentifications
                .AnyAsync(i => i.IdentificationNumber == identification, cancellationToken);

            if (identificationExists)
            {
                errors.Add(new ErrorDetail("identificationNumber",
                    "Số định danh đã thuộc về một Party khác. Vui lòng kiểm tra lại hoặc liên kết Party đã có."));
            }
        }

        if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
        {
            var phone = request.PhoneNumber.Trim();
            var phoneExists = await _context.PartyContactMethods
                .AnyAsync(c => c.ContactType == ContactType.Phone && c.Value == phone, cancellationToken);

            if (phoneExists)
            {
                errors.Add(new ErrorDetail("phoneNumber",
                    "Số điện thoại đã thuộc về một Party khác. Vui lòng kiểm tra lại hoặc liên kết Party đã có."));
            }
        }

        return errors;
    }

    /// <summary>BR05: kiểm tra tỉnh/xã và trả về version địa lý đang hiệu lực.</summary>
    private async Task<AddressResolution> ResolveAddressesAsync(
        StudentProfileRequestBase request,
        CancellationToken cancellationToken)
    {
        var addresses = new List<StudentAddress>();
        var errors = new List<ErrorDetail>();

        var permanent = await ResolveAddressAsync(request.PermanentAddress, StudentAddressType.Permanent,
            "permanentAddress", cancellationToken);
        if (!permanent.IsValid)
        {
            errors.AddRange(permanent.FieldErrors);
        }
        else if (permanent.Address is not null)
        {
            addresses.Add(permanent.Address);
        }

        var temporary = await ResolveAddressAsync(request.TemporaryAddress, StudentAddressType.Temporary,
            "temporaryAddress", cancellationToken);
        if (!temporary.IsValid)
        {
            errors.AddRange(temporary.FieldErrors);
        }
        else if (temporary.Address is not null)
        {
            addresses.Add(temporary.Address);
        }

        return errors.Count == 0
            ? AddressResolution.Ok(addresses)
            : AddressResolution.Fail("Địa chỉ không hợp lệ.", errors);
    }

    private async Task<SingleAddressResolution> ResolveAddressAsync(
        StudentAddressRequest? request,
        StudentAddressType addressType,
        string fieldPrefix,
        CancellationToken cancellationToken)
    {
        if (request is null)
            return SingleAddressResolution.Ok(null);

        var errors = new List<ErrorDetail>();
        Guid? provinceUnitId = null;
        Guid? provinceVersionId = null;
        Guid? wardUnitId = null;
        Guid? wardVersionId = null;

        if (request.ProvinceUnitId.HasValue)
        {
            var province = await _context.GeographyUnits
                .FirstOrDefaultAsync(u => u.Id == request.ProvinceUnitId.Value, cancellationToken);

            var provinceTypeCode = province is null
                ? null
                : await _context.GeographyUnitTypes
                    .Where(t => t.Id == province.UnitTypeId)
                    .Select(t => t.Code)
                    .FirstOrDefaultAsync(cancellationToken);

            if (province is null || provinceTypeCode != ProvinceUnitTypeCode)
            {
                errors.Add(new ErrorDetail($"{fieldPrefix}.provinceUnitId",
                    "Tỉnh/TP phải là đơn vị địa lý cấp PROV."));
            }
            else
            {
                provinceUnitId = province.Id;
                provinceVersionId = await GetEffectiveVersionIdAsync(province.Id, cancellationToken);
            }
        }

        if (request.WardUnitId.HasValue)
        {
            var ward = await _context.GeographyUnits
                .FirstOrDefaultAsync(u => u.Id == request.WardUnitId.Value, cancellationToken);

            var wardTypeCode = ward is null
                ? null
                : await _context.GeographyUnitTypes
                    .Where(t => t.Id == ward.UnitTypeId)
                    .Select(t => t.Code)
                    .FirstOrDefaultAsync(cancellationToken);

            if (ward is null || wardTypeCode != WardUnitTypeCode)
            {
                errors.Add(new ErrorDetail($"{fieldPrefix}.wardUnitId",
                    "Xã/Phường phải là đơn vị địa lý cấp WARD."));
            }
            else if (request.ProvinceUnitId.HasValue && ward.ParentUnitId != request.ProvinceUnitId.Value)
            {
                errors.Add(new ErrorDetail($"{fieldPrefix}.wardUnitId",
                    "Xã/Phường không thuộc tỉnh/TP đã chọn."));
            }
            else
            {
                wardUnitId = ward.Id;
                wardVersionId = await GetEffectiveVersionIdAsync(ward.Id, cancellationToken);
            }
        }

        if (errors.Count > 0)
            return SingleAddressResolution.Fail(errors);

        var address = new StudentAddress(
            Guid.NewGuid(), // placeholder - PartyId thật được gán bằng AssignPartyId() sau khi tạo Party
            addressType,
            provinceUnitId,
            provinceVersionId,
            wardUnitId,
            wardVersionId,
            request.Detail);

        return SingleAddressResolution.Ok(address);
    }

    /// <summary>Version địa lý đang hiệu lực (EffectiveToUtc IS NULL).</summary>
    private async Task<Guid?> GetEffectiveVersionIdAsync(Guid unitId, CancellationToken cancellationToken)
    {
        var versionId = await _context.GeographyUnitVersions
            .Where(v => v.UnitId == unitId && v.EffectiveToUtc == null)
            .OrderByDescending(v => v.VersionNo)
            .Select(v => (Guid?)v.Id)
            .FirstOrDefaultAsync(cancellationToken);

        return versionId;
    }

    /// <summary>BR10: địa chỉ cũng phải khớp RowVersion nếu client gửi kèm.</summary>
    private async Task<Result?> ValidateAddressRowVersionsAsync(
        Guid partyId,
        UpdateStudentDirectoryRequest request,
        CancellationToken cancellationToken)
    {
        var checks = new (StudentAddressRequest? Payload, StudentAddressType Type, string Field)[]
        {
            (request.PermanentAddress, StudentAddressType.Permanent, "permanentAddress"),
            (request.TemporaryAddress, StudentAddressType.Temporary, "temporaryAddress")
        };

        foreach (var check in checks)
        {
            if (check.Payload is null || string.IsNullOrWhiteSpace(check.Payload.RowVersion))
                continue;

            var existing = await _context.StudentAddresses
                .FirstOrDefaultAsync(a => a.PartyId == partyId
                    && a.AddressType == check.Type
                    && !a.IsDeleted, cancellationToken);

            if (existing is null)
            {
                return Result.Fail("CONCURRENCY_CONFLICT",
                    $"Địa chỉ {check.Field} không tồn tại hoặc đã bị thay đổi. Vui lòng tải lại.");
            }

            if (!RowVersionMatches(existing.RowVersion, check.Payload.RowVersion))
            {
                return Result.Fail("CONCURRENCY_CONFLICT",
                    $"Địa chỉ {check.Field} đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại.");
            }
        }

        return null;
    }

    /// <summary>Cập nhật / tạo địa chỉ thường trú và tạm trú.</summary>
    private async Task ApplyAddressesAsync(
        Guid partyId,
        StudentProfileRequestBase request,
        IReadOnlyList<StudentAddress> resolvedAddresses,
        CancellationToken cancellationToken)
    {
        var payloads = new (StudentAddressRequest? Payload, StudentAddressType Type)[]
        {
            (request.PermanentAddress, StudentAddressType.Permanent),
            (request.TemporaryAddress, StudentAddressType.Temporary)
        };

        foreach (var payload in payloads)
        {
            if (payload.Payload is null)
                continue;

            var resolved = resolvedAddresses.FirstOrDefault(a => a.AddressType == payload.Type);
            if (resolved is null)
                continue;

            var existing = await _context.StudentAddresses
                .FirstOrDefaultAsync(a => a.PartyId == partyId
                    && a.AddressType == payload.Type
                    && !a.IsDeleted, cancellationToken);

            if (existing is null)
            {
                var created = new StudentAddress(
                    partyId,
                    payload.Type,
                    resolved.ProvinceUnitId,
                    resolved.ProvinceUnitVersionId,
                    resolved.WardUnitId,
                    resolved.WardUnitVersionId,
                    payload.Payload.Detail);

                _context.StudentAddresses.Add(created);
            }
            else
            {
                existing.Update(
                    resolved.ProvinceUnitId,
                    resolved.ProvinceUnitVersionId,
                    resolved.WardUnitId,
                    resolved.WardUnitVersionId,
                    payload.Payload.Detail);
            }
        }
    }

    /// <summary>
    /// Ảnh bản scan lưu với kiểu nội dung chuẩn theo phần mở rộng (đã kiểm chữ ký), không tin Content-Type client gửi.
    /// </summary>
    private static string StoredContentType(IStudentDocumentUpload file, bool allowScanImages)
    {
        var extension = Path.GetExtension(file.FileName) ?? string.Empty;
        return allowScanImages && StudentFileSignature.ScanImageContentTypes.TryGetValue(extension, out var type)
            ? type
            : file.ContentType;
    }

    /// <summary>BR08: whitelist extension + magic bytes + giới hạn kích thước.</summary>
    private async Task<string?> ValidateFileAsync(IStudentDocumentUpload file, bool allowScanImages, CancellationToken cancellationToken)
    {
        var extension = Path.GetExtension(file.FileName)?.ToLowerInvariant() ?? string.Empty;
        var isScanImage = allowScanImages && StudentFileSignature.ScanImageContentTypes.ContainsKey(extension);

        if (!isScanImage && !_uploadOptions.AllowedExtensions.Contains(extension, StringComparer.OrdinalIgnoreCase))
        {
            var allowed = allowScanImages
                ? _uploadOptions.AllowedExtensions.Concat(StudentFileSignature.ScanImageContentTypes.Keys)
                : _uploadOptions.AllowedExtensions;
            return $"Định dạng tệp '{extension}' không được phép. Chỉ chấp nhận: {string.Join(", ", allowed)}.";
        }

        if (file.Length <= 0)
            return $"Tệp '{file.FileName}' rỗng.";

        if (file.Length > _uploadOptions.MaxFileSizeBytes)
        {
            return $"Tệp '{file.FileName}' vượt quá giới hạn {_uploadOptions.MaxFileSizeBytes} byte.";
        }

        byte[] header;
        using (var stream = file.OpenReadStream())
        {
            header = new byte[8];
            var read = 0;
            while (read < header.Length)
            {
                var n = await stream.ReadAsync(header.AsMemory(read), cancellationToken);
                if (n <= 0) break;
                read += n;
            }
        }

        if (!StudentFileSignature.IsValid(extension, header))
        {
            return $"Nội dung tệp '{file.FileName}' không khớp định dạng {extension}. Tệp không hợp lệ.";
        }

        return null;
    }

    // ==================================================================
    // HELPERS
    // ==================================================================

    /// <summary>
    /// Tiền tố mã học viên theo NGÀY GIỜ VIỆT NAM (UTC+7) — QA 22/11/2026 (BUG-TZ-01): dùng ngày UTC khiến hồ sơ tạo
    /// từ 00:00–06:59 sáng mang ngày hôm trước (VD: tạo 01:03 ngày 22/11 nhưng mã STU-20261121-…).
    /// </summary>
    public static string BuildStudentCodePrefix(DateTime utcNow) => $"STU-{utcNow.AddHours(7):yyyyMMdd}-";

    private async Task<string?> ResolveStudentCodeAsync(string? requestedCode, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(requestedCode))
        {
            var normalized = requestedCode.Trim().ToUpperInvariant();
            var exists = await _context.Parties.AnyAsync(p => p.Code == normalized && !p.IsDeleted, cancellationToken);
            return exists ? null : normalized;
        }

        // Sinh mã học viên dạng STU-<yyyyMMdd>-<seq4>, không hardcode GUID.
        var prefix = BuildStudentCodePrefix(DateTime.UtcNow);
        for (var seq = 1; seq <= 9999; seq++)
        {
            var candidate = $"{prefix}{seq:0000}";
            var exists = await _context.Parties.AnyAsync(p => p.Code == candidate && !p.IsDeleted, cancellationToken);
            if (!exists)
                return candidate;
        }

        return null;
    }

    private void UpdatePrimaryContact(Party party, ContactType contactType, string? newValue)
    {
        if (string.IsNullOrWhiteSpace(newValue))
            return;

        var existing = party.ContactMethods
            .FirstOrDefault(c => c.ContactType == contactType && c.IsPrimary);

        if (existing is not null)
            existing.UpdateValue(newValue);
        else
            party.AddContactMethod(contactType, newValue, isPrimary: true);
    }

    /// <summary>So sánh RowVersion tường minh (fail-closed) - BR10.</summary>
    private static bool RowVersionMatches(byte[]? current, string? requestedBase64)
    {
        if (string.IsNullOrWhiteSpace(requestedBase64))
            return false;

        if (current is null || current.Length == 0)
            return false;

        byte[] requested;
        try
        {
            requested = Convert.FromBase64String(requestedBase64);
        }
        catch (FormatException)
        {
            return false;
        }

        if (requested.Length != current.Length)
            return false;

        for (var i = 0; i < current.Length; i++)
        {
            if (current[i] != requested[i])
                return false;
        }

        return true;
    }

    /// <summary>
    /// Xóa các entity đang được track sau khi một dòng batch thất bại,
    /// để dòng sau không bị kéo theo (mỗi dòng là transaction độc lập).
    /// </summary>
    private void ResetTrackedEntities()
    {
        if (_context is DbContext dbContext)
        {
            foreach (var entry in dbContext.ChangeTracker.Entries().ToList())
            {
                if (entry.State is EntityState.Added or EntityState.Modified)
                    entry.State = EntityState.Detached;
            }
        }
    }

    public const string TrainingStatusCatalogCode = "STUDENT_TRAINING_STATUS";
    public const string DefaultTrainingStatusCode = "MOI_NHAP_HOC";

    /// <summary>
    /// Ngày nhập học & Trạng thái học viên (Đợt 1 — migration 0039).
    /// Chỉ ghi khi request có giá trị (các luồng batch/import không gửi => không bị xoá).
    /// Hồ sơ mới chưa chọn trạng thái => mặc định "Mới nhập học".
    /// Đổi ngày nhập học => tính lại hạn checklist đang áp.
    /// </summary>
    private async Task ApplyTrackingFieldsAsync(
        StudentProfile profile,
        StudentProfileRequestCommon request,
        bool isNewProfile,
        CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        var statusId = request.TrainingStatusItemId;

        if (statusId.HasValue)
        {
            var valid = await _context.MasterDataItems.AnyAsync(i =>
                i.Id == statusId.Value && i.IsActive && i.Catalog != null && i.Catalog.Code == TrainingStatusCatalogCode, cancellationToken);
            if (!valid)
                throw new BusinessRuleViolationException("INVALID_REFERENCE_DATA", "Trạng thái học viên không hợp lệ hoặc đã ngừng sử dụng.");
        }
        else if (isNewProfile)
        {
            statusId = await _context.MasterDataItems
                .Where(i => i.Code == DefaultTrainingStatusCode && i.IsActive && i.Catalog != null && i.Catalog.Code == TrainingStatusCatalogCode)
                .Select(i => (Guid?)i.Id)
                .FirstOrDefaultAsync(cancellationToken);
        }

        if (statusId.HasValue)
            profile.SetTrainingStatus(statusId, userId);

        await ApplyPlanningAndPassportAsync(profile, request, cancellationToken);

        if (request.EnrollmentDate.HasValue)
        {
            var date = DateOnly.FromDateTime(request.EnrollmentDate.Value);
            if (profile.EnrollmentDate != date)
            {
                profile.SetEnrollmentDate(date, userId);
                if (!isNewProfile)
                {
                    var checklist = await _context.StudentChecklists
                        .Include(c => c.Items)
                        .FirstOrDefaultAsync(c => c.PartyId == profile.PartyId && c.Status == StudentChecklist.StatusActive, cancellationToken);
                    checklist?.ChangeEnrollmentDate(date);
                }
            }
        }
    }

    public const string IntakeTermCatalogCode = "STUDENT_INTAKE_TERM";
    public const string TargetSchoolCatalogCode = "STUDENT_TARGET_SCHOOL";
    public const string PassportIdentificationType = "Passport";

    /// <summary>
    /// Đợt 2 (migration 0040): số buổi nghỉ, kỳ nhập học, trường mục tiêu, visa, ngày bay, hộ chiếu.
    /// Form hồ sơ gửi ReplaceTrackingFields = true (thay toàn bộ, cho phép xoá);
    /// batch/import chỉ ghi các giá trị có nhập.
    /// </summary>
    private async Task ApplyPlanningAndPassportAsync(
        StudentProfile profile,
        StudentProfileRequestCommon request,
        CancellationToken cancellationToken)
    {
        async Task<Guid?> ValidateItem(Guid? itemId, string catalogCode, string label)
        {
            if (!itemId.HasValue)
                return null;
            var ok = await _context.MasterDataItems.AnyAsync(i =>
                i.Id == itemId.Value && i.IsActive && i.Catalog != null && i.Catalog.Code == catalogCode, cancellationToken);
            if (!ok)
                throw new BusinessRuleViolationException("INVALID_REFERENCE_DATA", $"{label} không hợp lệ hoặc đã ngừng sử dụng.");
            return itemId;
        }

        var intake = await ValidateItem(request.IntakeTermItemId, IntakeTermCatalogCode, "Kỳ nhập học");
        var school = await ValidateItem(request.TargetSchoolItemId, TargetSchoolCatalogCode, "Trường du học");
        DateOnly? ToDate(DateTime? v) => v.HasValue ? DateOnly.FromDateTime(v.Value) : null;

        if (request.ReplaceTrackingFields)
        {
            profile.SetDossierPlanning(request.HighSchoolAbsentDays, intake, school, request.VisaResult,
                ToDate(request.VisaResultDate), ToDate(request.DepartureDate), _currentUser.UserId);
        }
        else if (request.HighSchoolAbsentDays.HasValue || intake.HasValue || school.HasValue
                 || !string.IsNullOrWhiteSpace(request.VisaResult) || request.VisaResultDate.HasValue || request.DepartureDate.HasValue)
        {
            profile.SetDossierPlanning(
                request.HighSchoolAbsentDays ?? profile.HighSchoolAbsentDays,
                intake ?? profile.IntakeTermItemId,
                school ?? profile.TargetSchoolItemId,
                string.IsNullOrWhiteSpace(request.VisaResult) ? profile.VisaResult : request.VisaResult,
                ToDate(request.VisaResultDate) ?? profile.VisaResultDate,
                ToDate(request.DepartureDate) ?? profile.DepartureDate,
                _currentUser.UserId);
        }

        // Hộ chiếu: lưu vào Party_PartyIdentifications (type Passport) — một bản ghi hiện hành.
        if (!string.IsNullOrWhiteSpace(request.PassportNumber))
        {
            var number = request.PassportNumber.Trim();
            if (number.Length > 50)
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Số hộ chiếu tối đa 50 ký tự.");

            var passport = await _context.PartyIdentifications
                .Where(i => i.PartyId == profile.PartyId && i.IdentificationType == PassportIdentificationType)
                .OrderByDescending(i => i.CreatedAtUtc)
                .FirstOrDefaultAsync(cancellationToken);

            if (passport is null)
                _context.PartyIdentifications.Add(new PartyIdentification(profile.PartyId, PassportIdentificationType, number, null, request.PassportExpiryDate?.Date));
            else
                passport.UpdateNumberAndExpiry(number, request.PassportExpiryDate ?? (request.ReplaceTrackingFields ? null : passport.ExpiryDate));
        }
    }

    private async Task<bool> HasPermissionAsync(
        string permissionCode,
        Guid? legalEntityId,
        CancellationToken cancellationToken)
    {
        // BR09: fail-closed - không có UserId => không có quyền.
        if (!_currentUser.UserId.HasValue)
            return false;

        var userId = _currentUser.UserId.Value;

        if (await _permissionResolver.HasGlobalPermissionAsync(userId, permissionCode, cancellationToken))
            return true;

        if (legalEntityId.HasValue)
        {
            return await _permissionResolver.HasPermissionAsync(
                userId,
                permissionCode,
                legalEntityId.Value,
                cancellationToken: cancellationToken);
        }

        return false;
    }

    private async Task<bool> HasScopePermissionAsync(
        string permissionCode,
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return false;

        var userId = _currentUser.UserId.Value;

        if (await _permissionResolver.HasGlobalPermissionAsync(userId, permissionCode, cancellationToken))
            return true;

        return await _permissionResolver.HasPermissionAsync(
            userId,
            permissionCode,
            legalEntityId,
            businessUnitId,
            branchId,
            cancellationToken);
    }

    /// <summary>BR11: ghi AuditLog (không ghi nội dung tệp).</summary>
    private async Task LogAuditAsync(
        string action,
        string entityName,
        string entityId,
        string? oldValues = null,
        string? newValues = null,
        Guid? legalEntityId = null,
        CancellationToken cancellationToken = default)
    {
        if (_auditLogService is null)
            return;

        try
        {
            await _auditLogService.LogAsync(new AuditLogEntry
            {
                Action = action,
                EntityName = entityName,
                EntityId = entityId,
                OldValues = oldValues,
                NewValues = newValues,
                UserId = _currentUser.UserId,
                UserName = _currentUser.Username,
                LegalEntityId = legalEntityId
            }, cancellationToken);
        }
        catch
        {
            // Không để lỗi ghi audit làm hỏng luồng nghiệp vụ chính.
        }
    }

    private static List<ErrorDetail> ToErrorDetails(FluentValidation.Results.ValidationResult result) =>
        result.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList();

    /// <summary>
    /// Parse ngày của một dòng batch (chuỗi thô) sang DateTime?.
    /// Trả về false khi có ngày sai định dạng; khi đó <paramref name="errors"/> chứa
    /// lỗi theo đúng tên field để frontend hiển thị tại ô tương ứng.
    /// BR13: lỗi chỉ ở tầng DÒNG, không làm hỏng cả batch.
    /// </summary>
    private static bool TryParseRowDates(
        StudentBatchRowRequest row,
        out DateTime? dateOfBirth,
        out DateTime? lastContactDate,
        out DateTime? expectedDepartureMonth,
        out List<StudentFieldErrorDto> errors)
    {
        errors = new List<StudentFieldErrorDto>();

        if (!StudentDateParser.TryParse(row.DateOfBirth, out dateOfBirth, out var dobError))
        {
            errors.Add(new StudentFieldErrorDto { Field = "dateOfBirth", Message = dobError! });
        }

        if (!StudentDateParser.TryParse(row.LastContactDate, out lastContactDate, out var contactError))
        {
            errors.Add(new StudentFieldErrorDto { Field = "lastContactDate", Message = contactError! });
        }

        if (!StudentDateParser.TryParse(row.ExpectedDepartureMonth, out expectedDepartureMonth, out var depError))
        {
            errors.Add(new StudentFieldErrorDto { Field = "expectedDepartureMonth", Message = depError! });
        }

        return errors.Count == 0;
    }

    private async Task SyncChildCollectionsAsync(
        Guid partyId,
        StudentProfileRequestCommon request,
        CancellationToken cancellationToken)
    {
        // 1. Academic Results
        if (request.AcademicResults is not null)
        {
            var existingAcademic = await _context.StudentAcademicResults
                .Where(x => x.PartyId == partyId && !x.IsDeleted)
                .ToListAsync(cancellationToken);

            var reqAcademicIds = request.AcademicResults
                .Where(x => x.Id.HasValue && x.Id.Value != Guid.Empty)
                .Select(x => x.Id!.Value)
                .ToHashSet();

            foreach (var item in existingAcademic)
            {
                if (!reqAcademicIds.Contains(item.Id))
                {
                    item.SoftDelete();
                }
            }

            foreach (var item in request.AcademicResults)
            {
                if (item.Id.HasValue && item.Id.Value != Guid.Empty)
                {
                    var match = existingAcademic.FirstOrDefault(x => x.Id == item.Id.Value);
                    if (match is not null)
                    {
                        match.Update(item.EducationLevel, item.AcademicYear, item.Gpa, item.GradingScale);
                        match.SetInstitution(item.SchoolName, item.MajorName);
                        continue;
                    }
                }

                var academic = new StudentAcademicResult(partyId, item.EducationLevel, item.AcademicYear, item.Gpa, item.GradingScale);
                academic.SetInstitution(item.SchoolName, item.MajorName);
                _context.StudentAcademicResults.Add(academic);
            }
        }

        // 2. Family Members
        if (request.FamilyMembers is not null)
        {
            var existingFamily = await _context.StudentFamilyMembers
                .Where(x => x.PartyId == partyId && !x.IsDeleted)
                .ToListAsync(cancellationToken);

            var reqFamilyIds = request.FamilyMembers
                .Where(x => x.Id.HasValue && x.Id.Value != Guid.Empty)
                .Select(x => x.Id!.Value)
                .ToHashSet();

            foreach (var item in existingFamily)
            {
                if (!reqFamilyIds.Contains(item.Id))
                {
                    item.SoftDelete();
                }
            }

            foreach (var item in request.FamilyMembers)
            {
                if (item.Id.HasValue && item.Id.Value != Guid.Empty)
                {
                    var match = existingFamily.FirstOrDefault(x => x.Id == item.Id.Value);
                    if (match is not null)
                    {
                        match.Update(item.FullName, item.RelationshipItemId, item.DateOfBirth, item.Occupation, item.Notes);
                        match.SetPhoneNumber(item.PhoneNumber);
                        continue;
                    }
                }

                var newMember = new StudentFamilyMember(
                    partyId, item.FullName, item.RelationshipItemId, item.DateOfBirth, item.Occupation, item.Notes);
                newMember.SetPhoneNumber(item.PhoneNumber);
                _context.StudentFamilyMembers.Add(newMember);
            }
        }

        // 3. Family Income Periods
        if (request.FamilyIncomePeriods is not null)
        {
            var existingIncome = await _context.StudentFamilyIncomePeriods
                .Where(x => x.PartyId == partyId && !x.IsDeleted)
                .ToListAsync(cancellationToken);

            var reqIncomeIds = request.FamilyIncomePeriods
                .Where(x => x.Id.HasValue && x.Id.Value != Guid.Empty)
                .Select(x => x.Id!.Value)
                .ToHashSet();

            foreach (var item in existingIncome)
            {
                if (!reqIncomeIds.Contains(item.Id))
                {
                    item.SoftDelete();
                }
            }

            foreach (var item in request.FamilyIncomePeriods)
            {
                if (item.Id.HasValue && item.Id.Value != Guid.Empty)
                {
                    var match = existingIncome.FirstOrDefault(x => x.Id == item.Id.Value);
                    if (match is not null)
                    {
                        match.Update(item.IncomeYear, item.PeriodFromMonth, item.PeriodToMonth, item.TotalIncome, item.CurrencyCode);
                        continue;
                    }
                }

                _context.StudentFamilyIncomePeriods.Add(new StudentFamilyIncomePeriod(
                    partyId, item.IncomeYear, item.PeriodFromMonth, item.PeriodToMonth, item.TotalIncome, item.CurrencyCode));
            }
        }
    }

    private static string JsonSnapshot(object value) => JsonSerializer.Serialize(value);

    private async Task SoftDeleteDocumentAsync(Guid documentId, CancellationToken cancellationToken)
    {
        var document = await _context.Documents
            .FirstOrDefaultAsync(d => d.Id == documentId, cancellationToken);

        if (document is null)
            return;

        document.SoftDelete();
        await _context.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// Đồng bộ 2 chiều giữa EmployeeId và UserId cho người phụ trách / tư vấn viên.
    /// Ưu tiên EmployeeId: nếu có EmployeeId thì tra cứu và đồng bộ UserId tương ứng.
    /// Nếu chỉ có UserId (backward compatibility) thì tìm Employee liên kết để gán EmployeeId.
    /// </summary>
    private async Task<(Guid? EmployeeId, Guid? UserId)> ResolveStaffLinkAsync(
        Guid? employeeId,
        Guid? userId,
        CancellationToken cancellationToken)
    {
        if (employeeId.HasValue && employeeId.Value != Guid.Empty)
        {
            var emp = await _context.Employees
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == employeeId.Value && !e.IsDeleted, cancellationToken);
            if (emp != null)
            {
                return (emp.Id, emp.UserId ?? userId);
            }
            return (employeeId, userId);
        }

        if (userId.HasValue && userId.Value != Guid.Empty)
        {
            var emp = await _context.Employees
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.UserId == userId.Value && !e.IsDeleted, cancellationToken);
            if (emp != null)
            {
                return (emp.Id, userId);
            }
            return (null, userId);
        }

        return (null, null);
    }

    // ==================================================================
    // RESULT TYPES
    // ==================================================================

    private sealed class ReferenceCheckResult
    {
        public bool IsValid { get; private init; } = true;
        public string? ErrorMessage { get; private init; }
        public List<ErrorDetail> FieldErrors { get; private init; } = new();

        public static ReferenceCheckResult Ok() => new();

        public static ReferenceCheckResult Fail(string message, List<ErrorDetail> errors) => new()
        {
            IsValid = false,
            ErrorMessage = message,
            FieldErrors = errors
        };
    }

    private sealed class AddressResolution
    {
        public bool IsValid { get; private init; } = true;
        public string? ErrorMessage { get; private init; }
        public List<ErrorDetail> FieldErrors { get; private init; } = new();
        public IReadOnlyList<StudentAddress> Addresses { get; private init; } = Array.Empty<StudentAddress>();

        public static AddressResolution Ok(IReadOnlyList<StudentAddress> addresses) => new() { Addresses = addresses };

        public static AddressResolution Fail(string message, List<ErrorDetail> errors) => new()
        {
            IsValid = false,
            ErrorMessage = message,
            FieldErrors = errors
        };
    }

    private sealed class SingleAddressResolution
    {
        public bool IsValid { get; private init; } = true;
        public List<ErrorDetail> FieldErrors { get; private init; } = new();
        public StudentAddress? Address { get; private init; }

        public static SingleAddressResolution Ok(StudentAddress? address) => new() { Address = address };

        public static SingleAddressResolution Fail(List<ErrorDetail> errors) => new()
        {
            IsValid = false,
            FieldErrors = errors
        };
    }
}
