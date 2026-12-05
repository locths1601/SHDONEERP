using System.Reflection;
using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test (QA 19/11/2026 — BUG-STU-01): "Xem nhanh 360" và form sửa hồ sơ học viên
/// hiển thị trống Ngày nhập học / Trạng thái / Mốc hồ sơ / Kỳ nhập học / Trường / Visa / Ngày bay /
/// Hộ chiếu dù CSDL có dữ liệu.
///
/// Lỗi gốc: sp_Student_Directory_GetByPartyId / _GetQuickView360 trả đủ các cột (migration 0039–0041)
/// nhưng hàng map nội bộ <c>StudentDirectoryDetailRow</c> không khai báo thuộc tính tương ứng nên
/// executor bỏ qua cột => DTO = null. Hệ quả nặng: form sửa gửi ReplaceTrackingFields = true với giá
/// trị null => lưu hồ sơ XOÁ MẤT kết quả visa, ngày bay, kỳ nhập học, trường mục tiêu.
///
/// Test đảm bảo mọi thuộc tính của hàng map đều được chuyển sang DTO, và các cột kế hoạch du học
/// bắt buộc phải có trên hàng map.
/// </summary>
public class StudentDetailRowMappingTests
{
    private static readonly Type RowType = typeof(StudentDirectoryReadService).Assembly
        .GetType("ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.StudentDirectoryDetailRow", throwOnError: true)!;

    private static readonly string[] PlanningColumns =
    {
        "EnrollmentDate", "TrainingStatusItemId", "TrainingStatusName", "DossierMilestoneItemId",
        "DossierMilestoneName", "DossierMilestoneChangedAtUtc", "HighSchoolAbsentDays", "IntakeTermItemId",
        "IntakeTermName", "TargetSchoolItemId", "TargetSchoolName", "VisaResult", "VisaResultDate",
        "DepartureDate", "PassportNumber", "PassportExpiryDate",
    };

    [Fact]
    public void DetailRow_Should_Declare_All_Planning_Columns_Returned_By_Sp()
    {
        var names = RowType.GetProperties().Select(p => p.Name).ToHashSet();

        names.Should().Contain(PlanningColumns);
    }

    [Fact]
    public void ToDetailDto_Should_Copy_Every_Row_Property_That_Exists_On_Dto()
    {
        var row = Activator.CreateInstance(RowType)!;
        var dtoProps = typeof(StudentDirectoryDetailDto).GetProperties().ToDictionary(p => p.Name);

        // Gán giá trị khác mặc định cho từng thuộc tính đơn giản của hàng
        var expected = new Dictionary<string, object>();
        foreach (var p in RowType.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(p => p.CanWrite))
        {
            var value = SampleValue(Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType);
            if (value is null) continue;
            p.SetValue(row, value);
            if (dtoProps.TryGetValue(p.Name, out var dp) && (Nullable.GetUnderlyingType(dp.PropertyType) ?? dp.PropertyType) == value.GetType())
                expected[p.Name] = value;
        }

        var dto = (StudentDirectoryDetailDto)RowType.GetMethod("ToDetailDto")!.Invoke(row, null)!;

        foreach (var (name, value) in expected)
            dtoProps[name].GetValue(dto).Should().Be(value, $"cột {name} phải được map sang DTO");
        expected.Keys.Should().Contain(PlanningColumns);
    }

    private static object? SampleValue(Type t) =>
        t == typeof(string) ? "x" :
        t == typeof(Guid) ? Guid.Parse("11111111-2222-3333-4444-555555555555") :
        t == typeof(DateTime) ? new DateTime(2027, 3, 1) :
        t == typeof(int) ? 7 :
        t == typeof(decimal) ? 8.5m :
        null;
}
