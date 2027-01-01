using System.Globalization;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

/// <summary>Một dòng báo cáo cấp phát: tháng × phòng ban (của người lập, tại ngày cấp) × mặt hàng.</summary>
public sealed class StationeryIssueReportRowDto
{
    /// <summary>yyyy-MM.</summary>
    public string Month { get; set; } = string.Empty;
    public string? OrgUnitName { get; set; }
    public Guid ItemId { get; set; }
    public string ItemCode { get; set; } = string.Empty;
    public string ItemName { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public string? GroupName { get; set; }
    public int Quantity { get; set; }
    /// <summary>Số lượng × đơn giá hiện tại của mặt hàng (phiếu cấp không lưu giá).</summary>
    public decimal Amount { get; set; }
    public int RequestCount { get; set; }
}

public sealed class StationeryIssueReportQuery
{
    public Guid LegalEntityId { get; set; }
    /// <summary>yyyy-MM.</summary>
    public string? FromMonth { get; set; }
    /// <summary>yyyy-MM.</summary>
    public string? ToMonth { get; set; }
}

public interface IStationeryReportReader
{
    Task<IReadOnlyList<StationeryIssueReportRowDto>> GetIssueReportAsync(Guid userId, Guid legalEntityId, DateOnly fromMonth, DateOnly toMonth, CancellationToken ct = default);
}

public interface IStationeryReportService
{
    Task<Result<IReadOnlyList<StationeryIssueReportRowDto>>> GetIssueReportAsync(StationeryIssueReportQuery query, CancellationToken ct = default);
    Task<Result<DownloadedFile>> ExportIssueReportAsync(StationeryIssueReportQuery query, CancellationToken ct = default);
}

/// <summary>
/// Báo cáo cấp phát văn phòng phẩm (HC-V06). Xem: SP tự lọc quyền (quản lý kho, duyệt cấp hoặc xuất tại pháp nhân).
/// Xuất Excel: cần thêm <c>eoffice.stationery.export</c> tại pháp nhân đó (rule 40: độc lập).
/// </summary>
public sealed class StationeryReportService : IStationeryReportService
{
    public const int MaxMonths = 12;

    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IStationeryReportReader _reader;

    public StationeryReportService(ICurrentUser currentUser, IPermissionResolver permissions, IStationeryReportReader reader)
    {
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
    }

    public static Result<(DateOnly From, DateOnly To)> ParseRange(StationeryIssueReportQuery q)
    {
        if (q.LegalEntityId == Guid.Empty) return Result<(DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", "Chọn pháp nhân.");
        if (!TryMonth(q.FromMonth, out var from) || !TryMonth(q.ToMonth, out var to))
            return Result<(DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", "Tháng phải có dạng yyyy-MM.");
        if (to < from) return Result<(DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", "Tháng kết thúc phải sau tháng bắt đầu.");
        if ((to.Year - from.Year) * 12 + to.Month - from.Month >= MaxMonths)
            return Result<(DateOnly, DateOnly)>.Fail("VALIDATION_ERROR", $"Báo cáo tối đa {MaxMonths} tháng.");
        return Result<(DateOnly, DateOnly)>.Ok((from, to));
    }

    private static bool TryMonth(string? text, out DateOnly month)
    {
        var ok = DateOnly.TryParseExact((text ?? string.Empty).Trim() + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out month);
        return ok && month.Year is >= 2000 and <= 2100;
    }

    public async Task<Result<IReadOnlyList<StationeryIssueReportRowDto>>> GetIssueReportAsync(StationeryIssueReportQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IReadOnlyList<StationeryIssueReportRowDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var range = ParseRange(query);
        if (!range.Success) return Result<IReadOnlyList<StationeryIssueReportRowDto>>.Fail(range.ErrorCode!, range.Message!);
        return Result<IReadOnlyList<StationeryIssueReportRowDto>>.Ok(await _reader.GetIssueReportAsync(me, query.LegalEntityId, range.Data.From, range.Data.To, ct));
    }

    public async Task<Result<DownloadedFile>> ExportIssueReportAsync(StationeryIssueReportQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<DownloadedFile>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var range = ParseRange(query);
        if (!range.Success) return Result<DownloadedFile>.Fail(range.ErrorCode!, range.Message!);
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.StationeryExport, query.LegalEntityId, ct))
            return Result<DownloadedFile>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.StationeryExport} tại pháp nhân này.");

        var rows = await _reader.GetIssueReportAsync(me, query.LegalEntityId, range.Data.From, range.Data.To, ct);
        static string? S(string? v) => StudentExcelPackageHelper.SanitizeSpreadsheetFormula(v);
        var data = rows.Select(r => (IReadOnlyList<string?>)new[]
        {
            $"{r.Month[5..]}/{r.Month[..4]}", S(r.OrgUnitName ?? "Chưa xác định"), S(r.ItemCode), S(r.ItemName), S(r.Unit), S(r.GroupName),
            r.Quantity.ToString(CultureInfo.InvariantCulture), r.Amount.ToString("0.##", CultureInfo.InvariantCulture), r.RequestCount.ToString(CultureInfo.InvariantCulture),
        }).ToList();
        data.Add(new[] { "Tổng", null, null, null, null, null, rows.Sum(r => r.Quantity).ToString(CultureInfo.InvariantCulture),
            rows.Sum(r => r.Amount).ToString("0.##", CultureInfo.InvariantCulture), null });

        var bytes = StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("Cấp phát VPP",
            new[] { "Tháng", "Phòng ban", "Mã hàng", "Tên hàng", "Đơn vị tính", "Nhóm hàng", "Số lượng cấp", "Giá trị (theo đơn giá hiện tại)", "Số đề nghị" }, data));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = $"Bao_cao_cap_phat_VPP_{range.Data.From:yyyy-MM}_{range.Data.To:yyyy-MM}.xlsx",
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }
}
