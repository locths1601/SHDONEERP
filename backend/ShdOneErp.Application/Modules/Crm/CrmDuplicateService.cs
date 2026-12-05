using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Kết quả đánh giá trùng dùng nội bộ khi tạo / nhập lead.</summary>
public sealed record CrmDuplicateOutcome(
    IReadOnlyList<CrmDuplicateEvaluator.Match> Matches,
    string SameBusinessUnitAction,
    string? OverridePermission)
{
    public IEnumerable<CrmDuplicateEvaluator.Match> SameBusinessUnit =>
        Matches.Where(m => m.Group == DuplicatePersonGroups.CrmLead);

    public IEnumerable<CrmDuplicateEvaluator.Match> OtherBusinessUnits =>
        Matches.Where(m => m.Group == DuplicatePersonGroups.CrmLeadOtherBu);

    /// <summary>Lead cùng khối khớp mạnh nhất (đích của touchpoint khi ingest bị chặn).</summary>
    public CrmDuplicateEvaluator.Match? PrimarySameBusinessUnit =>
        SameBusinessUnit.FirstOrDefault(m => m.Action == SameBusinessUnitAction);
}

/// <summary>
/// FEAT-34 — quản trị trùng lặp và hợp nhất lead. Quy tắc lấy từ Party_DuplicateRules (CR-PARTY-01);
/// lead khối khác chỉ liên kết, không lộ chi tiết cho người ngoài phạm vi (AS-A-11, BR-CRM-030).
/// </summary>
public class CrmDuplicateService : ICrmDuplicateService
{
    public const string MergeDecisionContext = "CRM_LEAD_MERGE";

    /// <summary>Trường chọn được khi hợp nhất (người phụ trách giữ theo lead giữ lại — giao lại qua luồng giao lead).</summary>
    public static readonly IReadOnlyList<string> MergeFields = new[] { "FullName", "Phone", "Email", "Program", "PriorityTier", "SubmitterRelation" };

    private const int MaxMergeLeads = 3;
    private static readonly List<string> OpenOpportunityCategories = new() { "Open", "OnHold" };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IAuditLogService? _audit;

    public CrmDuplicateService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IAuditLogService? audit = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _audit = audit;
    }

    // =================================================================== ĐÁNH GIÁ

    public async Task<CrmDuplicateOutcome> EvaluateAsync(string context, Guid legalEntityId, Guid businessUnitId,
        string? phoneE164, string? email, Guid? excludeLeadId, CancellationToken ct = default)
    {
        var normalizedEmail = string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();
        if (phoneE164 is null && normalizedEmail is null)
            return new CrmDuplicateOutcome(Array.Empty<CrmDuplicateEvaluator.Match>(), DuplicateActions.Off, null);

        var configured = await _context.PartyDuplicateRules.AsNoTracking().Include(r => r.Overrides).ToListAsync(ct);
        // Chưa có quy tắc CRM nào (kể cả đã tắt) → dùng bộ mặc định trong code = hành vi v1 BR-CRM-001 (fail-safe).
        var crmConfigured = configured.Where(r => r.AppliesToList.Any(c => c.StartsWith("CRM_", StringComparison.Ordinal))).ToList();
        var rules = (crmConfigured.Count > 0 ? crmConfigured : CrmDuplicateDefaults.Rules())
            .Where(r => r.IsActive && r.AppliesToList.Contains(context))
            .ToList();
        if (rules.Count == 0)
            return new CrmDuplicateOutcome(Array.Empty<CrmDuplicateEvaluator.Match>(), DuplicateActions.Off, null);

        var candidates = await _context.CrmLeads.AsNoTracking()
            .Where(l => !l.IsDeleted && l.MergedIntoLeadId == null
                        && (excludeLeadId == null || l.Id != excludeLeadId)
                        && ((phoneE164 != null && l.PhoneE164 == phoneE164) || (normalizedEmail != null && l.Email == normalizedEmail)))
            .Select(l => new CrmLeadDuplicateCandidate(l.Id, l.LeadCode, l.ScopeLegalEntityId, l.ScopeBusinessUnitId, l.ScopeBranchId,
                l.Status, l.PhoneE164, l.Email, l.AssignedToUserId, l.CreatedAtUtc, l.LastInteractedAtUtc))
            .Take(200)
            .ToListAsync(ct);

        var matches = CrmDuplicateEvaluator.Evaluate(rules, context, legalEntityId, businessUnitId, phoneE164, normalizedEmail, DateTime.UtcNow, candidates);
        var sameAction = CrmDuplicateEvaluator.StrongestAction(matches, DuplicatePersonGroups.CrmLead);
        var overridePermission = matches
            .Where(m => m.Group == DuplicatePersonGroups.CrmLead && m.Action == DuplicateActions.Block)
            .SelectMany(m => m.Rules)
            .Where(r => r.EffectiveAction(legalEntityId) == DuplicateActions.Block)
            .Select(r => r.OverridePermission)
            .FirstOrDefault(p => p is not null);
        return new CrmDuplicateOutcome(matches, sameAction, overridePermission);
    }

    /// <summary>Người dùng hiện tại có được vượt chặn trùng ở khối này không.</summary>
    public async Task<bool> CanOverrideAsync(CrmDuplicateOutcome outcome, Guid legalEntityId, Guid businessUnitId, Guid? branchId, CancellationToken ct)
    {
        if (outcome.SameBusinessUnitAction != DuplicateActions.Block || outcome.OverridePermission is null)
            return false;
        return _currentUser.IsAdmin
               || (_currentUser.UserId is { } uid
                   && await _permissions.HasPermissionAsync(uid, outcome.OverridePermission, legalEntityId, businessUnitId, branchId, ct));
    }

    public async Task<Result<CrmDuplicateCheckResultDto>> CheckAsync(CrmDuplicateCheckRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null)
            return Result<CrmDuplicateCheckResultDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var context = string.IsNullOrWhiteSpace(request.Context) ? DuplicateContexts.CrmLeadCreate : request.Context.Trim().ToUpperInvariant();
        if (context is not (DuplicateContexts.CrmLeadCreate or DuplicateContexts.CrmLeadIngest))
            return Result<CrmDuplicateCheckResultDto>.Fail("VALIDATION_ERROR", "Ngữ cảnh kiểm tra trùng không hợp lệ.");

        var bu = await _context.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(b => b.Id == request.BusinessUnitId, ct);
        if (bu is null)
            return Result<CrmDuplicateCheckResultDto>.Fail("VALIDATION_ERROR", "Khối kinh doanh không tồn tại.");
        if (!await HasScopedAsync(CrmPermissions.LeadCreate, bu.LegalEntityId, bu.Id, null, ct)
            && !await HasScopedAsync(CrmPermissions.LeadEdit, bu.LegalEntityId, bu.Id, null, ct))
            return Result<CrmDuplicateCheckResultDto>.Fail("FORBIDDEN", "Bạn không có quyền tạo lead trong khối này.");

        var phone = string.IsNullOrWhiteSpace(request.PhoneNumber) ? null : PhoneNormalizer.ToE164(request.PhoneNumber);
        var outcome = await EvaluateAsync(context, bu.LegalEntityId, bu.Id, phone, request.Email, request.ExcludeLeadId, ct);
        var dto = new CrmDuplicateCheckResultDto
        {
            SameBusinessUnitAction = outcome.SameBusinessUnitAction,
            HasOtherBusinessUnitMatch = outcome.OtherBusinessUnits.Any(),
            CanOverrideBlock = await CanOverrideAsync(outcome, bu.LegalEntityId, bu.Id, null, ct),
            Matches = await ToMatchDtosAsync(outcome.Matches, ct)
        };
        return Result<CrmDuplicateCheckResultDto>.Ok(dto);
    }

    // =================================================================== GỢI Ý TRÊN TRANG LEAD

    public async Task<Result<IReadOnlyList<CrmLeadDuplicateHintDto>>> GetLeadDuplicatesAsync(Guid leadId, CancellationToken ct = default)
    {
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == leadId && !l.IsDeleted, ct);
        if (lead is null || !await CanViewAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, lead.AssignedToUserId, ct))
            return Result<IReadOnlyList<CrmLeadDuplicateHintDto>>.Fail("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");

        var links = await _context.CrmLeadLinks.AsNoTracking()
            .Where(k => k.LeadId == leadId || k.LinkedLeadId == leadId)
            .ToListAsync(ct);
        var linkedIds = links.Select(k => k.LeadId == leadId ? k.LinkedLeadId : k.LeadId).Distinct().ToList();

        var phone = lead.PhoneE164;
        var email = lead.Email;
        var related = await _context.CrmLeads.AsNoTracking()
            .Where(l => l.Id != leadId && !l.IsDeleted && l.MergedIntoLeadId == null
                        && (linkedIds.Contains(l.Id)
                            || (l.ScopeBusinessUnitId == lead.ScopeBusinessUnitId
                                && ((phone != null && l.PhoneE164 == phone) || (email != null && l.Email == email)))))
            .Take(50)
            .ToListAsync(ct);

        var buIds = related.Select(l => l.ScopeBusinessUnitId).Distinct().ToList();
        var buNames = await _context.BusinessUnits.AsNoTracking().Where(b => buIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Name, ct);
        var ownerIds = related.Where(l => l.AssignedToUserId != null).Select(l => l.AssignedToUserId!.Value).Distinct().ToList();
        var owners = await _context.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var canMergeHere = await HasScopedAsync(CrmDuplicatePermissions.LeadMerge, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);

        var hints = new List<CrmLeadDuplicateHintDto>();
        foreach (var r in related)
        {
            var link = links.FirstOrDefault(k => k.LeadId == r.Id || k.LinkedLeadId == r.Id);
            var sameBu = r.ScopeBusinessUnitId == lead.ScopeBusinessUnitId;
            var canView = await CanViewAsync(r.ScopeLegalEntityId, r.ScopeBusinessUnitId, r.ScopeBranchId, r.AssignedToUserId, ct);
            var fields = new List<string>();
            if (phone is not null && r.PhoneE164 == phone) fields.Add("SĐT");
            if (email is not null && r.Email == email) fields.Add("Email");
            hints.Add(new CrmLeadDuplicateHintDto
            {
                LeadId = canView ? r.Id : null,
                LeadCode = canView ? r.LeadCode : null,
                FullName = canView ? r.FullName : null,
                Status = canView ? r.Status : null,
                BusinessUnitName = buNames.GetValueOrDefault(r.ScopeBusinessUnitId),
                AssignedToName = r.AssignedToUserId is { } o ? owners.GetValueOrDefault(o) : null,
                Kind = !sameBu ? CrmLeadLink.LinkTypes.SamePersonOtherBu
                    : link?.LinkType == CrmLeadLink.LinkTypes.PossibleDuplicate ? CrmLeadLink.LinkTypes.PossibleDuplicate
                    : "SamePhoneOrEmail",
                MatchedFields = fields,
                CanView = canView,
                CanMerge = sameBu && canView && canMergeHere
                           && await HasScopedAsync(CrmDuplicatePermissions.LeadMerge, r.ScopeLegalEntityId, r.ScopeBusinessUnitId, r.ScopeBranchId, ct)
            });
        }

        return Result<IReadOnlyList<CrmLeadDuplicateHintDto>>.Ok(hints
            .OrderBy(h => h.Kind == CrmLeadLink.LinkTypes.SamePersonOtherBu ? 1 : 0)
            .ThenBy(h => h.LeadCode)
            .ToList());
    }

    // =================================================================== HỢP NHẤT

    public async Task<Result<CrmLeadMergePreviewDto>> PreviewMergeAsync(CrmLeadMergePreviewRequest request, CancellationToken ct = default)
    {
        var ids = request.LeadIds.Distinct().ToList();
        if (request.SurvivorId is { } sid && !ids.Contains(sid)) ids.Insert(0, sid);
        var loaded = await LoadForMergeAsync(ids, tracking: false, ct);
        if (!loaded.Success)
            return Result<CrmLeadMergePreviewDto>.Fail(loaded.ErrorCode!, loaded.Message!);
        var leads = loaded.Data!;

        var opps = await _context.CrmOpportunities.AsNoTracking()
            .Where(o => ids.Contains(o.LeadId) && !o.IsDeleted)
            .Select(o => new { o.LeadId, o.PipelineId, o.StageCategory })
            .ToListAsync(ct);
        var logCounts = await _context.CrmConsultationLogs.AsNoTracking()
            .Where(c => ids.Contains(c.LeadId))
            .GroupBy(c => c.LeadId).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var programIds = leads.Where(l => l.ProgramId != null).Select(l => l.ProgramId!.Value).Distinct().ToList();
        var programs = await _context.CrmPrograms.AsNoTracking().Where(p => programIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
        var ownerIds = leads.Where(l => l.AssignedToUserId != null).Select(l => l.AssignedToUserId!.Value).Distinct().ToList();
        var owners = await _context.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var globalPii = await HasGlobalPiiAsync(ct);

        var suggested = request.SurvivorId
                        ?? leads.FirstOrDefault(l => l.Status == CrmLeadStatuses.Converted)?.Id
                        ?? leads.OrderByDescending(l => opps.Count(o => o.LeadId == l.Id))
                            .ThenByDescending(l => l.TouchpointCount)
                            .ThenBy(l => l.CreatedAtUtc).First().Id;

        var dto = new CrmLeadMergePreviewDto
        {
            SuggestedSurvivorId = suggested,
            Leads = leads.Select(l => new CrmLeadMergeCandidateDto
            {
                Id = l.Id,
                LeadCode = l.LeadCode,
                FullName = l.FullName,
                Phone = globalPii || l.AssignedToUserId == _currentUser.UserId ? l.PhoneNumber : PhoneNormalizer.Mask(l.PhoneNumber),
                IsPhoneMasked = !(globalPii || l.AssignedToUserId == _currentUser.UserId),
                Email = l.Email,
                ProgramId = l.ProgramId,
                ProgramName = l.ProgramId is { } p ? programs.GetValueOrDefault(p) : null,
                TargetProgram = l.TargetProgram,
                PriorityTier = l.PriorityTier,
                SubmitterRelation = l.SubmitterRelation,
                Status = l.Status,
                AssignedToName = l.AssignedToUserId is { } o ? owners.GetValueOrDefault(o) : null,
                TouchpointCount = l.TouchpointCount,
                ConsultationLogCount = logCounts.GetValueOrDefault(l.Id),
                OpportunityCount = opps.Count(o => o.LeadId == l.Id),
                OpenOpportunityCount = opps.Count(o => o.LeadId == l.Id && OpenOpportunityCategories.Contains(o.StageCategory)),
                CreatedAtUtc = l.CreatedAtUtc,
                LastInteractedAtUtc = l.LastInteractedAtUtc
            }).ToList(),
            DefaultFieldChoices = DefaultFieldChoices(leads),
            Errors = MergeIssues(leads, suggested, opps.Select(o => (o.LeadId, o.PipelineId, o.StageCategory)).ToList())
        };
        return Result<CrmLeadMergePreviewDto>.Ok(dto);
    }

    public async Task<Result<CrmLeadMergeResultDto>> MergeAsync(CrmLeadMergeRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<CrmLeadMergeResultDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 5)
            return Fail<CrmLeadMergeResultDto>("VALIDATION_ERROR", "Nhập lý do hợp nhất (tối thiểu 5 ký tự).");
        var mergedIds = request.MergedIds.Where(id => id != request.SurvivorId).Distinct().ToList();
        if (mergedIds.Count == 0)
            return Fail<CrmLeadMergeResultDto>("VALIDATION_ERROR", "Chọn ít nhất một lead để hợp nhất vào lead giữ lại.");
        var unknownField = request.FieldChoices.Keys.FirstOrDefault(k => !MergeFields.Contains(k, StringComparer.OrdinalIgnoreCase));
        if (unknownField is not null)
            return Fail<CrmLeadMergeResultDto>("VALIDATION_ERROR", $"Trường '{unknownField}' không chọn được khi hợp nhất.");

        var ids = new List<Guid> { request.SurvivorId };
        ids.AddRange(mergedIds);
        if (request.FieldChoices.Values.Any(v => !ids.Contains(v)))
            return Fail<CrmLeadMergeResultDto>("VALIDATION_ERROR", "Giá trị được chọn phải lấy từ một trong các lead đang hợp nhất.");

        var loaded = await LoadForMergeAsync(ids, tracking: true, ct);
        if (!loaded.Success)
            return Fail<CrmLeadMergeResultDto>(loaded.ErrorCode!, loaded.Message!);
        var leads = loaded.Data!;
        var survivor = leads.First(l => l.Id == request.SurvivorId);
        var merged = leads.Where(l => l.Id != survivor.Id).ToList();

        var opportunities = await _context.CrmOpportunities.Where(o => mergedIds.Contains(o.LeadId) && !o.IsDeleted).ToListAsync(ct);
        var survivorOpps = await _context.CrmOpportunities.AsNoTracking()
            .Where(o => o.LeadId == survivor.Id && !o.IsDeleted)
            .Select(o => new { o.LeadId, o.PipelineId, o.StageCategory }).ToListAsync(ct);
        var allOpps = survivorOpps.Select(o => (o.LeadId, o.PipelineId, o.StageCategory))
            .Concat(opportunities.Select(o => (o.LeadId, o.PipelineId, o.StageCategory))).ToList();
        var issue = MergeIssues(leads, survivor.Id, allOpps).FirstOrDefault();
        if (issue is not null)
            return Fail<CrmLeadMergeResultDto>(issue.Code, issue.Message);

        // 1. Trường được chọn → lead giữ lại
        CrmLead Source(string field) => request.FieldChoices.TryGetValue(field, out var id) ? leads.First(l => l.Id == id) : survivor;
        var nameSrc = Source("FullName");
        var emailSrc = Source("Email");
        var programSrc = Source("Program");
        var prioritySrc = Source("PriorityTier");
        var relationSrc = Source("SubmitterRelation");
        var phoneSrc = Source("Phone");
        try
        {
            survivor.UpdateProfile(nameSrc.FullName, emailSrc.Email, relationSrc.SubmitterRelation, programSrc.ProgramId,
                programSrc.TargetProgram, prioritySrc.PriorityTier, survivor.ScopeBranchId, survivor.BrandCode, actorId);
            if (phoneSrc.Id != survivor.Id && phoneSrc.PhoneE164 is { } e164)
                survivor.ChangePhone(phoneSrc.PhoneNumber, e164, actorId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmLeadMergeResultDto>("VALIDATION_ERROR", ex.Message);
        }

        // 2. Chuyển dữ liệu con
        var touchpoints = await _context.CrmLeadTouchpoints.Where(t => mergedIds.Contains(t.LeadId)).ToListAsync(ct);
        var logs = await _context.CrmConsultationLogs.Where(c => mergedIds.Contains(c.LeadId)).ToListAsync(ct);
        var links = await _context.CrmLeadLinks.Where(k => ids.Contains(k.LeadId) || ids.Contains(k.LinkedLeadId)).ToListAsync(ct);
        var choicesJson = JsonSerializer.Serialize(MergeFields.ToDictionary(f => f, f => Source(f).LeadCode));
        var result = new CrmLeadMergeResultDto { SurvivorId = survivor.Id, SurvivorCode = survivor.LeadCode };

        foreach (var m in merged)
        {
            var mTouch = touchpoints.Where(t => t.LeadId == m.Id).ToList();
            var mLogs = logs.Where(c => c.LeadId == m.Id).ToList();
            var mOpps = opportunities.Where(o => o.LeadId == m.Id).ToList();
            mTouch.ForEach(t => t.MoveToLead(survivor.Id));
            mLogs.ForEach(c => c.MoveToLead(survivor.Id));
            mOpps.ForEach(o => o.MoveToLead(survivor.Id));
            survivor.AbsorbActivity(m.TouchpointCount, m.LastInteractedAtUtc, m.FirstContactedAtUtc);
            m.MarkMergedInto(survivor.Id, actorId);

            // FEAT-23: participant chuyển / gộp sang lead giữ lại; sự kiện đồng ý giữ nguyên (theo điểm liên lạc nên survivor thấy cả hai)
            var (mParticipants, mConsents) = await CrmHouseholdMerge.StageAsync(_context, survivor.Id, m.Id, actorId, ct);
            var moved = new { touchpoints = mTouch.Count, consultationLogs = mLogs.Count, opportunities = mOpps.Count, participants = mParticipants, consentEvents = mConsents };
            _context.CrmLeadMerges.Add(new CrmLeadMerge(survivor.Id, m.Id, choicesJson, JsonSerializer.Serialize(moved), request.Reason, actorId));
            _context.PartyDuplicateDecisions.Add(PartyDuplicateDecision.ForLead(MergeDecisionContext, DuplicateDecisionTypes.MergeInto,
                m.Id, survivor.Id, Array.Empty<string>(), request.Reason, actorId));
            result.MergedCodes.Add(m.LeadCode);
            result.MovedTouchpoints += mTouch.Count;
            result.MovedConsultationLogs += mLogs.Count;
            result.MovedOpportunities += mOpps.Count;
            result.MovedParticipants += mParticipants;
        }

        survivor.AddDomainEvent(new ShdOneErp.Domain.Events.CrmLeadMergedEvent
        {
            SurvivorId = survivor.Id, MergedIds = merged.Select(m => m.Id).ToList(), ActorUserId = actorId
        });

        // Liên hệ chính của lead giữ lại theo giá trị đã chọn (họ tên / SĐT / email)
        var survivorPrimary = _context.CrmLeadParticipants.Local.FirstOrDefault(p => p.LeadId == survivor.Id && p.IsPrimaryContact && !p.IsDeleted)
                              ?? await _context.CrmLeadParticipants.FirstOrDefaultAsync(p => p.LeadId == survivor.Id && p.IsPrimaryContact && !p.IsDeleted, ct);
        survivorPrimary?.SyncContact(survivor.FullName, survivor.Email, survivor.PhoneNumber, survivor.PhoneE164);

        // 3. Liên kết: trỏ về lead giữ lại; bỏ liên kết tự trỏ hoặc trùng
        var seen = new HashSet<(Guid, Guid, string)>();
        foreach (var link in links.OrderBy(k => k.CreatedAtUtc))
        {
            foreach (var m in merged) link.Repoint(m.Id, survivor.Id);
            var key = link.LeadId.CompareTo(link.LinkedLeadId) < 0 ? (link.LeadId, link.LinkedLeadId, link.LinkType) : (link.LinkedLeadId, link.LeadId, link.LinkType);
            if (link.LeadId == link.LinkedLeadId || !seen.Add(key))
                _context.CrmLeadLinks.Remove(link);
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Fail<CrmLeadMergeResultDto>("CONCURRENCY_CONFLICT", "Một trong các lead vừa bị thay đổi, vui lòng tải lại rồi hợp nhất.");
        }

        if (_audit is not null)
        {
            await _audit.LogAsync(new AuditLogEntry
            {
                Action = "CRM_LEAD_MERGE",
                EntityName = "CrmLead",
                EntityId = survivor.Id.ToString(),
                NewValues = JsonSerializer.Serialize(new { survivor = survivor.LeadCode, merged = result.MergedCodes, reason = request.Reason.Trim() }),
                UserId = actorId,
                UserName = _currentUser.Username,
                LegalEntityId = survivor.ScopeLegalEntityId
            }, ct);
        }

        return Result<CrmLeadMergeResultDto>.Ok(result, $"Đã hợp nhất {string.Join(", ", result.MergedCodes)} vào {survivor.LeadCode}.");
    }

    // =================================================================== helpers

    private async Task<Result<List<CrmLead>>> LoadForMergeAsync(List<Guid> ids, bool tracking, CancellationToken ct)
    {
        if (ids.Count < 2)
            return Result<List<CrmLead>>.Fail("VALIDATION_ERROR", "Chọn ít nhất 2 lead để hợp nhất.");
        if (ids.Count > MaxMergeLeads)
            return Result<List<CrmLead>>.Fail("VALIDATION_ERROR", $"Mỗi lần hợp nhất tối đa {MaxMergeLeads} lead.");

        var query = _context.CrmLeads.Where(l => ids.Contains(l.Id) && !l.IsDeleted && l.MergedIntoLeadId == null);
        var leads = tracking ? await query.ToListAsync(ct) : await query.AsNoTracking().ToListAsync(ct);
        if (leads.Count != ids.Count)
            return Result<List<CrmLead>>.Fail("NOT_FOUND", "Có lead không tồn tại hoặc đã được hợp nhất.");

        foreach (var l in leads)
        {
            if (!await CanViewAsync(l.ScopeLegalEntityId, l.ScopeBusinessUnitId, l.ScopeBranchId, l.AssignedToUserId, ct))
                return Result<List<CrmLead>>.Fail("NOT_FOUND", "Có lead không tồn tại hoặc bạn không có quyền xem.");
            if (!await HasScopedAsync(CrmDuplicatePermissions.LeadMerge, l.ScopeLegalEntityId, l.ScopeBusinessUnitId, l.ScopeBranchId, ct))
                return Result<List<CrmLead>>.Fail("FORBIDDEN", $"Bạn cần quyền hợp nhất lead (crm.lead.merge) trong phạm vi của lead {l.LeadCode}.");
        }

        // Giữ thứ tự theo ids (lead giữ lại đứng đầu khi được chỉ định)
        return Result<List<CrmLead>>.Ok(ids.Select(id => leads.First(l => l.Id == id)).ToList());
    }

    internal static List<CrmMergeIssueDto> MergeIssues(IReadOnlyList<CrmLead> leads, Guid survivorId,
        IReadOnlyList<(Guid LeadId, Guid PipelineId, string StageCategory)> opportunities)
    {
        var issues = new List<CrmMergeIssueDto>();
        if (leads.Select(l => l.ScopeBusinessUnitId).Distinct().Count() > 1)
            issues.Add(new CrmMergeIssueDto
            {
                Code = "CRM_MERGE_DIFFERENT_BU",
                Message = "Không hợp nhất lead của các khối kinh doanh khác nhau — chỉ liên kết (cùng người ở khối khác)."
            });

        var convertedNotSurvivor = leads.Where(l => l.Status == CrmLeadStatuses.Converted && l.Id != survivorId).ToList();
        if (convertedNotSurvivor.Count > 0)
            issues.Add(new CrmMergeIssueDto
            {
                Code = "CRM_MERGE_CONVERTED_NOT_SURVIVOR",
                Message = $"Lead đã chuyển thành cơ hội ({string.Join(", ", convertedNotSurvivor.Select(l => l.LeadCode))}) chỉ được làm lead giữ lại."
            });

        var conflict = opportunities
            .Where(o => OpenOpportunityCategories.Contains(o.StageCategory))
            .GroupBy(o => o.PipelineId)
            .FirstOrDefault(g => g.Select(o => o.LeadId).Distinct().Count() > 1);
        if (conflict is not null)
            issues.Add(new CrmMergeIssueDto
            {
                Code = "CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY",
                Message = "Hai lead đều có cơ hội đang mở trong cùng một pipeline — đóng một cơ hội trước khi hợp nhất."
            });
        return issues;
    }

    internal static Dictionary<string, Guid> DefaultFieldChoices(IReadOnlyList<CrmLead> leads)
    {
        // Giá trị mới nhất không rỗng (theo mốc tương tác gần nhất, rồi ngày tạo)
        var ordered = leads.OrderByDescending(l => l.LastInteractedAtUtc ?? l.CreatedAtUtc).ThenByDescending(l => l.CreatedAtUtc).ToList();
        Guid Pick(Func<CrmLead, bool> hasValue) => (ordered.FirstOrDefault(hasValue) ?? ordered[0]).Id;
        return new Dictionary<string, Guid>
        {
            ["FullName"] = Pick(l => !string.IsNullOrWhiteSpace(l.FullName)),
            ["Phone"] = Pick(l => !string.IsNullOrWhiteSpace(l.PhoneE164)),
            ["Email"] = Pick(l => !string.IsNullOrWhiteSpace(l.Email)),
            ["Program"] = Pick(l => l.ProgramId != null || !string.IsNullOrWhiteSpace(l.TargetProgram)),
            ["PriorityTier"] = Pick(_ => true),
            ["SubmitterRelation"] = Pick(_ => true)
        };
    }

    private async Task<List<CrmDuplicateMatchDto>> ToMatchDtosAsync(IReadOnlyList<CrmDuplicateEvaluator.Match> matches, CancellationToken ct)
    {
        if (matches.Count == 0) return new List<CrmDuplicateMatchDto>();
        var leadIds = matches.Select(m => m.Candidate.LeadId).ToList();
        var names = await _context.CrmLeads.AsNoTracking().Where(l => leadIds.Contains(l.Id)).ToDictionaryAsync(l => l.Id, l => l.FullName, ct);
        var buIds = matches.Select(m => m.Candidate.BusinessUnitId).Distinct().ToList();
        var buNames = await _context.BusinessUnits.AsNoTracking().Where(b => buIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Name, ct);
        var ownerIds = matches.Where(m => m.Candidate.AssignedToUserId != null).Select(m => m.Candidate.AssignedToUserId!.Value).Distinct().ToList();
        var owners = await _context.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var list = new List<CrmDuplicateMatchDto>();
        foreach (var m in matches)
        {
            var c = m.Candidate;
            var canView = await CanViewAsync(c.LegalEntityId, c.BusinessUnitId, c.BranchId, c.AssignedToUserId, ct);
            list.Add(new CrmDuplicateMatchDto
            {
                LeadId = canView ? c.LeadId : null,
                LeadCode = canView ? c.LeadCode : null,
                FullName = canView ? names.GetValueOrDefault(c.LeadId) : null,
                Status = canView ? c.Status : null,
                BusinessUnitId = c.BusinessUnitId,
                BusinessUnitName = buNames.GetValueOrDefault(c.BusinessUnitId),
                AssignedToName = c.AssignedToUserId is { } o ? owners.GetValueOrDefault(o) : null,
                LastInteractedAtUtc = canView ? c.LastInteractedAtUtc : null,
                Group = m.Group,
                Action = m.Action,
                RuleCodes = m.Rules.Select(r => r.Code).ToList(),
                MatchedFields = m.MatchedFields.ToList(),
                CanView = canView
            });
        }
        return list;
    }

    private async Task<bool> CanViewAsync(Guid le, Guid bu, Guid? br, Guid? assignedTo, CancellationToken ct) =>
        await HasScopedAsync(CrmPermissions.LeadView, le, bu, br, ct)
        || (_currentUser.UserId is { } uid && assignedTo == uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadOwn, ct));

    private async Task<bool> HasScopedAsync(string permission, Guid le, Guid bu, Guid? br, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, permission, le, bu, br, ct));

    private async Task<bool> HasGlobalPiiAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.PiiView, ct));

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
