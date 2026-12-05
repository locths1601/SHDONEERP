using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T04 — hồ sơ chấm công của nhân viên (mã trên máy chấm công, cho phép check-in web / mobile, miễn chấm công):
/// lưu lần đầu thì tạo hồ sơ, mã máy không trùng trong một pháp nhân, phiên bản cũ bị từ chối, quyền theo pháp nhân.
/// </summary>
public class TaLogsProfileWriteServiceTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public TaLogsProfileWriteServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        Grant("ta.log.create", _le, _otherLe);
    }

    /// <summary>Cấp một mã quyền tại các pháp nhân nêu tên; mọi câu hỏi quyền khác trả "không" (mặc định của Moq).</summary>
    private void Grant(string permissionCode, params Guid[] legalEntityIds)
    {
        foreach (var legalEntityId in legalEntityIds)
        {
            _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
        }
    }

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaLogsProfileWriteService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private static async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        await c.SaveChangesAsync();
        return e;
    }

    private static SaveTaEmployeeTimeProfileRequest Request(string? code = null, bool web = false, bool mobile = false, bool exempt = false, string? rowVersion = null)
        => new() { AttendanceCode = code, WebCheckInAllowed = web, MobileCheckInAllowed = mobile, IsAttendanceExempt = exempt, RowVersionBase64 = rowVersion };

    [Fact]
    public async Task Save_FirstEdit_CreatesTheProfile_InTheEmployeesLegalEntity()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "  1001 ", web: true));

        result.Success.Should().BeTrue(result.Message);
        var profile = await c.TaEmployeeTimeProfiles.SingleAsync();
        profile.EmployeeId.Should().Be(employee.Id);
        profile.LegalEntityId.Should().Be(_le);
        profile.AttendanceCode.Should().Be("1001");
        profile.WebCheckInAllowed.Should().BeTrue();
        profile.MobileCheckInAllowed.Should().BeFalse();
        profile.IsAttendanceExempt.Should().BeFalse();
        profile.CreatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task Save_WhenTheProfileExists_UpdatesThatProfile()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var existing = await AddProfileAsync(c, employee, "1001", web: true);

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "2002", mobile: true, exempt: true, rowVersion: Rv(existing)));

        result.Success.Should().BeTrue(result.Message);
        var profile = await c.TaEmployeeTimeProfiles.SingleAsync();
        profile.Id.Should().Be(existing.Id);
        profile.AttendanceCode.Should().Be("2002");
        profile.WebCheckInAllowed.Should().BeFalse();
        profile.MobileCheckInAllowed.Should().BeTrue();
        profile.IsAttendanceExempt.Should().BeTrue();
        profile.UpdatedByUserId.Should().Be(_userId);
        profile.UpdatedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task Save_AttendanceCodeOfAnotherEmployeeInTheSameLegalEntity_IsRejectedNamingTheHolder()
    {
        await using var c = CreateContext();
        var holder = await AddEmployeeAsync(c, _le, "NV001");
        await AddProfileAsync(c, holder, "1001");
        var other = await AddEmployeeAsync(c, _le, "NV002");

        var result = await Service(c).SaveAsync(other.Id, Request(code: " 1001 "));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_CODE");
        result.Message.Should().Contain("1001").And.Contain("NV001");
        (await c.TaEmployeeTimeProfiles.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Save_SameAttendanceCodeInAnotherLegalEntity_IsAllowed()
    {
        await using var c = CreateContext();
        var holder = await AddEmployeeAsync(c, _le, "NV001");
        await AddProfileAsync(c, holder, "1001");
        var elsewhere = await AddEmployeeAsync(c, _otherLe, "NV002");

        var result = await Service(c).SaveAsync(elsewhere.Id, Request(code: "1001"));

        result.Success.Should().BeTrue(result.Message);
        (await c.TaEmployeeTimeProfiles.CountAsync(p => p.AttendanceCode == "1001")).Should().Be(2);
    }

    [Fact]
    public async Task Save_KeepingTheEmployeesOwnAttendanceCode_IsNotADuplicate()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var existing = await AddProfileAsync(c, employee, "1001");

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "1001", web: true, rowVersion: Rv(existing)));

        result.Success.Should().BeTrue(result.Message);
        (await c.TaEmployeeTimeProfiles.SingleAsync()).WebCheckInAllowed.Should().BeTrue();
    }

    // Nhân viên đã chuyển pháp nhân sau khi hồ sơ được lập: phạm vi "không trùng mã" phải là pháp nhân hiện tại.
    [Fact]
    public async Task Save_ForAnEmployeeWhoMovedLegalEntity_MovesTheProfile_AndChecksTheCodeInTheNewLegalEntity()
    {
        await using var c = CreateContext();
        var moved = await AddEmployeeAsync(c, _otherLe, "NV001");
        var staleProfile = new TaEmployeeTimeProfile(moved.Id, _le, "1001", false, false, false, null) { RowVersion = Guid.NewGuid().ToByteArray()[..8] };
        c.TaEmployeeTimeProfiles.Add(staleProfile);
        await AddProfileAsync(c, await AddEmployeeAsync(c, _otherLe, "NV002"), "2002");

        var clash = await Service(c).SaveAsync(moved.Id, Request(code: "2002", rowVersion: Rv(staleProfile)));
        var saved = await Service(c).SaveAsync(moved.Id, Request(code: "1001", rowVersion: Rv(staleProfile)));

        clash.ErrorCode.Should().Be("DUPLICATE_CODE");
        clash.Message.Should().Contain("NV002");
        saved.Success.Should().BeTrue(saved.Message);
        (await c.TaEmployeeTimeProfiles.SingleAsync(p => p.EmployeeId == moved.Id)).LegalEntityId.Should().Be(_otherLe);
    }

    [Fact]
    public async Task Save_WithAStaleRowVersion_IsRejectedAskingToReload()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        await AddProfileAsync(c, employee, "1001");
        var stale = Convert.ToBase64String(new byte[] { 0, 0, 0, 0, 0, 0, 0, 1 });

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "2002", rowVersion: stale));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        result.Message.Should().Contain("tải lại");
        (await c.TaEmployeeTimeProfiles.SingleAsync()).AttendanceCode.Should().Be("1001");
    }

    [Fact]
    public async Task Save_AsAFirstEdit_WhenSomeoneElseAlreadyCreatedTheProfile_IsRejectedAskingToReload()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        await AddProfileAsync(c, employee, "1001");

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "2002", rowVersion: null));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        result.Message.Should().Contain("tải lại");
        (await c.TaEmployeeTimeProfiles.SingleAsync()).AttendanceCode.Should().Be("1001");
    }

    [Fact]
    public async Task Save_ForAnEmployeeOfALegalEntityWhereTheUserLacksLogCreate_IsForbidden_EvenWithLogView()
    {
        await using var c = CreateContext();
        var foreignLe = Guid.NewGuid();
        Grant("ta.log.view", foreignLe);
        var employee = await AddEmployeeAsync(c, foreignLe, "NV009");

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "9001", web: true));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaEmployeeTimeProfiles.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Save_WhenNobodyIsSignedIn_IsForbidden()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "1001"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaEmployeeTimeProfiles.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Save_ForAnUnknownOrDeletedEmployee_IsNotFound()
    {
        await using var c = CreateContext();
        var deleted = await AddEmployeeAsync(c, _le, "NV001");
        deleted.SoftDelete();
        await c.SaveChangesAsync();

        (await Service(c).SaveAsync(Guid.NewGuid(), Request(code: "1001"))).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).SaveAsync(deleted.Id, Request(code: "1001"))).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public void SaveRequest_WithAnAttendanceCodeLongerThanTheColumn_IsInvalidWithAReadableMessage()
    {
        var validator = new SaveTaEmployeeTimeProfileValidator();

        validator.Validate(Request(code: new string('9', 50))).IsValid.Should().BeTrue();
        validator.Validate(Request(code: null)).IsValid.Should().BeTrue();
        var tooLong = validator.Validate(Request(code: new string('9', 51)));

        tooLong.IsValid.Should().BeFalse();
        tooLong.Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be("Mã chấm công tối đa 50 ký tự.");
    }

    [Fact]
    public void ListQuery_WithASearchTermLongerThanTheProcedureAccepts_IsInvalid()
    {
        var validator = new TaEmployeeTimeProfileQueryValidator();

        validator.Validate(new TaEmployeeTimeProfileQuery { SearchTerm = new string('a', 100) }).IsValid.Should().BeTrue();
        validator.Validate(new TaEmployeeTimeProfileQuery { SearchTerm = new string('a', 101) }).IsValid.Should().BeFalse();
    }

    // Hai người lưu cùng lúc: bước kiểm tra trước khi ghi không thấy nhau, index duy nhất của SQL Server chặn người đến sau.
    [Theory]
    [InlineData("UX_Ta_EmployeeTimeProfiles_AttendanceCode", "DUPLICATE_CODE", "1001")]
    [InlineData("UQ_Ta_EmployeeTimeProfiles_Employee", "CONCURRENCY_CONFLICT", "tải lại")]
    public async Task Save_WhenAUniqueIndexRejectsTheWrite_ReportsAReadableConflict(string violatedIndex, string expectedCode, string expectedInMessage)
    {
        await using var c = new RejectingContext(
            $"Cannot insert duplicate key row in object 'dbo.Ta_EmployeeTimeProfiles' with unique index '{violatedIndex}'.");
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        c.RejectWrites = true;

        var result = await Service(c).SaveAsync(employee.Id, Request(code: "1001"));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be(expectedCode);
        result.Message.Should().Contain(expectedInMessage);
    }

    /// <summary>DbContext mà lần ghi bị SQL Server từ chối vì trùng khóa duy nhất (lỗi 2601).</summary>
    private sealed class RejectingContext : ShdOneErpDbContext
    {
        private readonly string _sqlServerMessage;
        public bool RejectWrites { get; set; }

        public RejectingContext(string sqlServerMessage)
            : base(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options)
            => _sqlServerMessage = sqlServerMessage;

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
            => RejectWrites
                ? throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(_sqlServerMessage))
                : base.SaveChangesAsync(cancellationToken);
    }

    /// <summary>Hồ sơ có sẵn với phiên bản khác rỗng (provider InMemory không tự sinh rowversion như SQL Server).</summary>
    private static async Task<TaEmployeeTimeProfile> AddProfileAsync(ShdOneErpDbContext c, Employee employee, string? code, bool web = false)
    {
        var profile = new TaEmployeeTimeProfile(employee.Id, employee.LegalEntityId, code, false, web, false, null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        c.TaEmployeeTimeProfiles.Add(profile);
        await c.SaveChangesAsync();
        return profile;
    }

    private static string Rv(TaEmployeeTimeProfile profile) => Convert.ToBase64String(profile.RowVersion);
}
