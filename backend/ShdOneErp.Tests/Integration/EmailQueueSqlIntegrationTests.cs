using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Hàng đợi email trên SQL Server: SP đọc của migration 20261127_0067 (lọc, phân trang, sắp xếp whitelist, fail-closed, chi tiết, tổng hợp)
/// chạy trên CÙNG giao dịch với dữ liệu thử. Rollback ở cuối — không để lại dữ liệu.
/// </summary>
[Collection("SqlServer")]
public class EmailQueueSqlIntegrationTests
{
    /// <summary>Cùng chuỗi kết nối với các test SQL khác (biến môi trường SHD_TEST_DB_CONNECTION_STRING nếu có).</summary>
    private static string Resolve() => HrActionSqlIntegrationTests.Resolve();

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task EmailQueue_ReadProcedures_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.objects WHERE name = 'sp_Sys_EmailMessage_GetPagedList'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0067
        await using var tx = await context.Database.BeginTransactionAsync();
        var admin = await context.Users.Where(u => u.IsActive).OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstAsync();
        var tag = $"EMQ{Guid.NewGuid():N}"[..12];

        var failed = new EmailMessage($"{tag}.a@test.local", "A", null, $"{tag} 2 lỗi gửi", "<p>Xin chào <b>A</b></p>", "OFFBOARDING_STATUS", null, null);
        for (var i = 0; i < EmailMessage.MaxAttempts; i++) failed.MarkFailed("SMTP 550 mailbox unavailable");
        var sent = new EmailMessage($"{tag}.b@test.local", "B", null, $"{tag} 3 đã gửi", "<p>B</p>", "EXIT_INTERVIEW_INVITE", null, null);
        sent.MarkSent(false);
        var pending = new EmailMessage($"{tag}.c@test.local", "C", null, $"{tag} 1 chờ gửi", "<p>C</p>", "EXIT_INTERVIEW_INVITE", null, null);
        context.EmailMessages.AddRange(failed, sent, pending);
        await context.SaveChangesAsync();

        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();

        // Lọc theo từ khóa + trạng thái; tổng số qua @TotalCount; không trả nội dung HTML ở danh sách
        var p = new DynamicParameters(new { SearchTerm = tag, Status = EmailMessageStatuses.Failed, CurrentUserId = admin, PageNumber = 1, PageSize = 25 });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<EmailMessageListItemDto>("sp_Sys_EmailMessage_GetPagedList", p, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        p.Get<int>("TotalCount").Should().Be(1);
        rows.Should().ContainSingle().Which.Attempts.Should().Be(EmailMessage.MaxAttempts);
        rows[0].LastError.Should().Contain("550");

        // Sắp xếp whitelist: theo tiêu đề tăng dần (tiền tố số — không phụ thuộc collation tiếng Việt); cột lạ → mặc định, không lỗi
        var sorted = new DynamicParameters(new { SearchTerm = tag, SortBy = "Subject", SortOrder = "ASC", CurrentUserId = admin });
        sorted.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync<EmailMessageListItemDto>("sp_Sys_EmailMessage_GetPagedList", sorted, dbTx, commandType: CommandType.StoredProcedure))
            .Select(r => r.Subject).Should().Equal($"{tag} 1 chờ gửi", $"{tag} 2 lỗi gửi", $"{tag} 3 đã gửi");
        var odd = new DynamicParameters(new { SearchTerm = tag, SortBy = "BodyHtml; DROP TABLE x", CurrentUserId = admin });
        odd.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync<EmailMessageListItemDto>("sp_Sys_EmailMessage_GetPagedList", odd, dbTx, commandType: CommandType.StoredProcedure)).Should().HaveCount(3);

        // Fail-closed: không có người dùng → không trả dòng nào
        var denied = new DynamicParameters(new { SearchTerm = tag, CurrentUserId = (Guid?)null });
        denied.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync<EmailMessageListItemDto>("sp_Sys_EmailMessage_GetPagedList", denied, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();
        denied.Get<int>("TotalCount").Should().Be(0);

        // Chi tiết có nội dung + rowversion
        var detail = await conn.QueryFirstOrDefaultAsync<EmailMessageDetailDto>("sp_Sys_EmailMessage_GetById", new { failed.Id }, dbTx, commandType: CommandType.StoredProcedure);
        detail!.BodyHtml.Should().Contain("Xin chào");
        detail.RowVersionBase64.Should().NotBeNullOrEmpty();
        detail.Status.Should().Be(EmailMessageStatuses.Failed);

        // Tổng hợp: có ít nhất các mail vừa tạo; fail-closed khi không có người dùng
        using (var grid = await conn.QueryMultipleAsync("sp_Sys_EmailMessage_GetSummary", new { CurrentUserId = admin }, dbTx, commandType: CommandType.StoredProcedure))
        {
            var statuses = (await grid.ReadAsync<EmailStatusCountDto>()).ToList();
            var categories = (await grid.ReadAsync<EmailCategoryCountDto>()).ToList();
            statuses.Single(s => s.Status == EmailMessageStatuses.Failed).Count.Should().BeGreaterThanOrEqualTo(1);
            statuses.Single(s => s.Status == EmailMessageStatuses.Pending).Count.Should().BeGreaterThanOrEqualTo(1);
            categories.Single(c => c.Category == "EXIT_INTERVIEW_INVITE").Count.Should().BeGreaterThanOrEqualTo(2);
        }
        using (var grid = await conn.QueryMultipleAsync("sp_Sys_EmailMessage_GetSummary", new { CurrentUserId = (Guid?)null }, dbTx, commandType: CommandType.StoredProcedure))
        {
            (await grid.ReadAsync<EmailStatusCountDto>()).Should().BeEmpty();
            (await grid.ReadAsync<EmailCategoryCountDto>()).Should().BeEmpty();
        }

        await tx.RollbackAsync();
    }
}
