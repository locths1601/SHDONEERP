namespace ShdOneErp.Domain.Entities.Hrm.Setup;

/// <summary>
/// Kiểm tra theo loại HĐ (mục 6.4): thời hạn tối thiểu / tối đa, số lần ký tiếp, số ngày thử việc.
/// <b>Chỉ cảnh báo</b> cho đến khi Pháp chế xác nhận tham số — không chặn lưu.
/// </summary>
public static class ContractTypeRules
{
    private const string Pending = " (tham số chờ Pháp chế xác nhận)";

    /// <param name="priorFixedTermCount">Số HĐ có thời hạn (không tính thử việc) đã ký trước đó trong cùng quan hệ lao động.</param>
    public static IReadOnlyList<string> Warnings(ContractType? type, DateTime from, DateTime? to, int priorFixedTermCount)
    {
        var warnings = new List<string>();
        if (type == null) return warnings;

        if (type.HasFixedTerm && !to.HasValue)
            warnings.Add($"Loại \"{type.Name}\" có thời hạn nhưng chưa có ngày kết thúc.");
        if (!type.HasFixedTerm && to.HasValue)
            warnings.Add($"Loại \"{type.Name}\" không xác định thời hạn nhưng lại có ngày kết thúc.");

        if (to.HasValue)
        {
            if (type.MaxMonths.HasValue && ContractLifecycle.ExceedsMonths(from, to.Value, type.MaxMonths.Value))
                warnings.Add($"Thời hạn {ContractLifecycle.TermMonths(from, to.Value)} tháng vượt mức tối đa {type.MaxMonths} tháng của loại \"{type.Name}\"{Pending}.");
            if (type.MinMonths.HasValue && ContractLifecycle.ShorterThanMonths(from, to.Value, type.MinMonths.Value))
                warnings.Add($"Thời hạn ngắn hơn mức tối thiểu {type.MinMonths} tháng của loại \"{type.Name}\"{Pending}.");
            if (type.IsProbation && type.MaxProbationDays.HasValue)
            {
                var days = (int)(to.Value.Date - from.Date).TotalDays + 1;
                if (days > type.MaxProbationDays.Value)
                    warnings.Add($"Thử việc {days} ngày, vượt mức tối đa {type.MaxProbationDays} ngày{Pending}.");
            }
        }

        if (type.HasFixedTerm && !type.IsProbation && type.MaxRenewals.HasValue && priorFixedTermCount > type.MaxRenewals.Value)
            warnings.Add($"Đây là HĐ có thời hạn ký lần thứ {priorFixedTermCount + 1}; loại \"{type.Name}\" chỉ cho ký tiếp tối đa {type.MaxRenewals} lần — thường phải chuyển sang HĐ không xác định thời hạn{Pending}.");

        return warnings;
    }

    /// <summary>
    /// Mã loại HĐ cũ (trước danh mục S1) → mã danh mục, để tra tên / tham số cho dữ liệu cũ.
    /// </summary>
    public static string NormalizeCode(string? contractType) => (contractType ?? string.Empty).Trim() switch
    {
        "Probation" or "ProbationAgreement" => "PROBATION",
        "DefinitePeriod" or "DefiniteTerm12M" or "DefiniteTerm24M" or "DefiniteTerm36M" => "FIXED_TERM",
        "IndefinitePeriod" or "IndefiniteTerm" => "INDEFINITE",
        "Collaborator" => "SERVICE",
        var other => other.ToUpperInvariant()
    };
}
