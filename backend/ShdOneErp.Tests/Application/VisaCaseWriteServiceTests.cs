using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Entities.AdmissionVisa;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// PO-3 (06/12/2026): hồ sơ visa theo hồ sơ du học (US-KR-11 phần lõi).
/// AC01 ghi lần nộp, AC03 ghi kết quả + giữ lần cũ, negative: trùng biên nhận, ghi kết quả khi không có quyền.
/// </summary>
public class VisaCaseWriteServiceTests
{
    private static readonly Guid UserId = Guid.Parse("C7C7C7C7-0000-0000-0000-000000000001");
    private static readonly DateOnly Today = new(2026, 12, 6);

    private sealed class FixedClock : TimeProvider
    {
        // 06/12/2026 10:00 giờ Việt Nam.
        public override DateTimeOffset GetUtcNow() => new(2026, 12, 6, 3, 0, 0, TimeSpan.Zero);
    }

    private sealed class Fixture
    {
        public required ShdOneErpDbContext Db { get; init; }
        public required VisaCaseWriteService Service { get; init; }
        public required StudentApplication Application { get; init; }
        public required Guid PartyId { get; init; }
        public required HashSet<string> Denied { get; init; }

        public StudentProfile Profile => Db.StudentProfiles.Single(p => p.PartyId == PartyId);
    }

    private static async Task<Fixture> CreateAsync(string applicationStatus = "Submitted", bool withProfile = true)
    {
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        var le = new LegalEntity("SHD", "Pháp nhân SHD", status: EntityStatus.Active);
        var student = new Party(PartyType.Person, "STU-PO3-0001");
        db.LegalEntities.Add(le);
        db.Parties.Add(student);
        var application = new StudentApplication("APP-PO3-1", student.Id, le.Id, "Hàn Quốc", "2027-Spring", "D4-1");
        if (applicationStatus != "Draft") application.UpdateStatus(applicationStatus);
        db.StudentApplications.Add(application);
        if (withProfile) db.StudentProfiles.Add(new StudentProfile(student.Id, le.Id));
        await db.SaveChangesAsync();

        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        var denied = new HashSet<string>();
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => !denied.Contains(code));

        var service = new VisaCaseWriteService(db, user.Object, perm.Object, new StudentVisaOutcomeSync(db), new FixedClock());
        var fixture = new Fixture { Db = db, Service = service, Application = application, PartyId = student.Id, Denied = denied };
        return fixture;
    }

    private static CreateVisaAttemptRequest Attempt(string? receipt = null, DateOnly? on = null) => new()
    {
        SubmissionChannel = "KVAC Hà Nội",
        SubmittedOn = on ?? Today.AddDays(-10),
        ReceiptNumber = receipt,
    };

    private static RecordVisaResultRequest Result(string status, DateOnly? on = null) => new()
    {
        Status = status,
        ResultOn = on ?? Today.AddDays(-1),
        ResultSource = "Tra cứu KVAC",
        RowVersion = "",
    };

    [Fact]
    public async Task FirstAttempt_CreatesCaseAndAttemptOne_AndProfileBecomesPending()
    {
        var f = await CreateAsync();

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt("r-001"));

        result.Success.Should().BeTrue(result.Message);
        var visaCase = await f.Db.VisaCases.Include(c => c.Attempts).SingleAsync();
        visaCase.StudentApplicationId.Should().Be(f.Application.Id);
        visaCase.StudentPartyId.Should().Be(f.PartyId);
        var attempt = visaCase.Attempts.Single();
        attempt.AttemptNo.Should().Be(1);
        attempt.ReceiptNumber.Should().Be("R-001");
        attempt.Status.Should().Be(VisaAttemptStatus.Submitted);
        f.Profile.VisaResult.Should().Be("Pending");
        f.Profile.VisaResultDate.Should().BeNull();
    }

    [Theory]
    [InlineData("Draft")]
    [InlineData("Withdrawn")]
    public async Task Attempt_OnApplicationNotReady_IsRefused(string status)
    {
        var f = await CreateAsync(status);

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("VISA_APPLICATION_NOT_READY");
        (await f.Db.VisaCases.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Attempt_WithoutManagePermission_FailsClosed()
    {
        var f = await CreateAsync();
        f.Denied.Add(VisaCaseWriteService.ManagePermission);

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
        (await f.Db.VisaAttempts.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task SecondAttempt_WhileFirstIsOpen_IsRefused()
    {
        var f = await CreateAsync();
        await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        result.ErrorCode.Should().Be("VISA_ATTEMPT_OPEN");
        (await f.Db.VisaAttempts.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task DuplicateReceipt_AcrossApplications_IsRefused()
    {
        var f = await CreateAsync();
        var first = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt("KV-123"));
        await f.Service.RecordResultAsync(first.Data, Result(VisaAttemptStatus.Refused));

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt(" kv-123 "));

        result.ErrorCode.Should().Be("DUPLICATE_RECEIPT");
    }

    [Fact]
    public async Task FutureSubmissionDate_IsRefused()
    {
        var f = await CreateAsync();

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt(on: Today.AddDays(1)));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task SupplementRequest_NeedsNoteAndDueDate_AndProfileShowsSupplement()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        var missing = await f.Service.UpdateProgressAsync(created.Data, new UpdateVisaAttemptProgressRequest
        {
            Status = VisaAttemptStatus.SupplementRequested,
            SupplementNote = "Bổ sung sao kê 6 tháng",
            RowVersion = "",
        });
        missing.ErrorCode.Should().Be("VALIDATION_ERROR");

        var ok = await f.Service.UpdateProgressAsync(created.Data, new UpdateVisaAttemptProgressRequest
        {
            Status = VisaAttemptStatus.SupplementRequested,
            SupplementNote = "Bổ sung sao kê 6 tháng",
            SupplementDueDate = Today.AddDays(5),
            RowVersion = "",
        });

        ok.Success.Should().BeTrue(ok.Message);
        f.Profile.VisaResult.Should().Be("Supplement");
    }

    [Fact]
    public async Task Result_WithoutApprovePermission_IsRefused()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());
        f.Denied.Add(VisaCaseWriteService.ApprovePermission);

        var result = await f.Service.RecordResultAsync(created.Data, Result(VisaAttemptStatus.Granted));

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
        (await f.Db.VisaAttempts.SingleAsync()).Status.Should().Be(VisaAttemptStatus.Submitted);
    }

    [Fact]
    public async Task Granted_UpdatesProfile_LocksAttempt_AndBlocksNewAttempts()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        var granted = await f.Service.RecordResultAsync(created.Data, Result(VisaAttemptStatus.Granted, Today.AddDays(-2)));

        granted.Success.Should().BeTrue(granted.Message);
        f.Profile.VisaResult.Should().Be("Granted");
        f.Profile.VisaResultDate.Should().Be(Today.AddDays(-2));

        var edit = await f.Service.UpdateProgressAsync(created.Data, new UpdateVisaAttemptProgressRequest
        {
            Status = VisaAttemptStatus.Withdrawn,
            RowVersion = "",
        });
        edit.ErrorCode.Should().Be("VISA_ATTEMPT_CLOSED");

        var again = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());
        again.ErrorCode.Should().Be("VISA_ALREADY_GRANTED");
    }

    [Fact]
    public async Task Refused_ThenNewAttempt_KeepsHistory_AndProfileFollowsLatest()
    {
        var f = await CreateAsync();
        var first = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt("KV-1", Today.AddDays(-30)));
        await f.Service.RecordResultAsync(first.Data, Result(VisaAttemptStatus.Refused, Today.AddDays(-20)));
        f.Profile.VisaResult.Should().Be("Refused");

        var second = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt("KV-2", Today.AddDays(-5)));

        second.Success.Should().BeTrue(second.Message);
        var attempts = await f.Db.VisaAttempts.OrderBy(a => a.AttemptNo).ToListAsync();
        attempts.Select(a => a.AttemptNo).Should().Equal(1, 2);
        attempts[0].Status.Should().Be(VisaAttemptStatus.Refused);
        attempts[0].ResultSource.Should().Be("Tra cứu KVAC");
        f.Profile.VisaResult.Should().Be("Pending");
        f.Profile.VisaResultDate.Should().BeNull();
    }

    [Fact]
    public async Task ResultBeforeSubmission_IsRefused()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt(on: Today.AddDays(-3)));

        var result = await f.Service.RecordResultAsync(created.Data, Result(VisaAttemptStatus.Granted, Today.AddDays(-4)));

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task WithdrawingOnlyAttempt_ClearsProfileVisa()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        var withdrawn = await f.Service.UpdateProgressAsync(created.Data, new UpdateVisaAttemptProgressRequest
        {
            Status = VisaAttemptStatus.Withdrawn,
            RowVersion = "",
        });

        withdrawn.Success.Should().BeTrue(withdrawn.Message);
        f.Profile.VisaResult.Should().BeNull();
    }

    [Fact]
    public async Task StudentWithoutProfile_StillRecordsAttempt()
    {
        var f = await CreateAsync(withProfile: false);

        var result = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());

        result.Success.Should().BeTrue(result.Message);
        (await f.Db.StudentProfiles.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task StaleRowVersion_IsConflict()
    {
        var f = await CreateAsync();
        var created = await f.Service.CreateAttemptAsync(f.Application.Id, Attempt());
        var attempt = await f.Db.VisaAttempts.SingleAsync();
        attempt.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };

        var result = await f.Service.UpdateProgressAsync(created.Data, new UpdateVisaAttemptProgressRequest
        {
            Status = VisaAttemptStatus.Interview,
            InterviewOn = Today.AddDays(3),
            RowVersion = Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 }),
        });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }
}
