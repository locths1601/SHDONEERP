using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Infrastructure.Services.StudentDirectory;

/// <summary>
/// Cấu hình upload tài liệu cho hồ sơ học viên (BR08).
/// Đọc từ appsettings.json theo khoá: DocumentUpload:StudentProfile
///
///   "DocumentUpload": {
///     "StudentProfile": {
///       "MaxFileSizeBytes": 10485760,
///       "MaxFilesPerRequest": 10,
///       "AllowedExtensions": [ ".doc", ".docx", ".pdf" ]
///     }
///   }
/// </summary>
public class StudentDirectoryUploadOptions : IStudentDirectoryUploadOptions
{
    /// <summary>Khoá cấu hình trong appsettings.json.</summary>
    private const string SectionName = "DocumentUpload:StudentProfile";

    /// <summary>Dung lượng tối đa mặc định: 10 MB.</summary>
    private const long DefaultMaxFileSizeBytes = 10 * 1024 * 1024;

    /// <summary>Số tệp tối đa mặc định cho 1 lần tải lên.</summary>
    private const int DefaultMaxFilesPerRequest = 10;

    /// <summary>Phần mở rộng mặc định được phép.</summary>
    private static readonly string[] DefaultAllowedExtensions = { ".doc", ".docx", ".pdf" };

    public StudentDirectoryUploadOptions(IConfiguration configuration)
    {
        var section = configuration.GetSection(SectionName);

        var maxFileSize = section.GetValue<long?>("MaxFileSizeBytes");
        MaxFileSizeBytes = maxFileSize is > 0 ? maxFileSize.Value : DefaultMaxFileSizeBytes;

        var maxFiles = section.GetValue<int?>("MaxFilesPerRequest");
        MaxFilesPerRequest = maxFiles is > 0 ? maxFiles.Value : DefaultMaxFilesPerRequest;

        var extensions = section.GetSection("AllowedExtensions").Get<string[]>();
        AllowedExtensions = extensions is { Length: > 0 }
            ? extensions
                .Where(e => !string.IsNullOrWhiteSpace(e))
                .Select(e => e.Trim().ToLowerInvariant())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray()
            : DefaultAllowedExtensions;
    }

    public long MaxFileSizeBytes { get; }

    public int MaxFilesPerRequest { get; }

    public IReadOnlyList<string> AllowedExtensions { get; }
}
