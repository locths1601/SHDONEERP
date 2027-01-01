using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

public sealed class DocumentTypeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Abbreviation { get; set; }
    public bool ForIncoming { get; set; }
    public bool ForOutgoing { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class SaveDocumentTypeRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Abbreviation { get; set; }
    public bool ForIncoming { get; set; } = true;
    public bool ForOutgoing { get; set; } = true;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }

    public DocumentTypeValues ToValues() => new(Name, Abbreviation, ForIncoming, ForOutgoing, SortOrder, IsActive);
}

public sealed class DocumentBookDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsDefault { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class SaveDocumentBookRequest
{
    public Guid LegalEntityId { get; set; }
    public string Kind { get; set; } = DocumentBookKinds.Incoming;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsDefault { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }

    public DocumentBookValues ToValues() => new(Name, SortOrder, IsActive);
}

public interface IDocumentSetupReader
{
    Task<IReadOnlyList<DocumentTypeDto>> GetTypesAsync(bool includeInactive, CancellationToken ct = default);
    Task<IReadOnlyList<DocumentBookDto>> GetBooksAsync(Guid userId, bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default);
}

public interface IDocumentSetupService
{
    Task<IReadOnlyList<DocumentTypeDto>> GetTypesAsync(bool includeInactive, CancellationToken ct = default);
    Task<Result<Guid>> CreateTypeAsync(SaveDocumentTypeRequest request, CancellationToken ct = default);
    Task<Result> UpdateTypeAsync(Guid id, SaveDocumentTypeRequest request, CancellationToken ct = default);

    Task<IReadOnlyList<DocumentBookDto>> GetBooksAsync(bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default);
    Task<Result<Guid>> CreateBookAsync(SaveDocumentBookRequest request, CancellationToken ct = default);
    Task<Result> UpdateBookAsync(Guid id, SaveDocumentBookRequest request, CancellationToken ct = default);
    /// <summary>Tạo sổ mặc định còn thiếu (VBDEN / VBDI / VBNB) cho pháp nhân — dùng cho pháp nhân tạo sau migration 0210.</summary>
    Task<Result<int>> CreateDefaultBooksAsync(Guid legalEntityId, CancellationToken ct = default);
}

/// <summary>
/// Thiết lập Văn thư (EO-02). Loại văn bản dùng chung toàn SHD: cần <c>eoffice.setting.manage</c> ở phạm vi toàn hệ thống.
/// Sổ văn bản theo pháp nhân: cần <c>eoffice.setting.manage</c> tại pháp nhân của sổ.
/// </summary>
public sealed class DocumentSetupService : IDocumentSetupService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IDocumentSetupReader _reader;

    public DocumentSetupService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IDocumentSetupReader reader)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
    }

    private Task<bool> CanManageAsync(Guid? legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, _currentUser.UserId, EOfficePermissions.SettingManage, legalEntityId, ct);

    // ------------------------------------------------------------------ loại văn bản

    public Task<IReadOnlyList<DocumentTypeDto>> GetTypesAsync(bool includeInactive, CancellationToken ct = default)
        => _reader.GetTypesAsync(includeInactive, ct);

    private const string GlobalTypeMessage = "Loại văn bản dùng chung toàn hệ thống: cần quyền eoffice.setting.manage ở phạm vi toàn hệ thống.";

    public async Task<Result<Guid>> CreateTypeAsync(SaveDocumentTypeRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(null, ct)) return Result<Guid>.Fail("FORBIDDEN", GlobalTypeMessage);
        return await Guard(async () =>
        {
            var type = new EOfficeDocumentType(request.Code, request.ToValues());
            if (await _context.EOfficeDocumentTypes.AnyAsync(t => t.Code == type.Code, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã loại {type.Code} đã tồn tại.");
            _context.EOfficeDocumentTypes.Add(type);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(type.Id, "Đã thêm loại văn bản.");
        });
    }

    public async Task<Result> UpdateTypeAsync(Guid id, SaveDocumentTypeRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(null, ct)) return Result.Fail("FORBIDDEN", GlobalTypeMessage);
        var type = await _context.EOfficeDocumentTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type == null) return Result.Fail("NOT_FOUND", "Không tìm thấy loại văn bản.");
        var conflict = EOfficeConcurrency.Check(type.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;
        return await Guard(async () =>
        {
            // Văn bản đã vào sổ / đã cấp số giữ số ký hiệu đã lưu; đổi chữ viết tắt chỉ áp dụng cho lần cấp số sau.
            type.Update(request.ToValues());
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu loại văn bản.");
        });
    }

    // ------------------------------------------------------------------ sổ văn bản

    public async Task<IReadOnlyList<DocumentBookDto>> GetBooksAsync(bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? await _reader.GetBooksAsync(me, manageOnly, includeInactive, legalEntityId, ct)
            : Array.Empty<DocumentBookDto>();

    public async Task<Result<Guid>> CreateBookAsync(SaveDocumentBookRequest request, CancellationToken ct = default)
    {
        var me = _currentUser.UserId;
        if (request.LegalEntityId == Guid.Empty || !await CanManageAsync(request.LegalEntityId, ct))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.SettingManage} tại pháp nhân này.");
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        return await Guard(async () =>
        {
            var book = new EOfficeDocumentBook(request.LegalEntityId, request.Kind, request.Code, request.ToValues(), me);
            if (await _context.EOfficeDocumentBooks.AnyAsync(b => b.LegalEntityId == book.LegalEntityId && b.Code == book.Code, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Pháp nhân đã có sổ mã {book.Code}.");
            var currentDefault = await DefaultOfAsync(book.LegalEntityId, book.Kind, ct);
            // Nhóm chưa có sổ mặc định thì sổ đầu tiên đang dùng là mặc định.
            var makeDefault = book.IsActive && (request.IsDefault || currentDefault == null);
            _context.EOfficeDocumentBooks.Add(book);
            await SwitchDefaultAsync(currentDefault, makeDefault ? book : null, me, ct);
            return Result<Guid>.Ok(book.Id, "Đã thêm sổ văn bản.");
        });
    }

    public async Task<Result> UpdateBookAsync(Guid id, SaveDocumentBookRequest request, CancellationToken ct = default)
    {
        var me = _currentUser.UserId;
        var book = await _context.EOfficeDocumentBooks.FirstOrDefaultAsync(b => b.Id == id, ct);
        if (book == null || !await CanManageAsync(book.LegalEntityId, ct))
            return Result.Fail("NOT_FOUND", "Không tìm thấy sổ hoặc bạn không có quyền thiết lập tại pháp nhân này.");
        if (request.LegalEntityId != Guid.Empty && request.LegalEntityId != book.LegalEntityId)
            return Result.Fail("DOCUMENT_BOOK_LOCKED", "Không đổi được pháp nhân của sổ đã tạo.");
        if (!string.IsNullOrEmpty(request.Kind) && request.Kind != book.Kind)
            return Result.Fail("DOCUMENT_BOOK_LOCKED", "Không đổi được nhóm của sổ đã tạo.");
        var conflict = EOfficeConcurrency.Check(book.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;
        if (book.IsDefault && !request.IsDefault)
            return Result.Fail("DOCUMENT_DEFAULT_BOOK_REQUIRED", "Mỗi nhóm cần một sổ mặc định. Đặt sổ khác của nhóm này làm mặc định thay cho sổ này.");

        return await Guard(async () =>
        {
            book.Update(request.ToValues(), me);
            var currentDefault = book.IsDefault ? null : await DefaultOfAsync(book.LegalEntityId, book.Kind, ct);
            await SwitchDefaultAsync(currentDefault, request.IsDefault && !book.IsDefault ? book : null, me, ct);
            return Result.Ok("Đã lưu sổ văn bản.");
        });
    }

    public async Task<Result<int>> CreateDefaultBooksAsync(Guid legalEntityId, CancellationToken ct = default)
    {
        var me = _currentUser.UserId;
        if (legalEntityId == Guid.Empty || !await CanManageAsync(legalEntityId, ct))
            return Result<int>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.SettingManage} tại pháp nhân này.");
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId, ct))
            return Result<int>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        return await Guard(async () =>
        {
            var existing = await _context.EOfficeDocumentBooks.Where(b => b.LegalEntityId == legalEntityId)
                .Select(b => new { b.Kind, b.Code, b.IsDefault }).ToListAsync(ct);
            var created = 0;
            foreach (var (kind, code, name, sort) in EOfficeDocumentBook.Defaults)
            {
                if (existing.Any(b => b.Code == code || (b.Kind == kind && b.IsDefault))) continue;
                var book = new EOfficeDocumentBook(legalEntityId, kind, code, new DocumentBookValues(name, sort, true), me);
                book.MakeDefault(me);
                _context.EOfficeDocumentBooks.Add(book);
                created++;
            }
            if (created > 0) await _context.SaveChangesAsync(ct);
            return Result<int>.Ok(created, created > 0 ? $"Đã tạo {created} sổ mặc định." : "Pháp nhân đã đủ sổ mặc định.");
        });
    }

    private Task<EOfficeDocumentBook?> DefaultOfAsync(Guid legalEntityId, string kind, CancellationToken ct)
        => _context.EOfficeDocumentBooks.FirstOrDefaultAsync(b => b.LegalEntityId == legalEntityId && b.Kind == kind && b.IsDefault, ct);

    /// <summary>
    /// Lưu thay đổi; nếu đổi sổ mặc định thì bỏ cờ của sổ cũ và lưu trước, rồi mới đặt sổ mới, trong một transaction
    /// (chỉ mục duy nhất "một sổ mặc định mỗi nhóm" được kiểm theo từng câu lệnh).
    /// </summary>
    private async Task SwitchDefaultAsync(EOfficeDocumentBook? oldDefault, EOfficeDocumentBook? newDefault, Guid? me, CancellationToken ct)
    {
        if (newDefault == null || oldDefault == null || oldDefault.Id == newDefault.Id)
        {
            newDefault?.MakeDefault(me);
            await _context.SaveChangesAsync(ct);
            return;
        }

        // Ứng dụng bật thử lại khi lỗi kết nối: transaction tự mở phải chạy trong execution strategy.
        var strategy = _context.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            var ownsTx = _context.Database.CurrentTransaction == null && _context.Database.ProviderName != "Microsoft.EntityFrameworkCore.InMemory";
            await using var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;
            oldDefault.ClearDefault(me);
            await _context.SaveChangesAsync(ct);
            newDefault.MakeDefault(me);
            await _context.SaveChangesAsync(ct);
            if (tx != null) await tx.CommitAsync(ct);
        });
    }

    private static async Task<Result> Guard(Func<Task<Result>> action)
    {
        try { return await action(); }
        catch (Exception ex) when (Translate(ex) is { } e) { return Result.Fail(e.Code, e.Message); }
    }

    private static async Task<Result<T>> Guard<T>(Func<Task<Result<T>>> action)
    {
        try { return await action(); }
        catch (Exception ex) when (Translate(ex) is { } e) { return Result<T>.Fail(e.Code, e.Message); }
    }

    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => (EOfficeConcurrency.ConflictCode,
            "Sổ hoặc loại văn bản vừa được người khác thay đổi (trùng mã hoặc trùng sổ mặc định). Tải lại để xem dữ liệu mới nhất."),
        _ => null
    };
}
