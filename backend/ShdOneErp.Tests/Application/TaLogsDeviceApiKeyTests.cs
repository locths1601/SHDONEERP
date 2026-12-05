using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T08 — khóa API của máy chấm công: khóa sinh ngẫu nhiên đủ mạnh, chỉ hash được lưu, hash ổn định để tra thiết bị theo khóa,
/// và hash không chứa khóa gốc.
/// </summary>
public class TaLogsDeviceApiKeyTests
{
    [Fact]
    public void Generate_GivesADifferentKeyEveryTime_WithAtLeast256BitsOfRandomness()
    {
        var keys = Enumerable.Range(0, 50).Select(_ => TaDeviceApiKey.Generate()).ToList();

        keys.Should().OnlyHaveUniqueItems();
        keys.Should().AllSatisfy(k =>
        {
            k.Should().StartWith(TaDeviceApiKey.Prefix);
            // 32 byte ngẫu nhiên, base64url không đệm = 43 ký tự sau tiền tố.
            k.Length.Should().Be(TaDeviceApiKey.Prefix.Length + 43);
            k.Should().MatchRegex("^[A-Za-z0-9_-]+$");
        });
    }

    [Fact]
    public void Hash_IsStableForTheSameKey_DiffersBetweenKeys_AndNeverContainsTheKey()
    {
        var key = TaDeviceApiKey.Generate();
        var other = TaDeviceApiKey.Generate();

        var hash = TaDeviceApiKey.Hash(key);

        TaDeviceApiKey.Hash(key).Should().Be(hash);
        TaDeviceApiKey.Hash(other).Should().NotBe(hash);
        hash.Should().NotContain(key[TaDeviceApiKey.Prefix.Length..]);
        hash.Should().StartWith("sha256:").And.HaveLength("sha256:".Length + 64);
        hash.Length.Should().BeLessThanOrEqualTo(200, "cột Ta_Devices.ApiKeyHash là NVARCHAR(200)");
    }

    [Fact]
    public void Hash_OfAKnownValue_IsTheSha256OfItsUtf8Bytes()
        // Giá trị độc lập: SHA-256("abc") theo FIPS 180-2.
        => TaDeviceApiKey.Hash("abc").Should().Be("sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void TryHash_RefusesAMissingKey(string? key)
        => TaDeviceApiKey.TryHash(key, out _).Should().BeFalse();

    [Fact]
    public void TryHash_RefusesAnAbsurdlyLongKey_WithoutHashingIt()
        => TaDeviceApiKey.TryHash(new string('a', 513), out _).Should().BeFalse();

    [Fact]
    public void TryHash_TrimsSurroundingWhitespace_LikeAHeaderValue()
    {
        var key = TaDeviceApiKey.Generate();

        TaDeviceApiKey.TryHash($"  {key} ", out var hash).Should().BeTrue();
        hash.Should().Be(TaDeviceApiKey.Hash(key));
    }
}
