using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;

namespace ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

/// <summary>
/// Read-side cấu hình & tiến độ checklist hồ sơ học viên — 100% Stored Procedure (Rule 15).
/// </summary>
public interface IStudentChecklistReadService
{
    Task<IReadOnlyList<ChecklistTemplateListItemDto>> GetTemplatesAsync(
        string? searchTerm,
        string? status,
        CancellationToken cancellationToken = default);

    Task<ChecklistTemplateDetailDto?> GetTemplateByIdAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ApplicableChecklistTemplateDto>> GetApplicableTemplatesAsync(
        Guid partyId,
        DateTime? asOfDate,
        CancellationToken cancellationToken = default);

    Task<StudentChecklistDto?> GetStudentChecklistAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    Task<StudentDossierTrackingDto?> GetDossierTrackingAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    Task<DossierFunnelDto> GetDossierFunnelAsync(
        Guid? legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Write-side: cấu hình bộ checklist (Draft -> Published -> Retired) và áp/cập nhật checklist cho học viên.
/// </summary>
public interface IStudentChecklistWriteService
{
    Task<Result<Guid>> CreateTemplateAsync(SaveChecklistTemplateRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> UpdateTemplateAsync(Guid id, SaveChecklistTemplateRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateNewVersionAsync(Guid id, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CopyTemplateAsync(Guid id, CopyChecklistTemplateRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> PublishTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> RetireTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> DeleteTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> ApplyToStudentAsync(Guid partyId, ApplyStudentChecklistRequest request, CancellationToken cancellationToken = default);

    Task<Result<BulkOperationResultDto>> BulkApplyAsync(BulkApplyStudentChecklistRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> UpdateItemAsync(Guid itemId, UpdateStudentChecklistItemRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> UpdateEnrollmentDateAsync(Guid partyId, UpdateEnrollmentDateRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> ChangeDossierMilestoneAsync(Guid partyId, ChangeDossierMilestoneRequest request, CancellationToken cancellationToken = default);

    Task<Result<BulkOperationResultDto>> BulkChangeDossierMilestoneAsync(BulkChangeDossierMilestoneRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> ChangeTrainingStatusAsync(Guid partyId, ChangeTrainingStatusRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> AttachItemDocumentAsync(Guid itemId, IStudentDocumentUpload file, CancellationToken cancellationToken = default);
}
