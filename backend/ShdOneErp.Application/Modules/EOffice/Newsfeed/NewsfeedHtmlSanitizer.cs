using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

/// <summary>
/// Lọc nội dung bài Bảng tin (BT-F01, chống XSS). Cách làm "dựng lại từ đầu": đọc lần lượt chữ và thẻ của đầu vào, chỉ ghi ra
/// các thẻ trong danh sách cho phép (không mang thuộc tính nào, trừ <c>href</c> http/https/mailto của <c>a</c>); mọi chữ được
/// giải mã rồi mã hoá lại. Thẻ ngoài danh sách bị bỏ nhưng giữ chữ bên trong; <c>script</c>, <c>style</c>… bỏ cả nội dung.
/// Đầu ra luôn đóng đủ thẻ, nên không thể thoát ra khỏi khung hiển thị.
/// </summary>
public static class NewsfeedHtmlSanitizer
{
    private static readonly HashSet<string> Inline = new(StringComparer.Ordinal) { "b", "strong", "i", "em", "u", "s", "a" };
    private static readonly HashSet<string> Block = new(StringComparer.Ordinal) { "p", "ul", "ol", "li", "blockquote", "h3", "h4" };
    private static readonly HashSet<string> DropWithContent = new(StringComparer.Ordinal)
    {
        "script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math", "textarea", "select", "title", "head", "frameset", "frame",
    };

    // Trình soạn thảo trên trình duyệt sinh <div> cho mỗi dòng và <h1>/<h2> — quy về thẻ cho phép.
    private static readonly Dictionary<string, string> Aliases = new(StringComparer.Ordinal)
    {
        ["div"] = "p", ["h1"] = "h3", ["h2"] = "h3", ["h5"] = "h4", ["h6"] = "h4", ["strike"] = "s", ["del"] = "s",
    };

    private static readonly Regex Tag = new(@"\G<(/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:[^<>""']|""[^""]*""|'[^']*')*)>", RegexOptions.Compiled);
    private static readonly Regex Href = new(@"\bhref\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s""'>]+))", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public static (string Html, string Text) Sanitize(string? input)
    {
        var src = input ?? string.Empty;
        var html = new StringBuilder(src.Length);
        var text = new StringBuilder();
        var open = new List<string>();
        string? dropUntil = null;
        var i = 0;

        while (i < src.Length)
        {
            var lt = src.IndexOf('<', i);
            if (lt != i)
            {
                var end = lt < 0 ? src.Length : lt;
                if (dropUntil == null) AppendText(src[i..end], html, text);
                i = end;
                continue;
            }

            if (string.CompareOrdinal(src, i, "<!--", 0, 4) == 0)
            {
                var close = src.IndexOf("-->", i + 4, StringComparison.Ordinal);
                i = close < 0 ? src.Length : close + 3;
                continue;
            }

            var m = Tag.Match(src, i);
            if (!m.Success)
            {
                if (dropUntil == null) AppendText("<", html, text);
                i++;
                continue;
            }

            i += m.Length;
            var closing = m.Groups[1].Value == "/";
            var name = m.Groups[2].Value.ToLowerInvariant();
            var attributes = m.Groups[3].Value;

            if (dropUntil != null)
            {
                if (closing && name == dropUntil) dropUntil = null;
                continue;
            }

            if (DropWithContent.Contains(name))
            {
                if (!closing && !attributes.TrimEnd().EndsWith('/')) dropUntil = name;
                continue;
            }

            if (name == "br")
            {
                html.Append("<br>");
                text.Append('\n');
                continue;
            }

            if (Aliases.TryGetValue(name, out var alias)) name = alias;
            if (name == "strong") name = "b";
            if (name == "em") name = "i";
            if (!Inline.Contains(name) && !Block.Contains(name)) continue;

            if (closing)
            {
                var index = open.LastIndexOf(name);
                if (index < 0) continue;
                for (var k = open.Count - 1; k >= index; k--)
                {
                    html.Append("</").Append(open[k]).Append('>');
                    if (Block.Contains(open[k])) text.Append('\n');
                }
                open.RemoveRange(index, open.Count - index);
                continue;
            }

            if (name == "a")
            {
                if (open.Contains("a")) continue;
                var href = SafeHref(attributes);
                if (href == null) continue;
                html.Append("<a href=\"").Append(Encode(href)).Append("\" target=\"_blank\" rel=\"noopener noreferrer nofollow\">");
            }
            else
            {
                html.Append('<').Append(name).Append('>');
            }
            open.Add(name);
        }

        for (var k = open.Count - 1; k >= 0; k--) html.Append("</").Append(open[k]).Append('>');

        var plain = Regex.Replace(text.ToString(), @"[ \t ]+", " ");
        plain = Regex.Replace(plain, @"\s*\n\s*", "\n").Trim();
        return (html.ToString(), plain);
    }

    private static void AppendText(string raw, StringBuilder html, StringBuilder text)
    {
        var decoded = WebUtility.HtmlDecode(raw);
        html.Append(Encode(decoded));
        text.Append(decoded);
    }

    private static string? SafeHref(string attributes)
    {
        var m = Href.Match(attributes);
        if (!m.Success) return null;
        var value = WebUtility.HtmlDecode(m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Value).Trim();
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri)) return null;
        return uri.Scheme is "http" or "https" or "mailto" ? uri.AbsoluteUri : null;
    }

    /// <summary>Chỉ mã hoá các ký tự đặc biệt của HTML; giữ nguyên chữ tiếng Việt để nội dung đọc được và tìm được.</summary>
    private static string Encode(string value)
    {
        var sb = new StringBuilder(value.Length);
        foreach (var c in value)
        {
            sb.Append(c switch
            {
                '<' => "&lt;",
                '>' => "&gt;",
                '&' => "&amp;",
                '"' => "&quot;",
                '\'' => "&#39;",
                _ => c.ToString(),
            });
        }
        return sb.ToString();
    }

}
