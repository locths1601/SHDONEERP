using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.StudentDirectory.Services;

/// <summary>
/// Service xử lý luồng Nhập Excel (.xlsx/.csv) 5 bước và Xuất dữ liệu chuẩn kiểm soát bảo mật (GBAC + PII + Audit).
/// </summary>
public partial class StudentDirectoryImportExportService : IStudentDirectoryTransferService
{
    public const string PermissionImport = "student.directory.import";
    public const string PermissionExport = "student.directory.export";
    private const long MaxImportFileBytes = 5 * 1024 * 1024; // 5 MB
    private const int MaxImportRows = 1000;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IStudentDirectoryReadService _readService;
    private readonly IStudentDirectoryWriteService _writeService;
    private readonly IAuditLogService? _auditLogService;

    private static readonly (string Key, string Header, Func<StudentExportRowDto, string?> Getter)[] ExportColumnCatalog =
    {
        ("code", "Mã học viên", r => r.Code),
        ("fullName", "Họ và tên", r => r.FullName),
        ("lastName", "Họ đệm", r => r.LastName),
        ("firstName", "Tên", r => r.FirstName),
        ("dateOfBirth", "Ngày sinh", r => r.DateOfBirth?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("age", "Tuổi", r => r.Age?.ToString(CultureInfo.InvariantCulture)),
        ("gender", "Giới tính", r => FormatGenderVi(r.Gender)),
        ("nationality", "Quốc tịch", r => r.Nationality),
        ("primaryPhone", "Số điện thoại", r => r.PrimaryPhone),
        ("primaryEmail", "Email", r => r.PrimaryEmail),
        ("identificationNumber", "CCCD/Hộ chiếu", r => r.IdentificationNumber),
        ("educationLevelName", "Trình độ học vấn", r => r.EducationLevelName),
        ("degreeName", "Bằng cấp", r => r.DegreeName),
        ("schoolName", "Trường THPT/ĐH", r => r.SchoolName),
        ("permanentProvinceName", "Tỉnh/Thành phố", r => r.PermanentProvinceName),
        ("permanentWardName", "Phường/Xã", r => r.PermanentWardName),
        ("permanentAddressDetail", "Địa chỉ chi tiết", r => r.PermanentAddressDetail),
        ("legalEntityName", "Pháp nhân", r => r.LegalEntityName),
        ("businessUnitName", "Business Unit", r => r.BusinessUnitName),
        ("branchName", "Cơ sở / Chi nhánh", r => r.BranchName),
        ("salesOwnerEmployeeCode", "Mã Sales phụ trách", r => r.SalesOwnerEmployeeCode),
        ("salesOwnerFullName", "Sales phụ trách", r => r.SalesOwnerFullName),
        ("processingStaffFullName", "Cán bộ xử lý", r => r.ProcessingStaffFullName),
        ("lastContactDate", "Liên hệ gần nhất", r => r.LastContactDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("expectedDepartureMonth", "Kỳ bay dự kiến", r => r.ExpectedDepartureMonth?.ToString("MM/yyyy", CultureInfo.InvariantCulture)),
        ("studyAbroadAspiration", "Nguyện vọng du học", r => r.StudyAbroadAspiration),
        ("status", "Trạng thái", r => r.Status == "Active" ? "Đang hoạt động" : r.Status == "Inactive" ? "Ngừng hoạt động" : r.Status),
        ("completenessScore", "Điểm chất lượng (%)", r => r.CompletenessScore.ToString(CultureInfo.InvariantCulture)),
        ("completenessLevel", "Mức đầy đủ", r => FormatCompletenessVi(r.CompletenessLevel)),
        ("missingFieldsCsv", "Trường còn thiếu", r => r.MissingFieldsCsv),
        ("notes", "Ghi chú", r => r.Notes),
        ("enrollmentDate", "Ngày nhập học", r => r.EnrollmentDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("trainingStatusName", "Trạng thái học viên", r => r.TrainingStatusName),
        ("dossierMilestoneName", "Mốc tiến độ hồ sơ", r => r.DossierMilestoneName),
        ("processingStaffCode", "Mã cán bộ xử lý", r => r.ProcessingStaffCode),
        ("dossierProgressPercent", "% hoàn tất hồ sơ", r => r.DossierProgressPercent?.ToString(CultureInfo.InvariantCulture)),
        ("dossierCurrentStage", "Giai đoạn checklist", r => r.DossierCurrentStage),
        ("dossierNextDueDate", "Deadline gần nhất", r => r.DossierNextDueDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("dossierOverdueItemsCsv", "Hồ sơ quá hạn", r => r.DossierOverdueItemsCsv),
        ("passportNumber", "Số hộ chiếu", r => r.PassportNumber),
        ("passportExpiryDate", "Hộ chiếu hết hạn", r => r.PassportExpiryDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("highSchoolAbsentDays", "Số buổi nghỉ cấp 3", r => r.HighSchoolAbsentDays?.ToString(CultureInfo.InvariantCulture)),
        ("intakeTermName", "Kỳ nhập học", r => r.IntakeTermName),
        ("targetSchoolName", "Trường du học", r => r.TargetSchoolName),
        ("visaResult", "Kết quả visa", r => r.VisaResult switch { "Pending" => "Chờ kết quả", "Granted" => "Có visa", "Refused" => "Bị từ chối", "Supplement" => "Bổ sung hồ sơ", _ => r.VisaResult }),
        ("visaResultDate", "Ngày có kết quả visa", r => r.VisaResultDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("departureDate", "Ngày bay", r => r.DepartureDate?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)),
        ("createdAtUtc", "Ngày tạo (UTC)", r => r.CreatedAtUtc.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)),
        ("updatedAtUtc", "Cập nhật gần nhất (UTC)", r => r.UpdatedAtUtc?.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture))
    };

    private static readonly string[] DefaultExportColumnKeys =
    {
        "code", "fullName", "dateOfBirth", "age", "gender", "primaryPhone", "primaryEmail",
        "permanentProvinceName", "legalEntityName", "businessUnitName", "branchName",
        "salesOwnerFullName", "completenessScore", "completenessLevel", "status", "updatedAtUtc"
    };

    private static readonly (string FieldKey, string[] Aliases)[] ImportHeaderAliases =
    {
        ("code", new[] { "ma hoc vien", "ma hv", "code", "student code", "mahv" }),
        ("lastName", new[] { "ho", "ho dem", "ho va ten dem", "lastname", "last name" }),
        ("firstName", new[] { "ten", "firstname", "first name" }),
        ("fullName", new[] { "ho va ten", "ho ten", "fullname", "full name", "ten hoc vien" }),
        ("dateOfBirth", new[] { "ngay sinh", "dob", "dateofbirth", "date of birth", "sinh ngay" }),
        ("gender", new[] { "gioi tinh", "gender", "sex" }),
        ("phoneNumber", new[] { "so dien thoai", "sdt", "dien thoai", "phone", "phonenumber", "primaryphone" }),
        ("email", new[] { "email", "primaryemail", "e-mail", "thu dien tu" }),
        ("identificationNumber", new[] { "cccd", "cmnd", "ho chieu", "cccd/cmnd/ho chieu", "so giay to", "identificationnumber", "id number" }),
        ("nationality", new[] { "quoc tich", "nationality" }),
        ("educationLevel", new[] { "trinh do hoc van", "trinh do", "hoc van", "education level", "educationlevel" }),
        ("degree", new[] { "bang cap", "degree" }),
        ("school", new[] { "truong", "truong thpt/dh", "school" }),
        ("province", new[] { "tinh", "tinh/thanh pho", "thanh pho", "province", "permanentprovince" }),
        ("ward", new[] { "phuong", "xa", "phuong/xa", "ward" }),
        ("addressDetail", new[] { "dia chi", "dia chi chi tiet", "so nha", "address", "addressdetail" }),
        ("salesOwnerCode", new[] { "ma sales", "ma sales phu trach", "sales code", "salesownercode", "nhan vien sales" }),
        ("studyAbroadAspiration", new[] { "nguyen vong du hoc", "nguyen vong", "aspiration", "studyabroadaspiration" }),
        ("passportNumber", new[] { "so ho chieu", "passport", "passport number", "passportnumber" }),
        ("passportExpiryDate", new[] { "ngay het han ho chieu", "ho chieu het han", "passport expiry", "passportexpirydate" }),
        ("intakeTerm", new[] { "ky nhap hoc", "intake", "intake term", "intaketerm" }),
        ("targetSchool", new[] { "truong du hoc", "truong dai hoc", "truong han quoc", "target school", "targetschool" }),
        ("highSchoolAbsentDays", new[] { "so buoi nghi", "so buoi nghi cap 3", "absent days", "highschoolabsentdays" }),
        ("enrollmentDate", new[] { "ngay nhap hoc", "nhap hoc", "enrollment date", "enrollmentdate" }),
        ("processingStaffCode", new[] { "ma can bo xu ly", "ma nhan vien xu ly", "nhan vien xu ly", "can bo xu ly", "processingstaffcode" }),
        ("trainingStatus", new[] { "trang thai hoc vien", "trang thai", "training status", "trainingstatus" }),
        ("lastContactDate", new[] { "lien he gan nhat", "ngay lien he gan nhat", "last contact", "lastcontactdate" }),
        ("expectedDepartureMonth", new[] { "ky bay du kien", "ky bay", "expecteddeparturemonth" }),
        ("notes", new[] { "ghi chu", "notes", "note" })
    };

    public StudentDirectoryImportExportService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IStudentDirectoryReadService readService,
        IStudentDirectoryWriteService writeService,
        IAuditLogService? auditLogService = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _readService = readService;
        _writeService = writeService;
        _auditLogService = auditLogService;
    }

    public byte[] GenerateImportTemplate()
    {
        var dataHeaders = new[]
        {
            "Mã học viên",
            "Họ đệm",
            "Tên",
            "Ngày sinh (dd/MM/yyyy)",
            "Giới tính (Nam/Nữ/Khác)",
            "Số điện thoại",
            "Email",
            "CCCD/CMND/Hộ chiếu",
            "Quốc tịch",
            "Trình độ học vấn",
            "Bằng cấp",
            "Tỉnh/Thành phố",
            "Phường/Xã",
            "Địa chỉ chi tiết",
            "Mã Sales phụ trách",
            "Mã cán bộ xử lý",
            "Ngày nhập học (dd/MM/yyyy)",
            "Trạng thái học viên",
            "Nguyện vọng du học",
            "Ngày liên hệ gần nhất (dd/MM/yyyy)",
            "Kỳ bay dự kiến (MM/yyyy)",
            "Ghi chú"
        };

        var sampleRows = new List<IReadOnlyList<string?>>
        {
            new[]
            {
                "", "Nguyễn Văn", "Minh", "15/05/2004", "Nam",
                "0912345678", "minh.nguyen.sample@example.com", "079204001234", "Việt Nam",
                "THPT", "", "Thành phố Hồ Chí Minh", "", "123 Lê Lợi, Quận 1",
                "", "", "03/11/2026", "Mới nhập học", "Du học nghề Đức - Điều dưỡng", "10/11/2026", "09/2027", "Dữ liệu mẫu - vui lòng thay thế bằng học viên thực"
            }
        };

        var guideHeaders = new[] { "Tên cột", "Bắt buộc", "Định dạng hợp lệ & Quy tắc kiểm tra" };
        var guideRows = new List<IReadOnlyList<string?>>
        {
            new[] { "Mã học viên", "Không", "Để trống để hệ thống tự sinh mã STU-yyyyMMdd-xxxx; hoặc nhập mã duy nhất." },
            new[] { "Họ đệm & Tên", "Bắt buộc", "Có thể tách cột 'Họ đệm' và 'Tên', hoặc dùng cột 'Họ và tên' để hệ thống tự tách." },
            new[] { "Ngày sinh", "Khuyến nghị", "Định dạng dd/MM/yyyy hoặc yyyy-MM-dd. Không chấp nhận ngày sinh trong tương lai." },
            new[] { "Giới tính", "Không", "Nam / Nữ / Khác (hoặc Male / Female / Other)." },
            new[] { "Số điện thoại", "Khuyến nghị", "Giữ nguyên số 0 đầu (đã định dạng text). Tối thiểu 8 chữ số; dùng để kiểm tra trùng." },
            new[] { "Email", "Khuyến nghị", "Định dạng email chuẩn (vd: ten@domain.com); dùng để kiểm tra trùng." },
            new[] { "CCCD/CMND/Hộ chiếu", "Không", "Chuỗi định danh duy nhất; nếu trùng sẽ cảnh báo ở bước Preview." },
            new[] { "Mã Sales phụ trách", "Không", "Mã nhân viên (EmployeeCode) đang hoạt động trong HRM (vd: EMP-001)." },
            new[] { "Mã cán bộ xử lý", "Không", "Mã nhân viên Phòng Hồ sơ phụ trách chính hồ sơ (EmployeeCode trong HRM)." },
            new[] { "Ngày nhập học", "Khuyến nghị", "dd/MM/yyyy. Là mốc tính hạn các giai đoạn trong checklist hồ sơ." },
            new[] { "Trạng thái học viên", "Không", "Theo danh mục: Mới nhập học, Đang học tiếng, Đã có TOPIK I, Đã có TOPIK II, Bảo lưu, Rút hồ sơ. Để trống = Mới nhập học." },
            new[] { "Phạm vi Pháp nhân / Cơ sở", "Chọn trên Wizard", "Được gán chung theo Pháp nhân / BU / Cơ sở người dùng chọn ở Bước 1/Bước 3." }
        };

        return StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("DuLieuHocVien", dataHeaders, sampleRows),
            new StudentExcelPackageHelper.ExcelSheetInput("HuongDanNhap", guideHeaders, guideRows));
    }

    public async Task<Result<StudentImportParseResultDto>> ParseImportFileAsync(
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<StudentImportParseResultDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, PermissionImport, cancellationToken))
            return Result<StudentImportParseResultDto>.Fail("FORBIDDEN", "Bạn không có quyền nhập dữ liệu học viên từ Excel (student.directory.import).");

        if (file.Length <= 0)
            return Result<StudentImportParseResultDto>.Fail("INVALID_FILE", "Tệp tải lên rỗng.");

        if (file.Length > MaxImportFileBytes)
            return Result<StudentImportParseResultDto>.Fail("FILE_TOO_LARGE", "Dung lượng tệp nhập tối đa 5 MB.");

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext != ".xlsx" && ext != ".csv")
            return Result<StudentImportParseResultDto>.Fail("INVALID_FILE_TYPE", "Chỉ hỗ trợ định dạng tệp .xlsx hoặc .csv.");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            await using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxImportRows);
        }
        catch (InvalidDataException ex)
        {
            return Result<StudentImportParseResultDto>.Fail("INVALID_FILE", ex.Message);
        }
        catch (Exception)
        {
            return Result<StudentImportParseResultDto>.Fail("INVALID_FILE", "Không thể đọc nội dung tệp Excel/CSV. Vui lòng dùng file mẫu của hệ thống.");
        }

        if (parsed.Headers.Count == 0 || parsed.Rows.Count == 0)
        {
            return Result<StudentImportParseResultDto>.Fail("EMPTY_FILE",
                "Tệp không có dòng dữ liệu nào để nhập (hãy đảm bảo dòng 1 là tiêu đề cột).");
        }

        var suggestedMappings = SuggestMappings(parsed.Headers);

        return Result<StudentImportParseResultDto>.Ok(new StudentImportParseResultDto
        {
            FileName = Path.GetFileName(file.FileName),
            Headers = parsed.Headers,
            SuggestedMappings = suggestedMappings,
            Rows = parsed.Rows,
            TotalRows = parsed.Rows.Count
        });
    }

    public async Task<Result<StudentImportPreviewResultDto>> PreviewImportAsync(
        StudentImportPreviewRequest request,
        CancellationToken cancellationToken = default)
    {
        var evaluated = await EvaluateImportRowsAsync(
            request.LegalEntityId,
            request.BusinessUnitId,
            request.BranchId,
            request.ColumnMappings,
            request.Rows,
            cancellationToken);

        if (!evaluated.Success || evaluated.Data is null)
        {
            return Result<StudentImportPreviewResultDto>.Fail(
                evaluated.ErrorCode ?? "VALIDATION_ERROR",
                evaluated.Message ?? "Không thể kiểm tra trước dữ liệu nhập.",
                evaluated.Details);
        }

        var previewRows = evaluated.Data.Rows.Select(r => r.Preview).ToList();
        return Result<StudentImportPreviewResultDto>.Ok(new StudentImportPreviewResultDto
        {
            Total = previewRows.Count,
            ValidCount = previewRows.Count(r => r.IsValid && !r.IsDuplicate),
            DuplicateCount = previewRows.Count(r => r.IsDuplicate),
            ErrorCount = previewRows.Count(r => !r.IsValid),
            Rows = previewRows
        });
    }

    public async Task<Result<StudentBatchResultDto>> CommitImportAsync(
        StudentImportCommitRequest request,
        CancellationToken cancellationToken = default)
    {
        var evaluated = await EvaluateImportRowsAsync(
            request.LegalEntityId,
            request.BusinessUnitId,
            request.BranchId,
            request.ColumnMappings,
            request.Rows,
            cancellationToken);

        if (!evaluated.Success || evaluated.Data is null)
        {
            return Result<StudentBatchResultDto>.Fail(
                evaluated.ErrorCode ?? "VALIDATION_ERROR",
                evaluated.Message ?? "Dữ liệu nhập không hợp lệ.",
                evaluated.Details);
        }

        var preFailedOrSkipped = new List<StudentBatchRowResultDto>();
        var batchRows = new List<StudentBatchRowRequest>();

        foreach (var item in evaluated.Data.Rows)
        {
            if (!item.Preview.IsValid)
            {
                preFailedOrSkipped.Add(new StudentBatchRowResultDto
                {
                    RowIndex = item.Preview.RowIndex,
                    Success = false,
                    Code = item.Preview.Code,
                    ErrorCode = "VALIDATION_ERROR",
                    Message = item.Preview.Errors.FirstOrDefault()?.Message ?? "Dữ liệu dòng không hợp lệ.",
                    FieldErrors = item.Preview.Errors
                });
                continue;
            }

            if (request.SkipDuplicates && item.Preview.IsDuplicate)
            {
                preFailedOrSkipped.Add(new StudentBatchRowResultDto
                {
                    RowIndex = item.Preview.RowIndex,
                    Success = false,
                    Code = item.Preview.Code,
                    ErrorCode = "DUPLICATE_SKIPPED",
                    Message = item.Preview.DuplicateMessage ?? "Bỏ qua dòng nghi vấn trùng lặp theo lựa chọn.",
                    FieldErrors = new List<StudentFieldErrorDto>()
                });
                continue;
            }

            batchRows.Add(item.BatchRow);
        }

        var finalResults = new List<StudentBatchRowResultDto>(preFailedOrSkipped);
        if (batchRows.Count > 0)
        {
            var idempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey)
                ? $"IMPORT-{Guid.NewGuid():N}"
                : $"IMPORT-{request.IdempotencyKey.Trim()}";

            var batchResult = await _writeService.BatchCreateAsync(new StudentBatchRequest
            {
                IdempotencyKey = idempotencyKey,
                Rows = batchRows
            }, cancellationToken);

            if (!batchResult.Success || batchResult.Data is null)
            {
                return Result<StudentBatchResultDto>.Fail(
                    batchResult.ErrorCode ?? "IMPORT_FAILED",
                    batchResult.Message ?? "Không thể lưu dữ liệu nhập.",
                    batchResult.Details);
            }

            finalResults.AddRange(batchResult.Data.Results);
        }

        finalResults = finalResults.OrderBy(r => r.RowIndex).ToList();
        var succeeded = finalResults.Count(r => r.Success);
        var failed = finalResults.Count - succeeded;

        await LogAuditAsync(
            "StudentDirectory.ImportExcel",
            "StudentProfile",
            "IMPORT",
            newValues: JsonSerializer.Serialize(new
            {
                legalEntityId = request.LegalEntityId,
                businessUnitId = request.BusinessUnitId,
                branchId = request.BranchId,
                skipDuplicates = request.SkipDuplicates,
                total = finalResults.Count,
                succeeded,
                failed
            }),
            legalEntityId: request.LegalEntityId,
            cancellationToken: cancellationToken);

        return Result<StudentBatchResultDto>.Ok(new StudentBatchResultDto
        {
            Total = finalResults.Count,
            Succeeded = succeeded,
            Failed = failed,
            Results = finalResults
        }, $"Hoàn tất nhập Excel: {succeeded}/{finalResults.Count} học viên được tạo mới.");
    }

    public async Task<Result<StudentExportFileResult>> ExportAsync(
        StudentExportRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<StudentExportFileResult>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, PermissionExport, cancellationToken))
            return Result<StudentExportFileResult>.Fail("FORBIDDEN", "Bạn không có quyền xuất dữ liệu học viên (student.directory.export).");

        var requestedKeys = request.Columns is { Count: > 0 }
            ? request.Columns
            : DefaultExportColumnKeys.ToList();

        var selectedSpecs = requestedKeys
            .Select(k => ExportColumnCatalog.FirstOrDefault(c => string.Equals(c.Key, k, StringComparison.OrdinalIgnoreCase)))
            .Where(c => !string.IsNullOrEmpty(c.Key))
            .DistinctBy(c => c.Key)
            .ToList();

        if (selectedSpecs.Count == 0)
        {
            selectedSpecs = ExportColumnCatalog
                .Where(c => DefaultExportColumnKeys.Contains(c.Key, StringComparer.OrdinalIgnoreCase))
                .ToList();
        }

        var rows = await _readService.GetExportRowsAsync(request, maxRows: 10000, cancellationToken);
        var headers = selectedSpecs.Select(c => c.Header).ToList();
        var dataRows = rows.Select(row =>
            (IReadOnlyList<string?>)selectedSpecs.Select(spec => spec.Getter(row)).ToList()
        ).ToList();

        var isCsv = string.Equals(request.Format?.Trim(), "csv", StringComparison.OrdinalIgnoreCase);
        var timestamp = DateTime.UtcNow.AddHours(7).ToString("yyyyMMdd-HHmm", CultureInfo.InvariantCulture);

        byte[] bytes;
        string contentType;
        string fileName;

        if (isCsv)
        {
            bytes = StudentExcelPackageHelper.BuildCsv(headers, dataRows);
            contentType = "text/csv; charset=utf-8";
            fileName = $"danh-sach-hoc-vien-{timestamp}.csv";
        }
        else
        {
            bytes = StudentExcelPackageHelper.BuildXlsx(
                new StudentExcelPackageHelper.ExcelSheetInput("DanhSachHocVien", headers, dataRows));
            contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            fileName = $"danh-sach-hoc-vien-{timestamp}.xlsx";
        }

        await LogAuditAsync(
            "StudentDirectory.Export",
            "StudentProfile",
            "EXPORT",
            newValues: JsonSerializer.Serialize(new
            {
                format = isCsv ? "csv" : "xlsx",
                exportedCount = rows.Count,
                columnKeys = selectedSpecs.Select(s => s.Key).ToList(),
                selectedCount = request.SelectedPartyIds?.Count ?? 0,
                legalEntityId = request.Filter?.LegalEntityId
            }),
            legalEntityId: request.Filter?.LegalEntityId,
            cancellationToken: cancellationToken);

        return Result<StudentExportFileResult>.Ok(new StudentExportFileResult
        {
            Content = bytes,
            ContentType = contentType,
            FileName = fileName,
            ExportedCount = rows.Count
        });
    }

    private async Task<Result<EvaluatedImportBatch>> EvaluateImportRowsAsync(
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        Dictionary<string, string> columnMappings,
        List<Dictionary<string, string>> rawRows,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<EvaluatedImportBatch>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var userId = _currentUser.UserId.Value;

        if (legalEntityId == Guid.Empty)
            return Result<EvaluatedImportBatch>.Fail("VALIDATION_ERROR", "Pháp nhân quản lý là bắt buộc khi nhập học viên.");

        var hasScopeImport = await _permissionResolver.HasPermissionAsync(
            userId, PermissionImport, legalEntityId, businessUnitId, branchId, cancellationToken);
        if (!hasScopeImport)
        {
            return Result<EvaluatedImportBatch>.Fail("UNAUTHORIZED_SCOPE",
                "Bạn không có quyền nhập dữ liệu vào Pháp nhân / Đơn vị / Cơ sở đã chọn (student.directory.import).");
        }

        if (rawRows.Count == 0)
            return Result<EvaluatedImportBatch>.Fail("VALIDATION_ERROR", "Không có dòng dữ liệu nào được gửi để nhập.");

        if (rawRows.Count > MaxImportRows)
            return Result<EvaluatedImportBatch>.Fail("BATCH_LIMIT_EXCEEDED", $"Chỉ hỗ trợ tối đa {MaxImportRows} dòng trong một lần nhập.");

        // Validate LegalEntity / BU / Branch hierarchy
        var leExists = await _context.LegalEntities.AsNoTracking().AnyAsync(le => le.Id == legalEntityId && !le.IsDeleted, cancellationToken);
        if (!leExists)
            return Result<EvaluatedImportBatch>.Fail("VALIDATION_ERROR", "Pháp nhân không tồn tại hoặc đã ngừng hoạt động.");

        if (businessUnitId.HasValue && businessUnitId.Value != Guid.Empty)
        {
            var buValid = await _context.BusinessUnits.AsNoTracking()
                .AnyAsync(bu => bu.Id == businessUnitId.Value && bu.LegalEntityId == legalEntityId && !bu.IsDeleted, cancellationToken);
            if (!buValid)
                return Result<EvaluatedImportBatch>.Fail("VALIDATION_ERROR", "Business Unit không thuộc Pháp nhân đã chọn.");
        }

        if (branchId.HasValue && branchId.Value != Guid.Empty)
        {
            var branchValid = await _context.Branches.AsNoTracking()
                .AnyAsync(br => br.Id == branchId.Value
                    && br.LegalEntityId == legalEntityId
                    && (!businessUnitId.HasValue || br.BusinessUnitId == businessUnitId.Value)
                    && !br.IsDeleted, cancellationToken);
            if (!branchValid)
                return Result<EvaluatedImportBatch>.Fail("VALIDATION_ERROR", "Cơ sở không thuộc Pháp nhân / BU đã chọn.");
        }

        // Load MasterData lookups
        var eduLevels = await LoadCatalogMapAsync("STUDENT_EDUCATION_LEVEL", cancellationToken);
        var degrees = await LoadCatalogMapAsync("STUDENT_DEGREE", cancellationToken);
        var schools = await LoadCatalogMapAsync("STUDENT_SCHOOL", cancellationToken);
        var trainingStatuses = await LoadCatalogMapAsync("STUDENT_TRAINING_STATUS", cancellationToken);
        var intakeTerms = await LoadCatalogMapAsync("STUDENT_INTAKE_TERM", cancellationToken);
        var targetSchools = await LoadCatalogMapAsync("STUDENT_TARGET_SCHOOL", cancellationToken);

        // Load Geography lookups
        var geoLookup = await LoadGeographyMapsAsync(cancellationToken);

        // Nhân viên còn hiệu lực (Đang làm việc / Thử việc / Tạm hoãn) — cùng tập với staff-lookup
        var employees = await _context.Employees
            .AsNoTracking()
            .Where(e => !e.IsDeleted && EmploymentStatuses.Effective.Contains(e.Status))
            .Select(e => new { e.Id, e.EmployeeCode, e.UserId, e.LegalEntityId })
            .ToListAsync(cancellationToken);
        var employeeByCode = employees
            .Where(e => !string.IsNullOrWhiteSpace(e.EmployeeCode))
            .GroupBy(e => e.EmployeeCode.Trim().ToUpperInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        // Load existing non-deleted identifiers for Duplicate checking
        var existingCodes = (await _context.Parties
            .AsNoTracking()
            .Where(p => !p.IsDeleted)
            .Select(p => p.Code)
            .ToListAsync(cancellationToken))
            .Select(c => c.Trim().ToUpperInvariant())
            .ToHashSet();

        var existingPhones = (await _context.PartyContactMethods
            .AsNoTracking()
            .Where(c => c.ContactType == ContactType.Phone && !string.IsNullOrEmpty(c.Value))
            .Select(c => c.Value)
            .ToListAsync(cancellationToken))
            .Select(NormalizeDigits)
            .Where(p => p.Length >= 8)
            .ToHashSet();

        var existingEmails = (await _context.PartyContactMethods
            .AsNoTracking()
            .Where(c => c.ContactType == ContactType.Email && !string.IsNullOrEmpty(c.Value))
            .Select(c => c.Value)
            .ToListAsync(cancellationToken))
            .Select(e => e.Trim().ToLowerInvariant())
            .ToHashSet();

        var existingIds = (await _context.PartyIdentifications
            .AsNoTracking()
            .Where(i => !string.IsNullOrEmpty(i.IdentificationNumber))
            .Select(i => i.IdentificationNumber)
            .ToListAsync(cancellationToken))
            .Select(i => i.Trim().ToUpperInvariant())
            .ToHashSet();

        var existingNameDob = (await (
            from sp in _context.StudentProfiles.AsNoTracking()
            join p in _context.Parties.AsNoTracking() on sp.PartyId equals p.Id
            join per in _context.Persons.AsNoTracking() on p.Id equals per.PartyId
            where !sp.IsDeleted && !p.IsDeleted && per.DateOfBirth != null
            select new { per.LastName, per.FirstName, per.DateOfBirth }
        ).ToListAsync(cancellationToken))
        .Select(x => $"{NormalizeText(x.LastName + " " + x.FirstName)}|{x.DateOfBirth!.Value:yyyy-MM-dd}")
        .ToHashSet();

        // Build reverse header -> field map
        var fieldToColumn = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (colHeader, fieldKey) in columnMappings)
        {
            if (!string.IsNullOrWhiteSpace(colHeader) && !string.IsNullOrWhiteSpace(fieldKey) && !fieldToColumn.ContainsKey(fieldKey))
            {
                fieldToColumn[fieldKey.Trim()] = colHeader;
            }
        }

        // In-file duplicate trackers
        var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenPhones = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenEmails = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenNameDobs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var todayLocal = DateTime.UtcNow.AddHours(7).Date;
        var evaluatedRows = new List<EvaluatedImportRow>(rawRows.Count);

        for (var i = 0; i < rawRows.Count; i++)
        {
            var raw = rawRows[i];
            var rowIndex = i + 2; // Excel line number (row 1 = header)
            var errors = new List<StudentFieldErrorDto>();

            string? GetVal(string fieldKey)
            {
                if (fieldToColumn.TryGetValue(fieldKey, out var col) && raw.TryGetValue(col, out var val))
                    return string.IsNullOrWhiteSpace(val) ? null : val.Trim();
                return null;
            }

            var code = GetVal("code")?.ToUpperInvariant();
            var lastName = GetVal("lastName");
            var firstName = GetVal("firstName");
            var fullNameRaw = GetVal("fullName");

            if ((string.IsNullOrWhiteSpace(lastName) || string.IsNullOrWhiteSpace(firstName)) && !string.IsNullOrWhiteSpace(fullNameRaw))
            {
                var parts = fullNameRaw.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 2)
                {
                    lastName ??= string.Join(" ", parts.Take(parts.Length - 1));
                    firstName ??= parts[^1];
                }
                else if (parts.Length == 1)
                {
                    firstName ??= parts[0];
                }
            }

            if (string.IsNullOrWhiteSpace(lastName))
                errors.Add(new StudentFieldErrorDto { Field = "lastName", Message = "Thiếu Họ đệm." });
            if (string.IsNullOrWhiteSpace(firstName))
                errors.Add(new StudentFieldErrorDto { Field = "firstName", Message = "Thiếu Tên học viên." });

            // Date of birth validation
            var dobRaw = GetVal("dateOfBirth");
            string? dobIso = null;
            if (!string.IsNullOrWhiteSpace(dobRaw))
            {
                if (!StudentDateParser.TryParse(dobRaw, out var dobParsed, out var dobErr) || !dobParsed.HasValue)
                {
                    errors.Add(new StudentFieldErrorDto { Field = "dateOfBirth", Message = dobErr ?? "Ngày sinh không đúng định dạng." });
                }
                else if (dobParsed.Value.Date > todayLocal || dobParsed.Value.Year < 1900)
                {
                    errors.Add(new StudentFieldErrorDto { Field = "dateOfBirth", Message = "Ngày sinh nằm ở tương lai hoặc trước năm 1900." });
                }
                else
                {
                    dobIso = dobParsed.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                }
            }

            // LastContactDate & ExpectedDepartureMonth validation
            var lastContactRaw = GetVal("lastContactDate");
            string? lastContactIso = null;
            if (!string.IsNullOrWhiteSpace(lastContactRaw))
            {
                if (!StudentDateParser.TryParse(lastContactRaw, out var lcParsed, out var lcErr) || !lcParsed.HasValue)
                    errors.Add(new StudentFieldErrorDto { Field = "lastContactDate", Message = lcErr ?? "Ngày liên hệ không hợp lệ." });
                else
                    lastContactIso = lcParsed.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            }

            var departureRaw = GetVal("expectedDepartureMonth");
            string? departureIso = null;
            if (!string.IsNullOrWhiteSpace(departureRaw))
            {
                if (!StudentDateParser.TryParse(departureRaw, out var depParsed, out var depErr) || !depParsed.HasValue)
                    errors.Add(new StudentFieldErrorDto { Field = "expectedDepartureMonth", Message = depErr ?? "Kỳ bay dự kiến không hợp lệ." });
                else
                    departureIso = new DateTime(depParsed.Value.Year, depParsed.Value.Month, 1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            }

            // Ngày nhập học (mốc checklist hồ sơ)
            var enrollmentRaw = GetVal("enrollmentDate");
            DateTime? enrollmentDate = null;
            if (!string.IsNullOrWhiteSpace(enrollmentRaw))
            {
                if (!StudentDateParser.TryParse(enrollmentRaw, out var enParsed, out var enErr) || !enParsed.HasValue)
                    errors.Add(new StudentFieldErrorDto { Field = "enrollmentDate", Message = enErr ?? "Ngày nhập học không hợp lệ." });
                else
                    enrollmentDate = enParsed.Value.Date;
            }

            // Gender normalization
            var genderRaw = GetVal("gender");
            string? normalizedGender = null;
            if (!string.IsNullOrWhiteSpace(genderRaw))
            {
                normalizedGender = NormalizeGenderInput(genderRaw);
                if (normalizedGender is null)
                    errors.Add(new StudentFieldErrorDto { Field = "gender", Message = $"Giới tính '{genderRaw}' không hợp lệ (chấp nhận Nam/Nữ/Khác)." });
            }

            // Phone & Email validation
            var phoneRaw = GetVal("phoneNumber");
            if (!string.IsNullOrWhiteSpace(phoneRaw))
            {
                var digits = NormalizeDigits(phoneRaw);
                if (digits.Length < 8 || phoneRaw.Length > 50)
                    errors.Add(new StudentFieldErrorDto { Field = "phoneNumber", Message = "Số điện thoại phải có ít nhất 8 chữ số." });
            }

            var emailRaw = GetVal("email");
            if (!string.IsNullOrWhiteSpace(emailRaw) && !EmailRegex().IsMatch(emailRaw))
            {
                errors.Add(new StudentFieldErrorDto { Field = "email", Message = $"Email '{emailRaw}' không đúng định dạng." });
            }

            var idNumberRaw = GetVal("identificationNumber");

            // Resolve SalesOwner
            Guid? salesOwnerEmpId = null;
            Guid? salesOwnerUserId = null;
            var salesCode = GetVal("salesOwnerCode")?.ToUpperInvariant();
            if (!string.IsNullOrWhiteSpace(salesCode))
            {
                if (employeeByCode.TryGetValue(salesCode, out var emp))
                {
                    salesOwnerEmpId = emp.Id;
                    salesOwnerUserId = emp.UserId;
                }
                else
                {
                    errors.Add(new StudentFieldErrorDto { Field = "salesOwnerCode", Message = $"Không tìm thấy nhân viên Sales hoạt động với mã '{salesCode}'." });
                }
            }

            // Resolve cán bộ xử lý hồ sơ theo mã nhân viên
            Guid? processingEmpId = null;
            Guid? processingUserId = null;
            var processingCode = GetVal("processingStaffCode")?.ToUpperInvariant();
            if (!string.IsNullOrWhiteSpace(processingCode))
            {
                if (employeeByCode.TryGetValue(processingCode, out var pEmp))
                {
                    processingEmpId = pEmp.Id;
                    processingUserId = pEmp.UserId;
                }
                else
                {
                    errors.Add(new StudentFieldErrorDto { Field = "processingStaffCode", Message = $"Không tìm thấy nhân viên hoạt động với mã '{processingCode}'." });
                }
            }

            Guid? trainingStatusId = ResolveMap(trainingStatuses, GetVal("trainingStatus"), "trainingStatus", errors);
            Guid? intakeTermId = ResolveMap(intakeTerms, GetVal("intakeTerm"), "intakeTerm", errors);
            Guid? targetSchoolId = ResolveMap(targetSchools, GetVal("targetSchool"), "targetSchool", errors);

            int? absentDays = null;
            var absentRaw = GetVal("highSchoolAbsentDays");
            if (!string.IsNullOrWhiteSpace(absentRaw))
            {
                if (int.TryParse(absentRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var ad) && ad >= 0 && ad <= 500)
                    absentDays = ad;
                else
                    errors.Add(new StudentFieldErrorDto { Field = "highSchoolAbsentDays", Message = $"Số buổi nghỉ '{absentRaw}' không hợp lệ (0–500)." });
            }

            DateTime? passportExpiry = null;
            var passportExpiryRaw = GetVal("passportExpiryDate");
            if (!string.IsNullOrWhiteSpace(passportExpiryRaw))
            {
                if (!StudentDateParser.TryParse(passportExpiryRaw, out var pxParsed, out var pxErr) || !pxParsed.HasValue)
                    errors.Add(new StudentFieldErrorDto { Field = "passportExpiryDate", Message = pxErr ?? "Ngày hết hạn hộ chiếu không hợp lệ." });
                else
                    passportExpiry = pxParsed.Value.Date;
            }

            // Resolve optional MasterData catalogs (nếu có nhập tên/mã không khớp thì cảnh báo nhẹ hoặc map)
            Guid? eduLevelId = ResolveMap(eduLevels, GetVal("educationLevel"), "educationLevel", errors);
            Guid? degreeId = ResolveMap(degrees, GetVal("degree"), "degree", errors);
            Guid? schoolId = ResolveMap(schools, GetVal("school"), "school", errors);

            // Resolve optional Province / Ward
            Guid? provinceId = null;
            Guid? wardId = null;
            var provinceText = GetVal("province");
            var wardText = GetVal("ward");
            if (!string.IsNullOrWhiteSpace(provinceText))
            {
                if (geoLookup.Provinces.TryGetValue(NormalizeText(provinceText), out var provId))
                    provinceId = provId;
                else
                    errors.Add(new StudentFieldErrorDto { Field = "province", Message = $"Không tìm thấy Tỉnh/TP '{provinceText}'." });
            }
            if (!string.IsNullOrWhiteSpace(wardText))
            {
                if (provinceId.HasValue && geoLookup.WardsByProvince.TryGetValue((provinceId.Value, NormalizeText(wardText)), out var wId))
                    wardId = wId;
                else if (geoLookup.WardsGlobal.TryGetValue(NormalizeText(wardText), out var wGlobal))
                    wardId = wGlobal;
                else
                    errors.Add(new StudentFieldErrorDto { Field = "ward", Message = $"Không tìm thấy Phường/Xã '{wardText}'." });
            }

            // Duplicate Checks (DB + In-File)
            var isDup = false;
            string? dupSeverity = null;
            var dupReasons = new List<string>();

            if (!string.IsNullOrWhiteSpace(code))
            {
                if (existingCodes.Contains(code) || !seenCodes.Add(code))
                {
                    isDup = true;
                    dupSeverity = "Confirmed";
                    dupReasons.Add($"Trùng mã học viên ({code})");
                }
            }

            var phoneNorm = !string.IsNullOrWhiteSpace(phoneRaw) ? NormalizeDigits(phoneRaw) : string.Empty;
            if (phoneNorm.Length >= 8 && (existingPhones.Contains(phoneNorm) || !seenPhones.Add(phoneNorm)))
            {
                isDup = true;
                dupSeverity = "Confirmed";
                dupReasons.Add($"Trùng số điện thoại ({phoneRaw})");
            }

            var emailNorm = !string.IsNullOrWhiteSpace(emailRaw) ? emailRaw.Trim().ToLowerInvariant() : string.Empty;
            if (!string.IsNullOrEmpty(emailNorm) && (existingEmails.Contains(emailNorm) || !seenEmails.Add(emailNorm)))
            {
                isDup = true;
                dupSeverity = "Confirmed";
                dupReasons.Add($"Trùng Email ({emailRaw})");
            }

            var idNorm = !string.IsNullOrWhiteSpace(idNumberRaw) ? idNumberRaw.Trim().ToUpperInvariant() : string.Empty;
            if (!string.IsNullOrEmpty(idNorm) && (existingIds.Contains(idNorm) || !seenIds.Add(idNorm)))
            {
                isDup = true;
                dupSeverity = "Confirmed";
                dupReasons.Add($"Trùng CCCD/Hộ chiếu ({idNumberRaw})");
            }

            if (!isDup && !string.IsNullOrWhiteSpace(lastName) && !string.IsNullOrWhiteSpace(firstName) && !string.IsNullOrWhiteSpace(dobIso))
            {
                var nameDobKey = $"{NormalizeText(lastName + " " + firstName)}|{dobIso}";
                if (existingNameDob.Contains(nameDobKey) || !seenNameDobs.Add(nameDobKey))
                {
                    isDup = true;
                    dupSeverity = "Suspected";
                    dupReasons.Add("Nghi vấn trùng Họ tên + Ngày sinh");
                }
            }

            var addressDetail = GetVal("addressDetail");
            StudentAddressRequest? permAddress = (provinceId.HasValue || wardId.HasValue || !string.IsNullOrWhiteSpace(addressDetail))
                ? new StudentAddressRequest
                {
                    ProvinceUnitId = provinceId,
                    WardUnitId = wardId,
                    Detail = addressDetail
                }
                : null;

            var batchRow = new StudentBatchRowRequest
            {
                RowIndex = rowIndex,
                Code = code,
                LastName = lastName ?? string.Empty,
                FirstName = firstName ?? string.Empty,
                DateOfBirth = dobIso,
                Gender = normalizedGender,
                Nationality = GetVal("nationality") ?? "Việt Nam",
                PhoneNumber = phoneRaw,
                Email = emailRaw,
                IdentificationType = !string.IsNullOrWhiteSpace(idNumberRaw) ? "CCCD" : null,
                IdentificationNumber = idNumberRaw,
                EducationLevelItemId = eduLevelId,
                DegreeItemId = degreeId,
                SchoolItemId = schoolId,
                PermanentAddress = permAddress,
                LegalEntityId = legalEntityId,
                BusinessUnitId = businessUnitId,
                BranchId = branchId,
                SalesOwnerEmployeeId = salesOwnerEmpId,
                SalesOwnerUserId = salesOwnerUserId,
                ProcessingStaffEmployeeId = processingEmpId,
                ProcessingStaffUserId = processingUserId,
                EnrollmentDate = enrollmentDate,
                TrainingStatusItemId = trainingStatusId,
                IntakeTermItemId = intakeTermId,
                TargetSchoolItemId = targetSchoolId,
                HighSchoolAbsentDays = absentDays,
                PassportNumber = GetVal("passportNumber"),
                PassportExpiryDate = passportExpiry,
                StudyAbroadAspiration = GetVal("studyAbroadAspiration"),
                LastContactDate = lastContactIso,
                ExpectedDepartureMonth = departureIso,
                Notes = GetVal("notes")
            };

            var preview = new StudentImportPreviewRowDto
            {
                RowIndex = rowIndex,
                Code = code,
                LastName = lastName,
                FirstName = firstName,
                DateOfBirth = dobIso ?? dobRaw,
                Gender = normalizedGender ?? genderRaw,
                PhoneNumber = phoneRaw,
                Email = emailRaw,
                IdentificationNumber = idNumberRaw,
                SalesOwnerCode = salesCode,
                IsValid = errors.Count == 0,
                IsDuplicate = isDup,
                DuplicateSeverity = dupSeverity,
                DuplicateMessage = dupReasons.Count > 0 ? string.Join("; ", dupReasons) : null,
                Errors = errors
            };

            evaluatedRows.Add(new EvaluatedImportRow(preview, batchRow));
        }

        return Result<EvaluatedImportBatch>.Ok(new EvaluatedImportBatch(evaluatedRows));
    }

    private async Task<Dictionary<string, Guid>> LoadCatalogMapAsync(string catalogCode, CancellationToken cancellationToken)
    {
        var items = await _context.MasterDataItems
            .AsNoTracking()
            .Include(i => i.Catalog)
            .Where(i => i.IsActive && i.Catalog != null && i.Catalog.IsActive && i.Catalog.Code == catalogCode)
            .Select(i => new { i.Id, i.Code, i.Name })
            .ToListAsync(cancellationToken);

        var map = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in items)
        {
            var byName = NormalizeText(item.Name);
            if (!string.IsNullOrEmpty(byName)) map.TryAdd(byName, item.Id);
            var byCode = NormalizeText(item.Code);
            if (!string.IsNullOrEmpty(byCode)) map.TryAdd(byCode, item.Id);
        }
        return map;
    }

    private async Task<GeoLookupMaps> LoadGeographyMapsAsync(CancellationToken cancellationToken)
    {
        var raw = await (
            from u in _context.GeographyUnits.AsNoTracking()
            join t in _context.GeographyUnitTypes.AsNoTracking() on u.UnitTypeId equals t.Id
            join v in _context.GeographyUnitVersions.AsNoTracking() on u.Id equals v.UnitId
            where u.IsActive && v.EffectiveToUtc == null && (t.Code == "PROV" || t.Code == "WARD")
            select new { u.Id, TypeCode = t.Code, u.Code, v.Name, u.ParentUnitId }
        ).ToListAsync(cancellationToken);

        var provinces = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);
        var wardsByProvince = new Dictionary<(Guid, string), Guid>();
        var wardsGlobal = new Dictionary<string, Guid>(StringComparer.OrdinalIgnoreCase);

        foreach (var r in raw.Where(x => x.TypeCode == "PROV"))
        {
            var n = NormalizeText(r.Name);
            if (!string.IsNullOrEmpty(n)) provinces.TryAdd(n, r.Id);
            if (!string.IsNullOrEmpty(r.Code)) provinces.TryAdd(NormalizeText(r.Code), r.Id);
        }

        foreach (var r in raw.Where(x => x.TypeCode == "WARD"))
        {
            var n = NormalizeText(r.Name);
            if (string.IsNullOrEmpty(n)) continue;
            wardsGlobal.TryAdd(n, r.Id);
            if (r.ParentUnitId.HasValue)
            {
                wardsByProvince.TryAdd((r.ParentUnitId.Value, n), r.Id);
            }
        }

        return new GeoLookupMaps(provinces, wardsByProvince, wardsGlobal);
    }

    private static Guid? ResolveMap(
        IReadOnlyDictionary<string, Guid> map,
        string? rawValue,
        string fieldName,
        List<StudentFieldErrorDto> errors)
    {
        if (string.IsNullOrWhiteSpace(rawValue))
            return null;

        var key = NormalizeText(rawValue);
        if (map.TryGetValue(key, out var id))
            return id;

        errors.Add(new StudentFieldErrorDto { Field = fieldName, Message = $"Không tìm thấy giá trị danh mục '{rawValue}'." });
        return null;
    }

    /// <summary>
    /// Gợi ý ánh xạ tiêu đề cột -> khoá trường. So khớp theo TỪ nguyên vẹn (không phải chuỗi con),
    /// ưu tiên khớp chính xác, sau đó alias dài nhất; mỗi cột và mỗi trường chỉ được gán một lần.
    /// (Tránh lỗi "Họ và tên" bị ghép vào lastName vì alias "ho" nằm trong "ho va ten".)
    /// </summary>
    internal static Dictionary<string, string> SuggestMappings(IReadOnlyList<string> headers)
    {
        var candidates = new List<(int HeaderIndex, string Header, string FieldKey, int Score)>();

        for (var i = 0; i < headers.Count; i++)
        {
            var header = headers[i];
            var words = ToMatchWords(NormalizeHeaderForMatch(header));
            if (words.Length == 0)
                continue;

            var paddedHeader = $" {words} ";
            foreach (var (fieldKey, aliases) in ImportHeaderAliases)
            {
                var best = 0;
                foreach (var alias in aliases)
                {
                    var aliasWords = ToMatchWords(alias);
                    if (aliasWords.Length == 0)
                        continue;

                    var score = aliasWords == words
                        ? 10_000 + aliasWords.Length
                        : paddedHeader.Contains($" {aliasWords} ", StringComparison.Ordinal) ? aliasWords.Length : 0;
                    best = Math.Max(best, score);
                }

                if (best > 0)
                    candidates.Add((i, header, fieldKey, best));
            }
        }

        var mappings = new Dictionary<string, string>();
        var usedFields = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var c in candidates.OrderByDescending(c => c.Score).ThenBy(c => c.HeaderIndex))
        {
            if (mappings.ContainsKey(c.Header) || usedFields.Contains(c.FieldKey))
                continue;

            mappings[c.Header] = c.FieldKey;
            usedFields.Add(c.FieldKey);
        }

        return mappings;
    }

    /// <summary>Chuẩn hoá về dãy từ cách nhau một khoảng trắng; ký tự không phải chữ/số là dấu phân tách.</summary>
    private static string ToMatchWords(string normalized)
    {
        var sb = new System.Text.StringBuilder(normalized.Length);
        foreach (var ch in normalized)
            sb.Append(char.IsLetterOrDigit(ch) ? ch : ' ');

        return MultiSpaceRegex().Replace(sb.ToString(), " ").Trim();
    }

    private static string NormalizeHeaderForMatch(string input)
    {
        var withoutHints = Regex.Replace(input ?? string.Empty, @"\([^)]*\)", string.Empty);
        return NormalizeText(withoutHints);
    }

    private static string NormalizeText(string? input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        var normalized = input.Trim().Replace('Đ', 'D').Replace('đ', 'd').Normalize(System.Text.NormalizationForm.FormD);
        var sb = new System.Text.StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(ch));
        }

        return MultiSpaceRegex().Replace(sb.ToString(), " ").Trim();
    }

    private static string NormalizeDigits(string? input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        return new string(input.Where(char.IsDigit).ToArray());
    }

    private static string? NormalizeGenderInput(string raw)
    {
        var norm = NormalizeText(raw);
        return norm switch
        {
            "nam" or "male" or "m" => "Male",
            "nu" or "female" or "f" => "Female",
            "khac" or "other" or "o" => "Other",
            _ => null
        };
    }

    private static string FormatGenderVi(string? gender) => (gender ?? string.Empty).Trim().ToLowerInvariant() switch
    {
        "male" or "nam" => "Nam",
        "female" or "nữ" or "nu" => "Nữ",
        "other" or "khác" or "khac" => "Khác",
        _ => "Chưa xác định"
    };

    private static string FormatCompletenessVi(string? level) => level switch
    {
        "Complete" => "Đầy đủ",
        "NeedsAttention" => "Cần bổ sung",
        _ => "Thiếu nhiều thông tin"
    };

    private async Task LogAuditAsync(
        string action,
        string entityName,
        string entityId,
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
                NewValues = newValues,
                UserId = _currentUser.UserId,
                UserName = _currentUser.Username,
                LegalEntityId = legalEntityId
            }, cancellationToken);
        }
        catch
        {
            // Không chặn luồng chính nếu audit service lỗi
        }
    }

    private sealed record EvaluatedImportRow(StudentImportPreviewRowDto Preview, StudentBatchRowRequest BatchRow);
    private sealed record EvaluatedImportBatch(List<EvaluatedImportRow> Rows);
    private sealed record GeoLookupMaps(
        Dictionary<string, Guid> Provinces,
        Dictionary<(Guid, string), Guid> WardsByProvince,
        Dictionary<string, Guid> WardsGlobal);

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    private static partial Regex EmailRegex();
}
