using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Validator FluentValidation cho request tài chính bảo lãnh / invoice học phí trường,
/// và kiểm tra service thực sự gọi validator (trả VALIDATION_ERROR kèm chi tiết field).
/// </summary>
public class StudentFinanceValidatorTests
{
    // ---------------- SaveStudentInvoiceRequest ----------------

    [Fact]
    public void Invoice_ValidRequest_Passes()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest
        {
            InvoiceNumber = "INV-01", ReceivedDate = new DateTime(2026, 11, 1), DueDate = new DateTime(2026, 11, 30),
            Currency = "usd", Amount = 1500.25m, ExchangeRate = 25_400.1234m, Status = "Received"
        });
        result.IsValid.Should().BeTrue();
    }

    [Fact]
    public void Invoice_EmptyRequest_Passes_DefaultsHandledByDomain()
    {
        new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest { Currency = null }).IsValid.Should().BeTrue();
    }

    [Theory]
    [InlineData("KR", "Currency")]
    [InlineData("KR1", "Currency")]
    [InlineData("KRWX", "Currency")]
    public void Invoice_InvalidCurrency_Fails(string currency, string field)
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest { Currency = currency });
        result.Errors.Should().ContainSingle(e => e.PropertyName == field)
            .Which.ErrorMessage.Should().Be("Mã tiền tệ phải gồm 3 chữ cái (ví dụ KRW, USD).");
    }

    [Fact]
    public void Invoice_NonPositiveAmountAndRate_Fail()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest { Amount = 0m, ExchangeRate = -1m });
        result.Errors.Select(e => e.ErrorMessage).Should().Contain(new[] { "Số tiền invoice phải lớn hơn 0.", "Tỷ giá phải lớn hơn 0." });
    }

    [Fact]
    public void Invoice_AmountWithTooManyDecimals_Fails()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest { Amount = 1.234m });
        result.Errors.Should().ContainSingle(e => e.PropertyName == nameof(SaveStudentInvoiceRequest.Amount));
    }

    [Fact]
    public void Invoice_DueBeforeReceived_Fails()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest
        {
            ReceivedDate = new DateTime(2026, 11, 10), DueDate = new DateTime(2026, 11, 9)
        });
        result.Errors.Should().ContainSingle(e => e.PropertyName == nameof(SaveStudentInvoiceRequest.DueDate))
            .Which.ErrorMessage.Should().Be("Hạn thanh toán không được trước ngày nhận invoice.");
    }

    [Fact]
    public void Invoice_TooLongTexts_Fail()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest
        {
            InvoiceNumber = new string('x', 101), ExchangeRateSource = new string('x', 201), Note = new string('x', 1001)
        });
        result.Errors.Select(e => e.PropertyName).Should().BeEquivalentTo(
            nameof(SaveStudentInvoiceRequest.InvoiceNumber), nameof(SaveStudentInvoiceRequest.ExchangeRateSource), nameof(SaveStudentInvoiceRequest.Note));
    }

    [Fact]
    public void Invoice_UnknownStatus_And_BadRowVersion_Fail()
    {
        var result = new SaveStudentInvoiceRequestValidator().Validate(new SaveStudentInvoiceRequest { Status = "Bogus", RowVersion = "not-base64!" });
        result.Errors.Select(e => e.PropertyName).Should().BeEquivalentTo(
            nameof(SaveStudentInvoiceRequest.Status), nameof(SaveStudentInvoiceRequest.RowVersion));
    }

    // ---------------- ChangeStudentInvoiceStatusRequest ----------------

    [Fact]
    public void ChangeStatus_EmptyStatus_Fails()
    {
        var result = new ChangeStudentInvoiceStatusRequestValidator().Validate(new ChangeStudentInvoiceStatusRequest { Status = "" });
        result.Errors.Should().ContainSingle(e => e.PropertyName == "Status")
            .Which.ErrorMessage.Should().Be("Trạng thái invoice không được để trống.");
    }

    [Fact]
    public void ChangeStatus_UnknownStatus_Fails()
    {
        var result = new ChangeStudentInvoiceStatusRequestValidator().Validate(new ChangeStudentInvoiceStatusRequest { Status = "Refunded" });
        result.Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be("Trạng thái invoice không hợp lệ.");
    }

    [Fact]
    public void ChangeStatus_ValidRequest_Passes()
    {
        var result = new ChangeStudentInvoiceStatusRequestValidator().Validate(new ChangeStudentInvoiceStatusRequest
        {
            Status = StudentSchoolInvoice.StatusPaid, TransferDate = DateTime.Today, RowVersion = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 })
        });
        result.IsValid.Should().BeTrue();
    }

    // ---------------- SaveStudentSponsorshipRequest ----------------

    [Fact]
    public void Sponsorship_TooLongTexts_Fail()
    {
        var result = new SaveStudentSponsorshipRequestValidator().Validate(new SaveStudentSponsorshipRequest
        {
            SponsorName = new string('x', 201), IncomeSource = new string('x', 501), Note = new string('x', 1001)
        });
        result.Errors.Select(e => e.ErrorMessage).Should().BeEquivalentTo(
            "Tên người bảo lãnh không được vượt quá 200 ký tự.",
            "Nguồn thu nhập/nghề nghiệp không được vượt quá 500 ký tự.",
            "Ghi chú không được vượt quá 1000 ký tự.");
    }

    [Fact]
    public void Sponsorship_ValidRequest_Passes()
    {
        new SaveStudentSponsorshipRequestValidator().Validate(new SaveStudentSponsorshipRequest { SponsorName = "Bố", IncomeSource = "Kinh doanh" })
            .IsValid.Should().BeTrue();
    }

    // ---------------- Service gọi validator ----------------

    private static readonly Guid UserId = Guid.Parse("C0C0C0C0-0000-0000-0000-0000000000F2");

    private static async Task<(StudentFinanceWriteService Svc, Guid PartyId)> BuildAsync()
    {
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var partyId = Guid.NewGuid();
        db.StudentProfiles.Add(new StudentProfile(partyId, Guid.NewGuid()));
        await db.SaveChangesAsync();

        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasGlobalPermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return (new StudentFinanceWriteService(db, user.Object, perm.Object), partyId);
    }

    [Fact]
    public async Task Service_CreateInvoice_RunsValidator()
    {
        var (svc, partyId) = await BuildAsync();
        var result = await svc.CreateInvoiceAsync(partyId, new SaveStudentInvoiceRequest { Currency = "K1W", Amount = 0m });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
        result.Details!.Select(d => d.Field).Should().Contain(new[] { "Currency", "Amount" });
    }

    [Fact]
    public async Task Service_SaveSponsorship_RunsValidator()
    {
        var (svc, partyId) = await BuildAsync();
        var result = await svc.SaveSponsorshipAsync(partyId, "School", new SaveStudentSponsorshipRequest { SponsorName = new string('x', 201) });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Service_ChangeStatus_RunsValidator_AfterPermissionCheck()
    {
        var (svc, partyId) = await BuildAsync();
        var created = await svc.CreateInvoiceAsync(partyId, new SaveStudentInvoiceRequest { Amount = 1m, DueDate = DateTime.Today });
        created.Success.Should().BeTrue(created.Message);

        var result = await svc.ChangeInvoiceStatusAsync(created.Data, new ChangeStudentInvoiceStatusRequest { Status = "Received", RowVersion = "%%%" });
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
