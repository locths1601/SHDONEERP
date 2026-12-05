using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;

/// <summary>Đọc hồ sơ visa qua sp_Admission_VisaCase_GetByApplicationId (fail-closed theo admission.visa.view).</summary>
public interface IVisaCaseReadService
{
    Task<VisaCaseDto?> GetByApplicationIdAsync(Guid applicationId, CancellationToken cancellationToken = default);
}

/// <summary>Ghi hồ sơ visa (PO-3, US-KR-11). Kiểm quyền theo phạm vi của hồ sơ du học.</summary>
public interface IVisaCaseWriteService
{
    /// <summary>Ghi lần nộp mới; tạo hồ sơ visa ở lần đầu. Quyền admission.visa.manage.</summary>
    Task<Result<Guid>> CreateAttemptAsync(Guid applicationId, CreateVisaAttemptRequest request, CancellationToken cancellationToken = default);

    /// <summary>Bổ sung / phỏng vấn / rút. Quyền admission.visa.manage.</summary>
    Task<Result> UpdateProgressAsync(Guid attemptId, UpdateVisaAttemptProgressRequest request, CancellationToken cancellationToken = default);

    /// <summary>Đậu / Trượt. Quyền admission.visa.approve.</summary>
    Task<Result> RecordResultAsync(Guid attemptId, RecordVisaResultRequest request, CancellationToken cancellationToken = default);
}
