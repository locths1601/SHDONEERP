using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.DTOs;
using ShdOneErp.Application.Modules.EOffice.Services;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.EOffice.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>EO-01 — cài đặt chung Văn phòng số theo pháp nhân: quy tắc domain, quyền theo pháp nhân, rowversion.</summary>
public class EOfficeSettingWriteServiceTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public EOfficeSettingWriteServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        // Người dùng chỉ có quyền thiết lập tại _le, không có tại _otherLe.
        _permissions.Setup(p => p.HasPermissionAsync(_userId, EOfficePermissions.SettingManage, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        var context = new ShdOneErpDbContext(options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private EOfficeSettingWriteService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private static string Rv(byte[] rowVersion) => Convert.ToBase64String(rowVersion);

    [Fact]
    public async Task Save_CreatesThenUpdates_AndNormalizesAbbreviation()
    {
        await using var c = CreateContext();
        var svc = Service(c);

        var created = await svc.SaveLegalEntitySettingAsync(_le, new SaveEOfficeLegalEntitySettingRequest
        {
            UnitAbbreviation = "  shd ", RoomBookingStartMinutes = 480, RoomBookingEndMinutes = 1080
        });
        created.Success.Should().BeTrue();
        var row = await c.EOfficeLegalEntitySettings.SingleAsync();
        row.Should().BeEquivalentTo(new { LegalEntityId = _le, UnitAbbreviation = "SHD", RoomBookingStartMinutes = 480, RoomBookingEndMinutes = 1080, CreatedByUserId = _userId });

        var updated = await svc.SaveLegalEntitySettingAsync(_le, new SaveEOfficeLegalEntitySettingRequest
        {
            UnitAbbreviation = "", RoomBookingStartMinutes = 420, RoomBookingEndMinutes = 1200, RowVersionBase64 = Rv(row.RowVersion)
        });
        updated.Success.Should().BeTrue();
        row = await c.EOfficeLegalEntitySettings.SingleAsync();
        row.UnitAbbreviation.Should().BeNull();
        row.RoomBookingEndMinutes.Should().Be(1200);
        row.UpdatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task Save_WithoutPermissionAtThatLegalEntity_IsForbidden_AndWritesNothing()
    {
        await using var c = CreateContext();

        var result = await Service(c).SaveLegalEntitySettingAsync(_otherLe, new SaveEOfficeLegalEntitySettingRequest());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.EOfficeLegalEntitySettings.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Save_WhenNotSignedIn_IsForbidden()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);
        await using var c = CreateContext();

        (await Service(c).SaveLegalEntitySettingAsync(_le, new SaveEOfficeLegalEntitySettingRequest())).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Save_UnknownLegalEntity_IsRejected()
    {
        var unknown = Guid.NewGuid();
        _permissions.Setup(p => p.HasPermissionAsync(_userId, EOfficePermissions.SettingManage, unknown, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        await using var c = CreateContext();

        (await Service(c).SaveLegalEntitySettingAsync(unknown, new SaveEOfficeLegalEntitySettingRequest())).ErrorCode.Should().Be("LEGAL_ENTITY_NOT_FOUND");
    }

    [Fact]
    public async Task Save_WithStaleRowVersion_IsAConflict_AndKeepsStoredValues()
    {
        await using var c = CreateContext();
        var svc = Service(c);
        await svc.SaveLegalEntitySettingAsync(_le, new SaveEOfficeLegalEntitySettingRequest { UnitAbbreviation = "SHD" });

        var result = await svc.SaveLegalEntitySettingAsync(_le, new SaveEOfficeLegalEntitySettingRequest
        {
            UnitAbbreviation = "KHAC", RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 })
        });

        result.ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);
        (await c.EOfficeLegalEntitySettings.SingleAsync()).UnitAbbreviation.Should().Be("SHD");
    }

    [Theory]
    [InlineData("SHD")]
    [InlineData("SHD-HN")]
    [InlineData("SHD_01")]
    [InlineData(null)]
    public void Entity_AcceptsValidAbbreviations(string? abbreviation)
    {
        var act = () => new EOfficeLegalEntitySetting(Guid.NewGuid(), new EOfficeLegalEntitySettingValues(abbreviation, 420, 1200), null);

        act.Should().NotThrow();
    }

    [Theory]
    [InlineData("SHD/HN")]       // "/" ngăn số với ký hiệu
    [InlineData("SHĐ")]          // có dấu
    [InlineData("SHD HN")]       // khoảng trắng giữa
    [InlineData("-SHD")]         // bắt đầu bằng gạch
    [InlineData("ABCDEFGHIJKLMNOPQRSTU")] // 21 ký tự
    public void Entity_RejectsInvalidAbbreviations(string abbreviation)
    {
        var act = () => new EOfficeLegalEntitySetting(Guid.NewGuid(), new EOfficeLegalEntitySettingValues(abbreviation, 420, 1200), null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("EOFFICE_INVALID_UNIT_ABBREVIATION");
    }

    [Theory]
    [InlineData(600, 600)]   // kết thúc trùng bắt đầu
    [InlineData(1200, 420)]  // kết thúc trước bắt đầu (không cho qua đêm)
    [InlineData(-1, 600)]
    [InlineData(420, 1441)]
    public void Entity_RejectsInvalidBookingWindow(int start, int end)
    {
        var act = () => new EOfficeLegalEntitySetting(Guid.NewGuid(), new EOfficeLegalEntitySettingValues(null, start, end), null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("EOFFICE_INVALID_BOOKING_WINDOW");
    }

    [Fact]
    public void Entity_AllowsBookingUntilMidnight()
    {
        var act = () => new EOfficeLegalEntitySetting(Guid.NewGuid(), new EOfficeLegalEntitySettingValues(null, 0, 1440), null);

        act.Should().NotThrow();
    }

    [Fact]
    public void Validator_RejectsOutOfRangeValues()
    {
        var v = new SaveEOfficeLegalEntitySettingValidator();

        v.Validate(new SaveEOfficeLegalEntitySettingRequest()).IsValid.Should().BeTrue();
        v.Validate(new SaveEOfficeLegalEntitySettingRequest { RoomBookingStartMinutes = 1200, RoomBookingEndMinutes = 420 }).IsValid.Should().BeFalse();
        v.Validate(new SaveEOfficeLegalEntitySettingRequest { RoomBookingEndMinutes = 1441 }).IsValid.Should().BeFalse();
        v.Validate(new SaveEOfficeLegalEntitySettingRequest { UnitAbbreviation = new string('A', 21) }).IsValid.Should().BeFalse();
    }
}
