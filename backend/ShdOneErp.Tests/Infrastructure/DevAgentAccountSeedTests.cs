using System.Runtime.CompilerServices;
using System.Text;
using System.Text.RegularExpressions;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Services;
using Xunit;

namespace ShdOneErp.Tests.Infrastructure;

/// <summary>
/// Tài khoản CHỈ-DÀNH-CHO-DEV để agent tự kiểm tra giao diện (ticket E02, chủ dự án duyệt 2026-12-05).
/// Ba thứ phải luôn khớp nhau: mật khẩu thử trong file <c>.env.example</c>, mã băm trong script seed, và bộ băm
/// mật khẩu của chính ứng dụng. Bộ kiểm thử này giữ chúng khớp và là nơi DUY NHẤT sinh mã băm (không băm tay).
/// Không in mật khẩu / mã băm ra bất kỳ thông báo nào.
/// </summary>
public class DevAgentAccountSeedTests
{
    private const string SeedPath = "database/scripts/seed-dev-agent-account.sql";
    private const string CredentialsPath = "database/scripts/seed-dev-agent-account.env.example";

    /// <summary>Đặt = 1 để chạy tiện ích ghi lại mã băm vào script seed sau khi đổi mật khẩu thử.</summary>
    private const string RehashSwitch = "SHD_DEV_AGENT_REHASH";

    /// <summary>Chuỗi kết nối tới một DB dev ĐÃ chạy script seed; không đặt thì bài kiểm tra đăng nhập bị bỏ qua.</summary>
    private const string SeededDatabaseVariable = "SHD_DEV_AGENT_SEED_DB";

    private static readonly Regex HashLiteral = new(@"(DECLARE @PasswordHash NVARCHAR\(256\) = N')([^']*)(';)", RegexOptions.Compiled);
    private static readonly Regex UsernameLiteral = new(@"DECLARE @Username NVARCHAR\(50\) = N'([^']*)';", RegexOptions.Compiled);

    // ------------------------------------------------------------------ đọc file của repo

    /// <summary>Đường dẫn file nguồn này lúc biên dịch — vẫn đúng khi build ra ngoài repo (<c>--artifacts-path</c>).</summary>
    private static string SourceDirectory([CallerFilePath] string sourceFile = "") => Path.GetDirectoryName(sourceFile) ?? string.Empty;

    private static string RepoFile(string relativePath)
    {
        foreach (var start in new[] { SourceDirectory(), AppContext.BaseDirectory, Directory.GetCurrentDirectory() }.Where(Directory.Exists))
        {
            for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
            {
                var candidate = Path.Combine(dir.FullName, relativePath.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(candidate)) return candidate;
            }
        }
        throw new FileNotFoundException($"Không tìm thấy '{relativePath}' khi đi ngược từ thư mục nguồn / thư mục build lên gốc repo.");
    }

    private static (string Username, string Password) ExampleCredentials()
    {
        var values = File.ReadAllLines(RepoFile(CredentialsPath))
            .Select(line => line.Trim())
            .Where(line => line.Length > 0 && !line.StartsWith('#') && line.Contains('='))
            .ToDictionary(line => line[..line.IndexOf('=')].Trim(), line => line[(line.IndexOf('=') + 1)..].Trim());
        return (values["SHD_DEV_AGENT_USERNAME"], values["SHD_DEV_AGENT_PASSWORD"]);
    }

    private static string SeedScript() => File.ReadAllText(RepoFile(SeedPath));

    // ------------------------------------------------------------------ luôn chạy

    [Fact]
    public void SeedScript_StoresAHashOfTheExamplePassword_MadeByTheApplicationHasher()
    {
        var (_, password) = ExampleCredentials();
        var hash = HashLiteral.Match(SeedScript());

        hash.Success.Should().BeTrue("script seed phải khai báo @PasswordHash đúng một dòng để tiện ích ghi lại được");
        var verifies = new PasswordHasher().VerifyPassword(password, hash.Groups[2].Value);
        verifies.Should().BeTrue(
            $"mã băm trong {SeedPath} phải là mã băm của mật khẩu trong {CredentialsPath}; " +
            $"ghi lại bằng: {RehashSwitch}=1 dotnet test backend/ShdOneErp.Tests --filter \"FullyQualifiedName~{nameof(Regenerate_SeedHash_FromTheExamplePassword)}\"");
    }

    [Fact]
    public void SeedScript_AndExampleFile_NameTheSameAccount()
    {
        var (username, _) = ExampleCredentials();

        UsernameLiteral.Match(SeedScript()).Groups[1].Value.Should().Be(username);
        username.Should().StartWith("dev-agent-", "tên phải cho thấy ngay đây là tài khoản dev của agent");
    }

    // ------------------------------------------------------------------ tiện ích: sinh mã băm bằng bộ băm của ứng dụng

    private sealed class RehashFactAttribute : FactAttribute
    {
        public RehashFactAttribute()
        {
            if (Environment.GetEnvironmentVariable(RehashSwitch) != "1")
                Skip = $"Tiện ích, không phải kiểm thử: đặt {RehashSwitch}=1 để ghi lại mã băm trong {SeedPath} sau khi đổi mật khẩu thử.";
        }
    }

    [RehashFact]
    public void Regenerate_SeedHash_FromTheExamplePassword()
    {
        var (_, password) = ExampleCredentials();
        var path = RepoFile(SeedPath);
        var script = File.ReadAllText(path);
        HashLiteral.Matches(script).Should().HaveCount(1);

        var hash = new PasswordHasher().HashPassword(password);
        // Giữ nguyên BOM / xuống dòng của file: chỉ thay đúng chuỗi mã băm.
        File.WriteAllText(path, HashLiteral.Replace(script, m => m.Groups[1].Value + hash + m.Groups[3].Value), new UTF8Encoding(false));
    }

    // ------------------------------------------------------------------ trên DB đã seed: đăng nhập thật qua AuthService

    private sealed class SeededDatabaseFactAttribute : FactAttribute
    {
        public SeededDatabaseFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(SeededDatabaseVariable)))
                Skip = $"Đặt {SeededDatabaseVariable} = chuỗi kết nối tới DB dev đã chạy {SeedPath} để kiểm tra đăng nhập.";
        }
    }

    [SeededDatabaseFact]
    public async Task SeededAccount_SignsIn_ThroughTheAuthService_AndCanOpenEveryScreen()
    {
        var connectionString = Environment.GetEnvironmentVariable(SeededDatabaseVariable)!;
        var (username, password) = ExampleCredentials();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = connectionString,
                ["Jwt:Secret"] = "dev-agent-seed-test-signing-key-0123456789",
            })
            .Build();
        await using var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connectionString).Options);
        var auth = new AuthService(
            db,
            new PasswordHasher(),
            new TokenService(configuration),
            new PermissionResolver(new SpExecutor(configuration, NullLogger<SpExecutor>.Instance)),
            Mock.Of<ICurrentUser>(),
            configuration);

        var result = await auth.LoginAsync(new LoginRequest { UsernameOrEmail = username, Password = password });

        result.Success.Should().BeTrue(result.Message);
        var user = result.Data!.User;
        user.Username.Should().Be(username);
        user.MustChangePassword.Should().BeFalse("tài khoản phải dùng được ngay, không bị chặn ở màn đổi mật khẩu");
        user.IsAdmin.Should().BeTrue();
        result.Data.AccessToken.Should().NotBeNullOrWhiteSpace();
        result.Data.RefreshToken.Should().NotBeNullOrWhiteSpace();

        await using var connection = new SqlConnection(connectionString);
        var everyPermission = (await connection.QueryAsync<string>("SELECT [Code] FROM [dbo].[Identity_Permissions]")).ToList();
        everyPermission.Should().NotBeEmpty();
        user.Permissions.Should().BeEquivalentTo(everyPermission, "mở được mọi màn hình = có mọi mã quyền");
    }
}
