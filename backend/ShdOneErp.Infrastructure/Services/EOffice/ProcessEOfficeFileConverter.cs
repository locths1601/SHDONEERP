using System.Diagnostics;
using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Chuyển tệp sang bản xem bằng chương trình cài trên máy chủ SHD (ADR-014), không gửi tệp ra ngoài:
///  - Office (DOC/DOCX, XLS/XLSX, PPT/PPTX, ODF) → PDF bằng LibreOffice headless (<c>EOffice:Conversion:LibreOfficePath</c>).
///  - Video lạ định dạng → MP4 H.264/AAC (faststart, phát dần) + ảnh bìa JPG bằng FFmpeg (<c>EOffice:Conversion:FfmpegPath</c>).
///  - HEIC/HEIF → JPG bằng FFmpeg.
/// Chưa cấu hình đường dẫn, hoặc tệp chương trình không tồn tại, thì nhóm tệp đó coi như chưa có bộ chuyển đổi.
/// Tham số truyền bằng danh sách đối số (không qua shell); quá thời gian thì dừng cả cây tiến trình.
/// </summary>
public class ProcessEOfficeFileConverter : IEOfficeFileConverter
{
    public const string LibreOfficePathKey = "EOffice:Conversion:LibreOfficePath";
    public const string FfmpegPathKey = "EOffice:Conversion:FfmpegPath";
    public const string WorkPathKey = "EOffice:Conversion:WorkPath";
    public const string OfficeTimeoutKey = "EOffice:Conversion:OfficeTimeoutSeconds";
    public const string VideoTimeoutKey = "EOffice:Conversion:VideoTimeoutSeconds";

    private readonly string? _libreOffice;
    private readonly string? _ffmpeg;
    private readonly string _workRoot;
    private readonly TimeSpan _officeTimeout;
    private readonly TimeSpan _videoTimeout;

    public ProcessEOfficeFileConverter(IConfiguration configuration)
    {
        _libreOffice = ExistingFile(configuration[LibreOfficePathKey]);
        _ffmpeg = ExistingFile(configuration[FfmpegPathKey]);
        var work = configuration[WorkPathKey];
        _workRoot = Path.GetFullPath(!string.IsNullOrWhiteSpace(work) ? work : Path.Combine(AppContext.BaseDirectory, "storage", "eoffice-conversion"));
        _officeTimeout = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(OfficeTimeoutKey, 300), 30, 3600));
        _videoTimeout = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(VideoTimeoutKey, 1800), 60, 6 * 3600));
    }

    public bool IsAvailableFor(string kind) => kind switch
    {
        EOfficeFileKinds.Office => _libreOffice != null,
        EOfficeFileKinds.Video or EOfficeFileKinds.Image => _ffmpeg != null,
        _ => false
    };

    public async Task<EOfficeConversionResult> ConvertAsync(Stream original, string extension, string kind, CancellationToken ct = default)
    {
        if (!IsAvailableFor(kind))
            throw new EOfficeConversionException(EOfficePreviewProcessor.ConverterMissingCode, $"Máy chủ chưa cài chương trình chuyển đổi cho tệp {kind}.");

        var workDir = Path.Combine(_workRoot, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(workDir);
        try
        {
            var safeExtension = extension.StartsWith('.') && extension.Length <= 10 && extension.Skip(1).All(char.IsLetterOrDigit) ? extension : ".bin";
            var input = Path.Combine(workDir, "input" + safeExtension);
            await using (var file = File.Create(input))
                await original.CopyToAsync(file, ct);

            var result = kind switch
            {
                EOfficeFileKinds.Office => await ConvertOfficeAsync(input, workDir, ct),
                EOfficeFileKinds.Video => await ConvertVideoAsync(input, workDir, ct),
                EOfficeFileKinds.Image => await ConvertImageAsync(input, workDir, ct),
                _ => throw new EOfficeConversionException("NOT_SUPPORTED", "Nhóm tệp không có bản xem.")
            };
            return result;
        }
        catch
        {
            DeleteQuietly(workDir);
            throw;
        }
    }

    private async Task<EOfficeConversionResult> ConvertOfficeAsync(string input, string workDir, CancellationToken ct)
    {
        // Hồ sơ người dùng LibreOffice riêng cho mỗi lần chạy: nhiều lần chuyển song song không khoá lẫn nhau.
        var profile = new Uri(Path.Combine(workDir, "lo-profile")).AbsoluteUri;
        await RunAsync(_libreOffice!, new[]
        {
            $"-env:UserInstallation={profile}", "--headless", "--norestore", "--nologo", "--nodefault", "--nolockcheck",
            "--convert-to", "pdf", "--outdir", workDir, input
        }, _officeTimeout, ct);

        var pdf = Path.Combine(workDir, Path.GetFileNameWithoutExtension(input) + ".pdf");
        if (!File.Exists(pdf) || new FileInfo(pdf).Length == 0)
            throw new EOfficeConversionException("NO_OUTPUT", "LibreOffice không tạo được tệp PDF.");
        return Result(workDir, pdf, "application/pdf", null);
    }

    private async Task<EOfficeConversionResult> ConvertVideoAsync(string input, string workDir, CancellationToken ct)
    {
        var mp4 = Path.Combine(workDir, "preview.mp4");
        await RunAsync(_ffmpeg!, new[]
        {
            "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", input,
            "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
            "-vf", "scale='min(1920,iw)':-2", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", mp4
        }, _videoTimeout, ct);
        if (!File.Exists(mp4) || new FileInfo(mp4).Length == 0)
            throw new EOfficeConversionException("NO_OUTPUT", "FFmpeg không tạo được tệp MP4.");

        var poster = await TryPosterAsync(mp4, workDir, ct);
        return Result(workDir, mp4, "video/mp4", poster);
    }

    private async Task<EOfficeConversionResult> ConvertImageAsync(string input, string workDir, CancellationToken ct)
    {
        var jpg = Path.Combine(workDir, "preview.jpg");
        await RunAsync(_ffmpeg!, new[] { "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", input, "-frames:v", "1", "-q:v", "3", jpg },
            _officeTimeout, ct);
        if (!File.Exists(jpg) || new FileInfo(jpg).Length == 0)
            throw new EOfficeConversionException("NO_OUTPUT", "FFmpeg không tạo được ảnh JPG.");
        return Result(workDir, jpg, "image/jpeg", null);
    }

    /// <summary>Ảnh bìa ở giây thứ 1 (video ngắn hơn thì khung đầu). Không có ảnh bìa vẫn coi là chuyển đổi thành công.</summary>
    private async Task<string?> TryPosterAsync(string video, string workDir, CancellationToken ct)
    {
        var poster = Path.Combine(workDir, "poster.jpg");
        foreach (var seek in new[] { "1", "0" })
        {
            try
            {
                await RunAsync(_ffmpeg!, new[]
                {
                    "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss", seek, "-i", video, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", poster
                }, TimeSpan.FromMinutes(2), ct);
                if (File.Exists(poster) && new FileInfo(poster).Length > 0) return poster;
            }
            catch (EOfficeConversionException)
            {
                // thử vị trí khác
            }
        }
        return null;
    }

    private static EOfficeConversionResult Result(string workDir, string preview, string contentType, string? poster)
        => new(File.OpenRead(preview), contentType, poster == null ? null : File.OpenRead(poster), () =>
        {
            DeleteQuietly(workDir);
            return ValueTask.CompletedTask;
        });

    internal static async Task RunAsync(string executable, IReadOnlyList<string> arguments, TimeSpan timeout, CancellationToken ct)
    {
        var info = new ProcessStartInfo(executable)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardError = true,
            RedirectStandardOutput = true
        };
        foreach (var argument in arguments) info.ArgumentList.Add(argument);

        using var process = new Process { StartInfo = info };
        if (!process.Start()) throw new EOfficeConversionException("START_FAILED", "Không chạy được chương trình chuyển đổi.");
        var stderr = process.StandardError.ReadToEndAsync(CancellationToken.None);
        _ = process.StandardOutput.ReadToEndAsync(CancellationToken.None);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(timeout);
        try
        {
            await process.WaitForExitAsync(timeoutCts.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(entireProcessTree: true); }
            catch (InvalidOperationException) { /* đã thoát */ }
            if (ct.IsCancellationRequested) throw;
            throw new EOfficeConversionException("TIMEOUT", $"Chuyển đổi quá {timeout.TotalMinutes:0} phút.");
        }

        if (process.ExitCode != 0)
        {
            var error = (await stderr).Trim();
            throw new EOfficeConversionException("CONVERTER_ERROR",
                $"Chương trình chuyển đổi báo lỗi (mã {process.ExitCode}){(error.Length > 0 ? ": " + error[..Math.Min(error.Length, 300)] : "")}");
        }
    }

    private static string? ExistingFile(string? path)
        => !string.IsNullOrWhiteSpace(path) && File.Exists(path.Trim()) ? Path.GetFullPath(path.Trim()) : null;

    private static void DeleteQuietly(string dir)
    {
        try
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
