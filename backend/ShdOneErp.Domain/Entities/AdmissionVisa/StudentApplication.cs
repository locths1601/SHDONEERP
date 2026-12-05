using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Organization;
using PartyEntity = ShdOneErp.Domain.Entities.Party.Party;

namespace ShdOneErp.Domain.Entities.AdmissionVisa;

public class StudentApplication : BaseEntity
{
    public string ApplicationCode { get; private set; } = string.Empty;
    public Guid StudentPartyId { get; private set; }
    public PartyEntity? StudentParty { get; private set; }

    public Guid LegalEntityId { get; private set; }
    public LegalEntity? LegalEntity { get; private set; }

    public Guid? BusinessUnitId { get; private set; }
    public BusinessUnit? BusinessUnit { get; private set; }

    public Guid? BranchId { get; private set; }
    public Branch? Branch { get; private set; }

    public string TargetMarket { get; private set; } = string.Empty; // Korea, Japan, Germany, Australia, etc.
    public string IntakeTerm { get; private set; } = string.Empty;    // 2026-Fall, 2027-Spring
    public string ProgramName { get; private set; } = string.Empty;   // Du học tiếng D4-1, Du học nghề D4-6, etc.
    public string Status { get; private set; } = "Draft";             // Draft, Submitted, UnderReview, Accepted, Rejected, Withdrawn

    public Guid? AssignedUserId { get; private set; }
    public string? Notes { get; private set; }

    public bool IsDeleted { get; private set; } = false;
    public DateTime? DeletedAtUtc { get; private set; }

    public ICollection<ChecklistItem> ChecklistItems { get; private set; } = new List<ChecklistItem>();

    private StudentApplication() { }

    public StudentApplication(
        string applicationCode,
        Guid studentPartyId,
        Guid legalEntityId,
        string targetMarket,
        string intakeTerm,
        string programName,
        Guid? businessUnitId = null,
        Guid? branchId = null,
        Guid? assignedUserId = null,
        string? notes = null)
    {
        if (string.IsNullOrWhiteSpace(applicationCode))
            throw new BusinessRuleViolationException("INVALID_APPLICATION_CODE", "Mã hồ sơ du học không được để trống.");
        if (studentPartyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_STUDENT_PARTY", "Học viên chỉ định không hợp lệ.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_LEGAL_ENTITY", "Pháp nhân tiếp nhận hồ sơ không hợp lệ.");
        if (string.IsNullOrWhiteSpace(targetMarket))
            throw new BusinessRuleViolationException("INVALID_TARGET_MARKET", "Thị trường du học mục tiêu không được để trống.");
        if (string.IsNullOrWhiteSpace(intakeTerm))
            throw new BusinessRuleViolationException("INVALID_INTAKE_TERM", "Kỳ tuyển sinh không được để trống.");
        if (string.IsNullOrWhiteSpace(programName))
            throw new BusinessRuleViolationException("INVALID_PROGRAM_NAME", "Chương trình tuyển sinh không được để trống.");

        ApplicationCode = applicationCode.Trim().ToUpperInvariant();
        StudentPartyId = studentPartyId;
        LegalEntityId = legalEntityId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        TargetMarket = targetMarket.Trim();
        IntakeTerm = intakeTerm.Trim();
        ProgramName = programName.Trim();
        AssignedUserId = assignedUserId;
        Notes = notes?.Trim();
        Status = "Draft";
    }

    public void Update(string targetMarket, string intakeTerm, string programName, string? notes = null)
    {
        if (string.IsNullOrWhiteSpace(targetMarket))
            throw new BusinessRuleViolationException("INVALID_TARGET_MARKET", "Thị trường du học mục tiêu không được để trống.");
        if (string.IsNullOrWhiteSpace(intakeTerm))
            throw new BusinessRuleViolationException("INVALID_INTAKE_TERM", "Kỳ tuyển sinh không được để trống.");
        if (string.IsNullOrWhiteSpace(programName))
            throw new BusinessRuleViolationException("INVALID_PROGRAM_NAME", "Chương trình tuyển sinh không được để trống.");

        TargetMarket = targetMarket.Trim();
        IntakeTerm = intakeTerm.Trim();
        ProgramName = programName.Trim();
        Notes = notes?.Trim();
        MarkUpdated();
    }

    /// <summary>
    /// BE-FLOW-1: chỉ cho phép chuyển trạng thái theo ma trận <see cref="StudentApplicationStatus"/>.
    /// Giữ nguyên trạng thái (cùng giá trị) được phép để cập nhật ghi chú — không phải là một bước chuyển.
    /// </summary>
    public void UpdateStatus(string newStatus, string? notes = null)
    {
        if (string.IsNullOrWhiteSpace(newStatus))
            throw new BusinessRuleViolationException("INVALID_STATUS", "Trạng thái hồ sơ không được để trống.");

        var canonical = StudentApplicationStatus.Normalize(newStatus)
            ?? throw new BusinessRuleViolationException("INVALID_STATUS", $"Trạng thái '{newStatus}' không hợp lệ.");

        if (!StudentApplicationStatus.CanTransition(Status, canonical))
            throw new BusinessRuleViolationException(
                StudentApplicationStatus.InvalidTransitionCode,
                $"Không thể chuyển hồ sơ từ trạng thái '{Status}' sang '{canonical}'.");

        Status = canonical;
        if (!string.IsNullOrWhiteSpace(notes))
        {
            Notes = notes.Trim();
        }
        MarkUpdated();
    }

    public void AssignUser(Guid? userId)
    {
        AssignedUserId = userId;
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        DeletedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public ChecklistItem AddChecklistItem(string itemCode, string itemName, string category = "Other", bool isRequired = true, string? notes = null)
    {
        var item = new ChecklistItem(Id, itemCode, itemName, category, isRequired, notes);
        ChecklistItems.Add(item);
        return item;
    }

    public void InitializeStandardChecklist()
    {
        if (ChecklistItems.Count > 0) return;

        AddChecklistItem("PASSPORT", "Hộ chiếu (còn hạn tối thiểu 12 tháng)", "Identity", true);
        AddChecklistItem("ID_CARD", "Căn cước công dân học viên & phụ huynh", "Identity", true);
        AddChecklistItem("BIRTH_CERT", "Giấy khai sinh (bản sao/trích lục)", "Identity", true);
        AddChecklistItem("ACADEMIC_TRANSCRIPT", "Học bạ / Bảng điểm bậc học cao nhất", "Academic", true);
        AddChecklistItem("GRADUATION_CERT", "Bằng tốt nghiệp / Giấy chứng nhận tốt nghiệp tạm thời", "Academic", true);
        AddChecklistItem("FINANCIAL_PROOF", "Sổ tiết kiệm & Xác nhận số dư ngân hàng", "Financial", true);
        AddChecklistItem("HEALTH_CERT", "Giấy khám sức khỏe theo mẫu bệnh viện chỉ định", "Medical", true);
        AddChecklistItem("PHOTO_PORTRAIT", "Ảnh chân dung 3.5x4.5 chuẩn quốc tế (phông trắng)", "Identity", true);
        AddChecklistItem("CRIMINAL_RECORD", "Phiếu lý lịch tư pháp số 2", "Legal", false);
    }
}

/// <summary>
/// Vòng đời hồ sơ tuyển sinh/du học (BE-FLOW-1).
/// Luồng chính: Draft → Submitted → UnderReview → Accepted | Rejected.
/// Rút hồ sơ (Withdrawn) được phép từ mọi trạng thái chưa kết thúc.
/// Accepted / Rejected / Withdrawn là trạng thái kết thúc.
/// </summary>
public static class StudentApplicationStatus
{
    public const string Draft = "Draft";
    public const string Submitted = "Submitted";
    public const string UnderReview = "UnderReview";
    public const string Accepted = "Accepted";
    public const string Rejected = "Rejected";
    public const string Withdrawn = "Withdrawn";

    public const string InvalidTransitionCode = "ADMISSION_INVALID_STATUS_TRANSITION";

    public static readonly IReadOnlyList<string> All = new[] { Draft, Submitted, UnderReview, Accepted, Rejected, Withdrawn };

    // TBD (PO): các bước chưa có quyết định nghiệp vụ nên CHƯA cho phép:
    //  - Submitted → Draft (trả hồ sơ về để sửa) / UnderReview → Submitted (yêu cầu bổ sung hồ sơ);
    //  - Accepted → Withdrawn (học viên từ chối offer sau khi được nhận);
    //  - Rejected → Draft/Submitted (nộp lại sau khi bị từ chối);
    //  - các trạng thái mở rộng ở backlog (AdditionalDocsRequired, Approved/Denied visa, Completed).
    private static readonly IReadOnlyDictionary<string, string[]> Transitions = new Dictionary<string, string[]>(StringComparer.Ordinal)
    {
        [Draft] = new[] { Submitted, Withdrawn },
        [Submitted] = new[] { UnderReview, Withdrawn },
        [UnderReview] = new[] { Accepted, Rejected, Withdrawn },
        [Accepted] = Array.Empty<string>(),
        [Rejected] = Array.Empty<string>(),
        [Withdrawn] = Array.Empty<string>(),
    };

    /// <summary>Trả về tên trạng thái chuẩn (đúng hoa/thường) hoặc null nếu không hợp lệ.</summary>
    public static string? Normalize(string? status)
    {
        if (string.IsNullOrWhiteSpace(status)) return null;
        var trimmed = status.Trim();
        return All.FirstOrDefault(s => string.Equals(s, trimmed, StringComparison.OrdinalIgnoreCase));
    }

    public static bool IsTerminal(string? status)
    {
        var from = Normalize(status);
        return from != null && Transitions[from].Length == 0;
    }

    /// <summary>
    /// true nếu được phép chuyển <paramref name="fromStatus"/> → <paramref name="toStatus"/>.
    /// Cùng trạng thái được coi là hợp lệ (no-op, chỉ cập nhật ghi chú).
    /// </summary>
    public static bool CanTransition(string? fromStatus, string? toStatus)
    {
        var from = Normalize(fromStatus);
        var to = Normalize(toStatus);
        if (from == null || to == null) return false;
        if (from == to) return true;
        return Transitions[from].Contains(to);
    }
}

