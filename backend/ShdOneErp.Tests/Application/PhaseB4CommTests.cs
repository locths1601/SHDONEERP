using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Communication;
using ShdOneErp.Domain.Entities.Communication;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B4 (FEAT-18): thương hiệu, danh tính gửi, mẫu tin + trường trộn + duyệt.</summary>
public class PhaseB4CommTests : IDisposable
{
    private readonly ShdOneErpDbContext _ctx;
    private readonly User _author = new("mkt", "mkt@shd.vn", "x", "Marketing A");
    private readonly User _lead = new("mktlead", "lead@shd.vn", "x", "Marketing Lead");
    private readonly Mock<IPermissionResolver> _perm = new();

    public PhaseB4CommTests()
    {
        _ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B4_{Guid.NewGuid()}").Options);
        _ctx.AddRange(_author, _lead);
        _ctx.CommBrands.Add(new CommBrand("SHD_KOREA", "SHD Korea", Guid.NewGuid(), "<p>footer</p>", "SHD Korea", null));
        _ctx.SaveChanges();
        _perm.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
    }

    public void Dispose()
    {
        _ctx.Database.EnsureDeleted();
        _ctx.Dispose();
    }

    private CommTemplateService As(User u)
    {
        var cu = new Mock<ICurrentUser>();
        cu.Setup(x => x.UserId).Returns(u.Id);
        return new CommTemplateService(_ctx, cu.Object, _perm.Object, Mock.Of<ICommReadService>());
    }

    private static SaveCommTemplateRequest Req(string code, string channel, string cls, string body, string? subject = null) => new()
    {
        Code = code, Name = code, Channel = channel, BrandCode = "SHD_KOREA", MessageClass = cls, Body = body, Subject = subject
    };

    [Fact]
    public void MergeFields_ValidateAllowlistSyntaxAndChannelRules()
    {
        CommMergeFields.Validate(CommChannels.Sms, CommMessageClasses.CustomerCare, null, "Chao {{lead.fullName}}, {{owner.phone | default: \"1900 6868\"}}")
            .IsValid.Should().BeTrue();
        CommMergeFields.Validate(CommChannels.Sms, CommMessageClasses.CustomerCare, null, "Chao {{lead.password}}").Errors
            .Should().ContainSingle().Which.Should().Contain("lead.password");
        CommMergeFields.Validate(CommChannels.Sms, CommMessageClasses.CustomerCare, null, "Chao {{ lead fullName }}").Errors
            .Should().ContainSingle().Which.Should().Contain("cú pháp");
        CommMergeFields.Validate(CommChannels.Email, CommMessageClasses.Marketing, "Ưu đãi", "Xin chào {{lead.fullName}}").Errors
            .Should().Contain(e => e.Contains("unsubscribe.url"));
        CommMergeFields.Validate(CommChannels.Email, CommMessageClasses.Marketing, null, "x {{unsubscribe.url}}").Errors
            .Should().Contain("Email cần tiêu đề.");
        CommMergeFields.Validate(CommChannels.Zns, CommMessageClasses.Transactional, null, new string('a', 401)).IsValid.Should().BeFalse();
    }

    [Fact]
    public void MergeFields_RenderDefaultsAndSmsSegments()
    {
        var values = new Dictionary<string, string?> { ["lead.fullName"] = "Lan", ["owner.phone"] = null };
        CommMergeFields.Render("Chao {{lead.fullName}} - {{owner.phone | default: \"1900 6868\"}}{{branch.name}}", values)
            .Should().Be("Chao Lan - 1900 6868");
        CommMergeFields.MissingFields("{{lead.fullName}} {{branch.name}} {{owner.phone | default: \"x\"}}", values).Should().Equal("branch.name");

        CommMergeFields.SmsMeasure(new string('a', 160)).Should().Be(new CommMergeFields.SmsInfo(160, false, 1));
        CommMergeFields.SmsMeasure(new string('a', 161)).Segments.Should().Be(2);
        CommMergeFields.SmsMeasure("Xin chào bạn").Should().Be(new CommMergeFields.SmsInfo(12, true, 1));
        CommMergeFields.SmsMeasure(new string('ạ', 71)).Segments.Should().Be(2);
    }

    [Fact]
    public async Task CustomerCare_AuthorWithApprovePermission_SelfApprovesOnSubmit()
    {
        var created = await As(_author).CreateAsync(Req("CARE_HELLO", CommChannels.Sms, CommMessageClasses.CustomerCare, "Chao {{lead.fullName}}"));
        created.Success.Should().BeTrue(created.Message);

        var submit = await As(_author).SubmitAsync(created.Data);
        submit.Message.Should().Contain("tự duyệt");
        var t = _ctx.CommTemplates.AsNoTracking().Single();
        var v = _ctx.CommTemplateVersions.AsNoTracking().Single();
        v.Status.Should().Be(CommTemplateVersion.Statuses.Approved);
        t.CurrentVersionId.Should().Be(v.Id);
    }

    [Fact]
    public async Task Marketing_StaysPending_AuthorCannotApprove_OtherCan_AndNewVersionSupersedes()
    {
        var body = "Ưu đãi cho {{lead.fullName}}. Hủy: {{unsubscribe.url}}";
        var id = (await As(_author).CreateAsync(Req("MKT_PROMO", CommChannels.Email, CommMessageClasses.Marketing, body, "Ưu đãi tháng 12"))).Data;
        (await As(_author).SubmitAsync(id)).Message.Should().Contain("Đã gửi duyệt");
        var v1 = _ctx.CommTemplateVersions.AsNoTracking().Single();
        v1.Status.Should().Be(CommTemplateVersion.Statuses.PendingApproval);

        (await As(_author).ApproveAsync(id, v1.Id)).ErrorCode.Should().Be("COMM_SELF_APPROVAL");
        (await As(_lead).ApproveAsync(id, v1.Id)).Success.Should().BeTrue();

        // Sửa sau khi duyệt → v2 nháp; v1 vẫn là bản đang dùng tới khi v2 được duyệt
        (await As(_author).SaveDraftAsync(id, new SaveCommTemplateDraftRequest { Subject = "Ưu đãi mới", Body = body })).Message.Should().Contain("v2");
        _ctx.CommTemplates.AsNoTracking().Single().CurrentVersionId.Should().Be(v1.Id);
        await As(_author).SubmitAsync(id);
        var v2 = _ctx.CommTemplateVersions.AsNoTracking().Single(v => v.VersionNo == 2);
        (await As(_lead).ApproveAsync(id, v2.Id)).Success.Should().BeTrue();

        _ctx.CommTemplateVersions.AsNoTracking().Single(v => v.VersionNo == 1).Status.Should().Be(CommTemplateVersion.Statuses.Superseded);
        _ctx.CommTemplates.AsNoTracking().Single().CurrentVersionId.Should().Be(v2.Id);
    }

    [Fact]
    public async Task Create_RejectsUnknownMergeField_AndMarketingEmailWithoutUnsubscribe()
    {
        (await As(_author).CreateAsync(Req("BAD1", CommChannels.Sms, CommMessageClasses.CustomerCare, "Hi {{lead.secret}}"))).ErrorCode.Should().Be("VALIDATION_ERROR");
        (await As(_author).CreateAsync(Req("BAD2", CommChannels.Email, CommMessageClasses.Marketing, "Hi", "Sub"))).Message.Should().Contain("unsubscribe.url");
        _ctx.CommTemplates.Count().Should().Be(0);
    }

    [Fact]
    public async Task Reject_ThenEditReturnsToDraft()
    {
        var id = (await As(_author).CreateAsync(Req("MKT_X", CommChannels.Zns, CommMessageClasses.Marketing, "Chao {{lead.fullName}}"))).Data;
        await As(_author).SubmitAsync(id);
        var v = _ctx.CommTemplateVersions.Single();
        (await As(_lead).RejectAsync(id, v.Id, " ")).ErrorCode.Should().Be("VALIDATION_ERROR");
        (await As(_lead).RejectAsync(id, v.Id, "Sai giọng văn")).Success.Should().BeTrue();
        _ctx.CommTemplateVersions.AsNoTracking().Single().RejectReason.Should().Be("Sai giọng văn");

        (await As(_author).SaveDraftAsync(id, new SaveCommTemplateDraftRequest { Body = "Xin chao {{lead.fullName}}" })).Message.Should().Contain("v1");
        _ctx.CommTemplateVersions.AsNoTracking().Single().Status.Should().Be(CommTemplateVersion.Statuses.Draft);
    }

    [Fact]
    public async Task Zns_ApprovalWithSandboxProvider_SetsExternalApproved()
    {
        _ctx.CommSenderIdentities.Add(new CommSenderIdentity("SHD_KOREA", CommChannels.Zns, CommProviders.Sandbox, "SBX-OA", "SHD Korea", null, true, null));
        await _ctx.SaveChangesAsync();
        var id = (await As(_author).CreateAsync(Req("ZNS_CONFIRM", CommChannels.Zns, CommMessageClasses.Transactional, "Xac nhan lich {{followUp.dateTime}}"))).Data;
        await As(_author).SubmitAsync(id);

        var v = _ctx.CommTemplateVersions.AsNoTracking().Single();
        v.ExternalStatus.Should().Be("Approved");
        v.ExternalTemplateId.Should().Be("SBX-ZNS_CONFIRM-V1");
    }

    [Fact]
    public async Task SenderIdentity_RejectsSecretsInConfig_AndKeepsOneDefault()
    {
        var cu = new Mock<ICurrentUser>();
        var svc = new CommBrandService(_ctx, cu.Object);
        (await svc.SaveSenderIdentityAsync(null, new CommSenderIdentityDto
        {
            BrandCode = "SHD_KOREA", Channel = CommChannels.Sms, ProviderCode = CommProviders.Sandbox, SenderAddress = "SHDKOREA", DisplayName = "SHD",
            ConfigJson = "{\"apiKey\":\"abc\"}"
        })).Message.Should().Contain("secretRef");

        foreach (var addr in new[] { "SHDKOREA", "SHDKR2" })
            (await svc.SaveSenderIdentityAsync(null, new CommSenderIdentityDto
            {
                BrandCode = "SHD_KOREA", Channel = CommChannels.Sms, ProviderCode = CommProviders.Sandbox, SenderAddress = addr, DisplayName = "SHD",
                ConfigJson = "{\"secretRef\":\"Sms:VendorX\"}", IsDefault = true
            })).Success.Should().BeTrue();
        _ctx.CommSenderIdentities.AsNoTracking().Where(s => s.IsDefault).Select(s => s.SenderAddress).Should().Equal("SHDKR2");
    }

    [Fact]
    public async Task BrandRule_UnknownBrandBlocked_EmptyCatalogDoesNotBlock()
    {
        (await CommBrandRules.ValidateBrandCodeAsync(_ctx, "shd_korea", default)).Should().BeNull();
        (await CommBrandRules.ValidateBrandCodeAsync(_ctx, "OTHER", default)).Should().Contain("OTHER");
        (await CommBrandRules.ValidateBrandCodeAsync(_ctx, null, default)).Should().BeNull();
        _ctx.CommBrands.RemoveRange(_ctx.CommBrands);
        await _ctx.SaveChangesAsync();
        (await CommBrandRules.ValidateBrandCodeAsync(_ctx, "OTHER", default)).Should().BeNull();
    }

    [Fact]
    public async Task Preview_WithSampleData_RendersSamplesAndSmsSignature()
    {
        var r = await As(_author).PreviewAsync(new CommTemplatePreviewRequest
        {
            Channel = CommChannels.Sms, MessageClass = CommMessageClasses.CustomerCare, BrandCode = "SHD_KOREA",
            Body = "Chao {{lead.fullName}} tu {{brand.name}}"
        });
        r.Data!.Body.Should().Be("Chao Nguyễn Minh Anh tu SHD Korea");
        r.Data.SmsSegments.Should().Be(1);
        r.Data.Source.Should().Be("Sample");
    }
}
