using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side của module Danh bạ Học viên (STUDENT-DIR-01).
/// Chỉ gọi Stored Procedure qua ISpExecutor — KHÔNG dùng LINQ/EF Core cho truy vấn nghiệp vụ.
///
/// Tên SP và tham số thực tế (đã apply trong migration 20261104_0020):
///   sp_Student_Directory_GetPagedList    (@SearchTerm, @Status, @LegalEntityId, @BranchId,
///                                         @PageNumber, @PageSize, @SortBy, @SortOrder,
///                                         @CurrentUserId, @TotalCount OUTPUT)
///   sp_Student_Directory_GetByPartyId    (@PartyId, @CurrentUserId, @TotalCount OUTPUT)
///   sp_Student_Directory_Lookup          (@SearchTerm, @Limit, @CurrentUserId, @TotalCount OUTPUT)
///   sp_Student_Directory_GetDocuments    (@PartyId, @CurrentUserId, @TotalCount OUTPUT)
///   sp_Student_Directory_GetBatchLookup  (@PartyIds, @CurrentUserId, @TotalCount OUTPUT)
/// </summary>
public class StudentDirectoryReadService : IStudentDirectoryReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public StudentDirectoryReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<PagedResult<StudentDirectoryListItemDto>> GetPagedAsync(
        StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<StudentDirectoryListItemDto>(
            "sp_Student_Directory_GetPagedList",
            new
            {
                query.SearchTerm,
                query.Status,
                query.LegalEntityId,
                query.BranchId,
                query.PageNumber,
                query.PageSize,
                query.SortBy,
                query.SortOrder,
                CurrentUserId = _currentUser.UserId,
                query.Gender,
                query.AgeMin,
                query.AgeMax,
                query.BusinessUnitId,
                query.SalesOwnerEmployeeId,
                query.HasSalesOwner,
                query.CreatedFrom,
                query.CreatedTo,
                query.UpdatedFrom,
                query.UpdatedTo,
                query.DataQualityFilter,
                query.ProcessingStaffEmployeeId,
                query.HasProcessingStaff,
                query.TrainingStatusItemId,
                query.DossierMilestoneItemId,
                query.IntakeTermItemId,
                query.TargetSchoolItemId,
                query.VisaResult
            },
            totalCountParamName: "TotalCount",
            cancellationToken: cancellationToken);
    }

    public async Task<StudentDirectoryDetailDto?> GetByPartyIdAsync(
        Guid partyId,
        CancellationToken cancellationToken = default)
    {
        // SP trả về cột FLAT (Permanent*/Temporary*) - xem migration 20261104_0020.
        // DTO API lại dùng cấu trúc lồng, nên map thủ công từ hàng flat sang DTO.
        var row = await _spExecutor.ExecuteStoredProcedureSingleAsync<StudentDirectoryDetailRow>(
            "sp_Student_Directory_GetByPartyId",
            new
            {
                PartyId = partyId,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);

        if (row is null) return null;
        var dto = row.ToDetailDto();

        // Lấy danh sách kết quả học tập Cao đẳng / Đại học
        var academicResults = await _spExecutor.ExecuteStoredProcedureListAsync<StudentAcademicResultDto>(
            "sp_Student_Directory_GetAcademicResults",
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
        dto.AcademicResults = academicResults.ToList();

        // Lấy danh sách thành viên gia đình
        var familyMembers = await _spExecutor.ExecuteStoredProcedureListAsync<StudentFamilyMemberDto>(
            "sp_Student_Directory_GetFamilyMembers",
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
        dto.FamilyMembers = familyMembers.ToList();

        // Lấy danh sách thu nhập gia đình
        var incomePeriods = await _spExecutor.ExecuteStoredProcedureListAsync<StudentFamilyIncomePeriodDto>(
            "sp_Student_Directory_GetFamilyIncomePeriods",
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
        dto.FamilyIncomePeriods = incomePeriods.ToList();

        // Lấy các trường động mở rộng (SYS-FORM-02) và các nhóm lặp CUSTOM_COLLECTION (SYS-FORM-03)
        try
        {
            var customFields = await _spExecutor.ExecuteStoredProcedureListAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.FormFieldValueDto>(
                "sp_System_Form_FieldValue_GetByRecord",
                new { FormTargetType = "STUDENT_PROFILE", RecordId = partyId, CurrentUserId = _currentUser.UserId },
                cancellationToken);

            var dict = new Dictionary<string, object?>();
            foreach (var cf in customFields)
            {
                // MULTISELECT: trả về mảng ItemId để frontend hiển thị lại và gửi lại đúng định dạng khi lưu
                if (!string.IsNullOrWhiteSpace(cf.MultiSelectedItemsJson))
                {
                    try
                    {
                        using var doc = System.Text.Json.JsonDocument.Parse(cf.MultiSelectedItemsJson);
                        dict[cf.FieldCode] = doc.RootElement.EnumerateArray()
                            .Select(e => e.TryGetProperty("ItemId", out var id) ? id.GetString() : null)
                            .Where(id => !string.IsNullOrEmpty(id))
                            .ToList();
                        continue;
                    }
                    catch (System.Text.Json.JsonException)
                    {
                        // bỏ qua JSON lỗi, rơi xuống ánh xạ giá trị đơn
                    }
                }

                object? val = cf.SelectedItemId.HasValue
                    ? cf.SelectedItemId.Value.ToString()
                    : (object?)cf.StringValue ?? (object?)cf.DecimalValue ?? (object?)(cf.DateValue.HasValue ? cf.DateValue.Value.ToString("yyyy-MM-dd") : null) ?? (object?)cf.BoolValue;
                dict[cf.FieldCode] = val;
            }

            // Đọc thêm các nhóm lặp CUSTOM_COLLECTION trong phiên bản PUBLISHED của STUDENT_PROFILE
            var publishedGroups = await _spExecutor.ExecuteStoredProcedureMultipleAsync<IReadOnlyList<ShdOneErp.Application.Modules.SystemForms.DTOs.FormRepeatableGroupDto>>(
                "sp_System_Form_GetPublishedSchema",
                async reader =>
                {
                    var version = await reader.ReadFirstOrDefaultAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.FormVersionDto>();
                    if (version is null) return Array.Empty<ShdOneErp.Application.Modules.SystemForms.DTOs.FormRepeatableGroupDto>();
                    _ = await reader.ReadListAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.FormFieldDto>();
                    _ = await reader.ReadListAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.FormFieldPlacementDto>();
                    var groups = await reader.ReadListAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.FormRepeatableGroupDto>();
                    return groups;
                },
                new { FormCode = "STUDENT_PROFILE", CurrentUserId = _currentUser.UserId },
                cancellationToken);

            foreach (var grp in publishedGroups.Where(g => g.BindingMode == "CUSTOM_COLLECTION"))
            {
                var groupRows = await _spExecutor.ExecuteStoredProcedureMultipleAsync<List<Dictionary<string, object?>>>(
                    "sp_System_Form_CustomCollection_GetRowsByTarget",
                    async reader =>
                    {
                        var headers = await reader.ReadListAsync<CustomCollectionRowHeaderInternal>();
                        var cells = await reader.ReadListAsync<ShdOneErp.Application.Modules.SystemForms.DTOs.CustomCollectionCellValueDto>();
                        var cellsByRow = cells.GroupBy(c => c.RowId).ToDictionary(g => g.Key, g => g.ToList());
                        var list = new List<Dictionary<string, object?>>();

                        foreach (var h in headers.OrderBy(x => x.RowOrder))
                        {
                            var rowDict = new Dictionary<string, object?> { ["id"] = h.RowId.ToString() };
                            if (cellsByRow.TryGetValue(h.RowId, out var rowCells))
                            {
                                foreach (var cell in rowCells)
                                {
                                    object? cellVal = cell.SelectedItemId.HasValue
                                        ? cell.SelectedItemId.Value.ToString()
                                        : (object?)cell.StringValue
                                          ?? (object?)cell.DecimalValue
                                          ?? (object?)(cell.DateValue.HasValue ? cell.DateValue.Value.ToString("yyyy-MM-dd") : null)
                                          ?? (object?)cell.BoolValue;
                                    rowDict[cell.ColumnCode] = cellVal;
                                }
                            }
                            list.Add(rowDict);
                        }
                        return list;
                    },
                    new
                    {
                        FormTargetType = "STUDENT_PROFILE",
                        RecordId = partyId,
                        GroupCode = grp.GroupCode,
                        CurrentUserId = _currentUser.UserId
                    },
                    cancellationToken);

                dict[grp.GroupCode] = groupRows;
            }

            dto.CustomFields = dict;
        }
        catch
        {
            dto.CustomFields = new Dictionary<string, object?>();
        }

        return dto;
    }

    public async Task<IReadOnlyList<StudentDirectoryLookupItemDto>> LookupAsync(
        StudentDirectoryLookupQuery query,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<StudentDirectoryLookupItemDto>(
            "sp_Student_Directory_Lookup",
            new
            {
                query.SearchTerm,
                query.Limit,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<StudentDirectoryDocumentDto>> GetDocumentsAsync(
        Guid partyId,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<StudentDirectoryDocumentDto>(
            "sp_Student_Directory_GetDocuments",
            new
            {
                PartyId = partyId,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<StudentDirectoryBatchLookupItemDto>> GetBatchLookupAsync(
        IReadOnlyCollection<Guid> partyIds,
        CancellationToken cancellationToken = default)
    {
        if (partyIds is null || partyIds.Count == 0)
            return Array.Empty<StudentDirectoryBatchLookupItemDto>();

        // SP nhận danh sách partyId dạng CSV.
        var csv = string.Join(",", partyIds.Where(id => id != Guid.Empty).Select(id => id.ToString()));

        return await _spExecutor.ExecuteStoredProcedureListAsync<StudentDirectoryBatchLookupItemDto>(
            "sp_Student_Directory_GetBatchLookup",
            new
            {
                PartyIds = csv,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<StaffLookupItemDto>> LookupStaffAsync(
        string? searchTerm,
        bool? isSalesman = null,
        string? roleType = null,
        Guid? branchId = null,
        Guid? legalEntityId = null,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<StaffLookupItemDto>(
            "sp_Student_Directory_LookupStaff",
            new
            {
                SearchTerm = searchTerm,
                IsSalesman = isSalesman,
                RoleType = roleType,
                BranchId = branchId,
                LegalEntityId = legalEntityId,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<StudentDirectoryDocumentDto?> GetActiveAvatarAsync(
        Guid partyId,
        CancellationToken cancellationToken = default)
    {
        var documents = await GetDocumentsAsync(partyId, cancellationToken);
        return documents.FirstOrDefault(d => d.DocumentCategory == "Avatar");
    }

    public async Task<StudentDirectoryStatsDto> GetStatsAsync(
        StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureMultipleAsync(
            "sp_Student_Directory_GetStats",
            async reader =>
            {
                var flat = await reader.ReadFirstOrDefaultAsync<StudentStatsSummaryRow>();
                var topSalesmen = (await reader.ReadListAsync<TopSalesmanKpiDto>()).ToList();

                if (flat is null)
                {
                    return new StudentDirectoryStatsDto
                    {
                        ReferenceDate = DateTime.UtcNow.Date,
                        TopSalesmen = topSalesmen
                    };
                }

                return new StudentDirectoryStatsDto
                {
                    TotalStudents = flat.TotalStudents,
                    ActiveCount = flat.ActiveCount,
                    InactiveCount = flat.InactiveCount,
                    NewLast30DaysCount = flat.NewLast30DaysCount,
                    MaleCount = flat.MaleCount,
                    FemaleCount = flat.FemaleCount,
                    OtherGenderCount = flat.OtherGenderCount,
                    UnspecifiedGenderCount = flat.UnspecifiedGenderCount,
                    MalePercentage = flat.MalePercentage,
                    FemalePercentage = flat.FemalePercentage,
                    AverageAge = flat.AverageAge,
                    ValidDobCount = flat.ValidDobCount,
                    MissingOrInvalidDobCount = flat.MissingOrInvalidDobCount,
                    ReferenceDate = flat.ReferenceDate,
                    TopSalesmen = topSalesmen,
                    DataQuality = new StudentDataQualitySummaryDto
                    {
                        CompleteCount = flat.CompleteCount,
                        NeedsAttentionCount = flat.NeedsAttentionCount,
                        IncompleteCount = flat.IncompleteCount,
                        MissingInfoCount = flat.MissingInfoCount,
                        MissingContactCount = flat.MissingContactCount,
                        UnassignedSalesCount = flat.UnassignedSalesCount,
                        SuspectedDuplicateCount = flat.SuspectedDuplicateCount,
                        ConfirmedDuplicateCount = flat.ConfirmedDuplicateCount,
                        InvalidDataCount = flat.InvalidDataCount
                    }
                };
            },
            new
            {
                query.SearchTerm,
                query.Status,
                query.Gender,
                query.AgeMin,
                query.AgeMax,
                query.LegalEntityId,
                query.BusinessUnitId,
                query.BranchId,
                query.SalesOwnerEmployeeId,
                query.HasSalesOwner,
                query.CreatedFrom,
                query.CreatedTo,
                query.UpdatedFrom,
                query.UpdatedTo,
                query.DataQualityFilter,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<StudentOrgFiltersDto> GetOrgFiltersAsync(
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureMultipleAsync(
            "sp_Student_Directory_GetOrgFilters",
            async reader =>
            {
                var legalEntities = (await reader.ReadListAsync<OrgFilterNodeDto>()).ToList();
                var businessUnits = (await reader.ReadListAsync<OrgFilterNodeDto>()).ToList();
                var branches = (await reader.ReadListAsync<BranchFilterNodeDto>()).ToList();

                return new StudentOrgFiltersDto
                {
                    LegalEntities = legalEntities,
                    BusinessUnits = businessUnits,
                    Branches = branches
                };
            },
            new { CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public async Task<StudentQuickView360Dto?> GetQuickView360Async(
        Guid partyId,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureMultipleAsync<StudentQuickView360Dto?>(
            "sp_Student_Directory_GetQuickView360",
            async reader =>
            {
                var mainRow = await reader.ReadFirstOrDefaultAsync<StudentQuickViewRow>();
                if (mainRow is null)
                    return null;

                var duplicates = (await reader.ReadListAsync<StudentDuplicateMatchDto>()).ToList();
                var roles = (await reader.ReadListAsync<StudentPartyRoleDto>()).ToList();
                var identifications = (await reader.ReadListAsync<StudentPartyIdentificationDto>()).ToList();
                var relationships = (await reader.ReadListAsync<StudentPartyRelationshipDto>()).ToList();
                var applications = (await reader.ReadListAsync<StudentRelatedApplicationDto>()).ToList();
                var documents = (await reader.ReadListAsync<StudentDirectoryDocumentDto>()).ToList();
                var auditTimeline = (await reader.ReadListAsync<StudentAuditTimelineItemDto>()).ToList();

                var profile = mainRow.ToDetailDto();

                var criteria = new List<CompletenessCriterionDto>
                {
                    new() { Key = "fullName", Label = "Họ và tên hợp lệ", Weight = 20, Completed = mainRow.HasValidName == 1 },
                    new() { Key = "phone", Label = "Số điện thoại chính", Weight = 20, Completed = mainRow.HasPhone == 1 },
                    new() { Key = "email", Label = "Email chính", Weight = 10, Completed = mainRow.HasEmail == 1 },
                    new() { Key = "dateOfBirth", Label = "Ngày sinh hợp lệ", Weight = 20, Completed = mainRow.HasValidDob == 1 },
                    new() { Key = "gender", Label = "Giới tính xác định", Weight = 10, Completed = mainRow.HasGender == 1 },
                    new() { Key = "address", Label = "Địa chỉ thường trú", Weight = mainRow.HasPermanentAddress == 1 ? 10 : 10, Completed = mainRow.HasPermanentAddress == 1 },
                    new() { Key = "salesOwner", Label = "Sales phụ trách", Weight = 10, Completed = mainRow.HasSalesOwner == 1 },
                };

                var missingFields = criteria.Where(c => !c.Completed).Select(c => c.Label).ToList();

                var anomalies = new List<string>();
                if (mainRow.AnomalyFutureOrBadDob == 1) anomalies.Add("Ngày sinh nằm ở tương lai hoặc ngoài khoảng hợp lệ (trước 1900).");
                if (mainRow.AnomalyInvalidEmail == 1) anomalies.Add("Định dạng Email chính chưa chuẩn.");
                if (mainRow.AnomalyInvalidPhone == 1) anomalies.Add("Số điện thoại chính quá ngắn hoặc không hợp lệ (< 8 chữ số).");

                return new StudentQuickView360Dto
                {
                    Profile = profile,
                    Age = mainRow.Age,
                    CreatedByName = mainRow.CreatedByName,
                    UpdatedByName = mainRow.UpdatedByName,
                    CompletenessScore = mainRow.CompletenessScore,
                    CompletenessLevel = mainRow.CompletenessLevel,
                    CompletenessCriteria = criteria,
                    MissingFields = missingFields,
                    DataAnomalies = anomalies,
                    DuplicateMatches = duplicates,
                    PartyRoles = roles,
                    Identifications = identifications,
                    Relationships = relationships,
                    Applications = applications,
                    Documents = documents,
                    AuditTimeline = auditTimeline
                };
            },
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public async Task<IReadOnlyList<StudentDuplicatePairDto>> GetDuplicatesAsync(
        Guid? legalEntityId = null,
        string? severity = null,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<StudentDuplicatePairDto>(
            "sp_Student_Directory_GetDuplicates",
            new
            {
                LegalEntityId = legalEntityId,
                Severity = severity,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<UserWorkspaceViewDto>> GetWorkspaceViewsAsync(
        string workspaceKey = "STUDENT_DIRECTORY",
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<UserWorkspaceViewDto>(
            "sp_Student_Directory_GetWorkspaceViews",
            new
            {
                WorkspaceKey = string.IsNullOrWhiteSpace(workspaceKey) ? "STUDENT_DIRECTORY" : workspaceKey.Trim().ToUpperInvariant(),
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<StudentExportRowDto>> GetExportRowsAsync(
        StudentExportRequest request,
        int maxRows = 10000,
        CancellationToken cancellationToken = default)
    {
        var partyIdsCsv = request.SelectedPartyIds is { Count: > 0 }
            ? string.Join(",", request.SelectedPartyIds.Where(id => id != Guid.Empty).Distinct())
            : null;

        var filter = request.Filter ?? new StudentDirectoryFilterQuery();

        return await _spExecutor.ExecuteStoredProcedureListAsync<StudentExportRowDto>(
            "sp_Student_Directory_Export",
            new
            {
                PartyIdsCsv = partyIdsCsv,
                filter.SearchTerm,
                filter.Status,
                filter.Gender,
                filter.AgeMin,
                filter.AgeMax,
                filter.LegalEntityId,
                filter.BusinessUnitId,
                filter.BranchId,
                filter.SalesOwnerEmployeeId,
                filter.HasSalesOwner,
                filter.CreatedFrom,
                filter.CreatedTo,
                filter.UpdatedFrom,
                filter.UpdatedTo,
                filter.DataQualityFilter,
                filter.ProcessingStaffEmployeeId,
                filter.HasProcessingStaff,
                filter.TrainingStatusItemId,
                filter.DossierMilestoneItemId,
                filter.IntakeTermItemId,
                filter.TargetSchoolItemId,
                filter.VisaResult,
                MaxRows = maxRows,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public async Task<BulkQualityCheckResultDto> CheckQualityAsync(
        BulkQualityCheckRequest request,
        CancellationToken cancellationToken = default)
    {
        var baseFilter = request.Filter ?? new StudentDirectoryFilterQuery();
        var targetIdSet = request.PartyIds
            .Where(id => id != Guid.Empty)
            .ToHashSet();

        if (!request.ApplyFiltered && targetIdSet.Count == 0)
        {
            return new BulkQualityCheckResultDto();
        }

        var collected = new List<StudentDirectoryListItemDto>();

        // Danh sách chọn tường minh: lọc tại SQL qua @PartyIdsCsv (migration 0084) -> không bỏ sót ID
        // nằm ngoài 1.000 dòng đầu theo CompletenessScore như cách duyệt trang trước đây.
        if (!request.ApplyFiltered)
        {
            collected.AddRange(await GetByExplicitPartyIdsAsync(targetIdSet, cancellationToken));
        }

        const int pageSize = 100;
        const int maxPages = 10; // Chế độ "theo bộ lọc": giới hạn tối đa 1.000 hồ sơ trong 1 lượt kiểm tra chất lượng tức thời

        for (var page = 1; request.ApplyFiltered && page <= maxPages; page++)
        {
            var pageQuery = new StudentDirectoryFilterQuery
            {
                SearchTerm = request.ApplyFiltered ? baseFilter.SearchTerm : null,
                Status = request.ApplyFiltered ? baseFilter.Status : null,
                Gender = request.ApplyFiltered ? baseFilter.Gender : null,
                AgeMin = request.ApplyFiltered ? baseFilter.AgeMin : null,
                AgeMax = request.ApplyFiltered ? baseFilter.AgeMax : null,
                LegalEntityId = request.ApplyFiltered ? baseFilter.LegalEntityId : null,
                BusinessUnitId = request.ApplyFiltered ? baseFilter.BusinessUnitId : null,
                BranchId = request.ApplyFiltered ? baseFilter.BranchId : null,
                SalesOwnerEmployeeId = request.ApplyFiltered ? baseFilter.SalesOwnerEmployeeId : null,
                HasSalesOwner = request.ApplyFiltered ? baseFilter.HasSalesOwner : null,
                CreatedFrom = request.ApplyFiltered ? baseFilter.CreatedFrom : null,
                CreatedTo = request.ApplyFiltered ? baseFilter.CreatedTo : null,
                UpdatedFrom = request.ApplyFiltered ? baseFilter.UpdatedFrom : null,
                UpdatedTo = request.ApplyFiltered ? baseFilter.UpdatedTo : null,
                DataQualityFilter = request.ApplyFiltered ? baseFilter.DataQualityFilter : null,
                PageNumber = page,
                PageSize = pageSize,
                SortBy = "CompletenessScore",
                SortOrder = "ASC"
            };

            var paged = await GetPagedAsync(pageQuery, cancellationToken);
            if (paged.Items.Count == 0)
                break;

            foreach (var item in paged.Items)
            {
                if (request.ApplyFiltered || targetIdSet.Contains(item.PartyId))
                {
                    collected.Add(item);
                }
            }

            if (!request.ApplyFiltered && collected.Count >= targetIdSet.Count)
                break;

            if (page * pageSize >= paged.TotalItems || paged.Items.Count < pageSize)
                break;
        }

        var items = collected.Select(s => new BulkQualityCheckRowDto
        {
            PartyId = s.PartyId,
            Code = s.Code,
            FullName = s.FullName,
            CompletenessScore = s.CompletenessScore,
            CompletenessLevel = s.CompletenessLevel,
            MissingFieldsCsv = s.MissingFieldsCsv,
            HasDataAnomaly = s.HasDataAnomaly,
            AnomalySummary = s.AnomalySummary,
            DuplicateSeverity = s.DuplicateSeverity
        }).ToList();

        return new BulkQualityCheckResultDto
        {
            TotalChecked = items.Count,
            CompleteCount = items.Count(i => string.Equals(i.CompletenessLevel, "Complete", StringComparison.OrdinalIgnoreCase)),
            NeedsAttentionCount = items.Count(i => string.Equals(i.CompletenessLevel, "NeedsAttention", StringComparison.OrdinalIgnoreCase)),
            IncompleteCount = items.Count(i => string.Equals(i.CompletenessLevel, "Incomplete", StringComparison.OrdinalIgnoreCase)),
            AnomalyCount = items.Count(i => i.HasDataAnomaly),
            DuplicateCount = items.Count(i => !string.IsNullOrWhiteSpace(i.DuplicateSeverity)),
            Items = items
        };
    }

    /// <summary>Số PartyId tối đa mỗi lần gọi SP (khớp trần PageSize 1.000 khi có @PartyIdsCsv, ~37KB CSV).</summary>
    internal const int QualityCheckIdChunkSize = 1000;

    private async Task<List<StudentDirectoryListItemDto>> GetByExplicitPartyIdsAsync(
        IReadOnlyCollection<Guid> partyIds,
        CancellationToken cancellationToken)
    {
        var result = new List<StudentDirectoryListItemDto>(partyIds.Count);

        foreach (var chunk in partyIds.Chunk(QualityCheckIdChunkSize))
        {
            var paged = await _spExecutor.ExecuteStoredProcedurePagedAsync<StudentDirectoryListItemDto>(
                "sp_Student_Directory_GetPagedList",
                new
                {
                    PageNumber = 1,
                    PageSize = QualityCheckIdChunkSize,
                    SortBy = "CompletenessScore",
                    SortOrder = "ASC",
                    CurrentUserId = _currentUser.UserId,
                    PartyIdsCsv = string.Join(",", chunk)
                },
                totalCountParamName: "TotalCount",
                cancellationToken: cancellationToken);

            result.AddRange(paged.Items);
        }

        // Giữ thứ tự như trước: CompletenessScore tăng dần trên toàn bộ danh sách chọn.
        return result
            .OrderBy(x => x.CompletenessScore)
            .ThenBy(x => x.FullName, StringComparer.CurrentCulture)
            .ToList();
    }
}

internal sealed class StudentStatsSummaryRow
{
    public int TotalStudents { get; set; }
    public int ActiveCount { get; set; }
    public int InactiveCount { get; set; }
    public int NewLast30DaysCount { get; set; }
    public int MaleCount { get; set; }
    public int FemaleCount { get; set; }
    public int OtherGenderCount { get; set; }
    public int UnspecifiedGenderCount { get; set; }
    public decimal MalePercentage { get; set; }
    public decimal FemalePercentage { get; set; }
    public decimal? AverageAge { get; set; }
    public int ValidDobCount { get; set; }
    public int MissingOrInvalidDobCount { get; set; }
    public DateTime ReferenceDate { get; set; }
    public int CompleteCount { get; set; }
    public int NeedsAttentionCount { get; set; }
    public int IncompleteCount { get; set; }
    public int MissingInfoCount { get; set; }
    public int MissingContactCount { get; set; }
    public int UnassignedSalesCount { get; set; }
    public int SuspectedDuplicateCount { get; set; }
    public int ConfirmedDuplicateCount { get; set; }
    public int InvalidDataCount { get; set; }
}

/// <summary>
/// Hàng kết quả mở rộng cho sp_Student_Directory_GetQuickView360.
/// </summary>
internal sealed class StudentQuickViewRow : StudentDirectoryDetailRow
{
    public int? Age { get; set; }
    public string? CreatedByName { get; set; }
    public string? UpdatedByName { get; set; }
    public int CompletenessScore { get; set; }
    public string CompletenessLevel { get; set; } = string.Empty;
    public int HasValidName { get; set; }
    public int HasPhone { get; set; }
    public int HasEmail { get; set; }
    public int HasValidDob { get; set; }
    public int HasGender { get; set; }
    public int HasPermanentAddress { get; set; }
    public int HasSalesOwner { get; set; }
    public int HasDataAnomaly { get; set; }
    public int AnomalyFutureOrBadDob { get; set; }
    public int AnomalyInvalidEmail { get; set; }
    public int AnomalyInvalidPhone { get; set; }
}

/// <summary>
/// Hàng kết quả thô của sp_Student_Directory_GetByPartyId (cột FLAT trả về từ SQL).
/// Dùng nội bộ để chuyển đổi sang DTO lồng mà frontend mong đợi.
/// </summary>
internal class StudentDirectoryDetailRow
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? Status { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? FullName { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? Nationality { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }

    public Guid? EducationLevelItemId { get; set; }
    public string? EducationLevelName { get; set; }
    public Guid? DegreeItemId { get; set; }
    public string? DegreeName { get; set; }
    public Guid? SchoolItemId { get; set; }
    public string? SchoolName { get; set; }
    public string? AdditionalCertificates { get; set; }
    public Guid? EthnicityItemId { get; set; }
    public string? EthnicityName { get; set; }
    public Guid? MaritalStatusItemId { get; set; }
    public string? MaritalStatusName { get; set; }
    public DateTime? LastContactDate { get; set; }

    public string? EmergencyContact1Name { get; set; }
    public string? EmergencyContact1Phone { get; set; }
    public string? EmergencyContact2Name { get; set; }
    public string? EmergencyContact2Phone { get; set; }
    public string? Notes { get; set; }

    public Guid? PermanentProvinceUnitId { get; set; }
    public string? PermanentProvinceName { get; set; }
    public Guid? PermanentWardUnitId { get; set; }
    public string? PermanentWardName { get; set; }
    public string? PermanentAddressDetail { get; set; }

    public Guid? TemporaryProvinceUnitId { get; set; }
    public string? TemporaryProvinceName { get; set; }
    public Guid? TemporaryWardUnitId { get; set; }
    public string? TemporaryWardName { get; set; }
    public string? TemporaryAddressDetail { get; set; }

    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public Guid? AvatarDocumentId { get; set; }

    // Mở rộng thông tin Extension V3
    public string? StudyAbroadAspiration { get; set; }
    public DateTime? ExpectedDepartureMonth { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public string? ProcessingStaffFullName { get; set; }
    public string? ProcessingStaffCode { get; set; }
    public string? ProcessingStaffJobTitle { get; set; }
    public Guid? ProcessingStaffUserId { get; set; }

    public Guid? SalesOwnerEmployeeId { get; set; }
    public string? SalesOwnerFullName { get; set; }
    public string? SalesOwnerCode { get; set; }
    public string? SalesOwnerJobTitle { get; set; }
    public Guid? SalesOwnerUserId { get; set; }
    public string? InternalNotes { get; set; }
    public int? GraduationYear { get; set; }
    public decimal? HighSchoolGpaGrade10 { get; set; }
    public decimal? HighSchoolGpaGrade11 { get; set; }
    public decimal? HighSchoolGpaGrade12 { get; set; }

    // Trạng thái học viên / mốc tiến độ / kế hoạch du học / visa / hộ chiếu (migration 0039–0041).
    // QA 19/11/2026 (BUG-STU-01): SP đã trả các cột này nhưng hàng map thiếu thuộc tính nên bị rơi
    // => xem nhanh 360 / form sửa hiển thị trống, và lưu form (ReplaceTrackingFields) xoá mất dữ liệu.
    public DateTime? EnrollmentDate { get; set; }
    public Guid? TrainingStatusItemId { get; set; }
    public string? TrainingStatusName { get; set; }
    public Guid? DossierMilestoneItemId { get; set; }
    public string? DossierMilestoneName { get; set; }
    public DateTime? DossierMilestoneChangedAtUtc { get; set; }
    public int? HighSchoolAbsentDays { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public string? IntakeTermName { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    public string? TargetSchoolName { get; set; }
    public string? VisaResult { get; set; }
    public DateTime? VisaResultDate { get; set; }
    public DateTime? DepartureDate { get; set; }
    public string? PassportNumber { get; set; }
    public DateTime? PassportExpiryDate { get; set; }

    /// <summary>Chuyển hàng FLAT thành DTO lồng theo shape của contract §3.3.</summary>
    public StudentDirectoryDetailDto ToDetailDto()
    {
        var permanent = BuildAddress(
            PermanentProvinceUnitId, PermanentProvinceName, PermanentWardUnitId, PermanentWardName, PermanentAddressDetail);
        var temporary = BuildAddress(
            TemporaryProvinceUnitId, TemporaryProvinceName, TemporaryWardUnitId, TemporaryWardName, TemporaryAddressDetail);

        return new StudentDirectoryDetailDto
        {
            PartyId = PartyId,
            Code = Code,
            Status = Status ?? string.Empty,
            RowVersion = RowVersion,
            FirstName = FirstName,
            LastName = LastName,
            FullName = FullName,
            DateOfBirth = DateOfBirth,
            Gender = Gender,
            Nationality = Nationality,
            PrimaryPhone = PrimaryPhone,
            PrimaryEmail = PrimaryEmail,
            EducationLevelItemId = EducationLevelItemId,
            EducationLevelName = EducationLevelName,
            DegreeItemId = DegreeItemId,
            DegreeName = DegreeName,
            SchoolItemId = SchoolItemId,
            SchoolName = SchoolName,
            AdditionalCertificates = AdditionalCertificates,
            EthnicityItemId = EthnicityItemId,
            EthnicityName = EthnicityName,
            MaritalStatusItemId = MaritalStatusItemId,
            MaritalStatusName = MaritalStatusName,
            LastContactDate = LastContactDate,
            EmergencyContact1Name = EmergencyContact1Name,
            EmergencyContact1Phone = EmergencyContact1Phone,
            EmergencyContact2Name = EmergencyContact2Name,
            EmergencyContact2Phone = EmergencyContact2Phone,
            Notes = Notes,
            PermanentAddress = permanent,
            TemporaryAddress = temporary,
            LegalEntityId = LegalEntityId,
            LegalEntityName = LegalEntityName,
            BusinessUnitId = BusinessUnitId,
            BusinessUnitName = BusinessUnitName,
            BranchId = BranchId,
            BranchName = BranchName,
            CreatedAtUtc = CreatedAtUtc,
            UpdatedAtUtc = UpdatedAtUtc,
            AvatarDocumentId = AvatarDocumentId,
            StudyAbroadAspiration = StudyAbroadAspiration,
            EnrollmentDate = EnrollmentDate,
            TrainingStatusItemId = TrainingStatusItemId,
            TrainingStatusName = TrainingStatusName,
            DossierMilestoneItemId = DossierMilestoneItemId,
            DossierMilestoneName = DossierMilestoneName,
            DossierMilestoneChangedAtUtc = DossierMilestoneChangedAtUtc,
            HighSchoolAbsentDays = HighSchoolAbsentDays,
            IntakeTermItemId = IntakeTermItemId,
            IntakeTermName = IntakeTermName,
            TargetSchoolItemId = TargetSchoolItemId,
            TargetSchoolName = TargetSchoolName,
            VisaResult = VisaResult,
            VisaResultDate = VisaResultDate,
            DepartureDate = DepartureDate,
            PassportNumber = PassportNumber,
            PassportExpiryDate = PassportExpiryDate,
            ExpectedDepartureMonth = ExpectedDepartureMonth,
            ProcessingStaffEmployeeId = ProcessingStaffEmployeeId,
            ProcessingStaffFullName = ProcessingStaffFullName,
            ProcessingStaffCode = ProcessingStaffCode,
            ProcessingStaffJobTitle = ProcessingStaffJobTitle,
            ProcessingStaffUserId = ProcessingStaffUserId,

            SalesOwnerEmployeeId = SalesOwnerEmployeeId,
            SalesOwnerFullName = SalesOwnerFullName,
            SalesOwnerCode = SalesOwnerCode,
            SalesOwnerJobTitle = SalesOwnerJobTitle,
            SalesOwnerUserId = SalesOwnerUserId,
            InternalNotes = InternalNotes,
            GraduationYear = GraduationYear,
            HighSchoolGpaGrade10 = HighSchoolGpaGrade10,
            HighSchoolGpaGrade11 = HighSchoolGpaGrade11,
            HighSchoolGpaGrade12 = HighSchoolGpaGrade12
        };
    }

    private static StudentAddressDto? BuildAddress(
        Guid? provinceUnitId,
        string? provinceName,
        Guid? wardUnitId,
        string? wardName,
        string? detail)
    {
        // Trả null khi không có bất kỳ thông tin địa chỉ nào.
        if (provinceUnitId is null && wardUnitId is null && string.IsNullOrWhiteSpace(detail) && string.IsNullOrWhiteSpace(provinceName))
            return null;

        return new StudentAddressDto
        {
            ProvinceUnitId = provinceUnitId,
            ProvinceName = provinceName,
            WardUnitId = wardUnitId,
            WardName = wardName,
            Detail = detail
        };
    }
}

internal sealed class CustomCollectionRowHeaderInternal
{
    public Guid RowId { get; set; }
    public Guid RecordId { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public int RowOrder { get; set; }
}
