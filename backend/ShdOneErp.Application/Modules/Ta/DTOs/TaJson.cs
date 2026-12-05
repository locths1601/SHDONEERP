using System.Text.Json;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>Đọc cột JSON do SP trả về (vd. DaysJson, CardCountThresholdsJson) — dùng chung cho DTO của mọi khu vực TA.</summary>
internal static class TaJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static List<T> ParseList<T>(string? json)
        => string.IsNullOrWhiteSpace(json) ? new List<T>() : JsonSerializer.Deserialize<List<T>>(json, Options) ?? new List<T>();
}
