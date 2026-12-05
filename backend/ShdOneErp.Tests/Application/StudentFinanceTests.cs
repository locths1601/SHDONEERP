using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Đợt 3 hồ sơ học viên: tên file chuẩn Phụ lục 4A (G21), invoice học phí (G25),
/// tài chính bảo lãnh & cổng chặn chuyển sang "Nộp trường" (G20/G06), trường/ngành CĐ-ĐH (G17).
/// </summary>
public class StudentFinanceTests
{
    private static readonly Guid UserId = Guid.Parse("C0C0C0C0-0000-0000-0000-000000000003");
    private static readonly DateOnly Today = new(2026, 11, 13);

    // ---------------------------------------------------------------------
    // G21 — TÊN FILE CHUẨN
    // ---------------------------------------------------------------------

    [Fact]
    public void FileNaming_AppliesPatternTokens_RemovesDiacritics_KeepsExtension()
    {
        StudentDossierFileNaming.BuildFileName("02. Passport_<HoTen>", "Hộ chiếu", 6, "Trần Thị Mỹ Định", "2026DH002", "scan hộ chiếu.PDF")
            .Should().Be("02. Passport_TRAN THI MY DINH.pdf");

        StudentDossierFileNaming.BuildFileName("08–10. ID Card_Student/Father/Mother_<HoTen>", "CCCD", 4, "Lương Hiếu Thuận", null, "a.jpg")
            .Should().Be("08–10. ID Card_Student-Father-Mother_LUONG HIEU THUAN.jpg");

        StudentDossierFileNaming.BuildFileName("{MaHV}_Bank_{HoTen}", "Sổ ngân hàng", 14, "Đỗ Văn A", "HV01", "x.png")
            .Should().Be("HV01_Bank_DO VAN A.png");
    }

    [Fact]
    public void FileNaming_FallsBackWhenNoPattern_AndBlocksTraversal_AndDeduplicates()
    {
        StudentDossierFileNaming.BuildFileName(null, "Khám lao", 13, "Nguyễn Văn B", null, "kq.pdf")
            .Should().Be("13. Kham lao_NGUYEN VAN B.pdf");

        var evil = StudentDossierFileNaming.BuildFileName("../../etc/passwd_<HoTen>", "x", 1, "A", null, "f.txt");
        evil.Should().NotContain("..").And.NotContain("/").And.NotContain("\\");

        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        StudentDossierFileNaming.MakeUnique("a.pdf", used).Should().Be("a.pdf");
        StudentDossierFileNaming.MakeUnique("A.pdf", used).Should().Be("A (2).pdf");

        StudentDossierFileNaming.BuildZipName("2026DH001", "Lương Hiếu Thuận").Should().Be("2026DH001_LUONG HIEU THUAN_HoSo.zip");
    }

    // ---------------------------------------------------------------------
    // G25 — INVOICE (DOMAIN)
    // ---------------------------------------------------------------------

    private static StudentSchoolInvoice ReceivedInvoice(decimal? rate = 18.5m)
    {
        var inv = new StudentSchoolInvoice(Guid.NewGuid(), UserId);
        inv.UpdateDetails(null, null, "INV-001", Today.AddDays(-2), Today.AddDays(20), "krw", 4_500_000m, rate, Today, "Vietcombank", null, Today, UserId);
        inv.ChangeStatus(StudentSchoolInvoice.StatusReceived, null, Today, UserId);
        return inv;
    }

    [Fact]
    public void Invoice_ComputesVnd_KeepsOriginalAmount_AndRequiresDataWhenReceived()
    {
        var inv = ReceivedInvoice();
        inv.Currency.Should().Be("KRW");
        inv.Amount.Should().Be(4_500_000m);
        inv.AmountVnd.Should().Be(83_250_000m);

        StudentSchoolInvoice.ComputeVnd("KRW", 1001m, 18.55m).Should().Be(18_569m, because: "18568.55 làm tròn lên đến đồng");
        StudentSchoolInvoice.ComputeVnd("VND", 1000.4m, null).Should().Be(1000m);
        StudentSchoolInvoice.ComputeVnd("KRW", 1000m, null).Should().BeNull();

        var incomplete = new StudentSchoolInvoice(Guid.NewGuid(), UserId);
        var act = () => incomplete.ChangeStatus(StudentSchoolInvoice.StatusReceived, null, Today, UserId);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVOICE_INCOMPLETE");

        var badDue = () => new StudentSchoolInvoice(Guid.NewGuid(), UserId)
            .UpdateDetails(null, null, "X", Today, Today.AddDays(-1), "KRW", 1m, null, null, null, null, Today, UserId);
        badDue.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_DUE_DATE");
    }

    [Fact]
    public void Invoice_PaidRequiresTransferDateAndRate_SchoolConfirmedOnlyAfterPaid_PaidIsLocked()
    {
        var noRate = ReceivedInvoice(rate: null);
        var paidNoRate = () => noRate.ChangeStatus(StudentSchoolInvoice.StatusPaid, Today, Today, UserId);
        paidNoRate.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("EXCHANGE_RATE_REQUIRED");

        var inv = ReceivedInvoice();
        var confirmFirst = () => inv.ChangeStatus(StudentSchoolInvoice.StatusSchoolConfirmed, Today, Today, UserId);
        confirmFirst.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_STATUS");

        var noTransfer = () => inv.ChangeStatus(StudentSchoolInvoice.StatusPaid, null, Today, UserId);
        noTransfer.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TRANSFER_DATE_REQUIRED");

        inv.ChangeStatus(StudentSchoolInvoice.StatusPaid, Today, Today, UserId);
        inv.PaymentConfirmedByUserId.Should().Be(UserId);
        inv.TransferDate.Should().Be(Today);

        var edit = () => inv.UpdateDetails(null, null, "INV-002", null, Today, "KRW", 1m, 1m, null, null, null, Today, UserId);
        edit.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVOICE_LOCKED");
        var delete = () => inv.SoftDelete(UserId);
        delete.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVOICE_LOCKED");

        inv.ChangeStatus(StudentSchoolInvoice.StatusSchoolConfirmed, null, Today, UserId);
        inv.SchoolConfirmedAtUtc.Should().NotBeNull();

        // Hoàn tác về "Chờ thanh toán" => xoá dấu xác nhận & ngày chuyển tiền.
        inv.ChangeStatus(StudentSchoolInvoice.StatusAwaitingPayment, null, Today, UserId);
        inv.PaymentConfirmedByUserId.Should().BeNull();
        inv.SchoolConfirmedByUserId.Should().BeNull();
        inv.TransferDate.Should().BeNull();
    }

    // ---------------------------------------------------------------------
    // APPLICATION SERVICES (EF InMemory)
    // ---------------------------------------------------------------------

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static (Mock<ICurrentUser> User, Mock<IPermissionResolver> Perm) BuildAuth(Func<string, bool> allow)
    {
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);

        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasAnyScopePermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => allow(code));
        perm.Setup(p => p.HasGlobalPermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => allow(code));
        perm.Setup(p => p.HasPermissionAsync(UserId, It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => allow(code));
        return (user, perm);
    }

    private static async Task<Guid> SeedStudentAsync(ShdOneErpDbContext db)
    {
        var partyId = Guid.NewGuid();
        db.StudentProfiles.Add(new StudentProfile(partyId, Guid.NewGuid()));
        await db.SaveChangesAsync();
        return partyId;
    }

    private static async Task<(Guid ThuHoSo, Guid KiemTra, Guid NopTruong)> SeedMilestonesAsync(ShdOneErpDbContext db)
    {
        var catalog = new MasterDataCatalog(StudentChecklistWriteService.MilestoneCatalogCode, "Mốc tiến độ hồ sơ");
        db.MasterDataCatalogs.Add(catalog);
        var thu = new MasterDataItem(catalog.Id, "THU_HO_SO", "Thu hồ sơ", displayOrder: 1);
        var kiem = new MasterDataItem(catalog.Id, "KIEM_TRA_HO_SO", "Kiểm tra hồ sơ", displayOrder: 2);
        var nop = new MasterDataItem(catalog.Id, StudentChecklistWriteService.SponsorGateMilestoneCode, "Nộp trường", displayOrder: 5);
        db.MasterDataItems.AddRange(thu, kiem, nop);
        await db.SaveChangesAsync();
        return (thu.Id, kiem.Id, nop.Id);
    }

    [Fact]
    public async Task MilestoneGate_BlocksForwardToNopTruong_UntilSchoolSponsorIdentified()
    {
        await using var db = CreateDb();
        var (user, perm) = BuildAuth(_ => true);
        var checklistSvc = new StudentChecklistWriteService(db, user.Object, perm.Object);
        var financeSvc = new StudentFinanceWriteService(db, user.Object, perm.Object);
        var partyId = await SeedStudentAsync(db);
        var (thu, kiem, nop) = await SeedMilestonesAsync(db);

        (await checklistSvc.ChangeDossierMilestoneAsync(partyId, new ChangeDossierMilestoneRequest { MilestoneItemId = kiem })).Success.Should().BeTrue();

        var blocked = await checklistSvc.ChangeDossierMilestoneAsync(partyId, new ChangeDossierMilestoneRequest { MilestoneItemId = nop });
        blocked.Success.Should().BeFalse();
        blocked.ErrorCode.Should().Be("SPONSOR_NOT_IDENTIFIED");

        // Có người bảo lãnh nhưng chưa có nguồn thu nhập => vẫn chặn.
        var member = new StudentFamilyMember(partyId, "Nguyễn Văn Cha", Guid.NewGuid());
        db.StudentFamilyMembers.Add(member);
        await db.SaveChangesAsync();
        (await financeSvc.SaveSponsorshipAsync(partyId, "school", new SaveStudentSponsorshipRequest { SponsorFamilyMemberId = member.Id })).Success.Should().BeTrue();
        (await checklistSvc.ChangeDossierMilestoneAsync(partyId, new ChangeDossierMilestoneRequest { MilestoneItemId = nop })).ErrorCode.Should().Be("SPONSOR_NOT_IDENTIFIED");

        (await financeSvc.SaveSponsorshipAsync(partyId, "School", new SaveStudentSponsorshipRequest { SponsorFamilyMemberId = member.Id, IncomeSource = "Nuôi tôm cua" })).Success.Should().BeTrue();
        var ok = await checklistSvc.ChangeDossierMilestoneAsync(partyId, new ChangeDossierMilestoneRequest { MilestoneItemId = nop });
        ok.Success.Should().BeTrue(ok.Message);

        // Lùi mốc không bị cổng chặn.
        (await financeSvc.DeleteSponsorshipAsync(partyId, "School")).Success.Should().BeTrue();
        var back = await checklistSvc.ChangeDossierMilestoneAsync(partyId, new ChangeDossierMilestoneRequest { MilestoneItemId = thu, Note = "Trả hồ sơ bổ sung" });
        back.Success.Should().BeTrue(back.Message);
    }

    [Fact]
    public async Task Sponsorship_RejectsFamilyMemberOfAnotherStudent_AndRequiresSponsor()
    {
        await using var db = CreateDb();
        var (user, perm) = BuildAuth(_ => true);
        var svc = new StudentFinanceWriteService(db, user.Object, perm.Object);
        var partyId = await SeedStudentAsync(db);
        var other = await SeedStudentAsync(db);
        var foreignMember = new StudentFamilyMember(other, "Người khác", Guid.NewGuid());
        db.StudentFamilyMembers.Add(foreignMember);
        await db.SaveChangesAsync();

        (await svc.SaveSponsorshipAsync(partyId, "School", new SaveStudentSponsorshipRequest { SponsorFamilyMemberId = foreignMember.Id })).ErrorCode.Should().Be("INVALID_SPONSOR");
        (await svc.SaveSponsorshipAsync(partyId, "School", new SaveStudentSponsorshipRequest())).ErrorCode.Should().Be("SPONSOR_REQUIRED");
        (await svc.SaveSponsorshipAsync(partyId, "Bank", new SaveStudentSponsorshipRequest { SponsorName = "A" })).ErrorCode.Should().Be("INVALID_PURPOSE");

        var future = await svc.SaveSponsorshipAsync(partyId, "Visa", new SaveStudentSponsorshipRequest { SponsorName = "Chú ruột", IncomeSource = "Kinh doanh", PreparedDate = DateTime.Today.AddDays(5) });
        future.ErrorCode.Should().Be("INVALID_PREPARED_DATE");
    }

    [Fact]
    public async Task Invoice_StaffCannotMarkPaid_AccountantCan_AndDuplicateNumberRejected()
    {
        await using var db = CreateDb();
        var partyId = await SeedStudentAsync(db);

        var (staffUser, staffPerm) = BuildAuth(code => code != StudentFinanceWriteService.PermissionInvoiceConfirm);
        var staff = new StudentFinanceWriteService(db, staffUser.Object, staffPerm.Object);

        var created = await staff.CreateInvoiceAsync(partyId, new SaveStudentInvoiceRequest
        {
            InvoiceNumber = "INV-77", ReceivedDate = DateTime.Today.AddDays(-1), DueDate = DateTime.Today.AddDays(10),
            Currency = "KRW", Amount = 5_000_000m, ExchangeRate = 18.2m, Status = StudentSchoolInvoice.StatusAwaitingPayment
        });
        created.Success.Should().BeTrue(created.Message);

        var paidOnCreate = await staff.CreateInvoiceAsync(partyId, new SaveStudentInvoiceRequest { InvoiceNumber = "INV-78", Amount = 1m, DueDate = DateTime.Today, Status = "Paid" });
        paidOnCreate.ErrorCode.Should().Be("INVALID_STATUS");

        var dup = await staff.CreateInvoiceAsync(partyId, new SaveStudentInvoiceRequest { InvoiceNumber = "INV-77", Amount = 1m, DueDate = DateTime.Today });
        dup.ErrorCode.Should().Be("DUPLICATE_INVOICE");

        var staffPaid = await staff.ChangeInvoiceStatusAsync(created.Data, new ChangeStudentInvoiceStatusRequest { Status = "Paid", TransferDate = DateTime.Today });
        staffPaid.ErrorCode.Should().Be("FORBIDDEN");

        var (accUser, accPerm) = BuildAuth(_ => true);
        var accountant = new StudentFinanceWriteService(db, accUser.Object, accPerm.Object);
        var paid = await accountant.ChangeInvoiceStatusAsync(created.Data, new ChangeStudentInvoiceStatusRequest { Status = "Paid", TransferDate = DateTime.Today });
        paid.Success.Should().BeTrue(paid.Message);

        var entity = await db.StudentSchoolInvoices.SingleAsync(x => x.Id == created.Data);
        entity.Status.Should().Be(StudentSchoolInvoice.StatusPaid);
        entity.AmountVnd.Should().Be(91_000_000m);

        // Nhân viên hồ sơ không hoàn tác được trạng thái đã thanh toán.
        (await staff.ChangeInvoiceStatusAsync(created.Data, new ChangeStudentInvoiceStatusRequest { Status = "AwaitingPayment" })).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ---------------------------------------------------------------------
    // G17 — TRƯỜNG / NGÀNH CĐ-ĐH
    // ---------------------------------------------------------------------

    [Fact]
    public void AcademicResult_StoresSchoolAndMajor_Trimmed()
    {
        var ar = new StudentAcademicResult(Guid.NewGuid(), "Cao đẳng", 2, 7.5m);
        ar.SetInstitution("  CĐ Kỹ thuật Cao Thắng ", " Điện tử ");
        ar.SchoolName.Should().Be("CĐ Kỹ thuật Cao Thắng");
        ar.MajorName.Should().Be("Điện tử");

        ar.SetInstitution(" ", null);
        ar.SchoolName.Should().BeNull();

        var tooLong = () => ar.SetInstitution(new string('x', 201), null);
        tooLong.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("VALUE_TOO_LONG");
    }
}
