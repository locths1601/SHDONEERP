using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T06 — nhập log chấm công từ tệp, đi từ tệp tới dữ liệu: đọc tệp → xem trước (không ghi) → lưu (một đợt nhập + log nguồn
/// "Import" trỏ về đợt nhập + sự kiện "log thay đổi"); nhân viên tìm theo mã chấm công trong pháp nhân đã chọn; dòng không
/// nhận được bị bỏ qua; lưu lại chính tệp đó không sinh log trùng; quyền <c>ta.log.import</c> độc lập; giới hạn tệp.
/// Context dùng đúng interceptor của hệ thống để thấy outbox như khi chạy thật.
/// </summary>
public class TaLogsImportServiceTests
{
    private const string ImportPermission = "ta.log.import";
    private static readonly string[] Headers = { "Mã chấm công *", "Thời gian *" };

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly string _databaseName = Guid.NewGuid().ToString();

    public TaLogsImportServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _currentUser.Setup(u => u.Username).Returns("hr.thu");
        Grant(ImportPermission, _le);
    }

    /// <summary>Cấp một mã quyền tại các pháp nhân nêu tên; mọi câu hỏi quyền khác trả "không" (mặc định của Moq).</summary>
    private void Grant(string permissionCode, params Guid[] legalEntityIds)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        foreach (var legalEntityId in legalEntityIds)
            _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateContext(params IInterceptor[] extra)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(_databaseName)
            .AddInterceptors(new IInterceptor[] { new AuditSaveChangesInterceptor(_currentUser.Object) }.Concat(extra))
            .Options);
        if (!context.LegalEntities.Any())
        {
            foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
            {
                var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
                typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
                context.LegalEntities.Add(le);
            }
            context.SaveChanges();
        }
        return context;
    }

    private TaLogsImportService Import(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    /// <summary>Nhân viên có hồ sơ chấm công (mã máy) ở pháp nhân của mình.</summary>
    private Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code, string attendanceCode, string status = "Active")
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), status, false, 0, false, null);
        c.Employees.Add(e);
        c.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(e.Id, legalEntityId, attendanceCode, false, false, false, _userId));
        return e;
    }

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(string fileName, byte[] bytes, long? length = null) { FileName = fileName; _bytes = bytes; Length = length ?? bytes.Length; }
        public string FileName { get; }
        public string ContentType => "application/octet-stream";
        public long Length { get; }
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static IUploadedFile Xlsx(params string?[][] rows) => XlsxWithHeaders(Headers, rows);

    private static IUploadedFile XlsxWithHeaders(string[] headers, params string?[][] rows)
        => new Upload("log-thang-12.xlsx", StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Log chấm công", headers, rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    private static string?[] Row(string? code, string? time) => new[] { code, time };

    private static async Task<List<TaAttendanceLogChangedEvent>> LogChangedEventsAsync(ShdOneErpDbContext c)
    {
        var messages = await c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TaAttendanceLogChangedEvent).FullName).ToListAsync();
        return messages.Select(m => JsonSerializer.Deserialize<TaAttendanceLogChangedEvent>(m.PayloadJson)!).ToList();
    }

    // ------------------------------------------------------------------ Đi hết một lượt: tệp → xem trước → lưu

    [Fact]
    public async Task EndToEnd_ParsePreviewCommit_WritesOneBatchAndTheAcceptedLogs_SkippingTheRejectedRows()
    {
        await using var c = CreateContext();
        var an = AddEmployee(c, _le, "NV001", "1001");
        var binh = AddEmployee(c, _le, "NV002", "1002");
        c.Employments.Add(new Employment(binh.Id, _le, null, "FullTime", "Terminated", new DateTime(2024, 1, 1), new DateTime(2026, 11, 30)));
        c.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(an.Id, _le, new DateTime(2026, 12, 1, 17, 30, 0), _userId));
        await c.SaveChangesAsync();
        var outboxBefore = (await LogChangedEventsAsync(c)).Count;
        var file = Xlsx(
            Row("1001", "01/12/2026 08:03:47"), // nhận
            Row("1001", "01/12/2026 17:30"),    // đã có log đúng phút này
            Row("9999", "01/12/2026 08:00"),    // mã lạ
            Row("1002", "01/12/2026 08:00"),    // sau ngày làm việc cuối
            Row("1002", "28/11/2026 07:58"),    // nhận
            Row("1001", "không phải giờ"),      // sai định dạng
            Row("1001", "01/12/2026 08:03"));   // trùng dòng 2

        // ---- Xem trước: không ghi gì
        var previewResult = await Import(c).PreviewAsync(file, _le);

        previewResult.Success.Should().BeTrue(previewResult.Message);
        var preview = previewResult.Data!;
        preview.FileName.Should().Be("log-thang-12.xlsx");
        preview.LegalEntityId.Should().Be(_le);
        preview.LegalEntityName.Should().Be("Pháp nhân SHD");
        preview.Rows.Select(r => r.RowNumber).Should().Equal(2, 3, 4, 5, 6, 7, 8);
        preview.Rows.Select(r => r.Result).Should().Equal(
            TaLogImportRowResults.Accepted, TaLogImportRowResults.Duplicate, TaLogImportRowResults.UnknownCode,
            TaLogImportRowResults.OutsideEmployment, TaLogImportRowResults.Accepted, TaLogImportRowResults.Invalid, TaLogImportRowResults.Duplicate);
        (preview.TotalRows, preview.AcceptedRows, preview.DuplicateRows, preview.UnknownCodeRows, preview.OutsideEmploymentRows, preview.InvalidRows, preview.RejectedRows)
            .Should().Be((7, 2, 2, 1, 1, 1, 5));
        preview.EmployeeCount.Should().Be(2);
        preview.FromDate.Should().Be(new DateTime(2026, 11, 28));
        preview.ToDate.Should().Be(new DateTime(2026, 12, 1));
        preview.CanCommit.Should().BeTrue();
        preview.Rows[0].EmployeeId.Should().Be(an.Id);
        preview.Rows[0].EmployeeCode.Should().Be("NV001");
        (await c.TaLogImportBatches.AnyAsync()).Should().BeFalse("xem trước không ghi gì");
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(1);
        c.ChangeTracker.HasChanges().Should().BeFalse();

        // ---- Lưu: một đợt nhập + hai log
        var commitResult = await Import(c).CommitAsync(file, _le);

        commitResult.Success.Should().BeTrue(commitResult.Message);
        var commit = commitResult.Data!;
        (commit.TotalRows, commit.AcceptedRows, commit.RejectedRows).Should().Be((7, 2, 5));

        var batch = await c.TaLogImportBatches.AsNoTracking().SingleAsync();
        batch.Id.Should().Be(commit.BatchId);
        batch.LegalEntityId.Should().Be(_le);
        batch.FileName.Should().Be("log-thang-12.xlsx");
        (batch.TotalRows, batch.AcceptedRows, batch.RejectedRows).Should().Be((7, 2, 5));
        batch.Status.Should().Be("Committed");
        batch.CreatedByUserId.Should().Be(_userId);
        var errors = JsonSerializer.Deserialize<List<JsonElement>>(batch.ErrorsJson!)!;
        errors.Select(e => e.GetProperty("row").GetInt32()).Should().Equal(3, 4, 5, 7, 8);
        errors[1].GetProperty("result").GetString().Should().Be("UnknownCode");
        errors[1].GetProperty("code").GetString().Should().Be("9999");

        var imported = await c.TaAttendanceLogs.AsNoTracking().Where(l => l.Source == "Import").OrderBy(l => l.LogTime).ToListAsync();
        imported.Select(l => (l.EmployeeId, l.LogTime)).Should().Equal(
            (binh.Id, new DateTime(2026, 11, 28, 7, 58, 0)),
            (an.Id, new DateTime(2026, 12, 1, 8, 3, 0)));
        imported.Should().OnlyContain(l => l.ImportBatchId == batch.Id && l.LegalEntityId == _le && l.Status == "Active" && l.CreatedByUserId == _userId);

        // ---- Mỗi log nhập phát sự kiện "log thay đổi" như khi HR nhập tay (T05)
        var events = (await LogChangedEventsAsync(c)).Where(e => imported.Select(l => l.Id).Contains(e.LogId)).ToList();
        (await LogChangedEventsAsync(c)).Count.Should().Be(outboxBefore + 2);
        events.Should().HaveCount(2).And.OnlyContain(e => e.Change == "Added" && e.LegalEntityId == _le && e.ActorUserId == _userId);
        events.Select(e => (e.EmployeeId, e.LogDate)).Should().BeEquivalentTo(new[]
        {
            (binh.Id, new DateOnly(2026, 11, 28)),
            (an.Id, new DateOnly(2026, 12, 1)),
        });
    }

    [Fact]
    public async Task Commit_TheSameFileAgain_CreatesNoDuplicateLogs_AndNoSecondBatch()
    {
        await using var c = CreateContext();
        AddEmployee(c, _le, "NV001", "1001");
        await c.SaveChangesAsync();
        var file = Xlsx(Row("1001", "01/12/2026 08:03"), Row("1001", "01/12/2026 17:31"));
        (await Import(c).CommitAsync(file, _le)).Success.Should().BeTrue();

        var again = await Import(c).CommitAsync(file, _le);

        again.Success.Should().BeFalse();
        again.ErrorCode.Should().Be("NOTHING_TO_IMPORT");
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(2);
        (await c.TaLogImportBatches.CountAsync()).Should().Be(1);
        var preview = (await Import(c).PreviewAsync(file, _le)).Data!;
        preview.DuplicateRows.Should().Be(2);
        preview.CanCommit.Should().BeFalse();
    }

    [Fact]
    public async Task Commit_AVoidedLogDoesNotBlockTheSameMinute()
    {
        await using var c = CreateContext();
        var an = AddEmployee(c, _le, "NV001", "1001");
        var voided = TaAttendanceLog.CreateManual(an.Id, _le, new DateTime(2026, 12, 1, 8, 3, 0), _userId);
        voided.Void("Nhập nhầm", _userId);
        c.TaAttendanceLogs.Add(voided);
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(Row("1001", "01/12/2026 08:03")), _le);

        result.Success.Should().BeTrue(result.Message);
        (await c.TaAttendanceLogs.CountAsync(l => l.Status == "Active" && l.Source == "Import")).Should().Be(1);
    }

    [Fact]
    public async Task Commit_ManyRows_AreWrittenInChunks_AndTheBatchCountsMatchTheLogs()
    {
        await using var c = CreateContext();
        AddEmployee(c, _le, "NV001", "1001");
        await c.SaveChangesAsync();
        var start = new DateTime(2026, 11, 1, 0, 0, 0);
        var rows = Enumerable.Range(0, TaLogsImportService.LogsPerChunk * 2 + 7).Select(i => Row("1001", start.AddMinutes(i).ToString("dd/MM/yyyy HH:mm"))).ToArray();

        var result = await Import(c).CommitAsync(Xlsx(rows), _le);

        result.Success.Should().BeTrue(result.Message);
        var batch = await c.TaLogImportBatches.AsNoTracking().SingleAsync();
        (batch.TotalRows, batch.AcceptedRows, batch.RejectedRows).Should().Be((rows.Length, rows.Length, 0));
        batch.ErrorsJson.Should().BeNull();
        (await c.TaAttendanceLogs.CountAsync(l => l.ImportBatchId == batch.Id)).Should().Be(rows.Length);
        c.ChangeTracker.Entries<TaAttendanceLog>().Should().BeEmpty("mỗi lô được nhả khỏi change tracker sau khi lưu");
    }

    // ------------------------------------------------------------------ Khớp nhân viên theo mã chấm công trong pháp nhân đã chọn

    [Fact]
    public async Task Preview_MatchesTheMachineCodeOnlyWithinTheChosenLegalEntity()
    {
        await using var c = CreateContext();
        var mine = AddEmployee(c, _le, "NV001", "1001");
        AddEmployee(c, _otherLe, "NV900", "1001"); // cùng mã máy ở pháp nhân khác
        AddEmployee(c, _otherLe, "NV901", "2002");
        await c.SaveChangesAsync();

        var preview = (await Import(c).PreviewAsync(Xlsx(Row("1001", "01/12/2026 08:00"), Row("2002", "01/12/2026 08:00")), _le)).Data!;

        preview.Rows[0].EmployeeId.Should().Be(mine.Id);
        preview.Rows[1].Result.Should().Be(TaLogImportRowResults.UnknownCode, "mã 2002 chỉ có ở pháp nhân khác");
        preview.Rows[1].EmployeeId.Should().BeNull();
    }

    [Fact]
    public async Task Preview_EmployeeWhoMovedToAnotherLegalEntity_IsNotMatchedThroughTheStaleProfile()
    {
        await using var c = CreateContext();
        var moved = new Employee("NV001", Guid.NewGuid(), null, _otherLe, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(moved);
        c.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(moved.Id, _le, "1001", false, false, false, _userId)); // hồ sơ chưa lưu lại sau khi chuyển
        await c.SaveChangesAsync();

        var preview = (await Import(c).PreviewAsync(Xlsx(Row("1001", "01/12/2026 08:00")), _le)).Data!;

        preview.Rows[0].Result.Should().Be(TaLogImportRowResults.UnknownCode);
    }

    // ------------------------------------------------------------------ Quyền: ta.log.import độc lập, xét theo pháp nhân đã chọn

    [Fact]
    public async Task PreviewAndCommit_WithEveryOtherLogPermissionButNoImport_AreForbidden_AndWriteNothing()
    {
        _permissions.Reset();
        foreach (var other in new[] { "ta.log.view", "ta.log.create", "ta.log.delete", "ta.log.export" }) Grant(other, _le);
        await using var c = CreateContext();
        AddEmployee(c, _le, "NV001", "1001");
        await c.SaveChangesAsync();
        var file = Xlsx(Row("1001", "01/12/2026 08:00"));

        (await Import(c).PreviewAsync(file, _le)).ErrorCode.Should().Be("FORBIDDEN");
        (await Import(c).CommitAsync(file, _le)).ErrorCode.Should().Be("FORBIDDEN");
        (await Import(c).TemplateAsync()).ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
        (await c.TaLogImportBatches.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Commit_WithImportInAnotherLegalEntityOnly_IsForbiddenForTheChosenOne()
    {
        await using var c = CreateContext();
        AddEmployee(c, _otherLe, "NV900", "1001");
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(Row("1001", "01/12/2026 08:00")), _otherLe);

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Preview_WithoutALegalEntity_OrWithAnUnknownOne_IsRejected()
    {
        await using var c = CreateContext();
        var unknown = Guid.NewGuid();
        Grant(ImportPermission, unknown);

        (await Import(c).PreviewAsync(Xlsx(Row("1001", "01/12/2026 08:00")), Guid.Empty)).ErrorCode.Should().Be("LEGAL_ENTITY_REQUIRED");
        (await Import(c).PreviewAsync(Xlsx(Row("1001", "01/12/2026 08:00")), unknown)).ErrorCode.Should().Be("LEGAL_ENTITY_NOT_FOUND");
    }

    // ------------------------------------------------------------------ Giới hạn tệp — mã lỗi chuẩn của các màn nhập TA

    [Fact]
    public async Task Preview_FileOverFiveMegabytes_IsRejectedWithFileTooLarge()
    {
        await using var c = CreateContext();

        var result = await Import(c).PreviewAsync(new Upload("log.xlsx", new byte[] { 1 }, TaLogsImportService.MaxFileBytes + 1), _le);

        result.ErrorCode.Should().Be("FILE_TOO_LARGE");
    }

    [Fact]
    public async Task Preview_MoreRowsThanTheLimit_IsRejectedWithTooManyRows()
    {
        await using var c = CreateContext();
        var csv = new StringBuilder("Mã chấm công,Thời gian\n");
        for (var i = 0; i <= TaLogsImportService.MaxRows; i++) csv.Append("1001,01/12/2026 08:00\n");

        var result = await Import(c).PreviewAsync(new Upload("log.csv", Encoding.UTF8.GetBytes(csv.ToString())), _le);

        result.ErrorCode.Should().Be("TOO_MANY_ROWS");
    }

    [Fact]
    public async Task Preview_BadFiles_UseTheStandardErrorCodes()
    {
        await using var c = CreateContext();

        (await Import(c).PreviewAsync(new Upload("log.xlsx", Array.Empty<byte>()), _le)).ErrorCode.Should().Be("INVALID_FILE");
        (await Import(c).PreviewAsync(new Upload("log.pdf", new byte[] { 1, 2, 3 }), _le)).ErrorCode.Should().Be("INVALID_FILE");
        (await Import(c).PreviewAsync(XlsxWithHeaders(new[] { "Mã chấm công *", "Ghi chú" }, Row("1001", "x")), _le)).ErrorCode.Should().Be("TEMPLATE_MISMATCH");
        (await Import(c).PreviewAsync(Xlsx(), _le)).ErrorCode.Should().Be("EMPTY_FILE");
    }

    [Fact]
    public async Task Preview_ReadsACsvFileWithUnaccentedHeaders()
    {
        await using var c = CreateContext();
        var an = AddEmployee(c, _le, "NV001", "1001");
        await c.SaveChangesAsync();
        var csv = "Ma cham cong,Thoi gian\n1001,2026-12-01 08:03\n";

        var preview = (await Import(c).PreviewAsync(new Upload("log.csv", Encoding.UTF8.GetBytes(csv)), _le)).Data!;

        var row = preview.Rows.Should().ContainSingle().Subject;
        row.Result.Should().Be(TaLogImportRowResults.Accepted);
        row.EmployeeId.Should().Be(an.Id);
        row.LogTime.Should().Be(new DateTime(2026, 12, 1, 8, 3, 0));
    }

    [Fact]
    public async Task Template_HasTheTwoColumnsTheImportReads()
    {
        await using var c = CreateContext();

        var result = await Import(c).TemplateAsync();

        result.Success.Should().BeTrue(result.Message);
        result.Data!.FileName.Should().EndWith(".xlsx");
        var parsed = StudentExcelPackageHelper.ParseFile(result.Data.Content, result.Data.FileName);
        parsed.Headers.Should().Equal("Mã chấm công *", "Thời gian *");
    }

    // ------------------------------------------------------------------ Tranh chấp: nguồn khác ghi đúng phút đó giữa lúc xét và lúc lưu

    /// <summary>
    /// Giả lập index duy nhất UX_Ta_AttendanceLogs_ActiveEmployeeMinute (InMemory không có index): ở lần lưu đầu tiên có log,
    /// một nguồn khác ghi trước đúng phút đó rồi SQL Server báo trùng khóa.
    /// </summary>
    private sealed class CompetingWriter : SaveChangesInterceptor
    {
        private readonly Func<Task> _competingWrite;
        private bool _fired;
        public CompetingWriter(Func<Task> competingWrite) => _competingWrite = competingWrite;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
        {
            if (_fired || !eventData.Context!.ChangeTracker.Entries<TaAttendanceLog>().Any(e => e.State == EntityState.Added)) return result;
            _fired = true;
            await _competingWrite();
            throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(
                $"Cannot insert duplicate key row in object 'dbo.Ta_AttendanceLogs' with unique index '{TaAttendanceLog.ActiveMinuteIndexName}'."));
        }
    }

    [Fact]
    public async Task Commit_WhenAnotherSourceWritesTheSameMinuteFirst_SkipsThatRowAsDuplicate_AndSavesTheRest()
    {
        Guid anId;
        await using (var seed = CreateContext())
        {
            anId = AddEmployee(seed, _le, "NV001", "1001").Id;
            await seed.SaveChangesAsync();
        }
        await using var c = CreateContext(new CompetingWriter(async () =>
        {
            await using var other = CreateContext();
            other.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(anId, _le, new DateTime(2026, 12, 1, 8, 3, 0), Guid.NewGuid()));
            await other.SaveChangesAsync();
        }));

        var result = await Import(c).CommitAsync(Xlsx(Row("1001", "01/12/2026 08:03"), Row("1001", "01/12/2026 17:30")), _le);

        result.Success.Should().BeTrue(result.Message);
        (result.Data!.AcceptedRows, result.Data.DuplicateRows, result.Data.RejectedRows).Should().Be((1, 1, 1));
        var logs = await c.TaAttendanceLogs.AsNoTracking().OrderBy(l => l.LogTime).ToListAsync();
        logs.Select(l => (l.LogTime, l.Source)).Should().Equal(
            (new DateTime(2026, 12, 1, 8, 3, 0), "Manual"),
            (new DateTime(2026, 12, 1, 17, 30, 0), "Import"));
        var batch = await c.TaLogImportBatches.AsNoTracking().SingleAsync();
        (batch.TotalRows, batch.AcceptedRows, batch.RejectedRows).Should().Be((2, 1, 1));
        batch.ErrorsJson.Should().Contain("\"row\":2").And.Contain("Duplicate");
        (await LogChangedEventsAsync(c)).Count(e => e.LogTime == new DateTime(2026, 12, 1, 17, 30, 0)).Should().Be(1, "lô bị bỏ không để lại sự kiện thừa");
    }

    [Fact]
    public async Task Commit_WhenEveryAcceptedRowLosesTheRace_ReportsNothingToImport_AndCreatesNoBatch()
    {
        Guid anId;
        await using (var seed = CreateContext())
        {
            anId = AddEmployee(seed, _le, "NV001", "1001").Id;
            await seed.SaveChangesAsync();
        }
        await using var c = CreateContext(new CompetingWriter(async () =>
        {
            await using var other = CreateContext();
            other.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(anId, _le, new DateTime(2026, 12, 1, 8, 3, 0), Guid.NewGuid()));
            await other.SaveChangesAsync();
        }));

        var result = await Import(c).CommitAsync(Xlsx(Row("1001", "01/12/2026 08:03")), _le);

        result.ErrorCode.Should().Be("NOTHING_TO_IMPORT");
        (await c.TaLogImportBatches.AnyAsync()).Should().BeFalse();
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(1);
        c.ChangeTracker.HasChanges().Should().BeFalse();
    }
}
