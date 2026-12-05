using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Regression test cho lỗi "sp_Student_Directory_GetByPartyId không lọc theo @PartyId"
/// (đã sửa bằng migration 20261104_0022_FixGetByPartyIdFilter.sql).
///
/// Lỗi: SP chỉ kiểm tra @PartyId IS NULL nhưng mệnh đề WHERE thiếu
/// điều kiện prof.[PartyId] = @PartyId, nên trả về toàn bộ hồ sơ user được thấy;
/// tầng đọc lấy dòng đầu tiên -> trả về SAI hồ sơ so với partyId yêu cầu.
///
/// Test này cần SQL Server; nếu không kết nối được thì SKIPPED (không tính PASS).
/// </summary>
[Collection("SqlServer")]
public class StudentDirectorySpIntegrationTests
{
    private const string DefaultConnectionString =
        "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=ssa;TrustServerCertificate=True;";

    private static string ResolveConnectionString()
    {
        var fromEnv = Environment.GetEnvironmentVariable("SHD_TEST_DB_CONNECTION_STRING");
        return string.IsNullOrWhiteSpace(fromEnv) ? DefaultConnectionString : fromEnv;
    }

    /// <summary>Fact chỉ chạy khi SQL Server truy cập được, nếu không thì đánh dấu Skipped.</summary>
    public sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            try
            {
                using var probe = new SqlConnection(ResolveConnectionString());
                probe.Open();
            }
            catch (Exception ex)
            {
                Skip = $"Không kết nối được SQL Server: {ex.Message}";
            }
        }
    }

    private static Guid AdminUserId => Guid.Parse("B0000000-0000-0000-0000-000000000001");

    [DatabaseFact]
    public void GetByPartyId_ReturnsOnlyRequestedParty_NotFirstRow()
    {
        var connectionString = ResolveConnectionString();

        using var connection = new SqlConnection(connectionString);
        connection.Open();

        // Tự tạo 2 hồ sơ riêng cho test để không phụ thuộc dữ liệu tồn dư trong DB,
        // và để chứng minh SP không trả nhầm dòng đầu tiên.
        var createdPartyIds = new List<Guid>();

        try
        {
            for (var i = 0; i < 2; i++)
            {
                createdPartyIds.Add(CreateTestProfile(connection, $"IT-{Guid.NewGuid():N}"[..20]));
            }

            foreach (var partyId in createdPartyIds)
            {
                int totalCount;
                Guid returnedPartyId;

                using (var command = new SqlCommand(
                    "EXEC [dbo].[sp_Student_Directory_GetByPartyId] @PartyId = @partyId, @CurrentUserId = @userId, @TotalCount = @total OUTPUT;",
                    connection))
                {
                    command.Parameters.AddWithValue("@partyId", partyId);
                    command.Parameters.AddWithValue("@userId", AdminUserId);
                    var totalParam = command.Parameters.Add("@total", SqlDbType.Int);
                    totalParam.Direction = ParameterDirection.Output;

                    // OUTPUT parameter chỉ có giá trị sau khi reader đã đóng.
                    using (var reader = command.ExecuteReader())
                    {
                        reader.Read();
                        returnedPartyId = reader.GetGuid(reader.GetOrdinal("PartyId"));
                    }

                    totalCount = totalParam.Value is null or DBNull ? 0 : (int)totalParam.Value;
                }

                returnedPartyId.Should().Be(partyId,
                    because: "sp_Student_Directory_GetByPartyId phải trả về đúng hồ sơ được yêu cầu");

                totalCount.Should().Be(1);
            }
        }
        finally
        {
            DeleteTestProfiles(connection, createdPartyIds);
        }
    }

    /// <summary>Tạo Party + Std_StudentProfiles tối thiểu cho test, trả về PartyId.</summary>
    private static Guid CreateTestProfile(SqlConnection connection, string code)
    {
        var partyId = Guid.NewGuid();
        var profileId = Guid.NewGuid();
        var legalEntityId = connection.Query<Guid>(
            "SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] WHERE [IsDeleted] = 0").FirstOrDefault();

        using var command = new SqlCommand(@"
INSERT INTO [dbo].[Party_Parties] ([Id], [PartyType], [Code], [Status], [IsDeleted], [CreatedAtUtc], [UpdatedAtUtc])
VALUES (@partyId, 'Person', @code, 'Active', 0, SYSUTCDATETIME(), NULL);

INSERT INTO [dbo].[Std_StudentProfiles]
    ([Id], [PartyId], [LegalEntityId], [IsDeleted], [CreatedAtUtc], [UpdatedAtUtc])
VALUES (@profileId, @partyId, @legalEntityId, 0, SYSUTCDATETIME(), NULL);", connection);

        command.Parameters.AddWithValue("@partyId", partyId);
        command.Parameters.AddWithValue("@profileId", profileId);
        command.Parameters.AddWithValue("@code", code);
        command.Parameters.AddWithValue("@legalEntityId", legalEntityId);
        command.ExecuteNonQuery();

        return partyId;
    }

    /// <summary>Dọn dữ liệu test.</summary>
    private static void DeleteTestProfiles(SqlConnection connection, IEnumerable<Guid> partyIds)
    {
        var ids = partyIds.ToList();
        if (ids.Count == 0)
            return;

        var placeholders = string.Join(", ", ids.Select((_, i) => $"@id{i}"));

        using var command = new SqlCommand($@"
SET QUOTED_IDENTIFIER ON;
DELETE FROM [dbo].[Std_StudentProfiles] WHERE [PartyId] IN ({placeholders});
DELETE FROM [dbo].[Party_Parties] WHERE [Id] IN ({placeholders});", connection);

        for (var i = 0; i < ids.Count; i++)
        {
            command.Parameters.AddWithValue($"@id{i}", ids[i]);
        }

        command.ExecuteNonQuery();
    }

    [DatabaseFact]
    public void GetByPartyId_ReturnsEmpty_WhenPartyHasNoProfile()
    {
        var connectionString = ResolveConnectionString();

        using var connection = new SqlConnection(connectionString);
        connection.Open();

        using var command = new SqlCommand(
            "EXEC [dbo].[sp_Student_Directory_GetByPartyId] @PartyId = @partyId, @CurrentUserId = @userId, @TotalCount = @total OUTPUT;",
            connection);
        command.Parameters.AddWithValue("@partyId", Guid.NewGuid());
        command.Parameters.AddWithValue("@userId", AdminUserId);
        var totalParam = command.Parameters.Add("@total", SqlDbType.Int);
        totalParam.Direction = ParameterDirection.Output;

        bool hasRow;
        int totalCount;
        using (var reader = command.ExecuteReader())
        {
            hasRow = reader.Read();
        }
        totalCount = totalParam.Value is null or DBNull ? 0 : (int)totalParam.Value;

        hasRow.Should().BeFalse("Party không có hồ sơ học viên thì không được trả về dòng nào");
        totalCount.Should().Be(0);
    }

    [DatabaseFact]
    public void GetPagedList_ReturnsZeroRows_WhenCurrentUserIsNull()
    {
        // Fail-closed: không có CurrentUserId thì không trả dữ liệu nào (rule 15 + AC fail-closed).
        var connectionString = ResolveConnectionString();

        using var connection = new SqlConnection(connectionString);
        connection.Open();

        using var command = new SqlCommand(
            "EXEC [dbo].[sp_Student_Directory_GetPagedList] @SearchTerm = NULL, @Status = NULL, @LegalEntityId = NULL, @BranchId = NULL, @PageNumber = 1, @PageSize = 10, @SortBy = 'FullName', @SortOrder = 'ASC', @CurrentUserId = NULL, @TotalCount = @total OUTPUT;",
            connection);
        var totalParam = command.Parameters.Add("@total", SqlDbType.Int);
        totalParam.Direction = ParameterDirection.Output;

        bool hasRow;
        int totalCount;
        using (var reader = command.ExecuteReader())
        {
            hasRow = reader.Read();
        }
        totalCount = totalParam.Value is null or DBNull ? 0 : (int)totalParam.Value;

        hasRow.Should().BeFalse();
        totalCount.Should().Be(0);
    }

    [DatabaseFact]
    public void ReadService_GetByPartyIdAsync_ReturnsRequestedParty()
    {
        // Kiểm tra end-to-end tầng đọc: SP -> ISpExecutor -> DTO.
        var connectionString = ResolveConnectionString();

        using var connection = new SqlConnection(connectionString);
        connection.Open();

        var partyId = CreateTestProfile(connection, $"IT-{Guid.NewGuid():N}"[..20]);

        try
        {
            var services = new ServiceCollection();
            services.AddSingleton<IConfiguration>(
                new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string?>
                    {
                        ["ConnectionStrings:DefaultConnection"] = connectionString
                    })
                    .Build());
            services.AddSingleton<ILogger<SpExecutor>, Microsoft.Extensions.Logging.Abstractions.NullLogger<SpExecutor>>();
            services.AddSingleton<ISpExecutor, SpExecutor>();
            services.AddSingleton<ICurrentUser>(new TestCurrentUser(AdminUserId));
            services.AddSingleton<IStudentDirectoryReadService, StudentDirectoryReadService>();

            using var provider = services.BuildServiceProvider();
            var readService = provider.GetRequiredService<IStudentDirectoryReadService>();

            var detail = readService.GetByPartyIdAsync(partyId).GetAwaiter().GetResult();

            detail.Should().NotBeNull();
            detail!.PartyId.Should().Be(partyId);
        }
        finally
        {
            DeleteTestProfiles(connection, new[] { partyId });
        }
    }

    [DatabaseFact]
    public void ReadService_EnterpriseWorkspaceProcedures_ReturnAccurateKpisAndQuickView()
    {
        var connectionString = ResolveConnectionString();
        using var connection = new SqlConnection(connectionString);
        connection.Open();

        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(
            new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = connectionString
                })
                .Build());
        services.AddSingleton<ILogger<SpExecutor>, Microsoft.Extensions.Logging.Abstractions.NullLogger<SpExecutor>>();
        services.AddSingleton<ISpExecutor, SpExecutor>();
        services.AddSingleton<ICurrentUser>(new TestCurrentUser(AdminUserId));
        services.AddSingleton<IStudentDirectoryReadService, StudentDirectoryReadService>();

        using var provider = services.BuildServiceProvider();
        var readService = provider.GetRequiredService<IStudentDirectoryReadService>();

        // 1. KPI Stats đồng bộ với paged list
        var stats = readService.GetStatsAsync(new StudentDirectoryFilterQuery()).GetAwaiter().GetResult();
        var pagedAll = readService.GetPagedAsync(new StudentDirectoryFilterQuery { PageNumber = 1, PageSize = 100 }).GetAwaiter().GetResult();

        stats.TotalStudents.Should().Be(pagedAll.TotalItems);
        (stats.MaleCount + stats.FemaleCount + stats.OtherGenderCount + stats.UnspecifiedGenderCount)
            .Should().Be(stats.TotalStudents);
        stats.TopSalesmen.Count.Should().BeLessThanOrEqualTo(3);

        // 2. Filter theo giới tính Nam -> KPI cũng chỉ đếm đúng học viên Nam
        var maleStats = readService.GetStatsAsync(new StudentDirectoryFilterQuery { Gender = "Male" }).GetAwaiter().GetResult();
        maleStats.TotalStudents.Should().Be(stats.MaleCount);
        maleStats.FemaleCount.Should().Be(0);

        // 3. Org filters phải có ít nhất LegalEntities
        var orgFilters = readService.GetOrgFiltersAsync().GetAwaiter().GetResult();
        orgFilters.LegalEntities.Should().NotBeNull();

        // 4. Quick View 360 trên 1 học viên thật
        if (pagedAll.Items.Count > 0)
        {
            var firstId = pagedAll.Items[0].PartyId;
            var quickView = readService.GetQuickView360Async(firstId).GetAwaiter().GetResult();
            quickView.Should().NotBeNull();
            quickView!.Profile.PartyId.Should().Be(firstId);
            quickView.CompletenessCriteria.Should().HaveCount(7);

            // 5. Bulk quality check cho học viên đó
            var quality = readService.CheckQualityAsync(new BulkQualityCheckRequest
            {
                PartyIds = new List<Guid> { firstId }
            }).GetAwaiter().GetResult();
            quality.TotalChecked.Should().Be(1);
            quality.Items.Should().ContainSingle(i => i.PartyId == firstId);
        }

        // 6. Duplicates & Workspace Views
        var duplicates = readService.GetDuplicatesAsync().GetAwaiter().GetResult();
        duplicates.Should().NotBeNull();

        var views = readService.GetWorkspaceViewsAsync().GetAwaiter().GetResult();
        views.Should().NotBeNull();
    }

    [DatabaseFact]
    public void GetStats_FailClosed_WhenCurrentUserIsEmpty()
    {
        var connectionString = ResolveConnectionString();
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(
            new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = connectionString
                })
                .Build());
        services.AddSingleton<ILogger<SpExecutor>, Microsoft.Extensions.Logging.Abstractions.NullLogger<SpExecutor>>();
        services.AddSingleton<ISpExecutor, SpExecutor>();
        services.AddSingleton<ICurrentUser>(new TestCurrentUser(null));
        services.AddSingleton<IStudentDirectoryReadService, StudentDirectoryReadService>();

        using var provider = services.BuildServiceProvider();
        var readService = provider.GetRequiredService<IStudentDirectoryReadService>();

        var stats = readService.GetStatsAsync(new StudentDirectoryFilterQuery()).GetAwaiter().GetResult();
        stats.TotalStudents.Should().Be(0);
        stats.AverageAge.Should().BeNull();
        stats.TopSalesmen.Should().BeEmpty();
    }

    /// <summary>ICurrentUser giả lập cho test.</summary>
    private sealed class TestCurrentUser : ICurrentUser
    {
        public TestCurrentUser(Guid? userId)
        {
            UserId = userId;
            Username = userId.HasValue ? "admin" : null;
            Email = userId.HasValue ? "admin@shdcorp.vn" : null;
        }

        public Guid? UserId { get; }
        public string? Username { get; }
        public string? Email { get; }
        public bool IsAuthenticated => UserId.HasValue;
        public bool IsAdmin => UserId.HasValue;
        public IReadOnlyList<string> Permissions { get; } = new List<string>();
        public IReadOnlyList<Guid> AllowedLegalEntityIds { get; } = new List<Guid>();
    }
}
