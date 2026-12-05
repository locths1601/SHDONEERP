using FluentAssertions;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// Regression (QA 22/11/2026 — BUG-ID-02): "Hồ sơ du học 360° › Giấy tờ định danh › Bổ sung giấy tờ" cho CCCD / hộ chiếu
/// ĐÃ CÓ (tạo từ form học viên, chưa có ngày cấp / nơi cấp) báo "thành công" nhưng KHÔNG lưu ngày cấp, ngày hết hạn, nơi cấp.
/// Lỗi gốc: Party.AddIdentification gặp giấy tờ trùng loại + số thì bỏ qua toàn bộ thông tin bổ sung.
/// Hành vi đúng: cập nhật các thông tin được cung cấp; giá trị không cung cấp (null) giữ nguyên.
/// </summary>
public class PartyIdentificationSupplementTests
{
    [Fact]
    public void AddIdentification_SameTypeAndNumber_SupplementsIssueExpiryAndAuthority()
    {
        var party = new Party(PartyType.Person, "STU-1");
        party.AddIdentification("CitizenId", "042303634267");

        party.AddIdentification("citizenid", " 042303634267 ", new DateTime(2024, 11, 18), new DateTime(2028, 2, 20),
            "Cục Cảnh sát quản lý hành chính về trật tự xã hội");

        party.Identifications.Should().ContainSingle();
        var id = party.Identifications.Single();
        id.IssueDate.Should().Be(new DateTime(2024, 11, 18));
        id.ExpiryDate.Should().Be(new DateTime(2028, 2, 20));
        id.IssuingAuthority.Should().Be("Cục Cảnh sát quản lý hành chính về trật tự xã hội");
    }

    [Fact]
    public void AddIdentification_SameTypeAndNumber_WithoutDetails_KeepsExistingDetails()
    {
        var party = new Party(PartyType.Person, "STU-2");
        party.AddIdentification("Passport", "C3766182", new DateTime(2025, 12, 10), new DateTime(2035, 12, 9), "Cục Quản lý xuất nhập cảnh");

        party.AddIdentification("Passport", "C3766182");

        var id = party.Identifications.Single();
        id.IssueDate.Should().Be(new DateTime(2025, 12, 10));
        id.ExpiryDate.Should().Be(new DateTime(2035, 12, 9));
        id.IssuingAuthority.Should().Be("Cục Quản lý xuất nhập cảnh");
    }
}
