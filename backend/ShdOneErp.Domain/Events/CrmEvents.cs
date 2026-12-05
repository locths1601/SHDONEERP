using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// CRM Phase B — B0: sự kiện CRM phát qua outbox (đóng AS-A-26). Ghi bằng BaseEntity.AddDomainEvent → interceptor → System_OutboxMessages
// trong cùng transaction với nghiệp vụ. Bên tiêu thụ: SLA (FEAT-15), thông báo (FEAT-16), dòng thời gian (FEAT-27).

public abstract record CrmDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    public Guid? ActorUserId { get; init; }
}

/// <summary>Lead được giao (tay, khi tạo, tự động). Source: Manual | OnCreate | RoundRobin | Merge.</summary>
public sealed record CrmLeadAssignedEvent : CrmDomainEvent
{
    public Guid LeadId { get; init; }
    public string LeadCode { get; init; } = string.Empty;
    public Guid AssignedToUserId { get; init; }
    public Guid? PreviousUserId { get; init; }
    public DateTime AssignedAtUtc { get; init; }
    public string PriorityTier { get; init; } = "Warm";
    public string Source { get; init; } = "Manual";
    public Guid LegalEntityId { get; init; }
    public Guid BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
}

/// <summary>Lead mới được tạo (tay / ingest). Chưa giao → SLA engine thử phân bổ vòng tròn.</summary>
public sealed record CrmLeadCreatedEvent : CrmDomainEvent
{
    public Guid LeadId { get; init; }
    public string LeadCode { get; init; } = string.Empty;
    public Guid? AssignedToUserId { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
}

/// <summary>Nhật ký tư vấn đầu tiên kể từ lần giao gần nhất (dừng SLA phản hồi).</summary>
public sealed record CrmLeadContactedEvent : CrmDomainEvent
{
    public Guid LeadId { get; init; }
    public Guid UserId { get; init; }
    public Guid ConsultationLogId { get; init; }
    public DateTime ContactedAtUtc { get; init; }
}

/// <summary>Lead bị thu hồi (quá hạn SLA) — B2 phát.</summary>
public sealed record CrmLeadReclaimedEvent : CrmDomainEvent
{
    public Guid LeadId { get; init; }
    public string LeadCode { get; init; } = string.Empty;
    public Guid FromUserId { get; init; }
    public int MinutesOverdue { get; init; }
    public Guid? ViolationId { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
}

/// <summary>Khách tương tác lại: ingest trùng (touchpoint mới) hoặc tin đến.</summary>
public sealed record CrmLeadReinteractedEvent : CrmDomainEvent
{
    public Guid LeadId { get; init; }
    public string LeadCode { get; init; } = string.Empty;
    public string Channel { get; init; } = "Form";
    public Guid? AssignedToUserId { get; init; }

    /// <summary>B5: trích nội dung tin khách nhắn (Zalo OA) cho NTF-CRM-06.</summary>
    public string? Preview { get; init; }
}

public sealed record CrmOpportunityStageChangedEvent : CrmDomainEvent
{
    public Guid OpportunityId { get; init; }
    public string OpportunityCode { get; init; } = string.Empty;
    public Guid LeadId { get; init; }
    public string FromStage { get; init; } = string.Empty;
    public string ToStage { get; init; } = string.Empty;
    public string FromCategory { get; init; } = string.Empty;
    public string ToCategory { get; init; } = string.Empty;
    public Guid AssignedToUserId { get; init; }
    public bool GateOverridden { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
}

public sealed record CrmOpportunityWonEvent : CrmDomainEvent
{
    public Guid OpportunityId { get; init; }
    public Guid? StudentPartyId { get; init; }
    public Guid? ProgramId { get; init; }
    public Guid? IntakeId { get; init; }
    public decimal EstimatedValue { get; init; }
}

public sealed record CrmStageGateOverriddenEvent : CrmDomainEvent
{
    public Guid OpportunityId { get; init; }
    public string OpportunityCode { get; init; } = string.Empty;
    public string Stage { get; init; } = string.Empty;
    public string Reason { get; init; } = string.Empty;
    public IReadOnlyList<string> FailedRequirements { get; init; } = Array.Empty<string>();
    public Guid LegalEntityId { get; init; }
    public Guid BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
}

public sealed record CrmLeadMergedEvent : CrmDomainEvent
{
    public Guid SurvivorId { get; init; }
    public IReadOnlyList<Guid> MergedIds { get; init; } = Array.Empty<Guid>();
}

/// <summary>
/// Sổ đồng ý (A5) ghi outbox với EventType = "ConsentWithdrawn" (tên ngắn). Kiểu này để outbox giải mã và giao cho handler (NTF-CRM-14).
/// <c>EventId</c> trong payload là Id của sự kiện đồng ý (Prv_ConsentEvents).
/// </summary>
public sealed record ConsentWithdrawn : IDomainEvent
{
    public Guid EventId { get; init; }
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    public Guid ContactPointId { get; init; }
    public string PurposeCode { get; init; } = string.Empty;
    public string? Channel { get; init; }
    public string? BrandCode { get; init; }
}
