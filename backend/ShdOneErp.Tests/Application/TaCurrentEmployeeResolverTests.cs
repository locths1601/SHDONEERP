using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>TA dùng chung — "nhân viên của người đang đăng nhập" (self-service: chấm công web, đơn từ, xác nhận công).</summary>
public class TaCurrentEmployeeResolverTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();

    public TaCurrentEmployeeResolverTests() => _currentUser.Setup(u => u.UserId).Returns(_userId);

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaCurrentEmployeeResolver Resolver(ShdOneErpDbContext c) => new(c, _currentUser.Object);

    private static Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code, Guid? userId)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        c.SaveChanges();
        return e;
    }

    [Fact]
    public async Task Resolve_Fails_WithReadableError_WhenNoEmployeeIsLinkedToTheUser()
    {
        using var c = CreateContext();
        AddEmployee(c, _le, "NV001", userId: Guid.NewGuid());   // nhân viên của tài khoản khác
        AddEmployee(c, _le, "NV002", userId: null);             // nhân viên chưa có tài khoản

        var result = await Resolver(c).ResolveAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("NO_EMPLOYEE_PROFILE");
        result.Message.Should().Be("Tài khoản của bạn chưa được gắn với hồ sơ nhân sự. Hãy liên hệ Phòng Nhân sự.");
    }

    [Fact]
    public async Task Resolve_ReturnsTheEmployeeAndItsLegalEntity_ForTheSignedInUser()
    {
        using var c = CreateContext();
        AddEmployee(c, Guid.NewGuid(), "NV001", userId: Guid.NewGuid());
        var mine = AddEmployee(c, _le, "NV002", _userId);

        var result = await Resolver(c).ResolveAsync();

        result.Success.Should().BeTrue();
        result.Data.Should().Be(new TaCurrentEmployee(mine.Id, _le, _userId));
    }

    [Fact]
    public async Task Resolve_Fails_WhenTheLinkedEmployeeIsSoftDeleted()
    {
        using var c = CreateContext();
        var deleted = AddEmployee(c, _le, "NV001", _userId);
        deleted.SoftDelete();
        c.SaveChanges();

        var result = await Resolver(c).ResolveAsync();

        result.ErrorCode.Should().Be("NO_EMPLOYEE_PROFILE");
    }

    [Fact]
    public async Task Resolve_Fails_Unauthorized_WhenNobodyIsSignedIn_EvenIfUnlinkedEmployeesExist()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);
        using var c = CreateContext();
        AddEmployee(c, _le, "NV002", userId: null);

        var result = await Resolver(c).ResolveAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("UNAUTHORIZED");
    }
}
