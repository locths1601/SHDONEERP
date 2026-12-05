using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Services;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// PO-2 (06/12/2026): một checklist theo mẫu cho mỗi học viên. Mở hồ sơ du học không còn tự tạo
/// checklist 9 mục cố định gắn với hồ sơ (Adm_ChecklistItems).
/// </summary>
public class StudentApplicationNoLegacyChecklistTests
{
    private static readonly Guid UserId = Guid.Parse("C6C6C6C6-0000-0000-0000-000000000001");

    [Fact]
    public async Task CreateApplication_DoesNotCreateLegacyChecklistItems()
    {
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        var le = new LegalEntity("SHD", "Pháp nhân SHD", status: EntityStatus.Active);
        var student = new Party(PartyType.Person, "STU-PO2-0001");
        db.LegalEntities.Add(le);
        db.Parties.Add(student);
        await db.SaveChangesAsync();

        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var svc = new StudentApplicationWriteService(db, user.Object, perm.Object);

        var result = await svc.CreateApplicationAsync(new CreateStudentApplicationRequest
        {
            StudentPartyId = student.Id,
            LegalEntityId = le.Id,
            TargetMarket = "Hàn Quốc",
            IntakeTerm = "2027-Spring",
            ProgramName = "D4-1",
        }, UserId);

        result.Success.Should().BeTrue(result.Message);
        (await db.StudentApplications.CountAsync()).Should().Be(1);
        (await db.ChecklistItems.CountAsync()).Should().Be(0);
    }
}
