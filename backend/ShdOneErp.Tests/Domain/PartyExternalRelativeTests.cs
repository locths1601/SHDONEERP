using FluentAssertions;
using ShdOneErp.Application.Modules.Party360.DTOs;
using ShdOneErp.Application.Modules.Party360.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// Regression (QA 22/11/2026 — BUG-REL-01): "Hồ sơ du học 360° › Thân nhân & Bảo trợ › Lưu thân nhân" luôn lỗi 400.
/// Lỗi gốc: API chỉ nhận liên kết tới một Party khác (ToPartyId bắt buộc) trong khi màn hình nhập thân nhân
/// tự do (họ tên, SĐT, CCCD, nghề nghiệp, địa chỉ, cờ bảo trợ / liên hệ khẩn cấp / giám hộ). Bảng
/// Party_PartyRelationships đã có đủ cột (migration 0015/0037) nhưng domain + DTO chưa nối.
/// </summary>
public class PartyExternalRelativeTests
{
    [Fact]
    public void AddExternalRelative_StoresAllDetails_WithoutLinkedParty()
    {
        var party = new Party(PartyType.Person, "STU-1");

        party.AddExternalRelative(new PartyRelativeInfo("Father", " Trần Đình Thắng ", "0866141627", "thang.tran74@gmail.com",
            "042074123456", "Kỹ sư xây dựng", "Xóm 3, thôn Hòa Bình, Xã Hương Đô, Tỉnh Hà Tĩnh",
            IsEmergencyContact: true, IsLegalGuardian: false, IsFinancialSponsor: true, Notes: "Người bảo lãnh chính"));

        var rel = party.Relationships.Should().ContainSingle().Subject;
        rel.ToPartyId.Should().BeNull();
        rel.RelationshipType.Should().Be("Father");
        rel.RelatedPersonName.Should().Be("Trần Đình Thắng");
        rel.PhoneNumber.Should().Be("0866141627");
        rel.Email.Should().Be("thang.tran74@gmail.com");
        rel.NationalId.Should().Be("042074123456");
        rel.Occupation.Should().Be("Kỹ sư xây dựng");
        rel.Address.Should().Contain("Hà Tĩnh");
        rel.IsFinancialSponsor.Should().BeTrue();
        rel.IsEmergencyContact.Should().BeTrue();
        rel.IsLegalGuardian.Should().BeFalse();
        rel.Notes.Should().Be("Người bảo lãnh chính");
        rel.IsActive.Should().BeTrue();
    }

    [Fact]
    public void AddExternalRelative_SameTypeAndName_UpdatesInsteadOfDuplicating()
    {
        var party = new Party(PartyType.Person, "STU-2");
        party.AddExternalRelative(new PartyRelativeInfo("Mother", "Đặng Kim Mai", "0584373262", null, null, null, null, true, false, false, null));

        party.AddExternalRelative(new PartyRelativeInfo("mother", "đặng kim mai", "0912888999", null, null, "Y tá", null, true, false, false, null));

        var rel = party.Relationships.Should().ContainSingle().Subject;
        rel.PhoneNumber.Should().Be("0912888999");
        rel.Occupation.Should().Be("Y tá");
    }

    [Fact]
    public void AddExternalRelative_RequiresName()
    {
        var party = new Party(PartyType.Person, "STU-3");
        var act = () => party.AddExternalRelative(new PartyRelativeInfo("Father", "  ", null, null, null, null, null, false, false, false, null));
        act.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void Validator_AcceptsFreeTextRelative_AndRejectsMissingTarget()
    {
        var v = new AddPartyRelationshipValidator();

        v.Validate(new AddPartyRelationshipRequest { RelationshipType = "Father", RelatedPersonName = "Trần Đình Thắng" })
            .IsValid.Should().BeTrue();
        v.Validate(new AddPartyRelationshipRequest { RelationshipType = "Father", ToPartyId = Guid.NewGuid() })
            .IsValid.Should().BeTrue();
        v.Validate(new AddPartyRelationshipRequest { RelationshipType = "Father" })
            .IsValid.Should().BeFalse();
    }
}
