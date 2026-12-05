using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Nhập đổi ca theo ngày từ Excel / CSV (mỗi dòng: nhân viên × ngày × mẫu ngày). Quyền <c>ta.schedule.import</c> theo
/// pháp nhân của nhân viên — độc lập với <c>ta.schedule.edit</c> (rule 40). Xem trước không ghi gì; lưu thì cả tệp
/// cùng thành công hoặc không dòng nào được ghi. Giới hạn như đổi ca hàng loạt: 200 nhân viên, các ngày trong 62 ngày.
/// </summary>
public interface ITaDailyOverrideImportService
{
    Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default);

    Task<Result<TaDailyOverrideImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default);

    /// <summary>Đọc lại và kiểm tra lại chính tệp đã xem trước rồi mới ghi — không tin danh sách dòng do trình duyệt gửi lại.</summary>
    Task<Result<TaDailyOverrideImportCommitResultDto>> CommitAsync(IUploadedFile file, CancellationToken ct = default);
}
