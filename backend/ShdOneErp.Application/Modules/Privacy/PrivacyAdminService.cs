using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Privacy;

namespace ShdOneErp.Application.Modules.Privacy;

/// <summary>
/// Quản trị sổ đồng ý (SCR-CRM-11): mục đích, thông báo bảo mật có phiên bản, ngưỡng tuổi, ghi sự kiện trực tiếp.
/// Quyền: privacy.consent.admin (thông báo theo pháp nhân; mục đích / ngưỡng mặc định cần quyền ở bất kỳ phạm vi).
/// Thao tác ghi audit (§6.7 "thao tác admin ghi Audit_SystemLogs").
/// </summary>
public class PrivacyAdminService : IPrivacyAdminService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IPrivacyConsentLedger _ledger;
    private readonly IAuditLogService? _audit;

    public PrivacyAdminService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IPrivacyConsentLedger ledger, IAuditLogService? audit = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _ledger = ledger;
        _audit = audit;
    }

    // =================================================================== MỤC ĐÍCH

    public async Task<Result<ConsentPurposeDto>> CreatePurposeAsync(SaveConsentPurposeRequest request, CancellationToken ct = default)
    {
        if (!await IsAdminAnyAsync(ct))
            return Fail<ConsentPurposeDto>("FORBIDDEN", "Quản lý mục đích cần quyền privacy.consent.admin.");
        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (await _context.PrvConsentPurposes.AnyAsync(p => p.Code == code, ct))
            return Fail<ConsentPurposeDto>("PRIVACY_PURPOSE_DUPLICATE", $"Mã mục đích {code} đã tồn tại.");
        PrvConsentPurpose purpose;
        try
        {
            purpose = new PrvConsentPurpose(code, request.Name, request.Description, request.LegalBasisNote, request.RequiresExplicitConsent,
                request.RequiresBrand, request.DisplayOrder, _currentUser.UserId);
            if (!request.IsActive)
                purpose.Update(request.Name, request.Description, request.LegalBasisNote, request.RequiresExplicitConsent, request.RequiresBrand,
                    request.DisplayOrder, false, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<ConsentPurposeDto>("VALIDATION_ERROR", ex.Message);
        }
        _context.PrvConsentPurposes.Add(purpose);
        await _context.SaveChangesAsync(ct);
        await AuditAsync("PRIVACY_PURPOSE_CREATE", "PrvConsentPurpose", purpose.Id, null, request, null, ct);
        return Result<ConsentPurposeDto>.Ok(Map(purpose), "Đã tạo mục đích.");
    }

    public async Task<Result<ConsentPurposeDto>> UpdatePurposeAsync(Guid id, SaveConsentPurposeRequest request, CancellationToken ct = default)
    {
        if (!await IsAdminAnyAsync(ct))
            return Fail<ConsentPurposeDto>("FORBIDDEN", "Quản lý mục đích cần quyền privacy.consent.admin.");
        var purpose = await _context.PrvConsentPurposes.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (purpose is null)
            return Fail<ConsentPurposeDto>("NOT_FOUND", "Không tìm thấy mục đích.");
        if (!CrmProgramService.RowVersionMatches(purpose.RowVersion, request.RowVersion))
            return Fail<ConsentPurposeDto>("CONCURRENCY_CONFLICT", "Mục đích đã bị người khác sửa, vui lòng tải lại.");
        var before = Map(purpose);
        try
        {
            // Mã mục đích bất biến (sự kiện cũ tham chiếu theo mã)
            purpose.Update(request.Name, request.Description, request.LegalBasisNote, request.RequiresExplicitConsent, request.RequiresBrand,
                request.DisplayOrder, request.IsActive, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<ConsentPurposeDto>("VALIDATION_ERROR", ex.Message);
        }
        var saved = await SaveAsync("Mục đích", ct);
        if (!saved.Success) return Fail<ConsentPurposeDto>(saved.ErrorCode!, saved.Message!);
        await AuditAsync("PRIVACY_PURPOSE_UPDATE", "PrvConsentPurpose", purpose.Id, before, request, null, ct);
        return Result<ConsentPurposeDto>.Ok(Map(purpose), "Đã cập nhật mục đích.");
    }

    // =================================================================== THÔNG BÁO BẢO MẬT

    public async Task<Result<PrivacyNoticeDto>> CreateNoticeAsync(SavePrivacyNoticeRequest request, CancellationToken ct = default)
    {
        if (!await IsAdminForAsync(request.LegalEntityId, ct))
            return Fail<PrivacyNoticeDto>("FORBIDDEN", "Soạn thông báo bảo mật cần quyền privacy.consent.admin ở pháp nhân này.");
        if (!await _context.LegalEntities.AnyAsync(l => l.Id == request.LegalEntityId && !l.IsDeleted, ct))
            return Fail<PrivacyNoticeDto>("VALIDATION_ERROR", "Pháp nhân không tồn tại.");

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code))
            return Fail<PrivacyNoticeDto>("VALIDATION_ERROR", "Nhập mã thông báo.");
        var versions = await _context.PrvPrivacyNotices.AsNoTracking()
            .Where(n => n.Code == code && n.LegalEntityId == request.LegalEntityId)
            .Select(n => new { n.VersionNo, n.Status }).ToListAsync(ct);
        if (versions.Any(v => v.Status == PrvPrivacyNotice.Statuses.Draft))
            return Fail<PrivacyNoticeDto>("PRIVACY_NOTICE_DRAFT_EXISTS", "Đã có bản nháp của thông báo này; sửa bản nháp đó thay vì tạo mới.");

        PrvPrivacyNotice notice;
        try
        {
            notice = new PrvPrivacyNotice(code, request.LegalEntityId, request.BrandCode, versions.Count == 0 ? 1 : versions.Max(v => v.VersionNo) + 1,
                request.Language, request.Title, request.ContentMarkdown, request.EffectiveFrom, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<PrivacyNoticeDto>("VALIDATION_ERROR", ex.Message);
        }
        _context.PrvPrivacyNotices.Add(notice);
        await _context.SaveChangesAsync(ct);
        await AuditAsync("PRIVACY_NOTICE_CREATE", "PrvPrivacyNotice", notice.Id, null, new { notice.Code, notice.VersionNo, notice.Title }, notice.LegalEntityId, ct);
        return Result<PrivacyNoticeDto>.Ok(Map(notice), $"Đã tạo bản nháp {notice.Code} v{notice.VersionNo}.");
    }

    public async Task<Result<PrivacyNoticeDto>> UpdateNoticeAsync(Guid id, SavePrivacyNoticeRequest request, CancellationToken ct = default)
    {
        var notice = await _context.PrvPrivacyNotices.FirstOrDefaultAsync(n => n.Id == id, ct);
        if (notice is null)
            return Fail<PrivacyNoticeDto>("NOT_FOUND", "Không tìm thấy thông báo.");
        if (!await IsAdminForAsync(notice.LegalEntityId, ct))
            return Fail<PrivacyNoticeDto>("FORBIDDEN", "Sửa thông báo bảo mật cần quyền privacy.consent.admin ở pháp nhân này.");
        if (!CrmProgramService.RowVersionMatches(notice.RowVersion, request.RowVersion))
            return Fail<PrivacyNoticeDto>("CONCURRENCY_CONFLICT", "Thông báo đã bị người khác sửa, vui lòng tải lại.");
        try
        {
            notice.UpdateDraft(request.Language, request.Title, request.ContentMarkdown, request.EffectiveFrom, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<PrivacyNoticeDto>(ex.Code == "PRIVACY_NOTICE_IMMUTABLE" ? ex.Code : "VALIDATION_ERROR", ex.Message);
        }
        var saved = await SaveAsync("Thông báo", ct);
        return saved.Success ? Result<PrivacyNoticeDto>.Ok(Map(notice), "Đã lưu bản nháp.") : Fail<PrivacyNoticeDto>(saved.ErrorCode!, saved.Message!);
    }

    /// <summary>Xuất bản: bản nháp → Published (bất biến); phiên bản đang xuất bản cùng mã / pháp nhân → Retired.</summary>
    public async Task<Result<PrivacyNoticeDto>> PublishNoticeAsync(Guid id, string? rowVersion, CancellationToken ct = default)
    {
        var notice = await _context.PrvPrivacyNotices.FirstOrDefaultAsync(n => n.Id == id, ct);
        if (notice is null)
            return Fail<PrivacyNoticeDto>("NOT_FOUND", "Không tìm thấy thông báo.");
        if (!await IsAdminForAsync(notice.LegalEntityId, ct))
            return Fail<PrivacyNoticeDto>("FORBIDDEN", "Xuất bản thông báo bảo mật cần quyền privacy.consent.admin ở pháp nhân này.");
        if (!CrmProgramService.RowVersionMatches(notice.RowVersion, rowVersion))
            return Fail<PrivacyNoticeDto>("CONCURRENCY_CONFLICT", "Thông báo đã bị người khác sửa, vui lòng tải lại.");
        try
        {
            var current = await _context.PrvPrivacyNotices
                .Where(n => n.Code == notice.Code && n.LegalEntityId == notice.LegalEntityId && n.Status == PrvPrivacyNotice.Statuses.Published)
                .ToListAsync(ct);
            foreach (var c in current)
                c.Retire(_currentUser.UserId);
            notice.Publish(_currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<PrivacyNoticeDto>(ex.Code, ex.Message);
        }
        var saved = await SaveAsync("Thông báo", ct);
        if (!saved.Success) return Fail<PrivacyNoticeDto>(saved.ErrorCode!, saved.Message!);
        _context.OutboxMessages.Add(new ShdOneErp.Domain.Entities.System.OutboxMessage("PrivacyNoticePublished",
            JsonSerializer.Serialize(new { noticeId = notice.Id, notice.Code, notice.VersionNo, notice.LegalEntityId }), notice.LegalEntityId,
            aggregateType: "PrvPrivacyNotice", aggregateId: notice.Id.ToString(), userId: _currentUser.UserId));
        await _context.SaveChangesAsync(ct);
        await AuditAsync("PRIVACY_NOTICE_PUBLISH", "PrvPrivacyNotice", notice.Id, null, new { notice.Code, notice.VersionNo, notice.ContentHash }, notice.LegalEntityId, ct);
        return Result<PrivacyNoticeDto>.Ok(Map(notice), $"Đã xuất bản {notice.Code} v{notice.VersionNo}.");
    }

    // =================================================================== NGƯỠNG TUỔI

    public async Task<Result<PrivacySettingDto>> SetMinorAgeThresholdAsync(PrivacySettingDto request, CancellationToken ct = default)
    {
        var allowed = request.LegalEntityId is { } le ? await IsAdminForAsync(le, ct) : await IsAdminAnyAsync(ct);
        if (!allowed)
            return Fail<PrivacySettingDto>("FORBIDDEN", "Cần quyền privacy.consent.admin.");
        var setting = await _context.PrvSettings.FirstOrDefaultAsync(s => s.LegalEntityId == request.LegalEntityId, ct);
        try
        {
            if (setting is null)
                _context.PrvSettings.Add(setting = new PrvSetting(request.LegalEntityId, request.MinorAgeThreshold));
            else
                setting.SetMinorAgeThreshold(request.MinorAgeThreshold);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<PrivacySettingDto>("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        await AuditAsync("PRIVACY_SETTING_UPDATE", "PrvSetting", setting.Id, null, request, request.LegalEntityId, ct);
        return Result<PrivacySettingDto>.Ok(new PrivacySettingDto { LegalEntityId = setting.LegalEntityId, MinorAgeThreshold = setting.MinorAgeThreshold },
            "Đã lưu ngưỡng tuổi.");
    }

    // =================================================================== GHI SỰ KIỆN TRỰC TIẾP

    public async Task<Result<IReadOnlyList<Guid>>> RecordEventsAsync(RecordConsentEventsRequest request, CancellationToken ct = default)
    {
        if (!await IsAdminForAsync(request.LegalEntityId, ct))
            return Result<IReadOnlyList<Guid>>.Fail("FORBIDDEN", "Ghi sự kiện đồng ý trực tiếp cần quyền privacy.consent.admin.");
        if (!PrvSubjectTypes.All.Contains(request.SubjectType))
            return Result<IReadOnlyList<Guid>>.Fail("VALIDATION_ERROR", "Loại chủ thể không hợp lệ.");
        if (!PrvChannels.ContactPointTypes.Contains(request.ContactPointType))
            return Result<IReadOnlyList<Guid>>.Fail("VALIDATION_ERROR", "Điểm liên lạc phải là Phone hoặc Email.");
        if (request.SubjectType == PrvSubjectTypes.Party && !await _context.Parties.AnyAsync(p => p.Id == request.SubjectId && !p.IsDeleted, ct))
            return Result<IReadOnlyList<Guid>>.Fail("NOT_FOUND", "Không tìm thấy chủ thể Party.");
        if (request.SubjectType == PrvSubjectTypes.CrmLeadParticipant)
            return Result<IReadOnlyList<Guid>>.Fail("VALIDATION_ERROR", "Ghi đồng ý cho người trong gia đình lead qua màn lead (kiểm tra người giám hộ).");

        var subject = new ConsentSubject(request.SubjectType, request.SubjectId, request.LegalEntityId, request.ContactPointType,
            request.ContactValue, IsMinor: false, new HashSet<Guid>(), DefaultBrandCode: null);
        var staged = await _ledger.StageEventsAsync(subject, request.Events, _currentUser.UserId, ct);
        if (!staged.Success)
            return staged;
        await _context.SaveChangesAsync(ct);
        return Result<IReadOnlyList<Guid>>.Ok(staged.Data!, $"Đã ghi {staged.Data!.Count} sự kiện đồng ý.");
    }

    // =================================================================== helpers

    public static ConsentPurposeDto Map(PrvConsentPurpose p) => new()
    {
        Id = p.Id,
        Code = p.Code,
        Name = p.Name,
        Description = p.Description,
        LegalBasisNote = p.LegalBasisNote,
        RequiresExplicitConsent = p.RequiresExplicitConsent,
        RequiresBrand = p.RequiresBrand,
        IsActive = p.IsActive,
        DisplayOrder = p.DisplayOrder,
        RowVersion = CrmProgramService.ToBase64(p.RowVersion)
    };

    public static PrivacyNoticeDto Map(PrvPrivacyNotice n) => new()
    {
        Id = n.Id,
        Code = n.Code,
        BrandCode = n.BrandCode,
        LegalEntityId = n.LegalEntityId,
        VersionNo = n.VersionNo,
        Language = n.Language,
        Title = n.Title,
        ContentMarkdown = n.ContentMarkdown,
        ContentHash = n.ContentHash,
        EffectiveFrom = n.EffectiveFrom,
        Status = n.Status,
        PublishedAtUtc = n.PublishedAtUtc,
        RowVersion = CrmProgramService.ToBase64(n.RowVersion)
    };

    private async Task<bool> IsAdminAnyAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, PrivacyPermissions.Admin, ct));

    private async Task<bool> IsAdminForAsync(Guid legalEntityId, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, PrivacyPermissions.Admin, legalEntityId, null, null, ct));

    private async Task<Result> SaveAsync(string what, CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", $"{what} đã bị người khác sửa, vui lòng tải lại.");
        }
    }

    private async Task AuditAsync(string action, string entity, Guid id, object? before, object? after, Guid? legalEntityId, CancellationToken ct)
    {
        if (_audit is null) return;
        await _audit.LogAsync(new AuditLogEntry
        {
            Action = action,
            EntityName = entity,
            EntityId = id.ToString(),
            OldValues = before is null ? null : JsonSerializer.Serialize(before),
            NewValues = after is null ? null : JsonSerializer.Serialize(after),
            UserId = _currentUser.UserId,
            UserName = _currentUser.Username,
            LegalEntityId = legalEntityId
        }, ct);
    }

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
