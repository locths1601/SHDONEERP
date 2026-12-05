using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.Privacy;

/// <summary>
/// Quy tắc tra cứu trạng thái đồng ý (thuần logic).
/// Trạng thái của (mục đích, kênh, thương hiệu) = sự kiện MỚI NHẤT trong các dòng bản chiếu áp dụng:
/// dòng có kênh = kênh hỏi hoặc null (mọi kênh), thương hiệu = thương hiệu hỏi hoặc null (mọi thương hiệu).
/// Ví dụ: Grant(Email, SHD_KOREA) rồi Withdraw(mọi kênh, mọi thương hiệu) → Withdrawn; Unknown khi không có dòng nào.
/// </summary>
public static class PrvConsentEvaluator
{
    public static PrvConsentState? Resolve(IEnumerable<PrvConsentState> states, string purposeCode, string? channel, string? brandCode)
    {
        var purpose = purposeCode.Trim().ToUpperInvariant();
        var brand = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        return states
            .Where(s => s.PurposeCode == purpose
                        && (s.Channel is null || channel is null || s.Channel == channel)
                        && (s.BrandCode is null || brand is null || s.BrandCode == brand))
            .OrderByDescending(s => s.LastEventAtUtc)
            .FirstOrDefault();
    }

    public static ConsentCheckResultDto Check(IEnumerable<PrvConsentState> states, string purposeCode, string? channel, string? brandCode)
    {
        var hit = Resolve(states, purposeCode, channel, brandCode);
        return hit is null
            ? new ConsentCheckResultDto { Allowed = false, Status = PrvConsentStatuses.Unknown }
            : new ConsentCheckResultDto
            {
                Allowed = hit.Status == PrvConsentStatuses.Granted,
                Status = hit.Status,
                EventId = hit.LastEventId,
                DecidedAtUtc = hit.LastEventAtUtc
            };
    }

    /// <summary>
    /// Tóm tắt đồng ý của lead (bản chiếu Crm_Leads.ConsentSummary) trên các mục đích đang hoạt động:
    /// không có sự kiện → Unknown; chỉ có rút lại / từ chối → Withdrawn; đồng ý mọi mục đích → Granted; còn lại Partial.
    /// </summary>
    public static string Summarize(IEnumerable<PrvConsentState> states, IReadOnlyCollection<string> activePurposeCodes)
    {
        var list = states.Where(s => activePurposeCodes.Contains(s.PurposeCode)).ToList();
        if (list.Count == 0) return "Unknown";
        // Mục đích "đang đồng ý" khi có ít nhất một phạm vi (kênh × thương hiệu) mà sự kiện mới nhất áp dụng là Grant
        var grantedPurposes = activePurposeCodes
            .Where(p => list.Any(s => s.PurposeCode == p && s.Status == PrvConsentStatuses.Granted
                                      && Resolve(list, p, s.Channel, s.BrandCode)?.Status == PrvConsentStatuses.Granted))
            .ToList();
        if (grantedPurposes.Count == 0)
            return list.Any(s => s.Status is PrvConsentStatuses.Withdrawn or PrvConsentStatuses.Denied) ? "Withdrawn" : "Unknown";
        return grantedPurposes.Count == activePurposeCodes.Count ? "Granted" : "Partial";
    }
}

/// <summary>
/// Lõi sổ đồng ý (CR-PRV-01, FEAT-22). Thêm sự kiện (append-only) + cập nhật Prv_ConsentStates + outbox Consent* trong context;
/// không SaveChanges để module gọi lưu cùng transaction (§14 "mọi ghi consent trong một transaction").
/// </summary>
public class PrivacyConsentLedger : IPrivacyConsentLedger
{
    private readonly IShdOneErpDbContext _context;

    public PrivacyConsentLedger(IShdOneErpDbContext context) => _context = context;

    public async Task<Result<IReadOnlyList<Guid>>> StageEventsAsync(ConsentSubject subject, IReadOnlyList<ConsentEventInput> inputs,
        Guid? actorUserId, CancellationToken ct = default)
    {
        if (inputs.Count == 0)
            return Result<IReadOnlyList<Guid>>.Ok(Array.Empty<Guid>());

        var contactValue = NormalizeContact(subject.ContactPointType, subject.ContactValue);
        if (contactValue is null)
            return Fail("VALIDATION_ERROR", subject.ContactPointType == PrvChannels.Email ? "Email không hợp lệ." : "Số điện thoại không hợp lệ.");

        var codes = inputs.Select(i => (i.PurposeCode ?? string.Empty).Trim().ToUpperInvariant()).Distinct().ToList();
        var purposes = await _context.PrvConsentPurposes.AsNoTracking().Where(p => codes.Contains(p.Code)).ToListAsync(ct);

        // ---- Kiểm tra toàn bộ trước khi thêm gì vào context ----
        var plan = new List<(ConsentEventInput Input, PrvConsentPurpose Purpose, string? Brand, Guid? NoticeId)>();
        foreach (var input in inputs)
        {
            var code = (input.PurposeCode ?? string.Empty).Trim().ToUpperInvariant();
            var purpose = purposes.FirstOrDefault(p => p.Code == code);
            if (purpose is null || !purpose.IsActive)
                return Fail("PRIVACY_PURPOSE_NOT_FOUND", $"Mục đích '{input.PurposeCode}' không tồn tại hoặc đã ngừng.");
            if (!PrvConsentActions.All.Contains(input.Action ?? string.Empty))
                return Fail("VALIDATION_ERROR", "Hành động phải là Grant, Withdraw hoặc Deny.");
            if (!PrvCaptureMethods.All.Contains(input.CaptureMethod ?? string.Empty) || input.CaptureMethod == PrvCaptureMethods.SubjectLink)
                return Fail("VALIDATION_ERROR", $"Cách thu nhận '{input.CaptureMethod}' không hợp lệ.");
            if (input.Channel is not null && !PrvChannels.All.Contains(input.Channel))
                return Fail("VALIDATION_ERROR", $"Kênh '{input.Channel}' không hợp lệ.");

            var brand = string.IsNullOrWhiteSpace(input.BrandCode) ? null : input.BrandCode.Trim().ToUpperInvariant();
            if (purpose.RequiresBrand && brand is null)
                brand = string.IsNullOrWhiteSpace(subject.DefaultBrandCode) ? null : subject.DefaultBrandCode.Trim().ToUpperInvariant();
            if (purpose.RequiresBrand && brand is null && input.Action == PrvConsentActions.Grant)
                return Fail("PRIVACY_BRAND_REQUIRED", $"Mục đích {purpose.Name} đồng ý theo từng thương hiệu: chọn thương hiệu.");

            // Bằng chứng theo cách thu (§6.7)
            Guid? noticeId = input.PrivacyNoticeId;
            if (noticeId is null && !string.IsNullOrWhiteSpace(input.PrivacyNoticeCode))
            {
                var nCode = input.PrivacyNoticeCode.Trim().ToUpperInvariant();
                noticeId = await _context.PrvPrivacyNotices.AsNoTracking()
                    .Where(n => n.Code == nCode && n.LegalEntityId == subject.LegalEntityId && n.Status != PrvPrivacyNotice.Statuses.Draft
                                && (input.PrivacyNoticeVersion == null || n.VersionNo == input.PrivacyNoticeVersion))
                    .OrderByDescending(n => n.VersionNo).Select(n => (Guid?)n.Id).FirstOrDefaultAsync(ct);
                if (noticeId is null)
                    return Fail("PRIVACY_NOTICE_NOT_FOUND", $"Không tìm thấy thông báo bảo mật {input.PrivacyNoticeCode} đã xuất bản.");
            }
            else if (noticeId is { } nid && !await _context.PrvPrivacyNotices.AnyAsync(n => n.Id == nid && n.Status != PrvPrivacyNotice.Statuses.Draft, ct))
            {
                return Fail("PRIVACY_NOTICE_NOT_FOUND", "Thông báo bảo mật không tồn tại hoặc chưa xuất bản.");
            }

            if (input.Action == PrvConsentActions.Grant)
            {
                if (input.CaptureMethod is PrvCaptureMethods.WebForm or PrvCaptureMethods.SelfService && noticeId is null)
                    return Fail("PRIVACY_NOTICE_REQUIRED", "Đồng ý qua form phải kèm phiên bản thông báo bảo mật khách đã thấy.");
                if (input.CaptureMethod == PrvCaptureMethods.PaperForm && input.EvidenceDocumentId is null)
                    return Fail("PRIVACY_EVIDENCE_REQUIRED", "Đồng ý trên giấy phải đính kèm ảnh / bản scan.");
                if (input.CaptureMethod == PrvCaptureMethods.VerbalCall && string.IsNullOrWhiteSpace(input.Note) && input.ConsultationLogId is null)
                    return Fail("PRIVACY_EVIDENCE_REQUIRED", "Đồng ý bằng lời: ghi chú nội dung khách đồng ý hoặc gắn nhật ký cuộc gọi.");

                // BR-CRM-033: học sinh dưới ngưỡng tuổi cần người giám hộ cho mục đích yêu cầu đồng ý rõ ràng
                if (subject.IsMinor && purpose.RequiresExplicitConsent
                    && (input.GuardianParticipantId is not { } g || !subject.ValidGuardianIds.Contains(g)))
                    return Fail("PRIVACY_GUARDIAN_REQUIRED",
                        $"Học sinh dưới ngưỡng tuổi: đồng ý \"{purpose.Name}\" phải do người giám hộ hợp pháp xác nhận.");
            }

            if (input.EvidenceDocumentId is { } docId && !await _context.Documents.AnyAsync(d => d.Id == docId, ct))
                return Fail("PRIVACY_EVIDENCE_REQUIRED", "Tài liệu bằng chứng không tồn tại.");

            plan.Add((input, purpose, brand, noticeId));
        }

        // ---- Áp dụng ----
        var contactPoint = await GetOrAddContactPointAsync(subject.ContactPointType, contactValue, ct);
        var states = (await GetStatesAsync(new[] { contactPoint.Id }, ct)).ToList();
        var ids = new List<Guid>();
        var baseTime = DateTime.UtcNow;
        var seq = 0;
        foreach (var (input, purpose, brand, noticeId) in plan)
        {
            // Giữ thứ tự trong cùng một lô (mốc thời gian tăng dần) để "sự kiện mới nhất" xác định được
            var occurred = input.OccurredAtUtc ?? baseTime.AddTicks(seq++);
            var evidence = JsonSerializer.Serialize(new
            {
                note = Clip(input.Note, 1000),
                url = Clip(input.SourceUrl, 500),
                ip = Clip(input.IpAddress, 64),
                userAgent = Clip(input.UserAgent, 400),
                consultationLogId = input.ConsultationLogId
            });
            var e = new PrvConsentEvent(contactPoint.Id, subject.SubjectType, subject.SubjectId, purpose.Code, input.Channel, brand,
                subject.LegalEntityId, input.Action!, input.CaptureMethod!, noticeId, evidence, input.EvidenceDocumentId,
                input.GuardianParticipantId, actorUserId, occurred);
            _context.PrvConsentEvents.Add(e);
            ApplyToStates(states, e);
            AddOutbox(e, subject.LegalEntityId, actorUserId);
            ids.Add(e.Id);
        }

        return Result<IReadOnlyList<Guid>>.Ok(ids);
    }

    /// <summary>Gắn thêm chủ thể (participant → Party): sao trạng thái hiện hành sang chủ thể mới, không chép lịch sử.</summary>
    public async Task StageSubjectLinkAsync(Guid contactPointId, string fromSubjectType, Guid fromSubjectId, string toSubjectType, Guid toSubjectId,
        Guid legalEntityId, Guid? actorUserId, CancellationToken ct = default)
    {
        var states = (await GetStatesAsync(new[] { contactPointId }, ct)).ToList();
        var lastIds = states.Select(s => s.LastEventId).ToList();
        var lastEvents = await _context.PrvConsentEvents.AsNoTracking()
            .Where(e => lastIds.Contains(e.Id) && e.SubjectType == fromSubjectType && e.SubjectId == fromSubjectId).ToListAsync(ct);
        var already = await _context.PrvConsentEvents.AsNoTracking()
            .Where(e => e.ContactPointId == contactPointId && e.SubjectType == toSubjectType && e.SubjectId == toSubjectId)
            .Select(e => e.PurposeCode).ToListAsync(ct);
        var seq = 0;
        foreach (var src in lastEvents.Where(e => !already.Contains(e.PurposeCode)))
        {
            var e = new PrvConsentEvent(contactPointId, toSubjectType, toSubjectId, src.PurposeCode, src.Channel, src.BrandCode, legalEntityId,
                src.Action, PrvCaptureMethods.SubjectLink, src.PrivacyNoticeId,
                JsonSerializer.Serialize(new { linkedFromEventId = src.Id, fromSubjectType, fromSubjectId }),
                src.EvidenceDocumentId, src.GuardianParticipantId, actorUserId, DateTime.UtcNow.AddTicks(seq++));
            _context.PrvConsentEvents.Add(e);
            ApplyToStates(states, e);
        }
    }

    public async Task<ConsentCheckResultDto> CheckAsync(string contactPointType, string contactValue, string purposeCode, string? channel,
        string? brandCode, CancellationToken ct = default)
    {
        var id = await FindContactPointAsync(contactPointType, contactValue, ct);
        if (id is null)
            return new ConsentCheckResultDto { Allowed = false, Status = PrvConsentStatuses.Unknown };
        return PrvConsentEvaluator.Check(await GetStatesAsync(new[] { id.Value }, ct), purposeCode, channel, brandCode);
    }

    public async Task<int> GetMinorAgeThresholdAsync(Guid legalEntityId, CancellationToken ct = default)
    {
        var settings = await _context.PrvSettings.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId || s.LegalEntityId == null).ToListAsync(ct);
        return (settings.FirstOrDefault(s => s.LegalEntityId == legalEntityId) ?? settings.FirstOrDefault(s => s.LegalEntityId == null))
               ?.MinorAgeThreshold ?? PrvSetting.DefaultMinorAgeThreshold;
    }

    public async Task<IReadOnlyList<PrvConsentState>> GetStatesAsync(IReadOnlyCollection<Guid> contactPointIds, CancellationToken ct = default)
    {
        var ids = contactPointIds.ToList();
        var stored = await _context.PrvConsentStates.Where(s => ids.Contains(s.ContactPointId)).ToListAsync(ct);
        var pending = _context.PrvConsentStates.Local.Where(s => ids.Contains(s.ContactPointId) && !stored.Contains(s));
        return stored.Concat(pending).ToList();
    }

    public async Task<Guid?> FindContactPointAsync(string contactPointType, string contactValue, CancellationToken ct = default)
    {
        var value = NormalizeContact(contactPointType, contactValue);
        if (value is null) return null;
        var local = _context.PrvContactPoints.Local.FirstOrDefault(c => c.ChannelType == contactPointType && c.NormalizedValue == value);
        if (local is not null) return local.Id;
        return await _context.PrvContactPoints.AsNoTracking()
            .Where(c => c.ChannelType == contactPointType && c.NormalizedValue == value).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
    }

    /// <summary>SĐT → E.164; email → chữ thường. null nếu không hợp lệ.</summary>
    public static string? NormalizeContact(string contactPointType, string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (contactPointType == PrvChannels.Phone)
            return value.Trim().StartsWith('+') && value.Trim().Length >= 8 && value.Trim()[1..].All(char.IsDigit)
                ? value.Trim()
                : PhoneNormalizer.ToE164(value);
        if (contactPointType == PrvChannels.Email)
        {
            var v = value.Trim().ToLowerInvariant();
            return v.Contains('@') && v.Length <= 200 ? v : null;
        }
        return null;
    }

    // ------------------------------------------------------------------ helpers

    private async Task<PrvContactPoint> GetOrAddContactPointAsync(string type, string value, CancellationToken ct)
    {
        var existing = _context.PrvContactPoints.Local.FirstOrDefault(c => c.ChannelType == type && c.NormalizedValue == value)
                       ?? await _context.PrvContactPoints.FirstOrDefaultAsync(c => c.ChannelType == type && c.NormalizedValue == value, ct);
        if (existing is not null) return existing;
        var cp = new PrvContactPoint(type, value);
        _context.PrvContactPoints.Add(cp);
        return cp;
    }

    private void ApplyToStates(List<PrvConsentState> states, PrvConsentEvent e)
    {
        var state = states.FirstOrDefault(s => s.ContactPointId == e.ContactPointId && s.PurposeCode == e.PurposeCode
                                               && s.Channel == e.Channel && s.BrandCode == e.BrandCode);
        if (state is null)
        {
            state = new PrvConsentState(e);
            _context.PrvConsentStates.Add(state);
            states.Add(state);
        }
        else if (e.OccurredAtUtc >= state.LastEventAtUtc)
        {
            state.Apply(e);
        }
    }

    private void AddOutbox(PrvConsentEvent e, Guid legalEntityId, Guid? actorUserId)
    {
        var type = e.Action switch
        {
            PrvConsentActions.Grant => "ConsentGranted",
            PrvConsentActions.Withdraw => "ConsentWithdrawn",
            _ => "ConsentDenied"
        };
        _context.OutboxMessages.Add(new OutboxMessage(type,
            JsonSerializer.Serialize(new { contactPointId = e.ContactPointId, purposeCode = e.PurposeCode, channel = e.Channel, brandCode = e.BrandCode, eventId = e.Id }),
            legalEntityId, aggregateType: "PrvContactPoint", aggregateId: e.ContactPointId.ToString(), userId: actorUserId));
    }

    private static string? Clip(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }

    private static Result<IReadOnlyList<Guid>> Fail(string code, string message) => Result<IReadOnlyList<Guid>>.Fail(code, message);
}
