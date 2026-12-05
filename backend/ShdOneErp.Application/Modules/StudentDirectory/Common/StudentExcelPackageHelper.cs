using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace ShdOneErp.Application.Modules.StudentDirectory.Common;

/// <summary>
/// Helper đọc/ghi OOXML (.xlsx) và CSV chuẩn UTF-8 không phụ thuộc thư viện bên thứ ba.
/// Đảm bảo giữ nguyên chữ số 0 đầu của SĐT/CCCD, hỗ trợ đầy đủ tiếng Việt có dấu,
/// và chống Excel Formula Injection khi xuất dữ liệu.
/// </summary>
public static partial class StudentExcelPackageHelper
{
    private static readonly XNamespace MainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace RelNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PkgRelNs = "http://schemas.openxmlformats.org/package/2006/relationships";
    private static readonly XNamespace ContentTypesNs = "http://schemas.openxmlformats.org/package/2006/content-types";

    /// <summary>Kiểu ô của một cột dữ liệu khi ghi .xlsx (dòng tiêu đề luôn là chữ).</summary>
    public enum ExcelColumnKind
    {
        /// <summary>Ô chữ (inline string, định dạng "@"), có chống công thức — mặc định.</summary>
        Text = 0,

        /// <summary>
        /// Ô số thật để Excel cộng / lọc được, không báo "number stored as text". Giá trị phải là số thập phân bất biến
        /// (<c>-?[0-9]+(\.[0-9]+)?</c>: dấu chấm thập phân, không phân cách hàng nghìn, không số mũ) và được ghi nguyên văn nên giữ đủ
        /// chữ số; giá trị khác (kể cả dạng công thức) rơi về ô chữ có chống công thức; giá trị trống là ô trống.
        /// </summary>
        Number = 1,
    }

    /// <param name="ColumnKinds">Kiểu ô theo cột; thiếu (hoặc null) = <see cref="ExcelColumnKind.Text"/>.</param>
    public sealed record ExcelSheetInput(
        string SheetName,
        IReadOnlyList<string> Headers,
        IReadOnlyList<IReadOnlyList<string?>> Rows,
        IReadOnlyList<ExcelColumnKind>? ColumnKinds = null);

    public sealed record ParsedTabularData(
        List<string> Headers,
        List<Dictionary<string, string>> Rows);

    public static bool IsZipSignature(ReadOnlySpan<byte> headerBytes)
        => headerBytes.Length >= 4 && headerBytes[0] == 0x50 && headerBytes[1] == 0x4B;

    /// <summary>
    /// Đọc file .xlsx hoặc .csv thành danh sách Header + Row dictionary.
    /// </summary>
    public static ParsedTabularData ParseFile(Stream stream, string fileName, int maxRows = 5000)
    {
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        ms.Position = 0;

        if (ext == ".csv")
        {
            return ParseCsv(ms, maxRows);
        }

        if (ext == ".xlsx")
        {
            Span<byte> sig = stackalloc byte[4];
            var read = ms.Read(sig);
            ms.Position = 0;
            if (read < 4 || !IsZipSignature(sig))
            {
                throw new InvalidDataException("Tệp .xlsx không đúng định dạng OOXML hợp lệ.");
            }
            return ParseXlsx(ms, maxRows);
        }

        throw new InvalidDataException("Chỉ hỗ trợ định dạng .xlsx hoặc .csv.");
    }

    private static ParsedTabularData ParseCsv(MemoryStream ms, int maxRows)
    {
        using var reader = new StreamReader(ms, Encoding.UTF8, detectEncodingFromByteOrderMarks: true, leaveOpen: true);
        var content = reader.ReadToEnd();
        if (string.IsNullOrWhiteSpace(content))
        {
            return new ParsedTabularData(new List<string>(), new List<Dictionary<string, string>>());
        }

        var lines = SplitCsvLogicalLines(content);
        if (lines.Count == 0)
        {
            return new ParsedTabularData(new List<string>(), new List<Dictionary<string, string>>());
        }

        var firstLine = lines[0];
        var delimiter = DetectCsvDelimiter(firstLine);
        var rawHeaders = ParseCsvRow(firstLine, delimiter);
        var headers = NormalizeHeaders(rawHeaders);

        var rows = new List<Dictionary<string, string>>();
        for (var i = 1; i < lines.Count && rows.Count < maxRows; i++)
        {
            if (string.IsNullOrWhiteSpace(lines[i]))
                continue;

            var values = ParseCsvRow(lines[i], delimiter);
            if (values.All(string.IsNullOrWhiteSpace))
                continue;

            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (var c = 0; c < headers.Count; c++)
            {
                var header = headers[c];
                if (string.IsNullOrEmpty(header))
                    continue;
                dict[header] = c < values.Count ? values[c].Trim() : string.Empty;
            }

            if (dict.Values.Any(v => !string.IsNullOrWhiteSpace(v)))
            {
                rows.Add(dict);
            }
        }

        return new ParsedTabularData(headers.Where(h => !string.IsNullOrWhiteSpace(h)).ToList(), rows);
    }

    private static char DetectCsvDelimiter(string headerLine)
    {
        var commas = 0;
        var semicolons = 0;
        var inQuotes = false;
        foreach (var ch in headerLine)
        {
            if (ch == '"') inQuotes = !inQuotes;
            else if (!inQuotes && ch == ',') commas++;
            else if (!inQuotes && ch == ';') semicolons++;
        }
        return semicolons > commas ? ';' : ',';
    }

    private static List<string> SplitCsvLogicalLines(string content)
    {
        var result = new List<string>();
        var sb = new StringBuilder();
        var inQuotes = false;

        for (var i = 0; i < content.Length; i++)
        {
            var ch = content[i];
            if (ch == '"')
            {
                if (inQuotes && i + 1 < content.Length && content[i + 1] == '"')
                {
                    sb.Append('"').Append('"');
                    i++;
                    continue;
                }
                inQuotes = !inQuotes;
                sb.Append(ch);
            }
            else if ((ch == '\n' || ch == '\r') && !inQuotes)
            {
                if (ch == '\r' && i + 1 < content.Length && content[i + 1] == '\n')
                    i++;
                result.Add(sb.ToString());
                sb.Clear();
            }
            else
            {
                sb.Append(ch);
            }
        }

        if (sb.Length > 0)
            result.Add(sb.ToString());

        return result;
    }

    private static List<string> ParseCsvRow(string line, char delimiter)
    {
        var result = new List<string>();
        var sb = new StringBuilder();
        var inQuotes = false;

        for (var i = 0; i < line.Length; i++)
        {
            var ch = line[i];
            if (ch == '"')
            {
                if (inQuotes && i + 1 < line.Length && line[i + 1] == '"')
                {
                    sb.Append('"');
                    i++;
                }
                else
                {
                    inQuotes = !inQuotes;
                }
            }
            else if (ch == delimiter && !inQuotes)
            {
                result.Add(sb.ToString());
                sb.Clear();
            }
            else
            {
                sb.Append(ch);
            }
        }
        result.Add(sb.ToString());
        return result;
    }

    private static ParsedTabularData ParseXlsx(MemoryStream ms, int maxRows)
    {
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read, leaveOpen: true);

        // 1. Đọc SharedStrings (nếu có)
        var sharedStrings = new List<string>();
        var sstEntry = archive.GetEntry("xl/sharedStrings.xml");
        if (sstEntry != null)
        {
            using var sstStream = sstEntry.Open();
            var sstDoc = LoadSafeXml(sstStream);
            foreach (var si in sstDoc.Descendants(MainNs + "si"))
            {
                var text = string.Concat(si.Descendants(MainNs + "t").Select(t => t.Value));
                sharedStrings.Add(text);
            }
        }

        // 2. Xác định các NumberFormat ID dạng date trong xl/styles.xml (nếu có)
        var dateStyleIndexes = ReadDateStyleIndexes(archive);

        // 3. Tìm đường dẫn sheet đầu tiên qua workbook.xml -> workbook.xml.rels
        var firstSheetPath = ResolveFirstWorksheetPath(archive);
        var sheetEntry = archive.GetEntry(firstSheetPath)
            ?? throw new InvalidDataException("Không tìm thấy sheet dữ liệu trong tệp .xlsx.");

        using var sheetStream = sheetEntry.Open();
        var sheetDoc = LoadSafeXml(sheetStream);
        var rowElements = sheetDoc.Descendants(MainNs + "sheetData")
            .Elements(MainNs + "row")
            .ToList();

        if (rowElements.Count == 0)
        {
            return new ParsedTabularData(new List<string>(), new List<Dictionary<string, string>>());
        }

        var parsedRows = new List<Dictionary<int, string>>();
        foreach (var rowEl in rowElements)
        {
            if (parsedRows.Count >= maxRows + 1)
                break;

            var rowDict = new Dictionary<int, string>();
            var fallbackCol = 0;
            foreach (var cell in rowEl.Elements(MainNs + "c"))
            {
                var cellRef = cell.Attribute("r")?.Value;
                var colIdx = !string.IsNullOrEmpty(cellRef) ? ColumnRefToIndex(cellRef) : fallbackCol;
                fallbackCol = colIdx + 1;

                var val = ReadCellValue(cell, sharedStrings, dateStyleIndexes).Trim();
                if (!string.IsNullOrEmpty(val))
                {
                    rowDict[colIdx] = val;
                }
            }

            if (rowDict.Count > 0)
            {
                parsedRows.Add(rowDict);
            }
        }

        if (parsedRows.Count == 0)
        {
            return new ParsedTabularData(new List<string>(), new List<Dictionary<string, string>>());
        }

        var headerRow = parsedRows[0];
        var maxCol = headerRow.Keys.DefaultIfEmpty(-1).Max();
        var rawHeaders = new List<string>(maxCol + 1);
        for (var i = 0; i <= maxCol; i++)
        {
            rawHeaders.Add(headerRow.TryGetValue(i, out var h) ? h : string.Empty);
        }

        var headers = NormalizeHeaders(rawHeaders);
        var dataRows = new List<Dictionary<string, string>>();

        for (var r = 1; r < parsedRows.Count && dataRows.Count < maxRows; r++)
        {
            var srcRow = parsedRows[r];
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (var c = 0; c < headers.Count; c++)
            {
                var headerName = headers[c];
                if (string.IsNullOrEmpty(headerName))
                    continue;
                dict[headerName] = srcRow.TryGetValue(c, out var v) ? v : string.Empty;
            }

            if (dict.Values.Any(v => !string.IsNullOrWhiteSpace(v)))
            {
                dataRows.Add(dict);
            }
        }

        return new ParsedTabularData(headers.Where(h => !string.IsNullOrWhiteSpace(h)).ToList(), dataRows);
    }

    private static string ResolveFirstWorksheetPath(ZipArchive archive)
    {
        var wbEntry = archive.GetEntry("xl/workbook.xml");
        var relsEntry = archive.GetEntry("xl/_rels/workbook.xml.rels");

        if (wbEntry != null && relsEntry != null)
        {
            using var wbStream = wbEntry.Open();
            var wbDoc = LoadSafeXml(wbStream);
            var firstSheet = wbDoc.Descendants(MainNs + "sheet").FirstOrDefault();
            var rId = firstSheet?.Attribute(RelNs + "id")?.Value;

            if (!string.IsNullOrWhiteSpace(rId))
            {
                using var relsStream = relsEntry.Open();
                var relsDoc = LoadSafeXml(relsStream);
                var target = relsDoc.Descendants(PkgRelNs + "Relationship")
                    .FirstOrDefault(r => string.Equals(r.Attribute("Id")?.Value, rId, StringComparison.Ordinal))
                    ?.Attribute("Target")?.Value;

                if (!string.IsNullOrWhiteSpace(target))
                {
                    var normalized = target.TrimStart('/');
                    return normalized.StartsWith("xl/", StringComparison.OrdinalIgnoreCase)
                        ? normalized
                        : $"xl/{normalized}";
                }
            }
        }

        var fallback = archive.Entries
            .Where(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase) &&
                        e.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
            .OrderBy(e => e.FullName, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault();

        return fallback?.FullName ?? "xl/worksheets/sheet1.xml";
    }

    private static HashSet<int> ReadDateStyleIndexes(ZipArchive archive)
    {
        var result = new HashSet<int>();
        var stylesEntry = archive.GetEntry("xl/styles.xml");
        if (stylesEntry == null)
            return result;

        try
        {
            using var stream = stylesEntry.Open();
            var doc = LoadSafeXml(stream);
            var customDateNumFmtIds = new HashSet<int>();

            foreach (var nf in doc.Descendants(MainNs + "numFmt"))
            {
                if (int.TryParse(nf.Attribute("numFmtId")?.Value, out var id))
                {
                    var code = (nf.Attribute("formatCode")?.Value ?? string.Empty).ToLowerInvariant();
                    if ((code.Contains('d') || code.Contains('y') || code.Contains('m')) && !code.Contains('#') && !code.Contains('0'))
                    {
                        customDateNumFmtIds.Add(id);
                    }
                }
            }

            var xfIdx = 0;
            var cellXfs = doc.Descendants(MainNs + "cellXfs").FirstOrDefault();
            if (cellXfs != null)
            {
                foreach (var xf in cellXfs.Elements(MainNs + "xf"))
                {
                    if (int.TryParse(xf.Attribute("numFmtId")?.Value, out var fmtId))
                    {
                        if ((fmtId >= 14 && fmtId <= 22) || fmtId == 45 || fmtId == 46 || fmtId == 47 || customDateNumFmtIds.Contains(fmtId))
                        {
                            result.Add(xfIdx);
                        }
                    }
                    xfIdx++;
                }
            }
        }
        catch
        {
            // Bỏ qua lỗi styles nếu tệp bên ngoài không chuẩn hoàn toàn
        }

        return result;
    }

    private static string ReadCellValue(XElement cell, List<string> sharedStrings, HashSet<int> dateStyleIndexes)
    {
        var cellType = cell.Attribute("t")?.Value;
        var vEl = cell.Element(MainNs + "v");
        var isEl = cell.Element(MainNs + "is");

        if (cellType == "inlineStr" && isEl != null)
        {
            return string.Concat(isEl.Descendants(MainNs + "t").Select(t => t.Value));
        }

        var raw = vEl?.Value ?? string.Empty;
        if (cellType == "s")
        {
            return int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var idx)
                   && idx >= 0 && idx < sharedStrings.Count
                ? sharedStrings[idx]
                : string.Empty;
        }

        if (cellType == "b")
        {
            return raw == "1" ? "true" : "false";
        }

        if (cellType == "str" || cellType == "e")
        {
            return raw;
        }

        // Kiểm tra Excel serial date nếu ô được định dạng Date
        var styleStr = cell.Attribute("s")?.Value;
        if (!string.IsNullOrEmpty(styleStr)
            && int.TryParse(styleStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out var styleIdx)
            && dateStyleIndexes.Contains(styleIdx)
            && double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var oaSerial)
            && oaSerial is > 1 and < 2958465)
        {
            var dt = DateTime.FromOADate(oaSerial);
            return dt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }

        return raw;
    }

    private static List<string> NormalizeHeaders(IReadOnlyList<string> rawHeaders)
    {
        var seen = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var result = new List<string>(rawHeaders.Count);

        foreach (var raw in rawHeaders)
        {
            var clean = (raw ?? string.Empty).Trim();
            if (string.IsNullOrEmpty(clean))
            {
                result.Add(string.Empty);
                continue;
            }

            if (seen.TryGetValue(clean, out var count))
            {
                count++;
                seen[clean] = count;
                result.Add($"{clean} ({count})");
            }
            else
            {
                seen[clean] = 1;
                result.Add(clean);
            }
        }

        return result;
    }

    private static int ColumnRefToIndex(string cellRef)
    {
        var sum = 0;
        foreach (var ch in cellRef)
        {
            if (ch is >= 'A' and <= 'Z')
            {
                sum = sum * 26 + (ch - 'A' + 1);
            }
            else if (ch is >= 'a' and <= 'z')
            {
                sum = sum * 26 + (ch - 'a' + 1);
            }
            else
            {
                break;
            }
        }
        return Math.Max(0, sum - 1);
    }

    private static XDocument LoadSafeXml(Stream stream)
    {
        var settings = new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null
        };
        using var xmlReader = XmlReader.Create(stream, settings);
        return XDocument.Load(xmlReader);
    }

    /// <summary>
    /// Tạo tệp .xlsx chuẩn OOXML từ một hoặc nhiều sheet (tiêu đề Deep Navy, chữ trắng đậm, giữ text chống mất 0 đầu).
    /// Cột khai báo <see cref="ExcelColumnKind.Number"/> trong <see cref="ExcelSheetInput.ColumnKinds"/> thành ô số thật (T36b).
    /// </summary>
    public static byte[] BuildXlsx(params ExcelSheetInput[] sheets)
    {
        if (sheets.Length == 0)
            throw new ArgumentException("Cần ít nhất một sheet để tạo tệp Excel.", nameof(sheets));

        using var ms = new MemoryStream();
        using (var archive = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteXmlEntry(archive, "[Content_Types].xml", BuildContentTypesXml(sheets.Length));
            WriteXmlEntry(archive, "_rels/.rels", BuildRootRelsXml());
            WriteXmlEntry(archive, "xl/workbook.xml", BuildWorkbookXml(sheets));
            WriteXmlEntry(archive, "xl/_rels/workbook.xml.rels", BuildWorkbookRelsXml(sheets.Length));
            WriteXmlEntry(archive, "xl/styles.xml", BuildStylesXml());

            for (var i = 0; i < sheets.Length; i++)
            {
                WriteXmlEntry(archive, $"xl/worksheets/sheet{i + 1}.xml", BuildWorksheetXml(sheets[i]));
            }
        }

        return ms.ToArray();
    }

    /// <summary>
    /// Tạo tệp .csv UTF-8 kèm BOM để mở bằng Microsoft Excel không bị lỗi font tiếng Việt.
    /// </summary>
    public static byte[] BuildCsv(IReadOnlyList<string> headers, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var sb = new StringBuilder();
        sb.AppendLine(string.Join(",", headers.Select(EscapeCsvCell)));
        foreach (var row in rows)
        {
            var cells = new List<string>(headers.Count);
            for (var c = 0; c < headers.Count; c++)
            {
                var val = c < row.Count ? SanitizeSpreadsheetFormula(row[c]) : string.Empty;
                cells.Add(EscapeCsvCell(val));
            }
            sb.AppendLine(string.Join(",", cells));
        }

        var utf8Bom = Encoding.UTF8.GetPreamble();
        var bodyBytes = Encoding.UTF8.GetBytes(sb.ToString());
        var combined = new byte[utf8Bom.Length + bodyBytes.Length];
        Buffer.BlockCopy(utf8Bom, 0, combined, 0, utf8Bom.Length);
        Buffer.BlockCopy(bodyBytes, 0, combined, utf8Bom.Length, bodyBytes.Length);
        return combined;
    }

    private static string EscapeCsvCell(string? value)
    {
        var v = SanitizeSpreadsheetFormula(value);
        if (v.Contains('"') || v.Contains(',') || v.Contains('\n') || v.Contains('\r'))
        {
            return $"\"{v.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";
        }
        return v;
    }

    /// <summary>
    /// Ngăn chặn CSV / Excel Formula Injection khi mở file tải về trên Excel desktop.
    /// </summary>
    public static string SanitizeSpreadsheetFormula(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return string.Empty;

        var trimmed = value.TrimStart();
        if (trimmed.Length > 0 && (trimmed[0] == '=' || trimmed[0] == '+' || trimmed[0] == '-' || trimmed[0] == '@' || value[0] == '\t' || value[0] == '\r'))
        {
            // Ngoại lệ: số điện thoại bắt đầu bằng '+' theo chuẩn E.164 hoặc số âm thuần túy không phải công thức vẫn giữ nguyên với dấu nháy an toàn hoặc nếu là +84 thì giữ '+84 khi cần
            if (trimmed[0] == '+' && PhonePrefixRegex().IsMatch(trimmed))
                return "'" + value;
            return "'" + value;
        }
        return value;
    }

    [GeneratedRegex(@"^\+\d{6,}$")]
    private static partial Regex PhonePrefixRegex();

    private static void WriteXmlEntry(ZipArchive archive, string entryPath, XDocument doc)
    {
        var entry = archive.CreateEntry(entryPath, CompressionLevel.Optimal);
        using var stream = entry.Open();
        using var writer = XmlWriter.Create(stream, new XmlWriterSettings
        {
            Encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            Indent = false
        });
        doc.Save(writer);
    }

    private static XDocument BuildContentTypesXml(int sheetCount)
    {
        var types = new XElement(ContentTypesNs + "Types",
            new XElement(ContentTypesNs + "Default", new XAttribute("Extension", "rels"), new XAttribute("ContentType", "application/vnd.openxmlformats-package.relationships+xml")),
            new XElement(ContentTypesNs + "Default", new XAttribute("Extension", "xml"), new XAttribute("ContentType", "application/xml")),
            new XElement(ContentTypesNs + "Override", new XAttribute("PartName", "/xl/workbook.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")),
            new XElement(ContentTypesNs + "Override", new XAttribute("PartName", "/xl/styles.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"))
        );

        for (var i = 1; i <= sheetCount; i++)
        {
            types.Add(new XElement(ContentTypesNs + "Override",
                new XAttribute("PartName", $"/xl/worksheets/sheet{i}.xml"),
                new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml")));
        }

        return new XDocument(new XDeclaration("1.0", "UTF-8", "yes"), types);
    }

    private static XDocument BuildRootRelsXml()
    {
        return new XDocument(
            new XDeclaration("1.0", "UTF-8", "yes"),
            new XElement(PkgRelNs + "Relationships",
                new XElement(PkgRelNs + "Relationship",
                    new XAttribute("Id", "rId1"),
                    new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"),
                    new XAttribute("Target", "xl/workbook.xml"))));
    }

    private static XDocument BuildWorkbookXml(IReadOnlyList<ExcelSheetInput> sheets)
    {
        var sheetsEl = new XElement(MainNs + "sheets");
        for (var i = 0; i < sheets.Count; i++)
        {
            var safeName = SanitizeSheetName(sheets[i].SheetName, $"Sheet{i + 1}");
            sheetsEl.Add(new XElement(MainNs + "sheet",
                new XAttribute("name", safeName),
                new XAttribute("sheetId", (i + 1).ToString(CultureInfo.InvariantCulture)),
                new XAttribute(RelNs + "id", $"rId{i + 1}")));
        }

        return new XDocument(
            new XDeclaration("1.0", "UTF-8", "yes"),
            new XElement(MainNs + "workbook",
                new XAttribute(XNamespace.Xmlns + "r", RelNs.NamespaceName),
                sheetsEl));
    }

    private static string SanitizeSheetName(string name, string fallback)
    {
        var cleaned = new string((name ?? string.Empty).Where(c => c is not ('[' or ']' or ':' or '*' or '?' or '/' or '\\')).ToArray()).Trim();
        if (string.IsNullOrWhiteSpace(cleaned))
            cleaned = fallback;
        return cleaned.Length > 31 ? cleaned[..31] : cleaned;
    }

    private static XDocument BuildWorkbookRelsXml(int sheetCount)
    {
        var rels = new XElement(PkgRelNs + "Relationships");
        for (var i = 1; i <= sheetCount; i++)
        {
            rels.Add(new XElement(PkgRelNs + "Relationship",
                new XAttribute("Id", $"rId{i}"),
                new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"),
                new XAttribute("Target", $"worksheets/sheet{i}.xml")));
        }
        rels.Add(new XElement(PkgRelNs + "Relationship",
            new XAttribute("Id", $"rId{sheetCount + 1}"),
            new XAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"),
            new XAttribute("Target", "styles.xml")));

        return new XDocument(new XDeclaration("1.0", "UTF-8", "yes"), rels);
    }

    private static XDocument BuildStylesXml()
    {
        // Style 0 (TextStyle): body text "@", Style 1 (HeaderStyle): Deep Navy (#0F172A) white bold header,
        // Style 2 (NumberStyle): body number, General format (giữ nguyên số chữ số thập phân đã ghi)
        return new XDocument(
            new XDeclaration("1.0", "UTF-8", "yes"),
            new XElement(MainNs + "styleSheet",
                new XElement(MainNs + "fonts", new XAttribute("count", "2"),
                    new XElement(MainNs + "font",
                        new XElement(MainNs + "sz", new XAttribute("val", "11")),
                        new XElement(MainNs + "name", new XAttribute("val", "Calibri"))),
                    new XElement(MainNs + "font",
                        new XElement(MainNs + "b"),
                        new XElement(MainNs + "sz", new XAttribute("val", "11")),
                        new XElement(MainNs + "color", new XAttribute("rgb", "FFFFFFFF")),
                        new XElement(MainNs + "name", new XAttribute("val", "Calibri")))),
                new XElement(MainNs + "fills", new XAttribute("count", "3"),
                    new XElement(MainNs + "fill", new XElement(MainNs + "patternFill", new XAttribute("patternType", "none"))),
                    new XElement(MainNs + "fill", new XElement(MainNs + "patternFill", new XAttribute("patternType", "gray125"))),
                    new XElement(MainNs + "fill",
                        new XElement(MainNs + "patternFill", new XAttribute("patternType", "solid"),
                            new XElement(MainNs + "fgColor", new XAttribute("rgb", "FF0F172A"))))),
                new XElement(MainNs + "borders", new XAttribute("count", "2"),
                    new XElement(MainNs + "border"),
                    new XElement(MainNs + "border",
                        new XElement(MainNs + "left", new XAttribute("style", "thin"), new XElement(MainNs + "color", new XAttribute("rgb", "FFE2E8F0"))),
                        new XElement(MainNs + "right", new XAttribute("style", "thin"), new XElement(MainNs + "color", new XAttribute("rgb", "FFE2E8F0"))),
                        new XElement(MainNs + "top", new XAttribute("style", "thin"), new XElement(MainNs + "color", new XAttribute("rgb", "FFE2E8F0"))),
                        new XElement(MainNs + "bottom", new XAttribute("style", "thin"), new XElement(MainNs + "color", new XAttribute("rgb", "FFE2E8F0"))))),
                new XElement(MainNs + "cellStyleXfs", new XAttribute("count", "1"),
                    new XElement(MainNs + "xf", new XAttribute("numFmtId", "0"), new XAttribute("fontId", "0"), new XAttribute("fillId", "0"), new XAttribute("borderId", "0"))),
                new XElement(MainNs + "cellXfs", new XAttribute("count", "3"),
                    new XElement(MainNs + "xf", new XAttribute("numFmtId", "49"), new XAttribute("fontId", "0"), new XAttribute("fillId", "0"), new XAttribute("borderId", "1"), new XAttribute("xfId", "0"), new XAttribute("applyBorder", "1"), new XAttribute("applyNumberFormat", "1")),
                    new XElement(MainNs + "xf", new XAttribute("numFmtId", "49"), new XAttribute("fontId", "1"), new XAttribute("fillId", "2"), new XAttribute("borderId", "1"), new XAttribute("xfId", "0"), new XAttribute("applyFont", "1"), new XAttribute("applyFill", "1"), new XAttribute("applyBorder", "1"),
                        new XElement(MainNs + "alignment", new XAttribute("vertical", "center"), new XAttribute("wrapText", "1"))),
                    new XElement(MainNs + "xf", new XAttribute("numFmtId", "0"), new XAttribute("fontId", "0"), new XAttribute("fillId", "0"), new XAttribute("borderId", "1"), new XAttribute("xfId", "0"), new XAttribute("applyBorder", "1")))));
    }

    private const int TextStyle = 0;
    private const int HeaderStyle = 1;
    private const int NumberStyle = 2;

    private static XDocument BuildWorksheetXml(ExcelSheetInput sheet)
    {
        var colWidths = new int[sheet.Headers.Count];
        for (var c = 0; c < sheet.Headers.Count; c++)
        {
            colWidths[c] = Math.Max(14, Math.Min(42, (sheet.Headers[c]?.Length ?? 0) + 6));
        }

        foreach (var row in sheet.Rows.Take(200))
        {
            for (var c = 0; c < sheet.Headers.Count && c < row.Count; c++)
            {
                var len = (row[c]?.Length ?? 0) + 4;
                if (len > colWidths[c])
                    colWidths[c] = Math.Min(48, len);
            }
        }

        var colsEl = new XElement(MainNs + "cols");
        for (var c = 0; c < sheet.Headers.Count; c++)
        {
            colsEl.Add(new XElement(MainNs + "col",
                new XAttribute("min", (c + 1).ToString(CultureInfo.InvariantCulture)),
                new XAttribute("max", (c + 1).ToString(CultureInfo.InvariantCulture)),
                new XAttribute("width", colWidths[c].ToString(CultureInfo.InvariantCulture)),
                new XAttribute("customWidth", "1")));
        }

        var sheetData = new XElement(MainNs + "sheetData");

        // Header Row (Row 1, style 1)
        var headerRow = new XElement(MainNs + "row", new XAttribute("r", "1"), new XAttribute("ht", "24"), new XAttribute("customHeight", "1"));
        for (var c = 0; c < sheet.Headers.Count; c++)
        {
            headerRow.Add(BuildInlineStrCell(IndexToColumnRef(c) + "1", sheet.Headers[c], styleIndex: HeaderStyle));
        }
        sheetData.Add(headerRow);

        // Data Rows
        for (var r = 0; r < sheet.Rows.Count; r++)
        {
            var rowNum = r + 2;
            var rowEl = new XElement(MainNs + "row", new XAttribute("r", rowNum.ToString(CultureInfo.InvariantCulture)));
            var values = sheet.Rows[r];
            for (var c = 0; c < sheet.Headers.Count; c++)
            {
                var cellRef = $"{IndexToColumnRef(c)}{rowNum}";
                var value = c < values.Count ? values[c] : null;
                if (KindOf(sheet, c) == ExcelColumnKind.Number && value is not null && PlainNumberRegex().IsMatch(value))
                {
                    rowEl.Add(BuildNumberCell(cellRef, value));
                    continue;
                }
                rowEl.Add(BuildInlineStrCell(cellRef, SanitizeSpreadsheetFormula(value), styleIndex: TextStyle));
            }
            sheetData.Add(rowEl);
        }

        return new XDocument(
            new XDeclaration("1.0", "UTF-8", "yes"),
            new XElement(MainNs + "worksheet",
                new XElement(MainNs + "sheetViews",
                    new XElement(MainNs + "sheetView", new XAttribute("workbookViewId", "0"),
                        new XElement(MainNs + "pane", new XAttribute("ySplit", "1"), new XAttribute("topLeftCell", "A2"), new XAttribute("activePane", "bottomLeft"), new XAttribute("state", "frozen")))),
                colsEl,
                sheetData));
    }

    private static ExcelColumnKind KindOf(ExcelSheetInput sheet, int column)
        => sheet.ColumnKinds is { } kinds && column < kinds.Count ? kinds[column] : ExcelColumnKind.Text;

    /// <summary>
    /// Ô số: không có thuộc tính <c>t</c>, giá trị nguyên văn trong <c>&lt;v&gt;</c> (đã khớp <see cref="PlainNumberRegex"/>), kiểu ô
    /// <see cref="NumberStyle"/> (General). Không có <c>&lt;f&gt;</c> nên Excel không bao giờ tính nó như công thức — số âm an toàn.
    /// </summary>
    private static XElement BuildNumberCell(string cellRef, string number)
        => new(MainNs + "c",
            new XAttribute("r", cellRef),
            new XAttribute("s", NumberStyle.ToString(CultureInfo.InvariantCulture)),
            new XElement(MainNs + "v", number));

    /// <summary>Số thập phân bất biến: dấu trừ tùy chọn, dấu chấm thập phân, không phân cách hàng nghìn, không số mũ.</summary>
    [GeneratedRegex(@"^-?[0-9]+(\.[0-9]+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex PlainNumberRegex();

    private static XElement BuildInlineStrCell(string cellRef, string? text, int styleIndex)
    {
        var safeText = StripInvalidXmlChars(text ?? string.Empty);
        var tEl = new XElement(MainNs + "t", safeText);
        if (safeText.Length > 0 && (char.IsWhiteSpace(safeText[0]) || char.IsWhiteSpace(safeText[^1])))
        {
            tEl.SetAttributeValue(XNamespace.Xml + "space", "preserve");
        }

        return new XElement(MainNs + "c",
            new XAttribute("r", cellRef),
            new XAttribute("t", "inlineStr"),
            new XAttribute("s", styleIndex.ToString(CultureInfo.InvariantCulture)),
            new XElement(MainNs + "is", tEl));
    }

    private static string StripInvalidXmlChars(string input)
    {
        if (string.IsNullOrEmpty(input))
            return string.Empty;

        var sb = new StringBuilder(input.Length);
        foreach (var ch in input)
        {
            if (ch == 0x9 || ch == 0xA || ch == 0xD || (ch >= 0x20 && ch <= 0xD7FF) || (ch >= 0xE000 && ch <= 0xFFFD))
            {
                sb.Append(ch);
            }
        }
        return sb.ToString();
    }

    private static string IndexToColumnRef(int index)
    {
        var sb = new StringBuilder();
        var n = index + 1;
        while (n > 0)
        {
            n--;
            sb.Insert(0, (char)('A' + (n % 26)));
            n /= 26;
        }
        return sb.ToString();
    }
}
