using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Kho tạm các phần tệp đang tải, trên đĩa máy chủ: <c>{gốc}/{uploadId}/{index}.chunk</c>.
/// Gốc lấy từ <c>EOffice:UploadTempPath</c>, mặc định <c>storage/eoffice-uploads</c> cạnh ứng dụng.
/// Mỗi phần ghi ra tệp <c>.part</c> rồi mới đổi tên, nên phần đang ghi dở (mất mạng) không bao giờ được tính là đã nhận.
/// </summary>
public class LocalEOfficeUploadChunkStore : IEOfficeUploadChunkStore
{
    private const string ChunkExtension = ".chunk";
    private readonly string _root;

    public LocalEOfficeUploadChunkStore(IConfiguration configuration)
    {
        var configured = configuration["EOffice:UploadTempPath"];
        _root = Path.GetFullPath(!string.IsNullOrWhiteSpace(configured)
            ? configured
            : Path.Combine(AppContext.BaseDirectory, "storage", "eoffice-uploads"));
        Directory.CreateDirectory(_root);
    }

    public async Task<bool> WriteChunkAsync(Guid uploadId, int index, Stream content, long expectedBytes, CancellationToken ct = default)
    {
        if (index < 0) return false;
        var dir = SessionDir(uploadId);
        Directory.CreateDirectory(dir);
        var final = Path.Combine(dir, index + ChunkExtension);
        var temp = Path.Combine(dir, $"{index}.{Guid.NewGuid():N}.part");

        long total = 0;
        try
        {
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var buffer = new byte[81920];
                int read;
                while ((read = await content.ReadAsync(buffer, ct)) > 0)
                {
                    total += read;
                    if (total > expectedBytes) break;
                    await file.WriteAsync(buffer.AsMemory(0, read), ct);
                }
            }

            if (total != expectedBytes)
            {
                File.Delete(temp);
                return false;
            }

            File.Move(temp, final, overwrite: true);
            return true;
        }
        catch
        {
            if (File.Exists(temp)) File.Delete(temp);
            throw;
        }
    }

    public Task<IReadOnlyList<int>> ListChunksAsync(Guid uploadId, CancellationToken ct = default)
    {
        var dir = SessionDir(uploadId);
        IReadOnlyList<int> list = !Directory.Exists(dir)
            ? Array.Empty<int>()
            : Directory.EnumerateFiles(dir, "*" + ChunkExtension)
                .Select(f => int.TryParse(Path.GetFileNameWithoutExtension(f), out var i) ? i : -1)
                .Where(i => i >= 0)
                .OrderBy(i => i)
                .ToList();
        return Task.FromResult(list);
    }

    public async Task<Stream> OpenAssembledAsync(Guid uploadId, int totalChunks, CancellationToken ct = default)
    {
        var dir = SessionDir(uploadId);
        var assembled = Path.Combine(dir, $"assembled.{Guid.NewGuid():N}.tmp");
        await using (var output = new FileStream(assembled, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
        {
            for (var i = 0; i < totalChunks; i++)
            {
                await using var chunk = new FileStream(Path.Combine(dir, i + ChunkExtension), FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
                await chunk.CopyToAsync(output, ct);
            }
        }

        return new FileStream(assembled, FileMode.Open, FileAccess.Read, FileShare.None, 81920,
            FileOptions.Asynchronous | FileOptions.DeleteOnClose);
    }

    public Task DeleteAsync(Guid uploadId, CancellationToken ct = default)
    {
        var dir = SessionDir(uploadId);
        try
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
        catch (IOException)
        {
            // Tệp ghép còn đang mở ở yêu cầu khác: để lần dọn sau xoá.
        }

        return Task.CompletedTask;
    }

    private string SessionDir(Guid uploadId) => Path.Combine(_root, uploadId.ToString("N"));
}
