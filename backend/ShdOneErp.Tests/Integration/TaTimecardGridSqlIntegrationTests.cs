using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration;

/// <summary>Fact chạy trên SQL Server thật có thủ tục lưới bảng công (migration 20261205_0121); không có thì SKIP, không PASS.</summary>
public sealed class TaTimecardGridFactAttribute : FactAttribute
{
    public TaTimecardGridFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Timecard_Grid_GetPaged') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0121 (sp_Ta_Timecard_Grid_GetPaged).");
    }
}

/// <summary>
/// T16 — thủ tục đọc của màn bảng công trên SQL Server thật: lưới nhân viên × ngày (phân trang, sắp xếp theo whitelist, phạm vi
/// pháp nhân, đơn vị gồm đơn vị con, giá trị hiệu lực, tổng) và chi tiết một ngày.
/// Dữ liệu nền (pháp nhân, người dùng, nhân viên) lấy từ <see cref="TaGoldenFixture"/>; các dòng ngày công được GHI THẲNG vào
/// bảng kết quả để các ca ở đây không phụ thuộc engine. Mọi thứ nằm trong transaction của fixture rồi rollback.
/// Mỗi lần đọc lưới đều lọc theo <see cref="TaGoldenFixture.Tag"/> (có trong mã nhân viên) nên không lẫn dữ liệu sẵn có của DB.
/// </summary>
[Collection("SqlServer")]
public class TaTimecardGridSqlIntegrationTests
{
    /// <summary><see cref="ISpExecutor"/> chạy trên kết nối + transaction của fixture (executor thật mở kết nối riêng — thử ở cuối file).</summary>
    private sealed class TransactionSpExecutor : ISpExecutor
    {
        private readonly SqlConnection _connection;
        private readonly SqlTransaction _transaction;

        public TransactionSpExecutor(TaGoldenFixture fixture)
        {
            _connection = fixture.Connection;
            _transaction = fixture.Transaction;
        }

        public async Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default)
        {
            var args = new DynamicParameters(parameters);
            args.Add(totalCountParamName, dbType: DbType.Int32, direction: ParameterDirection.Output);
            var items = (await _connection.QueryAsync<T>(procedureName, args, _transaction, commandType: CommandType.StoredProcedure)).ToList();
            int Number(string name) => (int)parameters!.GetType().GetProperty(name)!.GetValue(parameters)!;
            return new PagedResult<T>(items, Number("PageNumber"), Number("PageSize"), args.Get<int>(totalCountParamName));
        }

        public async Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
        {
            using var grid = await _connection.QueryMultipleAsync(procedureName, parameters, _transaction, commandType: CommandType.StoredProcedure);
            return await mapFunc(new Reader(grid));
        }

        public Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        private sealed class Reader : IMultipleResultReader
        {
            private readonly SqlMapper.GridReader _grid;
            public Reader(SqlMapper.GridReader grid) => _grid = grid;
            public async Task<T?> ReadFirstOrDefaultAsync<T>() => await _grid.ReadFirstOrDefaultAsync<T>();
            public async Task<IReadOnlyList<T>> ReadListAsync<T>() => (await _grid.ReadAsync<T>()).ToList();
        }
    }

    private static readonly DateTime Mar1 = new(2099, 3, 1);
    private static readonly DateTime Mar31 = new(2099, 3, 31);

    private static TaTimecardReadService ReadAs(TaGoldenFixture f, Guid? userId)
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(userId);
        return new TaTimecardReadService(new TransactionSpExecutor(f), currentUser.Object);
    }

    /// <summary>Lưới tháng 3/2099 của các nhân viên do fixture này tạo (lọc theo Tag), xem bằng <paramref name="userId"/>.</summary>
    private static Task<PagedResult<TaTimecardGridRowDto>> GridAsync(TaGoldenFixture f, Guid? userId, Action<TaTimecardGridQuery>? adjust = null)
    {
        var query = new TaTimecardGridQuery { SearchTerm = f.Tag, FromDate = Mar1, ToDate = Mar31, PageNumber = 1, PageSize = 25 };
        adjust?.Invoke(query);
        return ReadAs(f, userId).GetGridAsync(query);
    }

    /// <summary>Ghi thẳng một dòng ngày công (các cột không nêu = 0 / NULL theo mặc định của bảng); trả Id của dòng.</summary>
    private static async Task<Guid> DayAsync(TaGoldenFixture f, Guid employeeId, DateOnly date, string columns = "", string values = "",
        Guid? legalEntityId = null, bool deleted = false)
    {
        var id = Guid.NewGuid();
        await f.ExecAsync(
            $@"INSERT INTO [dbo].[Ta_TimecardDays] ([Id],[EmployeeId],[WorkDate],[LegalEntityId],[IsDeleted]{(columns.Length > 0 ? "," + columns : "")})
               VALUES (@Id, @Emp, @Date, @Le, @Deleted{(values.Length > 0 ? "," + values : "")});",
            new { Id = id, Emp = employeeId, Date = date.ToDateTime(TimeOnly.MinValue), Le = legalEntityId ?? f.LegalEntityId, Deleted = deleted });
        return id;
    }

    private static Task OverrideAsync(TaGoldenFixture f, Guid dayId, string field, decimal value, bool active = true)
        => f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
              VALUES (@Day, @Field, @Value, N'HR xác nhận', @Active, @User);",
            new { Day = dayId, Field = field, Value = value, Active = active, User = f.HrUserId });

    private static async Task<Guid> OrgUnitAsync(TaGoldenFixture f, string code, Guid? parentId = null)
    {
        var id = Guid.NewGuid();
        await f.ExecAsync(
            "INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES (@Id, @Le, @Parent, @Code, N'ĐV ' + @Code);",
            new { Id = id, Le = f.LegalEntityId, Parent = parentId, Code = $"{f.Tag}{code}" });
        return id;
    }

    private static Task AssignOrgUnitAsync(TaGoldenFixture f, Guid employeeId, Guid orgUnitId)
        => f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp;", new { Unit = orgUnitId, Emp = employeeId });

    // ------------------------------------------------------------------ Phân trang & sắp xếp

    [TaTimecardGridFact]
    public async Task Grid_PagesByEmployee_AndListsEmployeesThatHaveNoCalculatedDayYet()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var e1 = await f.NewEmployeeAsync();
        var e2 = await f.NewEmployeeAsync();
        var e3 = await f.NewEmployeeAsync();
        await DayAsync(f, e1, D0);
        await DayAsync(f, e1, D0.AddDays(1));

        var page1 = await GridAsync(f, f.HrUserId, q => q.PageSize = 2);
        var page2 = await GridAsync(f, f.HrUserId, q => { q.PageSize = 2; q.PageNumber = 2; });

        page1.TotalItems.Should().Be(3);
        page1.Items.Select(r => r.EmployeeId).Should().Equal(e1, e2);   // mặc định: đơn vị rồi mã nhân viên (…E1, …E2, …E3)
        page2.TotalItems.Should().Be(3);
        page2.Items.Select(r => r.EmployeeId).Should().Equal(e3);

        var first = page1.Items[0];
        first.EmployeeCode.Should().Be($"{f.Tag}E1");
        first.EmployeeName.Should().Be($"NV {f.Tag}E1 Golden");
        first.LegalEntityId.Should().Be(f.LegalEntityId);
        first.OrgUnitName.Should().Be("Phòng thử");
        first.DayCount.Should().Be(2);
        first.Days.Select(d => d.WorkDate).Should().Equal(new DateTime(2099, 3, 2), new DateTime(2099, 3, 3));
        page1.Items[1].DayCount.Should().Be(0);
        page1.Items[1].Days.Should().BeEmpty("nhân viên chưa được tính công vẫn có dòng, không có ngày nào");
    }

    [TaTimecardGridFact]
    public async Task Grid_SortsOnlyByWhitelistedColumns()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var e1 = await f.NewEmployeeAsync();
        var e2 = await f.NewEmployeeAsync();
        var e3 = await f.NewEmployeeAsync();

        async Task<IEnumerable<Guid>> Order(string? sortBy, string? sortOrder)
            => (await GridAsync(f, f.HrUserId, q => { q.SortBy = sortBy; q.SortOrder = sortOrder; })).Items.Select(r => r.EmployeeId);

        (await Order("EmployeeCode", "DESC")).Should().Equal(e3, e2, e1);
        (await Order("EmployeeCode", "asc")).Should().Equal(e1, e2, e3);
        (await Order("EmployeeName", "DESC")).Should().Equal(e3, e2, e1);
        // Cột ngoài whitelist / chuỗi lạ → thứ tự mặc định, không lỗi.
        (await Order("TotalRecognizedCardCount", "DESC")).Should().Equal(e1, e2, e3);
        (await Order("EmployeeCode; DROP TABLE x", "DESC")).Should().Equal(e1, e2, e3);
    }

    [TaTimecardGridFact]
    public async Task Grid_SearchesByCodeOrName_AndFiltersByLegalEntity()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var e1 = await f.NewEmployeeAsync();
        var e2 = await f.NewEmployeeAsync();
        var other = await f.NewEmployeeAsync(legalEntityId: f.OtherLegalEntityId);

        (await GridAsync(f, f.HrUserId, q => q.SearchTerm = $"{f.Tag}E2")).Items.Select(r => r.EmployeeId).Should().Equal(e2);
        (await GridAsync(f, f.HrUserId, q => q.SearchTerm = $"NV {f.Tag}E1 Gold")).Items.Select(r => r.EmployeeId).Should().Equal(e1);
        (await GridAsync(f, f.HrUserId)).Items.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { e1, e2, other });
        (await GridAsync(f, f.HrUserId, q => q.LegalEntityId = f.OtherLegalEntityId)).Items.Select(r => r.EmployeeId).Should().Equal(other);
    }

    [TaTimecardGridFact]
    public async Task Grid_FilteredByOrgUnit_IncludesChildUnits()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var parent = await OrgUnitAsync(f, "P");
        var child = await OrgUnitAsync(f, "C", parent);
        var grandChild = await OrgUnitAsync(f, "G", child);
        var sibling = await OrgUnitAsync(f, "S");
        var inParent = await f.NewEmployeeAsync();
        var inGrandChild = await f.NewEmployeeAsync();
        var inSibling = await f.NewEmployeeAsync();
        await f.NewEmployeeAsync();   // không thuộc đơn vị nào
        await AssignOrgUnitAsync(f, inParent, parent);
        await AssignOrgUnitAsync(f, inGrandChild, grandChild);
        await AssignOrgUnitAsync(f, inSibling, sibling);

        (await GridAsync(f, f.HrUserId, q => q.OrgUnitId = parent)).Items.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { inParent, inGrandChild });
        (await GridAsync(f, f.HrUserId, q => q.OrgUnitId = child)).Items.Select(r => r.EmployeeId).Should().Equal(inGrandChild);
        var siblingRow = (await GridAsync(f, f.HrUserId, q => q.OrgUnitId = sibling)).Items.Should().ContainSingle().Subject;
        siblingRow.EmployeeId.Should().Be(inSibling);
        siblingRow.OrgUnitName.Should().Be($"ĐV {f.Tag}S");
        (await GridAsync(f, f.HrUserId, q => q.OrgUnitId = Guid.NewGuid())).TotalItems.Should().Be(0);
    }

    // ------------------------------------------------------------------ Phạm vi (fail-closed theo pháp nhân)

    [TaTimecardGridFact]
    public async Task Grid_ShowsOnlyEmployeesOfLegalEntitiesTheUserCanView()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await DayAsync(f, employee, D0);

        (await GridAsync(f, f.HrUserId)).TotalItems.Should().Be(1);

        // Có quyền xem nhưng ở pháp nhân khác; người dùng không tồn tại; không có người dùng.
        foreach (var userId in new Guid?[] { f.OtherEntityHrUserId, Guid.NewGuid(), null })
        {
            var page = await GridAsync(f, userId);
            page.TotalItems.Should().Be(0, "tổng số dòng cũng không được lộ ra ngoài phạm vi");
            page.Items.Should().BeEmpty();
        }

        // Người dùng bị khoá.
        await f.ExecAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = f.HrUserId });
        (await GridAsync(f, f.HrUserId)).TotalItems.Should().Be(0);
    }

    [TaTimecardGridFact]
    public async Task Grid_HidesDaysThatBelongToALegalEntityTheUserCannotView()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        // Nhân viên hiện thuộc pháp nhân 2 (người dùng "khác" xem được) nhưng ngày 02/03 được tính khi còn ở pháp nhân 1.
        var moved = await f.NewEmployeeAsync(legalEntityId: f.OtherLegalEntityId);
        await DayAsync(f, moved, D0, "[WorkingCardCount],[RecognizedCardCount]", "1, 1", legalEntityId: f.LegalEntityId);
        await DayAsync(f, moved, D0.AddDays(1), "[WorkingCardCount],[RecognizedCardCount]", "0.5, 0.5", legalEntityId: f.OtherLegalEntityId);

        var limited = (await GridAsync(f, f.OtherEntityHrUserId)).Items.Should().ContainSingle().Subject;
        limited.Days.Select(d => d.WorkDate).Should().Equal(new DateTime(2099, 3, 3));
        limited.TotalRecognizedCardCount.Should().Be(0.5m, "tổng chỉ gồm các ngày được xem");

        var full = (await GridAsync(f, f.HrUserId)).Items.Should().ContainSingle().Subject;   // có quyền ở cả hai pháp nhân
        full.Days.Should().HaveCount(2);
        full.TotalRecognizedCardCount.Should().Be(1.5m);
    }

    // ------------------------------------------------------------------ Giá trị hiệu lực & tổng

    [TaTimecardGridFact]
    public async Task EffectiveValue_IsTheActiveOverride_OtherwiseTheEngineValue()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var dayId = await DayAsync(f, employee, D0,
            "[WorkingCardCount],[RecognizedCardCount],[AbsentCardCount],[CalculatedLateMinutes],[WorkingMinutes]", "0.5, 0.5, 0.5, 20, 240");

        // Chưa có sửa tay nào: giá trị engine.
        var before = (await GridAsync(f, f.HrUserId)).Items.Single().Days.Single();
        before.HasOverride.Should().BeFalse();
        (before.WorkingCardCount, before.AbsentCardCount, before.LateMinutes, before.WorkingMinutes).Should().Be((0.5m, 0.5m, 20, 240));

        await OverrideAsync(f, dayId, "WorkingCardCount", 1m);
        await OverrideAsync(f, dayId, "CalculatedLateMinutes", 0m);
        await OverrideAsync(f, dayId, "AbsentCardCount", 9m, active: false);      // đã gỡ → không còn hiệu lực
        await OverrideAsync(f, dayId, "KhongPhaiCot", 7m);                         // tên trường lạ → bỏ qua

        var row = (await GridAsync(f, f.HrUserId)).Items.Single();
        var day = row.Days.Single();
        day.Id.Should().Be(dayId);
        day.HasOverride.Should().BeTrue();
        day.WorkingCardCount.Should().Be(1m, "sửa tay đang hiệu lực thắng giá trị engine");
        day.LateMinutes.Should().Be(0, "sửa về 0 vẫn là một giá trị sửa tay");
        day.AbsentCardCount.Should().Be(0.5m, "sửa tay đã gỡ không còn hiệu lực");
        day.RecognizedCardCount.Should().Be(1m, "công hưởng = engine 0,5 + phần sửa tay của công làm việc +0,5 (migration 0151)");
        day.WorkingMinutes.Should().Be(240);
        row.TotalWorkingCardCount.Should().Be(1m);
        row.TotalLateMinutes.Should().Be(0);

        // Cột engine trong bảng không đổi.
        (await f.Connection.ExecuteScalarAsync<decimal>("SELECT [WorkingCardCount] FROM [dbo].[Ta_TimecardDays] WHERE [Id] = @Id", new { Id = dayId }, f.Transaction))
            .Should().Be(0.5m);
    }

    [TaTimecardGridFact]
    public async Task Totals_SumEffectiveValues_AndTotalOtIsTheSumOfTheTenLevels()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        const string columns =
            "[Ot1Minutes],[Ot2Minutes],[Ot3Minutes],[Ot4Minutes],[Ot5Minutes],[Ot6Minutes],[Ot7Minutes],[Ot8Minutes],[Ot9Minutes],[Ot10Minutes]," +
            "[OtCompOffMinutes],[OtApprovedMinutes],[WorkingCardCount],[LeavePaidCardCount],[LeaveUnpaidCardCount],[LeaveSocialInsuranceCardCount]," +
            "[MissionCardCount],[AbsentCardCount],[RecognizedCardCount],[CalculatedLateMinutes],[CalculatedEarlyMinutes],[NightMinutes],[CalculationStatus]";
        var day1 = await DayAsync(f, employee, D0, columns, "1,2,3,4,5,6,7,8,9,10, 90, 145, 0.5, 0.25, 0, 0, 0.125, 0.125, 0.875, 12, 0, 30, N'MissingOut'");
        await DayAsync(f, employee, D0.AddDays(1), columns, "60,0,0,0,0,0,0,0,0,0, 0, 60, 1, 0, 0.5, 0.25, 0, 0, 1, 3, 7, 0, N'Exempt'");
        await DayAsync(f, employee, D0.AddDays(2), columns, "999,0,0,0,0,0,0,0,0,0, 0, 999, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, NULL", deleted: true);   // xoá mềm → không tính
        await OverrideAsync(f, day1, "Ot10Minutes", 20m);   // 10 → 20

        var row = (await GridAsync(f, f.HrUserId)).Items.Single();

        row.DayCount.Should().Be(2);
        row.Days.Select(d => d.OtMinutes).Should().Equal(65, 60);   // (1+…+9) + 20 = 65: tổng 10 mức, không gồm OT nghỉ bù
        row.TotalOtMinutes.Should().Be(125);
        row.TotalOtCompOffMinutes.Should().Be(90);
        row.TotalWorkingCardCount.Should().Be(1.5m);
        row.TotalLeavePaidCardCount.Should().Be(0.25m);
        row.TotalLeaveUnpaidCardCount.Should().Be(0.5m);
        row.TotalLeaveSocialInsuranceCardCount.Should().Be(0.25m);
        row.TotalMissionCardCount.Should().Be(0.125m);
        row.TotalAbsentCardCount.Should().Be(0.125m);
        row.TotalRecognizedCardCount.Should().Be(1.875m);
        row.TotalHolidayCardCount.Should().Be(0m, "không ngày nào có công lễ");
        row.TotalLateMinutes.Should().Be(15);
        row.TotalEarlyMinutes.Should().Be(7);
        row.TotalNightMinutes.Should().Be(30);
        row.IssueDayCount.Should().Be(1, "miễn chấm công không phải ngày cần xem lại");
        row.Days.Select(d => d.CalculationStatus).Should().Equal("MissingOut", "Exempt");
    }

    [TaTimecardGridFact]
    public async Task HolidayCard_HasItsOwnValue_WhenOverridden()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        // Bộ tính công không cho công lễ (0, công hưởng 0); HR sửa tay công lễ = 1 → công hưởng hiệu lực theo đó = 1 (migration 0151).
        var dayId = await DayAsync(f, employee, Holiday, "[DayType],[HolidayName],[RecognizedCardCount]", "N'Holiday', N'Lễ thử', 0");
        await OverrideAsync(f, dayId, "HolidayCardCount", 1m);

        var row = (await GridAsync(f, f.HrUserId)).Items.Single();

        var day = row.Days.Single();
        (day.DayType, day.HolidayName, day.HolidayCardCount, day.RecognizedCardCount).Should().Be(("Holiday", "Lễ thử", 1m, 1m));
        row.TotalHolidayCardCount.Should().Be(1m);
        row.TotalRecognizedCardCount.Should().Be(1m, "công lễ nằm TRONG công được hưởng, không cộng thêm lần nữa");
    }

    [TaTimecardGridFact]
    public async Task HolidayCard_FromTheEngineColumn_ShowsInTheGrid_AndInBothColumnsOfTheDayDetail()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await DayAsync(f, employee, Holiday, "[DayType],[HolidayName],[HolidayCardCount],[RecognizedCardCount]", "N'Holiday', N'Lễ thử', 1, 1");

        var row = (await GridAsync(f, f.HrUserId)).Items.Single();
        var detail = (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, Holiday))!;

        (row.Days.Single().HolidayCardCount, row.TotalHolidayCardCount, row.TotalRecognizedCardCount).Should().Be((1m, 1m, 1m));
        detail.Day.HolidayCardCount.Should().Be(1m, "giá trị bộ tính công");
        detail.Effective.HolidayCardCount.Should().Be(1m, "không sửa tay thì giá trị hiệu lực = giá trị bộ tính công");
    }

    [TaTimecardGridFact]
    public async Task Grid_RejectsRangesLongerThan62Days_ByReturningNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.NewEmployeeAsync();

        (await GridAsync(f, f.HrUserId, q => q.ToDate = Mar1.AddDays(61))).TotalItems.Should().Be(1);
        (await GridAsync(f, f.HrUserId, q => q.ToDate = Mar1.AddDays(62))).TotalItems.Should().Be(0);
        (await GridAsync(f, f.HrUserId, q => q.ToDate = Mar1.AddDays(-1))).TotalItems.Should().Be(0);
    }

    // ------------------------------------------------------------------ Chi tiết một ngày

    [TaTimecardGridFact]
    public async Task DayDetail_ReturnsEngineValues_EffectiveValues_ActiveOverrides_AndTheRun()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var runId = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_CalcRuns] ([Id],[Trigger],[LegalEntityId],[FromDate],[ToDate],[EmployeeCount],[DayRowCount],[Status],[DurationMs],[RequestedByUserId])
              VALUES (@Id, N'Manual', @Le, '2099-03-02', '2099-03-02', 1, 1, N'Succeeded', 42, @User);",
            new { Id = runId, Le = f.LegalEntityId, User = f.HrUserId });
        var dayId = await DayAsync(f, employee, D0,
            "[ShiftName],[FirstIn],[LastOut],[LogPairsJson],[WorkingMinutes],[WorkingCardCount],[RecognizedCardCount],[Ot1Minutes],[Ot3Minutes],[DebugNote],[CalcRunId]",
            "N'HC', '2099-03-02T08:00:00', '2099-03-02T12:00:00', N'[{\"in\":\"2099-03-02T08:00:00\",\"out\":\"2099-03-02T12:00:00\"}]', 240, 0.5, 0.5, 30, 15, N'DefaultLogRule', '" + runId + "'");
        await OverrideAsync(f, dayId, "WorkingCardCount", 1m);
        await OverrideAsync(f, dayId, "RecognizedCardCount", 9m, active: false);

        var detail = (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, D0))!;

        detail.Should().NotBeNull();
        detail.Day.Id.Should().Be(dayId);
        detail.Day.EmployeeCode.Should().Be($"{f.Tag}E1");
        detail.Day.EmployeeName.Should().Be($"NV {f.Tag}E1 Golden");
        detail.Day.LegalEntityId.Should().Be(f.LegalEntityId);
        detail.Day.ShiftName.Should().Be("HC");
        detail.Day.FirstIn.Should().Be(At(D0, "08:00"));
        detail.Day.WorkingCardCount.Should().Be(0.5m, "phần Day là giá trị engine");
        detail.Day.DebugNote.Should().Be("DefaultLogRule");
        detail.Day.RowVersionBase64.Should().NotBeNullOrEmpty();
        detail.Effective.WorkingCardCount.Should().Be(1m);
        detail.Effective.RecognizedCardCount.Should().Be(1m, "công hưởng theo công làm việc đã sửa tay; sửa tay công hưởng đã gỡ thì không còn hiệu lực");
        detail.Effective.WorkingMinutes.Should().Be(240);
        detail.Effective.TotalOtMinutes.Should().Be(45);
        var active = detail.Overrides.Should().ContainSingle("chỉ gồm sửa tay đang hiệu lực").Subject;
        (active.FieldName, active.OverrideValue, active.Reason, active.CreatedByUserId, active.CreatedByName)
            .Should().Be(("WorkingCardCount", 1m, "HR xác nhận", f.HrUserId, "HR golden"));
        detail.Run.Should().NotBeNull();
        (detail.Run!.Id, detail.Run.Trigger, detail.Run.Status, detail.Run.DurationMs, detail.Run.RequestedByName)
            .Should().Be((runId, "Manual", "Succeeded", 42, "HR golden"));
    }

    [TaTimecardGridFact]
    public async Task DayDetail_IsNull_OutsideTheUsersScope_ForMissingOrSoftDeletedDays()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await DayAsync(f, employee, D0);
        await DayAsync(f, employee, D0.AddDays(1), deleted: true);

        (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, D0)).Should().NotBeNull();
        (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, D0))!.Run.Should().BeNull("dòng không gắn lần tính nào");
        (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, D0.AddDays(1))).Should().BeNull("dòng đã xoá mềm");
        (await ReadAs(f, f.HrUserId).GetDayDetailAsync(employee, D0.AddDays(2))).Should().BeNull("chưa tính");
        foreach (var userId in new Guid?[] { f.OtherEntityHrUserId, Guid.NewGuid(), null })
            (await ReadAs(f, userId).GetDayDetailAsync(employee, D0)).Should().BeNull();
    }

    // ------------------------------------------------------------------ Executor thật (kết nối riêng)

    [TaTimecardGridFact]
    public async Task RealSpExecutor_CallsBothProcedures_WithTheirRealParameters()
    {
        var sp = new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
        }).Build(), NullLogger<SpExecutor>.Instance);
        var nobody = new Mock<ICurrentUser>();
        nobody.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var read = new TaTimecardReadService(sp, nobody.Object);

        // Người dùng không tồn tại → rỗng; điều cần chứng minh là lời gọi thật (tên tham số, OUTPUT TotalCount, 4 result set) chạy được.
        var page = await read.GetGridAsync(new TaTimecardGridQuery
        {
            LegalEntityId = Guid.NewGuid(), OrgUnitId = Guid.NewGuid(), SearchTerm = " x ", FromDate = Mar1, ToDate = Mar31,
            SortBy = "EmployeeName", SortOrder = "DESC", PageNumber = 2, PageSize = 50
        });
        var detail = await read.GetDayDetailAsync(Guid.NewGuid(), D0);

        page.Items.Should().BeEmpty();
        page.TotalItems.Should().Be(0);
        (page.Page, page.PageSize).Should().Be((2, 50));
        detail.Should().BeNull();
    }
}
