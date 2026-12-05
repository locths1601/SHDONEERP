using System.Text.RegularExpressions;
using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Mechanical rules checked on the text of the non-test backend projects (<c>*.cs</c> and <c>appsettings*.json</c>).
/// Test files are covered by <c>TestSupport/TestSourceGuardTests</c>.
/// </summary>
[Trait("Category", "Guard")]
public class SourceTextGuardTests
{
    /// <summary>A password inside a connection string: <c>Password=...</c> / <c>Pwd=...</c> followed by a literal value.</summary>
    private static readonly Regex ConnectionStringPassword = new(
        @"\b(Password|Pwd)=[^;""'\s{}<>$]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>A non-empty value under a JSON key that names a secret.</summary>
    private static readonly Regex JsonSecretValue = new(
        @"""[A-Za-z]*(Secret|Password|ApiKey|PrivateKey|AccessKey)""\s*:\s*""[^""]+""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>The 401 code together with a message about permission (rule: 401 = no valid session, 403 = not allowed).</summary>
    private static readonly Regex UnauthorizedForPermissionDenial = new(
        @"""UNAUTHORIZED""\s*,\s*\$?@?""[^""\r\n]*(quyền|được phép|permission|not allowed|forbidden)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    [Fact]
    public void NoPasswordOrSecretLiteral_InBackendSource()
    {
        // Rule 30 section 2 / rule 50 DON'T 4. File and occurrence only: the matched text is a secret and must not reach the test log.
        var inCode = GuardBaseline.BackendSourceFiles("*.cs")
            .SelectMany(file => File.ReadLines(file.FullPath).Where(line => ConnectionStringPassword.IsMatch(line)).Select(_ => file.RelativePath));
        var inSettings = GuardBaseline.BackendSourceFiles("appsettings*.json")
            .SelectMany(file => File.ReadLines(file.FullPath)
                .Where(line => ConnectionStringPassword.IsMatch(line) || JsonSecretValue.IsMatch(line))
                .Select(_ => file.RelativePath));

        var failure = GuardBaseline.Compare(
            "secret-literals-in-backend-source",
            GuardBaseline.OccurrenceKeys(inCode.Concat(inSettings)),
            "Rule 30 section 2 / rule 50 DON'T 4: no password, connection-string credential or secret key in backend source or appsettings*.json.",
            "read the value from configuration (user-secrets, environment variable, git-ignored appsettings.Development.json); "
            + "local connections use Integrated Security.");
        failure.Should().BeNull();
    }

    [Fact]
    public void PermissionDenial_IsNeverAnsweredWithUnauthorized()
    {
        // E02: the SPA treats 401 as "session expired" and signs the user out; a missing permission must be FORBIDDEN (403).
        var offenders = GuardBaseline.BackendSourceFiles("*.cs")
            .SelectMany(file => File.ReadLines(file.FullPath)
                .Select((line, index) => (line, number: index + 1))
                .Where(x => UnauthorizedForPermissionDenial.IsMatch(x.line))
                .Select(x => $"{file.RelativePath}:{x.number}"))
            .ToList();

        offenders.Should().BeEmpty(
            "\"UNAUTHORIZED\" (HTTP 401) means there is no valid session; a signed-in user without the permission gets \"FORBIDDEN\" (HTTP 403)");
    }

    [Theory]
    [InlineData("""return Result.Fail("UNAUTHORIZED", "Bạn không có quyền xóa nhóm người dùng.");""", true)]
    [InlineData("""return Result<Guid>.Fail("UNAUTHORIZED", $"Missing permission {code}.");""", true)]
    [InlineData("""return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");""", false)]
    [InlineData("""return Result.Fail("FORBIDDEN", "Bạn không có quyền xóa nhóm người dùng.");""", false)]
    public void UnauthorizedForPermissionDenial_RecognisesTheMistake(string line, bool isViolation) =>
        UnauthorizedForPermissionDenial.IsMatch(line).Should().Be(isViolation);

    // The key is split ("Pass" + "word=") so these samples do not trip TestSourceGuardTests, which bans connection strings in test files.
    [Theory]
    [InlineData("\"Database=X;Pass" + "word=not-a-real-value;\"", true)]
    [InlineData("\"Database=X;P" + "wd=not-a-real-value\"", true)]
    [InlineData("\"Database=X;Integrated Security=True;\"", false)]
    [InlineData("var request = new LoginRequest { Password = input.Password };", false)]
    [InlineData("$\"Database={database};Pass" + "word={password};\"", false)]
    public void ConnectionStringPassword_RecognisesALiteralOnly(string line, bool isViolation) =>
        ConnectionStringPassword.IsMatch(line).Should().Be(isViolation);
}
