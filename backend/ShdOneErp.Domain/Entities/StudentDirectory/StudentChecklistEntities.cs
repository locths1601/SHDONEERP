using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.StudentDirectory;

/// <summary>Trạng thái vòng đời của một bộ checklist hồ sơ.</summary>
public static class ChecklistTemplateStatus
{
    public const string Draft = "Draft";
    public const string Published = "Published";
    public const string Retired = "Retired";
}

/// <summary>Mức độ bắt buộc của hạng mục hồ sơ.</summary>
public static class ChecklistRequirementLevel
{
    /// <summary>Bắt buộc với mọi học viên.</summary>
    public const string Required = "Required";
    /// <summary>"Nếu có" — chỉ tính khi nhân viên hồ sơ xác nhận áp dụng cho học viên.</summary>
    public const string Conditional = "Conditional";
    /// <summary>Khuyến khích, không tính vào tiến độ.</summary>
    public const string Optional = "Optional";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Required, Conditional, Optional };
}

/// <summary>Thời điểm học viên phải cung cấp hạng mục.</summary>
public static class ChecklistSubmissionTiming
{
    /// <summary>Nộp ngay khi tiếp nhận (trong hạn của giai đoạn).</summary>
    public const string AtIntake = "AtIntake";
    /// <summary>Được bổ sung sau — tới hạn bổ sung đã cấu hình.</summary>
    public const string Later = "Later";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { AtIntake, Later };
}

/// <summary>Trạng thái xử lý một hạng mục hồ sơ của học viên.</summary>
public static class ChecklistItemStatus
{
    public const string Pending = "Pending";
    public const string Submitted = "Submitted";
    public const string Passed = "Passed";
    public const string NeedsSupplement = "NeedsSupplement";
    public const string NotApplicable = "NotApplicable";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Pending, Submitted, Passed, NeedsSupplement, NotApplicable };
}

/// <summary>
/// Bộ checklist hồ sơ học viên (aggregate root): giai đoạn + hạng mục + hiệu lực áp dụng.
/// Chỉ bản Draft được chỉnh sửa; bản Published bất biến — muốn thay đổi phải tạo phiên bản mới.
/// </summary>
public class ChecklistTemplate : BaseEntity
{
    private readonly List<ChecklistTemplateStage> _stages = new();
    private readonly List<ChecklistTemplateItem> _items = new();

    public string Code { get; private set; } = string.Empty;
    public int VersionNo { get; private set; } = 1;
    public string Name { get; private set; } = string.Empty;
    public string MarketCode { get; private set; } = string.Empty;
    public Guid? LegalEntityId { get; private set; }
    public string? Description { get; private set; }
    public string? SourceDocument { get; private set; }
    public string Status { get; private set; } = ChecklistTemplateStatus.Draft;
    public DateOnly EffectiveFrom { get; private set; }
    public DateOnly? EffectiveTo { get; private set; }
    public DateTime? PublishedAtUtc { get; private set; }
    public Guid? PublishedByUserId { get; private set; }
    public DateTime? RetiredAtUtc { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public IReadOnlyCollection<ChecklistTemplateStage> Stages => _stages.AsReadOnly();
    public IReadOnlyCollection<ChecklistTemplateItem> Items => _items.AsReadOnly();

    private ChecklistTemplate() { }

    public ChecklistTemplate(string code, int versionNo, Guid? userId)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Mã bộ checklist không được để trống.");
        if (versionNo < 1)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phiên bản phải lớn hơn hoặc bằng 1.");

        Code = code.Trim().ToUpperInvariant();
        VersionNo = versionNo;
        CreatedByUserId = userId;
    }

    public bool IsDraft => Status == ChecklistTemplateStatus.Draft;

    public void SetHeader(
        string name,
        string marketCode,
        Guid? legalEntityId,
        string? description,
        string? sourceDocument,
        DateOnly effectiveFrom,
        DateOnly? effectiveTo,
        Guid? userId)
    {
        EnsureDraft();

        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tên bộ checklist không được để trống.");
        if (string.IsNullOrWhiteSpace(marketCode))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Thị trường áp dụng không được để trống.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("INVALID_EFFECTIVE_PERIOD", "Ngày hết hiệu lực phải sau hoặc bằng ngày bắt đầu hiệu lực.");

        Name = name.Trim();
        MarketCode = marketCode.Trim().ToUpperInvariant();
        LegalEntityId = legalEntityId;
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SourceDocument = string.IsNullOrWhiteSpace(sourceDocument) ? null : sourceDocument.Trim();
        EffectiveFrom = effectiveFrom;
        EffectiveTo = effectiveTo;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Thay toàn bộ cấu trúc giai đoạn & hạng mục (chỉ bản Draft).</summary>
    public void ReplaceDefinition(IReadOnlyList<StageDefinition> stages, IReadOnlyList<ItemDefinition> items)
    {
        EnsureDraft();

        var stageCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in stages)
        {
            if (string.IsNullOrWhiteSpace(s.Code) || !stageCodes.Add(s.Code.Trim()))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mã giai đoạn '{s.Code}' trống hoặc bị trùng.");
        }

        var docKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var i in items)
        {
            if (!stageCodes.Contains(i.StageCode?.Trim() ?? string.Empty))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Hạng mục '{i.DocumentName}' thuộc giai đoạn không tồn tại ('{i.StageCode}').");
            if (string.IsNullOrWhiteSpace(i.DocumentCode) || !docKeys.Add($"{i.StageCode?.Trim()}|{i.DocumentCode.Trim()}"))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mã hồ sơ '{i.DocumentCode}' trống hoặc bị trùng trong giai đoạn '{i.StageCode}'.");
        }

        _items.Clear();
        _stages.Clear();

        var stageByCode = new Dictionary<string, ChecklistTemplateStage>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in stages)
        {
            var stage = new ChecklistTemplateStage(Id, s.Code, s.Name, s.Description, s.DisplayOrder, s.StartOffsetDays, s.DueOffsetDays);
            _stages.Add(stage);
            stageByCode[stage.Code] = stage;
        }

        foreach (var i in items)
        {
            var stage = stageByCode[i.StageCode.Trim()];
            if (i.DueOffsetDays.HasValue && i.DueOffsetDays.Value < stage.StartOffsetDays)
                throw new BusinessRuleViolationException("VALIDATION_ERROR",
                    $"Hạn bổ sung của '{i.DocumentName}' ({i.DueOffsetDays} ngày) không được trước ngày bắt đầu giai đoạn '{stage.Name}' ({stage.StartOffsetDays} ngày).");

            _items.Add(new ChecklistTemplateItem(
                Id, stage.Id, i.DocumentCode, i.DocumentName, i.Requirement, i.RequirementLevel, i.SubmissionTiming,
                i.DueOffsetDays, i.ValidityDays, i.FileNamePattern, i.DisplayOrder));
        }

        MarkUpdated();
    }

    public void Publish(Guid? userId)
    {
        EnsureDraft();

        if (_stages.Count == 0)
            throw new BusinessRuleViolationException("TEMPLATE_INCOMPLETE", "Bộ checklist phải có ít nhất một giai đoạn trước khi ban hành.");
        if (_items.Count == 0)
            throw new BusinessRuleViolationException("TEMPLATE_INCOMPLETE", "Bộ checklist phải có ít nhất một hạng mục hồ sơ trước khi ban hành.");
        if (!_items.Any(i => i.RequirementLevel == ChecklistRequirementLevel.Required))
            throw new BusinessRuleViolationException("TEMPLATE_INCOMPLETE", "Bộ checklist phải có ít nhất một hạng mục bắt buộc.");

        Status = ChecklistTemplateStatus.Published;
        PublishedAtUtc = DateTime.UtcNow;
        PublishedByUserId = userId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Ngừng áp dụng. Học viên đã áp vẫn giữ snapshot; không áp mới được nữa.</summary>
    public void Retire(DateOnly today, Guid? userId)
    {
        if (Status != ChecklistTemplateStatus.Published)
            throw new BusinessRuleViolationException("INVALID_STATUS", "Chỉ bộ checklist đang ban hành mới có thể ngừng áp dụng.");

        Status = ChecklistTemplateStatus.Retired;
        RetiredAtUtc = DateTime.UtcNow;
        if (!EffectiveTo.HasValue || EffectiveTo.Value > today)
            EffectiveTo = today < EffectiveFrom ? EffectiveFrom : today;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>
    /// Kết thúc hiệu lực một bản đang ban hành (dùng khi ban hành phiên bản kế tiếp cùng mã).
    /// </summary>
    public void CloseEffectivePeriod(DateOnly endDate, Guid? userId)
    {
        if (Status != ChecklistTemplateStatus.Published)
            throw new BusinessRuleViolationException("INVALID_STATUS", "Chỉ bộ checklist đang ban hành mới có thể kết thúc hiệu lực.");
        if (endDate < EffectiveFrom)
            throw new BusinessRuleViolationException("INVALID_EFFECTIVE_PERIOD",
                $"Không thể kết thúc hiệu lực phiên bản {VersionNo} trước ngày bắt đầu {EffectiveFrom:dd/MM/yyyy}.");

        EffectiveTo = endDate;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void SoftDelete(Guid? userId)
    {
        EnsureDraft();
        IsDeleted = true;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Hai khoảng hiệu lực có giao nhau hay không (EffectiveTo null = vô thời hạn).</summary>
    public bool OverlapsWith(DateOnly from, DateOnly? to)
    {
        var thisEnd = EffectiveTo ?? DateOnly.MaxValue;
        var otherEnd = to ?? DateOnly.MaxValue;
        return EffectiveFrom <= otherEnd && from <= thisEnd;
    }

    public bool IsEffectiveOn(DateOnly date) =>
        EffectiveFrom <= date && (!EffectiveTo.HasValue || EffectiveTo.Value >= date);

    private void EnsureDraft()
    {
        if (!IsDraft)
            throw new BusinessRuleViolationException("TEMPLATE_NOT_EDITABLE",
                "Chỉ bản nháp mới được chỉnh sửa. Hãy tạo phiên bản mới để thay đổi bộ checklist đã ban hành.");
    }

    public sealed record StageDefinition(string Code, string Name, string? Description, int DisplayOrder, int StartOffsetDays, int DueOffsetDays);

    public sealed record ItemDefinition(
        string StageCode,
        string DocumentCode,
        string DocumentName,
        string? Requirement,
        string RequirementLevel,
        string SubmissionTiming,
        int? DueOffsetDays,
        int? ValidityDays,
        string? FileNamePattern,
        int DisplayOrder);
}

public class ChecklistTemplateStage : BaseEntity
{
    public Guid TemplateId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public int DisplayOrder { get; private set; }
    public int StartOffsetDays { get; private set; }
    public int DueOffsetDays { get; private set; }

    private ChecklistTemplateStage() { }

    internal ChecklistTemplateStage(Guid templateId, string code, string name, string? description, int displayOrder, int startOffsetDays, int dueOffsetDays)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tên giai đoạn không được để trống.");
        if (startOffsetDays < 0)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Giai đoạn '{name}': ngày bắt đầu không được âm.");
        if (dueOffsetDays < startOffsetDays)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Giai đoạn '{name}': hạn hoàn tất phải sau hoặc bằng ngày bắt đầu.");

        TemplateId = templateId;
        Code = code.Trim().ToUpperInvariant();
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        DisplayOrder = displayOrder;
        StartOffsetDays = startOffsetDays;
        DueOffsetDays = dueOffsetDays;
    }
}

public class ChecklistTemplateItem : BaseEntity
{
    public Guid TemplateId { get; private set; }
    public Guid StageId { get; private set; }
    public string DocumentCode { get; private set; } = string.Empty;
    public string DocumentName { get; private set; } = string.Empty;
    public string? Requirement { get; private set; }
    public string RequirementLevel { get; private set; } = ChecklistRequirementLevel.Required;
    public string SubmissionTiming { get; private set; } = ChecklistSubmissionTiming.AtIntake;
    /// <summary>Hạn bổ sung (số ngày kể từ ngày nhập học). Null = theo hạn của giai đoạn.</summary>
    public int? DueOffsetDays { get; private set; }
    /// <summary>Thời hạn hiệu lực của giấy tờ (ngày) kể từ ngày cấp/công chứng. Null = không giới hạn.</summary>
    public int? ValidityDays { get; private set; }
    public string? FileNamePattern { get; private set; }
    public int DisplayOrder { get; private set; }

    private ChecklistTemplateItem() { }

    internal ChecklistTemplateItem(
        Guid templateId, Guid stageId, string documentCode, string documentName, string? requirement,
        string requirementLevel, string submissionTiming, int? dueOffsetDays, int? validityDays,
        string? fileNamePattern, int displayOrder)
    {
        if (string.IsNullOrWhiteSpace(documentName))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tên hạng mục hồ sơ không được để trống.");
        if (!ChecklistRequirementLevel.All.Contains(requirementLevel))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mức độ bắt buộc '{requirementLevel}' không hợp lệ.");
        if (!ChecklistSubmissionTiming.All.Contains(submissionTiming))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Thời điểm nộp '{submissionTiming}' không hợp lệ.");
        if (dueOffsetDays is < 0)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Hạn bổ sung của '{documentName}' không được âm.");
        if (validityDays is <= 0)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Thời hạn hiệu lực của '{documentName}' phải lớn hơn 0.");

        TemplateId = templateId;
        StageId = stageId;
        DocumentCode = documentCode.Trim().ToUpperInvariant();
        DocumentName = documentName.Trim();
        Requirement = string.IsNullOrWhiteSpace(requirement) ? null : requirement.Trim();
        RequirementLevel = requirementLevel;
        SubmissionTiming = submissionTiming;
        DueOffsetDays = dueOffsetDays;
        ValidityDays = validityDays;
        FileNamePattern = string.IsNullOrWhiteSpace(fileNamePattern) ? null : fileNamePattern.Trim();
        DisplayOrder = displayOrder;
    }
}

/// <summary>
/// Checklist hồ sơ đã áp cho một học viên — snapshot phiên bản bộ checklist tại thời điểm áp.
/// Thay đổi cấu hình về sau KHÔNG ảnh hưởng checklist đã áp.
/// </summary>
public class StudentChecklist : BaseEntity
{
    public const string StatusActive = "Active";
    public const string StatusClosed = "Closed";

    private readonly List<StudentChecklistItem> _items = new();

    public Guid PartyId { get; private set; }
    public Guid TemplateId { get; private set; }
    public string TemplateCode { get; private set; } = string.Empty;
    public string TemplateName { get; private set; } = string.Empty;
    public int TemplateVersionNo { get; private set; }
    public DateOnly EnrollmentDate { get; private set; }
    public string Status { get; private set; } = StatusActive;
    public Guid? AppliedByUserId { get; private set; }
    public DateTime? ClosedAtUtc { get; private set; }

    public IReadOnlyCollection<StudentChecklistItem> Items => _items.AsReadOnly();

    private StudentChecklist() { }

    public static StudentChecklist ApplyFrom(ChecklistTemplate template, Guid partyId, DateOnly enrollmentDate, Guid? userId)
    {
        if (template.Status != ChecklistTemplateStatus.Published)
            throw new BusinessRuleViolationException("TEMPLATE_NOT_PUBLISHED", "Chỉ áp được bộ checklist đã ban hành.");
        if (!template.IsEffectiveOn(enrollmentDate))
            throw new BusinessRuleViolationException("TEMPLATE_NOT_EFFECTIVE",
                $"Bộ checklist '{template.Name}' không có hiệu lực tại ngày nhập học {enrollmentDate:dd/MM/yyyy}.");

        var checklist = new StudentChecklist
        {
            PartyId = partyId,
            TemplateId = template.Id,
            TemplateCode = template.Code,
            TemplateName = template.Name,
            TemplateVersionNo = template.VersionNo,
            EnrollmentDate = enrollmentDate,
            AppliedByUserId = userId
        };

        var stageById = template.Stages.ToDictionary(s => s.Id);
        foreach (var item in template.Items)
        {
            var stage = stageById[item.StageId];
            checklist._items.Add(new StudentChecklistItem(checklist.Id, stage, item, enrollmentDate));
        }

        return checklist;
    }

    /// <summary>Đổi ngày nhập học => tính lại ngày bắt đầu giai đoạn và hạn nộp của mọi hạng mục.</summary>
    public void ChangeEnrollmentDate(DateOnly enrollmentDate)
    {
        if (EnrollmentDate == enrollmentDate)
            return;

        var deltaDays = enrollmentDate.DayNumber - EnrollmentDate.DayNumber;
        EnrollmentDate = enrollmentDate;
        foreach (var item in _items)
            item.ShiftSchedule(deltaDays);
        MarkUpdated();
    }
}

public class StudentChecklistItem : BaseEntity
{
    public Guid StudentChecklistId { get; private set; }
    public string StageCode { get; private set; } = string.Empty;
    public string StageName { get; private set; } = string.Empty;
    public int StageOrder { get; private set; }
    public DateOnly StageStartDate { get; private set; }
    public string DocumentCode { get; private set; } = string.Empty;
    public string DocumentName { get; private set; } = string.Empty;
    public string? Requirement { get; private set; }
    public string RequirementLevel { get; private set; } = ChecklistRequirementLevel.Required;
    public string SubmissionTiming { get; private set; } = ChecklistSubmissionTiming.AtIntake;
    public int DueOffsetDays { get; private set; }
    public DateOnly DueDate { get; private set; }
    public int? ValidityDays { get; private set; }
    public string? FileNamePattern { get; private set; }
    public int DisplayOrder { get; private set; }
    public string Status { get; private set; } = ChecklistItemStatus.Pending;
    public DateOnly? IssuedDate { get; private set; }
    public DateOnly? ReceivedDate { get; private set; }
    public Guid? ReceivedByUserId { get; private set; }
    public Guid? CheckedByUserId { get; private set; }
    public DateTime? CheckedAtUtc { get; private set; }
    public string? Note { get; private set; }
    public Guid? DocumentId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private StudentChecklistItem() { }

    internal StudentChecklistItem(Guid checklistId, ChecklistTemplateStage stage, ChecklistTemplateItem item, DateOnly enrollmentDate)
    {
        StudentChecklistId = checklistId;
        StageCode = stage.Code;
        StageName = stage.Name;
        StageOrder = stage.DisplayOrder;
        DocumentCode = item.DocumentCode;
        DocumentName = item.DocumentName;
        Requirement = item.Requirement;
        RequirementLevel = item.RequirementLevel;
        SubmissionTiming = item.SubmissionTiming;
        DueOffsetDays = item.DueOffsetDays ?? stage.DueOffsetDays;
        ValidityDays = item.ValidityDays;
        FileNamePattern = item.FileNamePattern;
        DisplayOrder = item.DisplayOrder;
        // "Nếu có": mặc định chưa áp dụng cho tới khi nhân viên hồ sơ xác nhận học viên có loại giấy tờ này.
        Status = item.RequirementLevel == ChecklistRequirementLevel.Conditional
            ? ChecklistItemStatus.NotApplicable
            : ChecklistItemStatus.Pending;
        StageStartDate = enrollmentDate.AddDays(stage.StartOffsetDays);
        DueDate = enrollmentDate.AddDays(DueOffsetDays);
    }

    /// <summary>
    /// Gắn bản scan cho hạng mục (Excel › Hồ sơ chi tiết: ngày scan, người scan, file).
    /// Chưa nộp => tự chuyển "Đã nộp – chờ kiểm tra"; ghi nhận ngày nhận nếu chưa có.
    /// </summary>
    public void AttachDocument(Guid documentId, Guid? userId, DateOnly today)
    {
        if (documentId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tài liệu đính kèm không hợp lệ.");

        DocumentId = documentId;
        if (Status is ChecklistItemStatus.Pending or ChecklistItemStatus.NotApplicable)
            Status = ChecklistItemStatus.Submitted;
        ReceivedDate ??= today;
        ReceivedByUserId ??= userId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    internal void ShiftSchedule(int deltaDays)
    {
        StageStartDate = StageStartDate.AddDays(deltaDays);
        DueDate = DueDate.AddDays(deltaDays);
        MarkUpdated();
    }

    /// <summary>
    /// Cập nhật kết quả tiếp nhận/kiểm tra. Hạng mục bắt buộc không được đánh dấu "Không áp dụng".
    /// </summary>
    public void UpdateProgress(
        string status,
        DateOnly? issuedDate,
        DateOnly? receivedDate,
        string? note,
        Guid? userId,
        DateOnly today)
    {
        if (!ChecklistItemStatus.All.Contains(status))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Trạng thái '{status}' không hợp lệ.");
        if (status == ChecklistItemStatus.NotApplicable && RequirementLevel == ChecklistRequirementLevel.Required)
            throw new BusinessRuleViolationException("REQUIRED_ITEM_NOT_WAIVABLE",
                $"'{DocumentName}' là hồ sơ bắt buộc, không thể đánh dấu Không áp dụng.");
        if (status == ChecklistItemStatus.NeedsSupplement && string.IsNullOrWhiteSpace(note))
            throw new BusinessRuleViolationException("VALIDATION_ERROR",
                "Vui lòng ghi rõ nội dung cần bổ sung/chỉnh sửa (theo quy trình SHD-KR-HS-01).");
        if (issuedDate.HasValue && issuedDate.Value > today)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày cấp/công chứng không được ở tương lai.");
        if (receivedDate.HasValue && receivedDate.Value > today)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày nhận hồ sơ không được ở tương lai.");

        var isReceiving = status is ChecklistItemStatus.Submitted or ChecklistItemStatus.Passed or ChecklistItemStatus.NeedsSupplement;
        if (isReceiving)
        {
            if (!ReceivedDate.HasValue || receivedDate.HasValue)
                ReceivedDate = receivedDate ?? today;
            ReceivedByUserId ??= userId;
        }
        else if (status == ChecklistItemStatus.Pending)
        {
            ReceivedDate = null;
            ReceivedByUserId = null;
        }

        if (status is ChecklistItemStatus.Passed or ChecklistItemStatus.NeedsSupplement)
        {
            CheckedByUserId = userId;
            CheckedAtUtc = DateTime.UtcNow;
        }
        else
        {
            CheckedByUserId = null;
            CheckedAtUtc = null;
        }

        Status = status;
        IssuedDate = issuedDate;
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}
