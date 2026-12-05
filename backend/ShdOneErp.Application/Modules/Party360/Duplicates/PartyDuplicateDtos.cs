namespace ShdOneErp.Application.Modules.Party360.Duplicates;

/// <summary>Dòng trả về từ sp_Party_FindDuplicateCandidates.</summary>
public record DuplicateCandidateRow
{
    public Guid PartyId { get; init; }
    public string FullName { get; init; } = string.Empty;
    public DateTime? DateOfBirth { get; init; }
    public bool MatchIdNumber { get; init; }
    public bool MatchFullName { get; init; }
    public bool MatchDateOfBirth { get; init; }
    public bool MatchBirthYear { get; init; }
    public bool MatchPhone { get; init; }
    public bool MatchEmail { get; init; }
    public string? Phone { get; init; }
    public string? Email { get; init; }
    public string? IdNumber { get; init; }
    public Guid? EmployeeId { get; init; }
    public string? EmployeeCode { get; init; }
    public string? EmployeeStatus { get; init; }
    public bool HasEffectiveEmployment { get; init; }
    public bool IsStudent { get; init; }
    public bool IsRelative { get; init; }
}

/// <summary>Thông tin người đang nhập, dùng để tìm trùng.</summary>
public record DuplicateCheckInput
{
    public string? IdNumber { get; init; }
    public string? FullName { get; init; }
    public DateTime? DateOfBirth { get; init; }
    public string? Phone { get; init; }
    public string? Email { get; init; }

    public bool HasAnyValue =>
        !string.IsNullOrWhiteSpace(IdNumber) || !string.IsNullOrWhiteSpace(FullName)
        || !string.IsNullOrWhiteSpace(Phone) || !string.IsNullOrWhiteSpace(Email);
}

public record DuplicateCheckRequest : DuplicateCheckInput
{
    public string Context { get; init; } = string.Empty;
    public Guid? LegalEntityId { get; init; }
    /// <summary>Bỏ qua chính người đang sửa (ngữ cảnh sửa hồ sơ).</summary>
    public Guid? ExcludePartyId { get; init; }
}

public record DuplicateRuleHitDto
{
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Action { get; init; } = string.Empty;
}

public record DuplicateMatchDto
{
    public Guid PartyId { get; init; }
    public string FullName { get; init; } = string.Empty;
    public DateTime? DateOfBirth { get; init; }
    public string? Phone { get; init; }
    public string? Email { get; init; }
    public string? IdNumber { get; init; }
    /// <summary>EmployeeActive | EmployeeFormer | Student | Parent | Other</summary>
    public string Group { get; init; } = string.Empty;
    public Guid? EmployeeId { get; init; }
    public string? EmployeeCode { get; init; }
    /// <summary>Mức mạnh nhất trong các quy tắc khớp: Block | Warn.</summary>
    public string Action { get; init; } = string.Empty;
    public IReadOnlyList<DuplicateRuleHitDto> Rules { get; init; } = Array.Empty<DuplicateRuleHitDto>();
    /// <summary>Tên các trường đã khớp, để hiển thị "Trùng: SĐT, Họ tên + Ngày sinh".</summary>
    public IReadOnlyList<string> MatchedFields { get; init; } = Array.Empty<string>();
    /// <summary>Người dùng hiện tại có quyền vượt chặn mọi quy tắc Chặn đã khớp với người này.</summary>
    public bool CanOverride { get; init; }
    /// <summary>Bỏ qua cảnh báo cần nhập lý do.</summary>
    public bool RequireReasonToIgnore { get; init; }
}

public record DuplicateCheckResponse
{
    /// <summary>None | Warn | Block</summary>
    public string HighestAction { get; init; } = "None";
    public IReadOnlyList<DuplicateMatchDto> Matches { get; init; } = Array.Empty<DuplicateMatchDto>();
}

/// <summary>Người dùng xử lý từng kết quả trùng như thế nào — gửi kèm khi lưu, backend kiểm tra lại.</summary>
public record DuplicateResolution
{
    /// <summary>Các người đã xác nhận "Không phải người này" (cảnh báo) hoặc "Vẫn tạo mới" (chặn, cần quyền).</summary>
    public List<Guid> IgnoredPartyIds { get; init; } = new();
    /// <summary>Lý do bỏ qua cảnh báo (khi quy tắc yêu cầu) / vượt chặn (bắt buộc).</summary>
    public string? Reason { get; init; }
}

// ------------------------------------------------------------------ Quản trị quy tắc

public record PartyDuplicateRuleDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string? Description { get; init; }
    public IReadOnlyList<string> Criteria { get; init; } = Array.Empty<string>();
    public string Action { get; init; } = string.Empty;
    public string? OverridePermission { get; init; }
    public bool RequireReasonToIgnore { get; init; }
    public IReadOnlyList<string> AppliesTo { get; init; } = Array.Empty<string>();
    public IReadOnlyList<string> SearchIn { get; init; } = Array.Empty<string>();
    public int SortOrder { get; init; }
    public bool IsActive { get; init; }
    public IReadOnlyList<PartyDuplicateRuleOverrideDto> Overrides { get; init; } = Array.Empty<PartyDuplicateRuleOverrideDto>();
    public string? RowVersionBase64 { get; init; }
}

public record PartyDuplicateRuleOverrideDto
{
    public Guid LegalEntityId { get; init; }
    public string? LegalEntityName { get; init; }
    public string Action { get; init; } = string.Empty;
}

public record SavePartyDuplicateRuleRequest
{
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string? Description { get; init; }
    public List<string> Criteria { get; init; } = new();
    public string Action { get; init; } = "Warn";
    public string? OverridePermission { get; init; }
    public bool RequireReasonToIgnore { get; init; }
    public List<string> AppliesTo { get; init; } = new();
    public List<string> SearchIn { get; init; } = new();
    public int SortOrder { get; init; } = 100;
    public bool IsActive { get; init; } = true;
    public string? RowVersionBase64 { get; init; }
}

public record SetDuplicateRuleOverrideRequest
{
    public Guid LegalEntityId { get; init; }
    /// <summary>Block | Warn, hoặc null để bỏ ghi đè.</summary>
    public string? Action { get; init; }
    public string? RowVersionBase64 { get; init; }
}
