using System.Text.Json;
using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test cho lỗi: một dòng batch có ngày không hợp lệ làm HỎNG TOÀN BỘ request.
///
/// Lỗi gốc: `StudentBatchRowRequest.DateOfBirth` khai báo kiểu `DateTime?`.
/// System.Text.Json deserialize trong lúc MVC model binding, nên một giá trị
/// không parse được (vd "not-a-date") ném `JsonException` => MVC ghi lỗi ModelState
/// cho CẢ body => request bị từ chối 400 TRƯỚC khi vào controller.
/// Điều này phá vỡ BR12/BR13 (mỗi dòng là 1 transaction độc lập => partial success):
/// chỉ cần MỘT dòng sai thì các dòng hợp lệ khác cũng không được tạo.
///
/// Hành vi đúng theo contract:
/// - Body luôn deserialize được (không có JsonException khi một dòng sai).
/// - Dòng sai ngày trả về lỗi riêng trong `results[]` (errorCode VALIDATION_ERROR,
///   fieldErrors trỏ đúng field "dateOfBirth"), các dòng hợp lệ vẫn thành công.
/// - Payload đơn bản ghi (POST /api/v1/students) giữ nguyên: ngày sai vẫn là lỗi 400.
/// </summary>
public class StudentDirectoryBatchDateDeserializationTests
{
    /// <summary>
    /// Tuỳ chọn JSON giống hệt MVC input formatter mặc định của ASP.NET Core
    /// (camelCase + case-insensitive).
    /// </summary>
    private static readonly JsonSerializerOptions MvcJsonOptions = new(JsonSerializerDefaults.Web);

    private const string BatchWithInvalidDateJson = """
    {
      "idempotencyKey": "11111111-2222-3333-4444-555555555555",
      "rows": [
        {
          "rowIndex": 0,
          "firstName": "Batch",
          "lastName": "Test One",
          "dateOfBirth": "1998-01-15",
          "phoneNumber": "0911222333",
          "legalEntityId": "c0000000-0000-0000-0000-000000000001"
        },
        {
          "rowIndex": 1,
          "firstName": "Batch",
          "lastName": "Test Two",
          "dateOfBirth": "not-a-date",
          "legalEntityId": "c0000000-0000-0000-0000-000000000001"
        }
      ]
    }
    """;

    [Fact]
    public void BatchRequest_WithInvalidDateInOneRow_DeserializesWithoutThrowing()
    {
        // Trước fix: JsonException ("The JSON value could not be converted to
        // System.Nullable`1[System.DateTime]") => MVC trả 400 cho toàn bộ batch.
        Action act = () => JsonSerializer.Deserialize<StudentBatchRequest>(BatchWithInvalidDateJson, MvcJsonOptions);

        act.Should().NotThrow(because:
            "một dòng batch sai KHÔNG được làm hỏng deserialization của cả body (BR12/BR13)");

        var request = JsonSerializer.Deserialize<StudentBatchRequest>(BatchWithInvalidDateJson, MvcJsonOptions);

        request.Should().NotBeNull();
        request!.Rows.Should().HaveCount(2);
        request.Rows[0].FirstName.Should().Be("Batch");
        request.Rows[1].FirstName.Should().Be("Batch");
    }

    [Fact]
    public void BatchRequest_WithVietnameseDateFormat_IsAccepted()
    {
        const string json = """
        {
          "idempotencyKey": "22222222-2222-3333-4444-555555555555",
          "rows": [
            {
              "rowIndex": 0,
              "firstName": "Batch",
              "lastName": "Test VN Date",
              "dateOfBirth": "15/01/1998",
              "lastContactDate": "20/02/2026 10:30",
              "legalEntityId": "c0000000-0000-0000-0000-000000000001"
            }
          ]
        }
        """;

        var request = JsonSerializer.Deserialize<StudentBatchRequest>(json, MvcJsonOptions);

        request.Should().NotBeNull();
        request!.Rows.Should().HaveCount(1);
    }

    [Fact]
    public void SingleStudentRequest_WithInvalidDate_StillThrowsJsonException()
    {
        // Bảo toàn hành vi của API đơn bản ghi: ngày sai => lỗi 400 bình thường.
        const string json = """
        {
          "firstName": "Single",
          "lastName": "Test",
          "dateOfBirth": "not-a-date",
          "legalEntityId": "c0000000-0000-0000-0000-000000000001"
        }
        """;

        Action act = () => JsonSerializer.Deserialize<CreateStudentDirectoryRequest>(json, MvcJsonOptions);

        act.Should().Throw<JsonException>(because:
            "payload đơn bản ghi không được nuốt lỗi ngày sai - phải là lỗi validation 400 thông thường");
    }
}
