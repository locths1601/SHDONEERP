using System.Diagnostics;
using FluentAssertions;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Scripts;

/// <summary>
/// database/scripts/lane-db.ps1 creates and DROPS databases, so its name guard is the one thing that must never
/// regress: only <c>ShdOneErp_Lane_*</c> may be touched, never <c>ShdOneErpDb</c> (the owner's dev database).
/// </summary>
public class LaneDatabaseScriptTests
{
    private sealed class WindowsTheoryAttribute : TheoryAttribute
    {
        public WindowsTheoryAttribute()
        {
            if (!OperatingSystem.IsWindows()) Skip = "lane-db.ps1 chạy bằng Windows PowerShell 5.1.";
        }
    }

    [WindowsTheory]
    [InlineData("ShdOneErpDb", "-Drop")]
    [InlineData("ShdOneErpDb", null)]
    [InlineData("shdoneerpdb", "-Drop")]
    [InlineData("master", "-Drop")]
    [InlineData("ShdOneErp_Lane_", null)]
    public void LaneDb_RefusesADatabaseThatIsNotALaneDatabase_BeforeConnecting(string name, string? mode)
    {
        // Port 1 on loopback is never a SQL Server: even with a broken guard this test cannot touch a real database.
        var arguments = new List<string> { "-Name", name, "-Server", "127.0.0.1,1" };
        if (mode is not null) arguments.Add(mode);

        var (exitCode, output) = RunLaneDb(arguments);

        exitCode.Should().Be(2, "2 is the refusal exit code (1 would mean it tried to connect). Output: {0}", output);
        output.Should().Contain("refus");
    }

    private static (int ExitCode, string Output) RunLaneDb(IEnumerable<string> arguments)
    {
        var start = new ProcessStartInfo("powershell.exe")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
                     RepoPaths.PathTo("database", "scripts", "lane-db.ps1") }.Concat(arguments))
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start)!;
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(60_000))
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException("lane-db.ps1 did not exit within 60 seconds.");
        }

        return (process.ExitCode, stdout.Result + stderr.Result);
    }
}
