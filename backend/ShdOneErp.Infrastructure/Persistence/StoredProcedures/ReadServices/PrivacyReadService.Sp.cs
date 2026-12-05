using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Privacy;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side module PRIVACY (migration 0089). Quyền kiểm ở controller / service gọi.</summary>
public class PrivacyReadService : IPrivacyReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public PrivacyReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<ConsentPurposeDto>> GetPurposesAsync(bool includeInactive, CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<ConsentPurposeDto>("sp_Prv_ConsentPurpose_GetAll", new { IncludeInactive = includeInactive }, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public async Task<IReadOnlyList<PrivacyNoticeDto>> GetNoticesAsync(Guid? legalEntityId, string? status, CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<PrivacyNoticeDto>("sp_Prv_PrivacyNotice_GetList", new { LegalEntityId = legalEntityId, Status = status }, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public async Task<ContactPointConsentsDto> GetByContactPointAsync(string contactPointType, string contactValue, CancellationToken ct = default)
    {
        var normalized = PrivacyConsentLedger.NormalizeContact(contactPointType, contactValue);
        var result = new ContactPointConsentsDto { ContactPointType = contactPointType, ContactValue = normalized ?? contactValue };
        if (normalized is null) return result;
        return await _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Prv_Consent_GetByContactPoint",
            async reader =>
            {
                var head = await reader.ReadFirstOrDefaultAsync<ContactPointHead>();
                result.ContactPointId = head?.ContactPointId;
                result.States = (await reader.ReadListAsync<ConsentStateDto>()).ToList();
                result.Events = (await reader.ReadListAsync<ConsentEventDto>()).ToList();
                return result;
            },
            new { ChannelType = contactPointType, Value = normalized },
            ct);
    }

    public Task<IReadOnlyList<ConsentEventDto>> GetBySubjectAsync(string subjectType, Guid subjectId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<ConsentEventDto>("sp_Prv_Consent_GetBySubject", new { SubjectType = subjectType, SubjectId = subjectId }, ct);

    public async Task<ConsentCheckResultDto> CheckAsync(string contactPointType, string contactValue, string purposeCode, string? channel,
        string? brandCode, CancellationToken ct = default)
    {
        var normalized = PrivacyConsentLedger.NormalizeContact(contactPointType, contactValue);
        if (normalized is null)
            return new ConsentCheckResultDto { Allowed = false, Status = PrvConsentStatuses.Unknown };
        var row = await _sp.ExecuteStoredProcedureSingleAsync<ConsentCheckResultDto>("sp_Prv_Consent_Check", new
        {
            ChannelType = contactPointType,
            Value = normalized,
            PurposeCode = purposeCode.Trim().ToUpperInvariant(),
            Channel = string.IsNullOrWhiteSpace(channel) ? null : channel,
            BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant()
        }, ct);
        return row ?? new ConsentCheckResultDto { Allowed = false, Status = PrvConsentStatuses.Unknown };
    }

    public Task<IReadOnlyList<ConsentReconciliationRowDto>> GetReconciliationAsync(ConsentReconciliationQuery query, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<ConsentReconciliationRowDto>("sp_Prv_Consent_Reconciliation", new
        {
            CurrentUserId = _currentUser.UserId,
            query.LegalEntityId,
            query.BusinessUnitId,
            FromDate = query.FromDate?.Date,
            ToDate = query.ToDate?.Date
        }, ct);

    public Task<IReadOnlyList<PrivacySettingDto>> GetSettingsAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<PrivacySettingDto>("sp_Prv_Setting_GetAll", null, ct);

    private sealed class ContactPointHead
    {
        public Guid? ContactPointId { get; set; }
    }
}

/// <summary>Read-side gia đình + đồng ý của lead (migration 0089). Phạm vi xem: lead xem được hoặc có cơ hội xem được.</summary>
public class CrmHouseholdReadService : ICrmHouseholdReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CrmHouseholdReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<CrmParticipantDto>> GetParticipantsAsync(Guid leadId, CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<CrmParticipantDto>("sp_Crm_LeadParticipant_GetByLead",
            new { CurrentUserId = _currentUser.UserId, LeadId = leadId }, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public Task<CrmLeadConsentReadModel> GetLeadConsentsAsync(Guid leadId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Crm_Lead_GetConsents",
            async reader =>
            {
                var contacts = await reader.ReadListAsync<CrmConsentContactRow>();
                var states = await reader.ReadListAsync<ConsentStateDto>();
                var events = await reader.ReadListAsync<ConsentEventDto>();
                return new CrmLeadConsentReadModel(contacts, states, events);
            },
            new { CurrentUserId = _currentUser.UserId, LeadId = leadId },
            ct);
}
