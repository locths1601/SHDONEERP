using System.Text.RegularExpressions;
using FluentAssertions;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Rule 50 DO 8 (notifications): every notification goes through <c>INotificationService.PublishAsync</c>, which honours
/// the configuration — an event switched off by the administrator (<c>Ntf_EventDefinitions.IsActive</c>), a channel the
/// recipient switched off (<c>Ntf_UserPreferences</c>), <c>IsMandatory</c>, inactive accounts. Writing the inbox tables
/// directly, or publishing a code that no migration declares, would bypass that configuration silently.
/// </summary>
[Trait("Category", "Guard")]
public class NotificationGuardTests
{
    /// <summary>The only files allowed to create notification or delivery rows, with the reason.</summary>
    private static readonly IReadOnlyDictionary<string, string> AllowedWriters = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["backend/ShdOneErp.Application/Common/Notifications/NotificationServices.cs"] =
            "the gateway itself: reads the event definition, preferences and mandatory flag before writing",
        ["backend/ShdOneErp.Application/Common/Notifications/NotificationDigest.cs"] =
            "adds the Digest delivery of a notification the gateway already created for a recipient who chose the digest",
    };

    private static readonly Regex InboxWrite = new(
        @"\bNtf(Notifications|Deliveries)\s*\.\s*(Add|AddRange|Attach|Update)\s*\(|\bnew\s+Ntf(Notification|Delivery)\s*\(",
        RegexOptions.CultureInvariant);

    private static readonly Regex SqlInboxWrite = new(
        @"\b(INSERT\s+INTO|UPDATE|MERGE(\s+INTO)?)\s+(\[dbo\]\.)?\[?Ntf_(Notifications|Deliveries)\]?",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private static readonly Regex CodeLiteralInCSharp = new(@"""(NTF-[A-Z0-9][A-Z0-9-]*)""", RegexOptions.CultureInvariant);
    private static readonly Regex CodeLiteralInSql = new(@"N'(NTF-[A-Z0-9][A-Z0-9-]*)'", RegexOptions.CultureInvariant);

    [Fact]
    public void OnlyTheNotificationGateway_WritesTheInboxTables()
    {
        var offenders = GuardBaseline.BackendSourceFiles("*.cs")
            .Where(file => !AllowedWriters.ContainsKey(file.RelativePath))
            .SelectMany(file => File.ReadLines(file.FullPath)
                .Select((line, index) => (line, number: index + 1))
                .Where(x => InboxWrite.IsMatch(x.line))
                .Select(x => $"{file.RelativePath}:{x.number}"))
            .ToList();

        offenders.Should().BeEmpty(
            "rule 50 DO 8: send a notification with INotificationService.PublishAsync so the on/off configuration "
            + "(event IsActive, user preferences, IsMandatory) applies; never add NtfNotification / NtfDelivery rows yourself");
    }

    [Fact]
    public void StoredProcedures_NeverWriteTheInboxTables()
    {
        // Ntf_Notifications / Ntf_Deliveries are written only by the gateway (EF Core). Marking read / archived goes through it too.
        var offenders = Directory.GetFiles(RepoPaths.Migrations, "*.sql")
            .OrderBy(f => f, StringComparer.Ordinal)
            .SelectMany(file => File.ReadLines(file)
                .Select((line, index) => (line, number: index + 1))
                .Where(x => !x.line.TrimStart().StartsWith("--", StringComparison.Ordinal) && SqlInboxWrite.IsMatch(x.line))
                .Select(x => $"{Path.GetFileName(file)}:{x.number}"))
            .ToList();

        offenders.Should().BeEmpty("rule 50 DO 8: notifications are created only by INotificationService, not by SQL");
    }

    [Fact]
    public void EveryNotificationCodeInCode_IsDeclaredByAMigration()
    {
        var declared = Directory.GetFiles(RepoPaths.Migrations, "*.sql")
            .SelectMany(file => CodeLiteralInSql.Matches(File.ReadAllText(file)).Select(m => m.Groups[1].Value))
            .ToHashSet(StringComparer.Ordinal);

        var undeclared = GuardBaseline.BackendSourceFiles("*.cs")
            .SelectMany(file => CodeLiteralInCSharp.Matches(File.ReadAllText(file.FullPath)).Select(m => (code: m.Groups[1].Value, file.RelativePath)))
            .Where(x => !declared.Contains(x.code))
            .Select(x => $"{x.code} ({x.RelativePath})")
            .Distinct(StringComparer.Ordinal)
            .OrderBy(x => x, StringComparer.Ordinal)
            .ToList();

        undeclared.Should().BeEmpty(
            "rule 50 DO 8: each notification code is seeded in Ntf_EventDefinitions by a migration (name, severity, IsMandatory, "
            + "default channels, templates) so administrators can switch it off and users can set their preference; "
            + "a code with no definition is dropped by the gateway without any error");
    }

    [Fact]
    public void TheGateway_StillChecksTheConfiguration()
    {
        // Pins the behaviour the rule relies on, so the gateway cannot quietly stop honouring it.
        var gateway = File.ReadAllText(RepoPaths.PathTo("backend", "ShdOneErp.Application", "Common", "Notifications", "NotificationServices.cs"));
        gateway.Should().Contain("d.IsActive", "an event switched off by the administrator sends nothing");
        gateway.Should().Contain("NtfUserPreferences", "each recipient's per-event, per-channel preference is read");
        gateway.Should().Contain("IsMandatory", "only mandatory events override a user's in-app preference");
    }
}
