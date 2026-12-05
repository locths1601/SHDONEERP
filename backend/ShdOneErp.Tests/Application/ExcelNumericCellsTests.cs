using System.IO.Compression;
using System.Xml.Linq;
using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T36b — bộ tạo xlsx ghi được ô số: cột khai báo <see cref="StudentExcelPackageHelper.ExcelColumnKind.Number"/> thành ô số thật
/// (không thuộc tính <c>t</c>, giá trị trong <c>&lt;v&gt;</c>, kiểu ô không phải định dạng chữ "@") để Excel cộng / lọc được và không
/// báo "number stored as text"; cột chữ giữ nguyên ô chữ có chống công thức. Đọc tệp sinh ra trở lại để kiểm kiểu ô.
/// </summary>
public class ExcelNumericCellsTests
{
    private static readonly XNamespace Ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

    /// <summary>Một ô đã đọc lại: kiểu (<c>t</c>), giá trị, và mã định dạng số của kiểu ô (numFmtId).</summary>
    public sealed record XlsxCell(string Ref, string? Type, string Value, int NumFmtId)
    {
        public bool IsNumber => Type is null && NumFmtId != TextFormatId;
        public bool IsText => Type == "inlineStr";
    }

    /// <summary>numFmtId 49 = định dạng chữ "@".</summary>
    public const int TextFormatId = 49;

    /// <summary>Đọc sheet thứ <paramref name="sheetIndex"/> (1 = đầu tiên): mỗi dòng là danh sách ô kèm kiểu.</summary>
    public static List<List<XlsxCell>> ReadCells(byte[] xlsx, int sheetIndex = 1)
    {
        using var zip = new ZipArchive(new MemoryStream(xlsx), ZipArchiveMode.Read);
        XDocument Load(string path)
        {
            using var s = zip.GetEntry(path)!.Open();
            return XDocument.Load(s);
        }

        var formats = Load("xl/styles.xml").Descendants(Ns + "cellXfs").Single().Elements(Ns + "xf")
            .Select(xf => int.Parse(xf.Attribute("numFmtId")?.Value ?? "0"))
            .ToList();
        return Load($"xl/worksheets/sheet{sheetIndex}.xml").Descendants(Ns + "row")
            .Select(row => row.Elements(Ns + "c").Select(c => new XlsxCell(
                c.Attribute("r")!.Value,
                c.Attribute("t")?.Value,
                c.Attribute("t")?.Value == "inlineStr"
                    ? string.Concat(c.Descendants(Ns + "t").Select(t => t.Value))
                    : c.Element(Ns + "v")?.Value ?? string.Empty,
                formats[int.Parse(c.Attribute("s")?.Value ?? "0")])).ToList())
            .ToList();
    }

    private static byte[] Build(IReadOnlyList<StudentExcelPackageHelper.ExcelColumnKind>? kinds, params string?[][] rows)
        => StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput(
            "Số", new[] { "Mã", "Công", "Phút" }, rows.Select(r => (IReadOnlyList<string?>)r).ToList(), kinds));

    private static readonly StudentExcelPackageHelper.ExcelColumnKind[] CodeCardMinutes =
    {
        StudentExcelPackageHelper.ExcelColumnKind.Text,
        StudentExcelPackageHelper.ExcelColumnKind.Number,
        StudentExcelPackageHelper.ExcelColumnKind.Number,
    };

    [Fact]
    public void NumberColumns_AreWrittenAsNumericCells_KeepingTheirPrecision()
    {
        var cells = ReadCells(Build(CodeCardMinutes, new[] { "007", "20.125", "10080" }, new[] { "NV2", "0", "-15" }));

        cells[1][0].Should().Match<XlsxCell>(c => c.IsText && c.Value == "007", "mã giữ chữ số 0 đầu, vẫn là ô chữ");
        cells[1][1].Should().Match<XlsxCell>(c => c.IsNumber && c.Value == "20.125", "công giữ 3 chữ số thập phân");
        cells[1][2].Should().Match<XlsxCell>(c => c.IsNumber && c.Value == "10080");
        cells[2][1].Should().Match<XlsxCell>(c => c.IsNumber && c.Value == "0");
        cells[2][2].Should().Match<XlsxCell>(c => c.IsNumber && c.Value == "-15", "số âm là số, không phải công thức");
    }

    [Fact]
    public void HeaderRow_StaysText_EvenOverNumberColumns()
    {
        var cells = ReadCells(Build(CodeCardMinutes, new[] { "NV1", "1", "2" }));

        cells[0].Should().OnlyContain(c => c.IsText);
    }

    [Theory]
    [InlineData("=1+1", "'=1+1")]
    [InlineData("1,5", "1,5")]
    [InlineData("1e3", "1e3")]
    [InlineData("abc", "abc")]
    public void AValueThatIsNotAPlainNumber_InANumberColumn_FallsBackToAGuardedTextCell(string value, string expected)
    {
        var cell = ReadCells(Build(CodeCardMinutes, new[] { "NV1", value, "1" }))[1][1];

        cell.IsText.Should().BeTrue();
        cell.Value.Should().Be(expected);
    }

    [Fact]
    public void AnEmptyValue_InANumberColumn_IsAnEmptyCell_NotZero()
    {
        var cell = ReadCells(Build(CodeCardMinutes, new[] { "NV1", null, "1" }))[1][1];

        cell.Value.Should().BeEmpty();
        cell.IsNumber.Should().BeFalse();
    }

    [Fact]
    public void WithoutColumnKinds_EveryCellStaysText_AsBefore()
    {
        var cells = ReadCells(Build(null, new[] { "NV1", "20.5", "10080" }));

        cells[1].Should().OnlyContain(c => c.IsText && c.NumFmtId == TextFormatId);
    }

    [Fact]
    public void NumericCells_ReadBackThroughTheSharedParser_AsTheSameText()
    {
        var parsed = StudentExcelPackageHelper.ParseFile(
            new MemoryStream(Build(CodeCardMinutes, new[] { "NV1", "20.125", "10080" })), "x.xlsx");

        parsed.Rows.Single().Should().Equal(new Dictionary<string, string> { ["Mã"] = "NV1", ["Công"] = "20.125", ["Phút"] = "10080" });
    }
}
