using ShdOneErp.Domain.Entities.Hrm.Setup;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

/// <summary>Trạng thái một trường trong kịch bản biến động hàng loạt (docs/hrm/HRM_BULK_ACTION_P0_SPEC.md §1).</summary>
public static class BulkFieldStates
{
    public const string Required = "required";
    public const string Optional = "optional";
    public const string Hidden = "hidden";
}

/// <summary>Khóa trường dùng trong <see cref="BulkScenarioDto.Fields"/> — cũng là tên trường trả về FE.</summary>
public static class BulkScenarioFields
{
    public const string OrgUnit = "orgUnit";
    public const string Position = "position";
    public const string Job = "job";
    public const string Grade = "grade";
    public const string Branch = "branch";
    public const string Manager = "manager";
    public const string Compensation = "compensation";
    public const string Amendment = "amendment";
    public const string Contract = "contract";

    public static readonly IReadOnlyList<string> All = new[] { OrgUnit, Position, Job, Grade, Branch, Manager, Compensation, Amendment, Contract };

    /// <summary>Nhãn tiếng Việt cho thông báo lỗi.</summary>
    public static string Label(string field) => field switch
    {
        OrgUnit => "Đơn vị",
        Position => "Chức vụ",
        Job => "Chức danh",
        Grade => "Cấp bậc",
        Branch => "Nơi làm việc",
        Manager => "Quản lý trực tiếp",
        Compensation => "Lương",
        Amendment => "Phụ lục hợp đồng",
        Contract => "Hợp đồng mới",
        _ => field
    };
}

/// <summary>Mã chặn bổ sung của preview / commit hàng loạt (spec P0 §2).</summary>
public static class BulkBlockingCodes
{
    public const string FieldNotAllowed = "FIELD_NOT_ALLOWED";
    public const string RequiredFieldMissing = "REQUIRED_FIELD_MISSING";
    public const string OffboardingInProgress = "OFFBOARDING_IN_PROGRESS";
    public const string TargetOrgUnitInactive = "TARGET_ORG_UNIT_INACTIVE";
    public const string TargetOrgUnitOtherLegalEntity = "TARGET_ORG_UNIT_OTHER_LEGAL_ENTITY";
    public const string PositionNotInOrgUnit = "POSITION_NOT_IN_ORG_UNIT";
    public const string ReportingCycle = "REPORTING_CYCLE";
    public const string FutureActionConflict = "FUTURE_ACTION_CONFLICT";
}

/// <summary>Mã cảnh báo (không chặn) — song song chỉ số với Warnings của dòng preview.</summary>
public static class BulkWarningCodes
{
    public const string OffboardingPending = "OFFBOARDING_PENDING";
    /// <summary>Pháp chế — chờ xác nhận, chưa phải chính sách được duyệt.</summary>
    public const string ContractAmendmentRecommended = "CONTRACT_AMENDMENT_RECOMMENDED";
    /// <summary>Pháp chế — chờ xác nhận, chưa phải chính sách được duyệt.</summary>
    public const string SalaryDecreaseConsent = "SALARY_DECREASE_CONSENT";
    public const string HeadcountOverQuota = "HEADCOUNT_OVER_QUOTA";
    /// <summary>Cảnh báo của engine đơn lẻ (thời hạn HĐ, phụ cấp…) chưa gắn mã riêng.</summary>
    public const string Other = "OTHER";
}

/// <summary>Đồ thị báo cáo nhân sự → quản lý trực tiếp.</summary>
public static class BulkReportingGraph
{
    /// <summary>
    /// Gán <paramref name="newManagerId"/> làm quản lý của <paramref name="employeeId"/> có tạo vòng không
    /// (đi ngược chuỗi quản lý từ người quản lý mới mà gặp lại nhân sự). Dừng an toàn nếu dữ liệu đã có vòng khác.
    /// </summary>
    public static bool CreatesCycle(Guid employeeId, Guid newManagerId, IReadOnlyDictionary<Guid, Guid?> managerOf)
    {
        var visited = new HashSet<Guid>();
        Guid? cur = newManagerId;
        while (cur.HasValue && visited.Add(cur.Value))
        {
            if (cur.Value == employeeId) return true;
            cur = managerOf.TryGetValue(cur.Value, out var next) ? next : null;
        }
        return false;
    }
}

public class BulkScenarioDto
{
    public string SystemAction { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    /// <summary>orgUnit, position, job, grade, branch, manager, compensation, amendment, contract → required | optional | hidden.</summary>
    public Dictionary<string, string> Fields { get; set; } = new();
    public List<string> LegalNotes { get; set; } = new();
}

/// <summary>Kết quả đối chiếu thay đổi của một dòng với kịch bản.</summary>
public sealed record BulkScenarioViolation(string Code, string Message);

/// <summary>
/// Nguồn chân lý (backend) cho kịch bản biến động hàng loạt: SystemAction → trường bắt buộc / tùy chọn / ẩn.
/// FE chỉ render theo catalog này; preview / commit kiểm lại bằng <see cref="Validate"/>.
/// Lệch so với bảng spec §1 (giữ hành vi code đúng nghiệp vụ):
/// CONFIRM_PROBATION luôn cần hợp đồng mới (DecisionType bắt buộc LegalDocumentMode = NewContract) → contract = required;
/// loại quyết định cấu hình LegalDocumentMode = NewContract → contract coi như required dù catalog ghi hidden.
/// </summary>
public static class BulkScenarioCatalog
{
    private const string R = BulkFieldStates.Required;
    private const string O = BulkFieldStates.Optional;
    private const string H = BulkFieldStates.Hidden;

    private const string LegalPending = "Chờ pháp chế xác nhận";

    private static BulkScenarioDto Make(string action, string label, string description,
        string orgUnit, string position, string job, string grade, string branch, string manager,
        string compensation, string amendment, string contract, params string[] legalNotes) => new()
    {
        SystemAction = action,
        Label = label,
        Description = description,
        Fields = new Dictionary<string, string>
        {
            [BulkScenarioFields.OrgUnit] = orgUnit,
            [BulkScenarioFields.Position] = position,
            [BulkScenarioFields.Job] = job,
            [BulkScenarioFields.Grade] = grade,
            [BulkScenarioFields.Branch] = branch,
            [BulkScenarioFields.Manager] = manager,
            [BulkScenarioFields.Compensation] = compensation,
            [BulkScenarioFields.Amendment] = amendment,
            [BulkScenarioFields.Contract] = contract,
        },
        LegalNotes = legalNotes.ToList()
    };

    private static readonly string NoteAmendment =
        $"Thay đổi lương, chức danh hoặc nơi làm việc là thay đổi nội dung hợp đồng lao động — nên lập phụ lục hợp đồng ({LegalPending}).";
    private static readonly string NoteSalaryDecrease =
        $"Giảm lương cần có thỏa thuận bằng văn bản của người lao động ({LegalPending}).";
    private static readonly string NoteTransfer =
        $"Điều chuyển sang công việc / nơi làm việc khác hợp đồng cần sự đồng ý của người lao động hoặc thuộc trường hợp luật cho phép ({LegalPending}).";

    private static readonly IReadOnlyList<BulkScenarioDto> Scenarios = new[]
    {
        //   SystemAction                        Nhãn                         Mô tả                                                    orgUnit pos job grade branch mgr comp amend contract
        Make(HrSystemActions.Transfer, "Điều chuyển đơn vị", "Chuyển nhân sự sang đơn vị và chức vụ mới.",
            R, R, O, O, O, O, O, O, H, NoteTransfer, NoteAmendment, NoteSalaryDecrease),
        Make(HrSystemActions.Promote, "Thăng chức", "Bổ nhiệm lên chức vụ / cấp bậc cao hơn.",
            O, R, O, R, H, O, O, O, H, NoteAmendment),
        Make(HrSystemActions.Demote, "Giáng chức", "Chuyển xuống chức vụ / cấp bậc thấp hơn.",
            O, R, O, R, H, O, O, O, H, NoteAmendment, NoteSalaryDecrease),
        Make(HrSystemActions.Appoint, "Bổ nhiệm", "Bổ nhiệm vào chức vụ quản lý.",
            O, R, O, O, H, O, O, O, H, NoteAmendment),
        Make(HrSystemActions.DismissPosition, "Miễn nhiệm", "Thôi giữ chức vụ quản lý, chuyển sang chức vụ khác trong đơn vị.",
            H, R, O, O, H, O, O, O, H, NoteAmendment, NoteSalaryDecrease),
        Make(HrSystemActions.ChangeGrade, "Nâng / xếp lại bậc", "Đổi cấp bậc trong thang bậc của đơn vị.",
            H, H, H, R, H, H, O, O, H, NoteSalaryDecrease),
        Make(HrSystemActions.ChangeManager, "Đổi quản lý trực tiếp", "Đổi người quản lý trực tiếp, giữ nguyên chức vụ.",
            H, H, H, H, H, R, H, H, H),
        Make(HrSystemActions.Relocate, "Đổi nơi làm việc", "Chuyển nơi làm việc (chi nhánh / văn phòng).",
            H, H, H, H, R, H, H, O, H, NoteAmendment),
        Make(HrSystemActions.ChangeCompensation, "Điều chỉnh lương", "Điều chỉnh lương cơ bản / phụ cấp.",
            H, H, H, H, H, H, R, O, H, NoteAmendment, NoteSalaryDecrease),
        // Lệch spec: spec ghi contract = hidden, nhưng code (DecisionType.SetAttributes) bắt buộc HĐ mới cho hết thử việc.
        Make(HrSystemActions.ConfirmProbation, "Công nhận hết thử việc", "Chuyển chính thức và ký hợp đồng lao động.",
            H, H, H, H, H, H, O, H, R),
        Make(HrSystemActions.RenewContract, "Ký tiếp hợp đồng", "Ký hợp đồng lao động mới nối tiếp hợp đồng cũ.",
            H, H, H, H, H, H, H, H, R),
    };

    private static readonly IReadOnlyDictionary<string, BulkScenarioDto> ByAction =
        Scenarios.ToDictionary(s => s.SystemAction, StringComparer.Ordinal);

    /// <summary>Bản sao danh sách kịch bản (caller sửa được mà không ảnh hưởng catalog).</summary>
    public static IReadOnlyList<BulkScenarioDto> GetAll() => Scenarios.Select(Clone).ToList();

    public static bool IsSupported(string? systemAction) => systemAction != null && ByAction.ContainsKey(systemAction);

    public static BulkScenarioDto? Find(string? systemAction)
        => systemAction != null && ByAction.TryGetValue(systemAction, out var s) ? Clone(s) : null;

    /// <summary>Lý do SystemAction không xử lý hàng loạt được (null = hỗ trợ).</summary>
    public static string? UnsupportedReason(string systemAction, string typeName)
    {
        if (IsSupported(systemAction)) return null;
        return systemAction switch
        {
            HrSystemActions.Terminate => "Nghỉ việc không xử lý hàng loạt ở đây — hãy dùng màn \"Nghỉ việc\" (có bàn giao công việc).",
            HrSystemActions.ConcurrentAssign or HrSystemActions.EndConcurrent =>
                $"Loại quyết định '{typeName}' (kiêm nhiệm) chưa hỗ trợ xử lý hàng loạt — hãy ghi nhận từng người.",
            _ => $"Loại quyết định '{typeName}' chưa hỗ trợ xử lý hàng loạt."
        };
    }

    /// <summary>
    /// Đối chiếu thay đổi đã gộp (giá trị chung + ghi đè) với kịch bản.
    /// Trường ẩn có giá trị → FIELD_NOT_ALLOWED; trường bắt buộc thiếu → REQUIRED_FIELD_MISSING.
    /// <paramref name="legalDocumentMode"/>: cấu hình hiệu lực của loại quyết định — NewContract thì hợp đồng luôn bắt buộc.
    /// </summary>
    public static BulkScenarioViolation? Validate(string systemAction, HrActionChanges changes, string? legalDocumentMode = null)
    {
        if (!ByAction.TryGetValue(systemAction, out var scenario))
            return new BulkScenarioViolation("ACTION_NOT_SUPPORTED", UnsupportedReason(systemAction, systemAction)!);

        var fields = new Dictionary<string, string>(scenario.Fields);
        if (legalDocumentMode == LegalDocumentModes.NewContract)
            fields[BulkScenarioFields.Contract] = BulkFieldStates.Required;

        var notAllowed = new List<string>();
        var missing = new List<string>();
        if (changes.EndAssignmentId.HasValue) notAllowed.Add("Chức vụ kiêm nhiệm cần thôi");
        foreach (var field in BulkScenarioFields.All)
        {
            var state = fields[field];
            var has = HasValue(field, changes);
            if (state == BulkFieldStates.Hidden && has) notAllowed.Add(BulkScenarioFields.Label(field));
            else if (state == BulkFieldStates.Required && !has) missing.Add(BulkScenarioFields.Label(field));
        }

        if (notAllowed.Count > 0)
            return new BulkScenarioViolation("FIELD_NOT_ALLOWED",
                $"Kịch bản \"{scenario.Label}\" không dùng trường: {string.Join(", ", notAllowed)}.");
        if (missing.Count > 0)
            return new BulkScenarioViolation("REQUIRED_FIELD_MISSING",
                $"Kịch bản \"{scenario.Label}\" bắt buộc nhập: {string.Join(", ", missing)}.");
        return null;
    }

    private static bool HasValue(string field, HrActionChanges c) => field switch
    {
        BulkScenarioFields.OrgUnit => c.OrgUnitId.HasValue,
        BulkScenarioFields.Position => c.OrgUnitPositionId.HasValue,
        BulkScenarioFields.Job => c.JobId.HasValue,
        BulkScenarioFields.Grade => c.GradeId.HasValue,
        BulkScenarioFields.Branch => c.BranchId.HasValue,
        BulkScenarioFields.Manager => c.ReportingManagerEmployeeId.HasValue,
        BulkScenarioFields.Compensation => c.Compensation != null,
        BulkScenarioFields.Amendment => c.IncludeAmendment || c.Amendment != null,
        BulkScenarioFields.Contract => c.Contract != null,
        _ => false
    };

    private static BulkScenarioDto Clone(BulkScenarioDto s) => new()
    {
        SystemAction = s.SystemAction,
        Label = s.Label,
        Description = s.Description,
        Fields = new Dictionary<string, string>(s.Fields),
        LegalNotes = s.LegalNotes.ToList()
    };
}
