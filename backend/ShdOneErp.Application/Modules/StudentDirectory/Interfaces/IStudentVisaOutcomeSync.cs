namespace ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

/// <summary>
/// PO-3 (06/12/2026): cổng xuyên module để AdmissionVisa cập nhật kết quả visa trên hồ sơ học viên (Rule 60 R1:
/// không ghi thẳng DbSet của module khác). Chỉ đánh dấu thay đổi; người gọi lưu trong cùng SaveChanges.
/// </summary>
public interface IStudentVisaOutcomeSync
{
    /// <param name="visaResult">Pending / Supplement / Granted / Refused, hoặc null khi không còn lần nộp nào có hiệu lực.</param>
    /// <returns>false khi học viên chưa có hồ sơ học viên (StudentProfile) — không tạo mới.</returns>
    Task<bool> ApplyAsync(Guid studentPartyId, string? visaResult, DateOnly? visaResultDate, Guid? userId, CancellationToken cancellationToken = default);
}
