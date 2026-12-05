using System.Text.RegularExpressions;
using ShdOneErp.Domain.Entities.Communication;

namespace ShdOneErp.Application.Modules.Communication;

/// <summary>
/// FEAT-18: trường trộn allowlist <c>{{lead.fullName}}</c>, giá trị mặc định <c>{{owner.phone | default: "1900 6868"}}</c>.
/// Trường ngoài allowlist / cú pháp sai → lỗi khi lưu mẫu. Thuần, không truy cập DB.
/// </summary>
public static class CommMergeFields
{
    public const string UnsubscribeUrl = "unsubscribe.url";

    public static readonly IReadOnlyList<(string Key, string Label, string Sample)> Allowlist = new[]
    {
        ("lead.fullName", "Họ tên lead", "Nguyễn Minh Anh"),
        ("lead.code", "Mã lead", "LD-202612-00001"),
        ("student.fullName", "Họ tên học sinh", "Nguyễn Minh Anh"),
        ("contact.fullName", "Người liên hệ chính", "Nguyễn Văn Bình"),
        ("owner.fullName", "Tư vấn viên phụ trách", "Trần Thu Hà"),
        ("owner.phone", "SĐT tư vấn viên", "0912 345 678"),
        ("branch.name", "Chi nhánh", "SHD Hà Nội"),
        ("branch.address", "Địa chỉ chi nhánh", "12 Láng Hạ, Đống Đa, Hà Nội"),
        ("brand.name", "Thương hiệu", "SHD Korea"),
        ("program.name", "Chương trình", "Du học Hàn Quốc hệ tiếng D4-1"),
        ("intake.name", "Kỳ nhập học", "Kỳ tháng 3/2027"),
        ("intake.startDate", "Ngày khai giảng", "02/03/2027"),
        ("opportunity.code", "Mã cơ hội", "OP-202612-00001"),
        ("followUp.dateTime", "Lịch hẹn gọi lại", "09:30 05/12/2026"),
        (UnsubscribeUrl, "Link hủy đăng ký", "https://erp.shd.vn/p/unsubscribe/…")
    };

    private static readonly HashSet<string> AllowedKeys = Allowlist.Select(a => a.Key).ToHashSet(StringComparer.Ordinal);

    // {{ key }} hoặc {{ key | default: "..." }}
    private static readonly Regex Token = new(@"\{\{\s*(?<key>[A-Za-z]+\.[A-Za-z]+)\s*(?:\|\s*default\s*:\s*""(?<def>[^""]*)""\s*)?\}\}", RegexOptions.Compiled);
    private static readonly Regex AnyBraces = new(@"\{\{.*?\}\}", RegexOptions.Compiled | RegexOptions.Singleline);

    public const int EmailSubjectMax = 200;
    public const int ZnsMax = 400;

    public sealed record ValidationResult(IReadOnlyList<string> Errors, IReadOnlyList<string> Warnings, IReadOnlyList<string> UsedFields, SmsInfo? Sms)
    {
        public bool IsValid => Errors.Count == 0;
    }

    public sealed record SmsInfo(int Length, bool IsUnicode, int Segments);

    public static IReadOnlyList<string> UsedFields(string? text) =>
        text is null ? Array.Empty<string>() : Token.Matches(text).Select(m => m.Groups["key"].Value).Distinct().ToList();

    public static ValidationResult Validate(string channel, string messageClass, string? subject, string body)
    {
        var errors = new List<string>();
        var warnings = new List<string>();
        foreach (var (label, text) in new[] { ("Tiêu đề", subject), ("Nội dung", body) })
        {
            if (string.IsNullOrEmpty(text)) continue;
            foreach (Match m in AnyBraces.Matches(text))
            {
                var t = Token.Match(m.Value);
                if (!t.Success || t.Length != m.Length)
                    errors.Add($"{label}: cú pháp trường trộn không hợp lệ \"{m.Value}\" (dạng {{{{lead.fullName}}}} hoặc {{{{owner.phone | default: \"…\"}}}}).");
                else if (!AllowedKeys.Contains(t.Groups["key"].Value))
                    errors.Add($"{label}: trường \"{t.Groups["key"].Value}\" không thuộc danh sách trường trộn cho phép.");
            }
        }

        var used = UsedFields(subject).Concat(UsedFields(body)).Distinct().ToList();
        SmsInfo? sms = null;
        switch (channel)
        {
            case CommChannels.Email:
                if (string.IsNullOrWhiteSpace(subject)) errors.Add("Email cần tiêu đề.");
                else if (subject.Length > EmailSubjectMax) errors.Add($"Tiêu đề email tối đa {EmailSubjectMax} ký tự.");
                if (messageClass == CommMessageClasses.Marketing && !used.Contains(UnsubscribeUrl))
                    errors.Add("Email Marketing phải chứa link hủy đăng ký {{unsubscribe.url}} (BR-CRM-039).");
                break;
            case CommChannels.Zns:
                if (body.Length > ZnsMax) errors.Add($"Nội dung ZNS tối đa {ZnsMax} ký tự (hiện {body.Length}).");
                break;
            case CommChannels.Sms:
                sms = SmsMeasure(Render(body, new Dictionary<string, string?>(), sample: true));
                if (sms.Segments > 1) warnings.Add($"SMS dài {sms.Length} ký tự {(sms.IsUnicode ? "có dấu" : "không dấu")} → {sms.Segments} đoạn (tính phí theo đoạn).");
                if (sms.IsUnicode) warnings.Add("SMS có dấu tiếng Việt: mỗi đoạn chỉ 70 ký tự; nên dùng không dấu (160 ký tự).");
                break;
        }
        if (channel != CommChannels.Email && !string.IsNullOrWhiteSpace(subject))
            warnings.Add("Kênh này không dùng tiêu đề — tiêu đề sẽ bị bỏ qua.");
        return new ValidationResult(errors, warnings, used, sms);
    }

    /// <summary>Thay trường trộn bằng giá trị; thiếu → giá trị mặc định của token, không có thì rỗng (sample = dùng dữ liệu mẫu).</summary>
    public static string Render(string? text, IReadOnlyDictionary<string, string?> values, bool sample = false) =>
        Token.Replace(text ?? string.Empty, m =>
        {
            var key = m.Groups["key"].Value;
            if (values.TryGetValue(key, out var v) && !string.IsNullOrWhiteSpace(v)) return v!;
            if (m.Groups["def"].Success) return m.Groups["def"].Value;
            return sample ? Allowlist.FirstOrDefault(a => a.Key == key).Sample ?? string.Empty : string.Empty;
        });

    /// <summary>Trường được dùng nhưng không có giá trị (và không khai báo mặc định).</summary>
    public static IReadOnlyList<string> MissingFields(string? text, IReadOnlyDictionary<string, string?> values) =>
        text is null
            ? Array.Empty<string>()
            : Token.Matches(text).Where(m => !m.Groups["def"].Success)
                .Select(m => m.Groups["key"].Value)
                .Where(k => !values.TryGetValue(k, out var v) || string.IsNullOrWhiteSpace(v)).Distinct().ToList();

    // GSM 03.38 cơ bản (đủ cho tiếng Việt không dấu)
    private const string Gsm = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€";

    public static SmsInfo SmsMeasure(string text)
    {
        var unicode = text.Any(ch => !Gsm.Contains(ch));
        var len = text.Length;
        int single = unicode ? 70 : 160, multi = unicode ? 67 : 153;
        var segments = len == 0 ? 0 : len <= single ? 1 : (int)Math.Ceiling(len / (double)multi);
        return new SmsInfo(len, unicode, segments);
    }
}
