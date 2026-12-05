using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T08 — HR khai báo máy chấm công và cấp khóa API: khóa chỉ hiện một lần lúc tạo / tạo lại, chỉ hash được lưu, tạo lại khóa
/// làm khóa cũ hết hiệu lực; quyền <c>ta.log.create</c> (Q-PERM-1, TBD – default applied) xét tại pháp nhân của thiết bị.
/// </summary>
public class TaLogsDeviceServiceTests
{
    private const string ManagePermission = "ta.log.create";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly string _databaseName = Guid.NewGuid().ToString();

    public TaLogsDeviceServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _currentUser.Setup(u => u.Username).Returns("hr.thu");
        Grant(ManagePermission, _le);
    }

    private void Grant(string permissionCode, params Guid[] legalEntityIds)
    {
        foreach (var legalEntityId in legalEntityIds)
            _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(_databaseName)
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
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

    private TaLogsDeviceService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private CreateTaDeviceRequest NewDevice(string serial = "ZK-001", string name = "Máy cổng chính", Guid? legalEntityId = null)
        => new() { LegalEntityId = legalEntityId ?? _le, Serial = serial, Name = name };

    // ------------------------------------------------------------------ Tạo thiết bị: khóa hiện một lần, chỉ lưu hash

    [Fact]
    public async Task Create_ReturnsTheKeyOnce_AndStoresOnlyItsHash()
    {
        await using var c = CreateContext();

        var result = await Service(c).CreateAsync(NewDevice());

        result.Success.Should().BeTrue(result.Message);
        var issued = result.Data!;
        issued.ApiKey.Should().StartWith(TaDeviceApiKey.Prefix);
        issued.HeaderName.Should().Be("X-Device-Key");
        var device = await c.TaDevices.SingleAsync();
        issued.DeviceId.Should().Be(device.Id);
        device.Serial.Should().Be("ZK-001");
        device.Name.Should().Be("Máy cổng chính");
        device.LegalEntityId.Should().Be(_le);
        device.IsActive.Should().BeTrue();
        device.TokenHash.Should().Be(TaDeviceApiKey.Hash(issued.ApiKey));
        device.CreatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task Create_NeverPutsTheKeyOrItsHashInTheAuditTrail()
    {
        await using var c = CreateContext();

        var issued = (await Service(c).CreateAsync(NewDevice())).Data!;

        var audits = await c.Set<AuditLog>().Where(a => a.EntityName == "TaDevice").ToListAsync();
        audits.Should().ContainSingle();
        var device = await c.TaDevices.SingleAsync();
        audits[0].NewValues.Should().NotContain(issued.ApiKey[TaDeviceApiKey.Prefix.Length..]).And.NotContain(device.TokenHash!);
    }

    [Fact]
    public async Task Create_WithoutLogCreateInTheDevicesLegalEntity_IsForbidden_AndWritesNothing()
    {
        await using var c = CreateContext();

        var result = await Service(c).CreateAsync(NewDevice(legalEntityId: _otherLe));

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDevices.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Create_WithASerialAlreadyUsedInTheSameLegalEntity_IsADuplicate_ButAnotherLegalEntityMayReuseIt()
    {
        Grant(ManagePermission, _otherLe);
        await using var c = CreateContext();
        (await Service(c).CreateAsync(NewDevice("ZK-001"))).Success.Should().BeTrue();

        var duplicate = await Service(c).CreateAsync(NewDevice(" zk-001 ", "Máy khác"));
        var elsewhere = await Service(c).CreateAsync(NewDevice("ZK-001", legalEntityId: _otherLe));

        duplicate.ErrorCode.Should().Be("DUPLICATE_CODE");
        elsewhere.Success.Should().BeTrue(elsewhere.Message);
        (await c.TaDevices.CountAsync()).Should().Be(2);
    }

    [Theory]
    [InlineData("", "Máy A", "SERIAL_REQUIRED")]
    [InlineData("ZK-1", " ", "NAME_REQUIRED")]
    public async Task Create_WithoutSerialOrName_IsRefused(string serial, string name, string code)
    {
        await using var c = CreateContext();

        (await Service(c).CreateAsync(NewDevice(serial, name))).ErrorCode.Should().Be(code);
    }

    [Fact]
    public async Task Create_WithABranchOfAnotherLegalEntity_IsRefused()
    {
        await using var c = CreateContext();
        var branch = new Branch(_otherLe, "CN2", "Chi nhánh khác");
        c.Branches.Add(branch);
        await c.SaveChangesAsync();
        var request = NewDevice();
        request.BranchId = branch.Id;

        (await Service(c).CreateAsync(request)).ErrorCode.Should().Be("BRANCH_NOT_FOUND");
    }

    // ------------------------------------------------------------------ Tạo lại khóa: khóa cũ hết hiệu lực

    [Fact]
    public async Task RegenerateKey_ReturnsANewKeyOnce_AndTheOldHashIsGone()
    {
        await using var c = CreateContext();
        var first = (await Service(c).CreateAsync(NewDevice())).Data!;

        var result = await Service(c).RegenerateKeyAsync(first.DeviceId, new ChangeTaDeviceKeyRequest());

        result.Success.Should().BeTrue(result.Message);
        result.Data!.ApiKey.Should().NotBe(first.ApiKey);
        var device = await c.TaDevices.SingleAsync();
        device.TokenHash.Should().Be(TaDeviceApiKey.Hash(result.Data.ApiKey));
        device.TokenHash.Should().NotBe(TaDeviceApiKey.Hash(first.ApiKey));
    }

    [Fact]
    public async Task RegenerateKey_WithoutPermissionAtTheDevicesLegalEntity_IsForbidden_AndKeepsTheKey()
    {
        Grant(ManagePermission, _otherLe);
        await using var c = CreateContext();
        var issued = (await Service(c).CreateAsync(NewDevice(legalEntityId: _otherLe))).Data!;
        _permissions.Reset(); // quyền vừa bị thu hồi

        var result = await Service(c).RegenerateKeyAsync(issued.DeviceId, new ChangeTaDeviceKeyRequest());

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDevices.SingleAsync()).TokenHash.Should().Be(TaDeviceApiKey.Hash(issued.ApiKey));
    }

    [Fact]
    public async Task RegenerateKey_OfAnUnknownDevice_IsNotFound()
    {
        await using var c = CreateContext();

        (await Service(c).RegenerateKeyAsync(Guid.NewGuid(), new ChangeTaDeviceKeyRequest())).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task RegenerateKey_WithAStaleRowVersion_IsAConflict()
    {
        await using var c = CreateContext();
        var issued = (await Service(c).CreateAsync(NewDevice())).Data!;
        var device = await c.TaDevices.SingleAsync();
        device.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        await c.SaveChangesAsync();

        var result = await Service(c).RegenerateKeyAsync(issued.DeviceId,
            new ChangeTaDeviceKeyRequest { RowVersionBase64 = Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 }) });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    // ------------------------------------------------------------------ Sửa, ngừng / dùng lại

    [Fact]
    public async Task Update_ChangesNameSerialAndBranch_ButNeverTheKey()
    {
        await using var c = CreateContext();
        var issued = (await Service(c).CreateAsync(NewDevice())).Data!;
        var branch = new Branch(_le, "CN1", "Chi nhánh 1");
        c.Branches.Add(branch);
        await c.SaveChangesAsync();

        var result = await Service(c).UpdateAsync(issued.DeviceId,
            new UpdateTaDeviceRequest { Serial = "ZK-009", Name = "Máy kho", BranchId = branch.Id });

        result.Success.Should().BeTrue(result.Message);
        var device = await c.TaDevices.SingleAsync();
        (device.Serial, device.Name, device.BranchId).Should().Be(("ZK-009", "Máy kho", branch.Id));
        device.TokenHash.Should().Be(TaDeviceApiKey.Hash(issued.ApiKey));
        device.UpdatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task SetActive_False_DeactivatesTheDevice_AndTrue_ActivatesItAgain()
    {
        await using var c = CreateContext();
        var issued = (await Service(c).CreateAsync(NewDevice())).Data!;

        (await Service(c).SetActiveAsync(issued.DeviceId, new SetTaDeviceActiveRequest { IsActive = false })).Success.Should().BeTrue();
        (await c.TaDevices.SingleAsync()).IsActive.Should().BeFalse();

        (await Service(c).SetActiveAsync(issued.DeviceId, new SetTaDeviceActiveRequest { IsActive = true })).Success.Should().BeTrue();
        (await c.TaDevices.SingleAsync()).IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task SetActive_WithoutPermission_IsForbidden()
    {
        Grant(ManagePermission, _otherLe);
        await using var c = CreateContext();
        var issued = (await Service(c).CreateAsync(NewDevice(legalEntityId: _otherLe))).Data!;
        _permissions.Reset();

        (await Service(c).SetActiveAsync(issued.DeviceId, new SetTaDeviceActiveRequest { IsActive = false })).ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDevices.SingleAsync()).IsActive.Should().BeTrue();
    }
}
