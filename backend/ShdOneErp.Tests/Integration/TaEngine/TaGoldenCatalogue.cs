using System.Reflection;
using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>Gắn một test với (các) mã ca golden của notes 12 mà nó chứng minh.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class GoldenCaseAttribute : Attribute
{
    public GoldenCaseAttribute(params string[] ids) => Ids = ids;
    public IReadOnlyList<string> Ids { get; }
}

/// <summary>
/// Sổ các ca golden ở mức engine (notes 12 §11: 88 kỳ vọng mức SP; G16, G17, AP1–AP4 là test mức Application).
/// Ca đã có test mang <see cref="GoldenCaseAttribute"/>; ca chưa làm nằm trong <see cref="Pending"/> kèm ticket sở hữu.
/// Ticket engine sau "bật" một ca = viết test có <c>[GoldenCase("…")]</c> VÀ xoá mã đó khỏi <see cref="Pending"/> —
/// quên một trong hai thì <see cref="EveryGoldenCase_IsEitherProvenByATest_OrListedAsPending"/> đỏ.
/// </summary>
public class TaGoldenCatalogue
{
    private static readonly string[] CardModes = { "C-RATIO", "C-HSF", "C-HSR", "C-TH", "C-PF" };
    private static readonly string[] Scenarios = { "Sa", "Sb", "Sc", "Sd", "Se" };

    /// <summary>Ca chưa bật → ticket sẽ bật (README của .scratch/ta-core, bảng "Golden cases — who owns which").</summary>
    public static readonly IReadOnlyDictionary<string, string> Pending = BuildPending();

    private static Dictionary<string, string> BuildPending()
    {
        var pending = new Dictionary<string, string>();
        void Owned(string ticket, params string[] ids) { foreach (var id in ids) pending.Add(id, ticket); }

        Owned("T12", "G2", "G4", "M2", "M3", "M4", "M5", "M6", "O1", "O2", "O3", "LE1", "LE2", "Z1");
        // 25 ô của ma trận chế độ quy công × kịch bản (C-RATIO/Sa trùng G2 nhưng vẫn là một ô phải có test)
        Owned("T13", CardModes.SelectMany(mode => Scenarios.Select(s => $"{mode}/{s}")).ToArray());
        Owned("T13", "R1", "R2", "R3", "X1");
        Owned("T14", "G14", "N2");
        Owned("T15", "G10-day", "H1", "H2", "H3", "H5");
        Owned("T20", "G5", "G6", "L1", "L2", "L3", "L4", "L5", "M7");
        Owned("T20/T25", "C-PF-L", "H4");
        Owned("T23", "G7", "G7b", "G12", "G13", "L6", "MW1");
        Owned("T25", "G8", "G9", "G10-ot", "G15", "G15b", "G15c", "G20", "H6", "N3", "OTB1", "OTB2", "OTB3", "OTA", "OTC", "OTD");
        Owned("T27", "G3");
        return pending;
    }

    /// <summary>Mọi ca mức engine của notes 12 (G10 tách phần ngày / phần OT theo hai ticket sở hữu).</summary>
    public static readonly IReadOnlyList<string> AllEngineCases = new[]
        {
            "G1", "G2", "G3", "G4", "G5", "G6", "G7", "G7b", "G8", "G9", "G10-day", "G10-ot", "G11a", "G11b", "G12", "G13", "G14",
            "G15", "G15b", "G15c", "G18", "G18b", "G19", "G20",
            "H1", "H2", "H3", "H4", "H5", "H6", "N2", "N3", "O1", "O2", "O3",
            "M2", "M3", "M4", "M5", "M6", "M7",
            "C-PF-L", "R1", "R2", "R3", "LE1", "LE2", "OTB1", "OTB2", "OTB3", "OTA", "OTC", "OTD",
            "L1", "L2", "L3", "L4", "L5", "L6", "MW1",
            "E1", "E2", "E3", "Z1", "X1",
        }
        .Concat(CardModes.SelectMany(mode => Scenarios.Select(s => $"{mode}/{s}")))
        .ToList();

    private static IReadOnlyList<string> ProvenCases() => typeof(TaGoldenCatalogue).Assembly.GetTypes()
        .SelectMany(t => t.GetMethods(BindingFlags.Instance | BindingFlags.Public))
        .SelectMany(m => m.GetCustomAttributes<GoldenCaseAttribute>())
        .SelectMany(a => a.Ids)
        .ToList();

    [Fact]
    public void EveryGoldenCase_IsEitherProvenByATest_OrListedAsPending()
    {
        var proven = ProvenCases();

        proven.Should().OnlyHaveUniqueItems("mỗi ca golden do đúng một test chứng minh");
        proven.Intersect(Pending.Keys).Should().BeEmpty("ca đã có test thì phải xoá khỏi danh sách chờ");
        proven.Concat(Pending.Keys).Should().BeEquivalentTo(AllEngineCases, "không ca nào của notes 12 bị bỏ sót hay bịa thêm");
    }

    [Fact]
    public void TheWalkingSkeleton_ProvesTheCasesOwnedByT11()
    {
        ProvenCases().Should().Contain(new[] { "G1", "G11a", "G11b", "G18", "G18b", "G19", "E1", "E2", "E3" });
    }
}
