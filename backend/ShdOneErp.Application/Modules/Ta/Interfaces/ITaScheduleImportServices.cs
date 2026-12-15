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

    /// <summary>Mẫu ngày người gọi được dùng khi nhập (cùng danh mục với sheet "Mẫu ngày" của file mẫu).</summary>
    Task<Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>> PatternsAsync(CancellationToken ct = default);

    /// <summary>
    /// T39 — như <see cref="PreviewAsync"/> nhưng các dòng đến từ lưới trên màn hình thay vì từ tệp.
    /// <c>RowNumber</c> của mỗi dòng kết quả = vị trí (đếm từ 0) của dòng đó trong <c>rows</c> của yêu cầu.
    /// </summary>
    Task<Result<TaDailyOverrideImportPreviewDto>> PreviewRowsAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default);

    /// <summary>Kiểm tra lại chính các dòng của yêu cầu rồi mới ghi (không tin id do trình duyệt gửi); còn dòng lỗi thì không ghi dòng nào.</summary>
    Task<Result<TaDailyOverrideImportCommitResultDto>> CommitRowsAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default);

    // ---- Kênh sửa: sửa ca trực tiếp trên lưới của Bảng phân ca. Quyền ta.schedule.edit theo pháp nhân của nhân viên,
    //      KHÔNG phải ta.schedule.import (rule 40) — cùng bộ kiểm tra và cách ghi với các dòng của lưới nhập ở trên.

    /// <summary>Mẫu ngày người gọi được dùng khi sửa đổi ca (lọc theo ta.schedule.edit).</summary>
    Task<Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>> GridPatternsAsync(CancellationToken ct = default);

    /// <summary>Như <see cref="PreviewRowsAsync"/> nhưng dưới quyền ta.schedule.edit. Không ghi gì.</summary>
    Task<Result<TaDailyOverrideImportPreviewDto>> PreviewGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default);

    /// <summary>Như <see cref="CommitRowsAsync"/> nhưng dưới quyền ta.schedule.edit; đổi ca được ghi với nguồn "Manual".</summary>
    Task<Result<TaDailyOverrideImportCommitResultDto>> CommitGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default);
}
