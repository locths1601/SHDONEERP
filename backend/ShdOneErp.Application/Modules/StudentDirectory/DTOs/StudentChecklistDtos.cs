namespace ShdOneErp.Application.Modules.StudentDirectory.DTOs;

// =========================================================================
// CẤU HÌNH BỘ CHECKLIST HỒ SƠ (Std_ChecklistTemplates)
// =========================================================================

public class ChecklistTemplateListItemDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public int VersionNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public string MarketCode { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string? Description { get; set; }
    public string? SourceDocument { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
    public int StageCount { get; set; }
    public int ItemCount { get; set; }
    public int RequiredItemCount { get; set; }
    public int AppliedStudentCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
}

public class ChecklistTemplateStageDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int DisplayOrder { get; set; }
    public int StartOffsetDays { get; set; }
    public int DueOffsetDays { get; set; }
}

public class ChecklistTemplateItemDto
{
    public Guid Id { get; set; }
    public Guid StageId { get; set; }
    public string StageCode { get; set; } = string.Empty;
    public string DocumentCode { get; set; } = string.Empty;
    public string DocumentName { get; set; } = string.Empty;
    public string? Requirement { get; set; }
    public string RequirementLevel { get; set; } = string.Empty;
    public string SubmissionTiming { get; set; } = string.Empty;
    public int? DueOffsetDays { get; set; }
    public int EffectiveDueOffsetDays { get; set; }
    public int? ValidityDays { get; set; }
    public string? FileNamePattern { get; set; }
    public int DisplayOrder { get; set; }
}

public class ChecklistTemplateDetailDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public int VersionNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public string MarketCode { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string? Description { get; set; }
    public string? SourceDocument { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
    public int AppliedStudentCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public List<ChecklistTemplateStageDto> Stages { get; set; } = new();
    public List<ChecklistTemplateItemDto> Items { get; set; } = new();
}

public class ChecklistTemplateStageInput
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int DisplayOrder { get; set; }
    public int StartOffsetDays { get; set; }
    public int DueOffsetDays { get; set; }
}

public class ChecklistTemplateItemInput
{
    public string StageCode { get; set; } = string.Empty;
    public string DocumentCode { get; set; } = string.Empty;
    public string DocumentName { get; set; } = string.Empty;
    public string? Requirement { get; set; }
    public string RequirementLevel { get; set; } = "Required";
    public string SubmissionTiming { get; set; } = "AtIntake";
    public int? DueOffsetDays { get; set; }
    public int? ValidityDays { get; set; }
    public string? FileNamePattern { get; set; }
    public int DisplayOrder { get; set; }
}

/// <summary>Tạo mới / lưu bản nháp (thay toàn bộ giai đoạn & hạng mục).</summary>
public class SaveChecklistTemplateRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string MarketCode { get; set; } = "KOREA";
    public Guid? LegalEntityId { get; set; }
    public string? Description { get; set; }
    public string? SourceDocument { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public List<ChecklistTemplateStageInput> Stages { get; set; } = new();
    public List<ChecklistTemplateItemInput> Items { get; set; } = new();
    /// <summary>Base64 RowVersion — bắt buộc khi cập nhật.</summary>
    public string? RowVersion { get; set; }
}

public class ChecklistTemplateActionRequest
{
    public string? RowVersion { get; set; }
}

/// <summary>Sao chép một bộ checklist (mọi trạng thái) sang mã mới — tạo bản nháp phiên bản 1.</summary>
public class CopyChecklistTemplateRequest
{
    /// <summary>Mã bộ checklist mới (chưa tồn tại).</summary>
    public string? Code { get; set; }
    /// <summary>Tên bộ mới; bỏ trống = "{tên gốc} (bản sao)".</summary>
    public string? Name { get; set; }
}

public class ApplicableChecklistTemplateDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public int VersionNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public string MarketCode { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public DateTime? BaseDate { get; set; }
    public bool IsLegalEntitySpecific { get; set; }
}

// =========================================================================
// CHECKLIST HỒ SƠ CỦA HỌC VIÊN (Std_StudentChecklists)
// =========================================================================

public class StudentChecklistItemDto
{
    public Guid Id { get; set; }
    public string StageCode { get; set; } = string.Empty;
    public string StageName { get; set; } = string.Empty;
    public int StageOrder { get; set; }
    public DateTime StageStartDate { get; set; }
    public string DocumentCode { get; set; } = string.Empty;
    public string DocumentName { get; set; } = string.Empty;
    public string? Requirement { get; set; }
    public string RequirementLevel { get; set; } = string.Empty;
    public string SubmissionTiming { get; set; } = string.Empty;
    public DateTime DueDate { get; set; }
    public int? ValidityDays { get; set; }
    public string? FileNamePattern { get; set; }
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? IssuedDate { get; set; }
    public DateTime? ExpiryDate { get; set; }
    public bool IsExpired { get; set; }
    public bool IsCounted { get; set; }
    public bool IsOverdue { get; set; }
    public DateTime? ReceivedDate { get; set; }
    public string? ReceivedByName { get; set; }
    public DateTime? CheckedAtUtc { get; set; }
    public string? CheckedByName { get; set; }
    public string? Note { get; set; }
    public Guid? DocumentId { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
}

public class StudentChecklistDto
{
    public Guid PartyId { get; set; }
    public string StudentCode { get; set; } = string.Empty;
    public string? FullName { get; set; }
    public Guid LegalEntityId { get; set; }
    public DateTime? ProfileEnrollmentDate { get; set; }
    public DateTime ProfileCreatedAtUtc { get; set; }
    public Guid? ChecklistId { get; set; }
    public Guid? TemplateId { get; set; }
    public string? TemplateCode { get; set; }
    public string? TemplateName { get; set; }
    public int? TemplateVersionNo { get; set; }
    public DateTime? ChecklistEnrollmentDate { get; set; }
    public DateTime? AppliedAtUtc { get; set; }
    public string? AppliedByName { get; set; }
    public int? CountedItems { get; set; }
    public int? PassedItems { get; set; }
    public int? DueItems { get; set; }
    public int? OverdueItems { get; set; }
    public int? NeedsSupplementItems { get; set; }
    public int? SubmittedItems { get; set; }
    public int? ProgressPercent { get; set; }
    public string? CurrentStageName { get; set; }
    public DateTime? NextDueDate { get; set; }
    public string? ProgressLevel { get; set; }
    public string? OverdueItemsCsv { get; set; }
    public DateTime ReferenceDate { get; set; }
    public byte[]? RowVersion { get; set; }
    public List<StudentChecklistItemDto> Items { get; set; } = new();
}

public class ApplyStudentChecklistRequest
{
    /// <summary>Bộ checklist chỉ định. Null => tự chọn bộ duy nhất đang hiệu lực.</summary>
    public Guid? TemplateId { get; set; }
    /// <summary>Ngày nhập học. Null => dùng ngày nhập học đã lưu, hoặc ngày tạo hồ sơ.</summary>
    public DateTime? EnrollmentDate { get; set; }
}

public class BulkApplyStudentChecklistRequest
{
    public List<Guid> PartyIds { get; set; } = new();
    public Guid? TemplateId { get; set; }
    /// <summary>Chỉ dùng cho học viên CHƯA có ngày nhập học.</summary>
    public DateTime? EnrollmentDate { get; set; }
}

public class UpdateStudentChecklistItemRequest
{
    public string Status { get; set; } = string.Empty;
    public DateTime? IssuedDate { get; set; }
    public DateTime? ReceivedDate { get; set; }
    public string? Note { get; set; }
    public string? RowVersion { get; set; }
}

public class UpdateEnrollmentDateRequest
{
    public DateTime? EnrollmentDate { get; set; }
}

// =========================================================================
// THEO DÕI HỒ SƠ: TRẠNG THÁI HỌC VIÊN & MỐC TIẾN ĐỘ (migration 0039)
// =========================================================================

public class DossierMilestoneHistoryDto
{
    public Guid Id { get; set; }
    public Guid? FromItemId { get; set; }
    public string? FromName { get; set; }
    public Guid ToItemId { get; set; }
    public string? ToName { get; set; }
    public bool IsBackward { get; set; }
    public string? Note { get; set; }
    public string? ChangedByName { get; set; }
    public DateTime ChangedAtUtc { get; set; }
}

public class StudentDossierTrackingDto
{
    public Guid PartyId { get; set; }
    public DateTime? EnrollmentDate { get; set; }
    public Guid? TrainingStatusItemId { get; set; }
    public string? TrainingStatusCode { get; set; }
    public string? TrainingStatusName { get; set; }
    public Guid? DossierMilestoneItemId { get; set; }
    public string? DossierMilestoneCode { get; set; }
    public string? DossierMilestoneName { get; set; }
    public int? DossierMilestoneOrder { get; set; }
    public DateTime? DossierMilestoneChangedAtUtc { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public string? ProcessingStaffFullName { get; set; }
    public Guid? SalesOwnerEmployeeId { get; set; }
    public string? SalesOwnerFullName { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public List<DossierMilestoneHistoryDto> History { get; set; } = new();
}

public class ChangeDossierMilestoneRequest
{
    public Guid MilestoneItemId { get; set; }
    public string? Note { get; set; }
}

public class BulkChangeDossierMilestoneRequest
{
    public List<Guid> PartyIds { get; set; } = new();
    public Guid MilestoneItemId { get; set; }
    public string? Note { get; set; }
}

public class ChangeTrainingStatusRequest
{
    public Guid TrainingStatusItemId { get; set; }
}

