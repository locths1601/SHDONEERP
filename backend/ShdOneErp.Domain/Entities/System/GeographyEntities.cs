using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

/// <summary>
/// Nguồn dữ liệu địa lý (PO-005). Mỗi đơn vị địa lý/version có thể tham chiếu nguồn và phiên bản nguồn.
/// </summary>
public class GeographySource
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string? SourceUrl { get; private set; }
    public bool IsActive { get; private set; } = true;
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographySource() { }

    public GeographySource(string code, string name, string? description = null, string? sourceUrl = null)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_CODE", "Mã nguồn dữ liệu địa lý không được để trống.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_NAME", "Tên nguồn dữ liệu địa lý không được để trống.");

        Code = code.Trim().ToUpperInvariant();
        Name = name.Trim();
        Description = description?.Trim();
        SourceUrl = sourceUrl?.Trim();
        IsActive = true;
    }

    public void UpdateDetails(string name, string? description, string? sourceUrl)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_NAME", "Tên nguồn dữ liệu địa lý không được để trống.");

        Name = name.Trim();
        Description = description?.Trim();
        SourceUrl = sourceUrl?.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Deactivate()
    {
        IsActive = false;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Activate()
    {
        IsActive = true;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>
/// Loại đơn vị hành chính (taxonomy cấp). Không hardcode 3 cấp: ParentTypeId = NULL =&gt; cấp quốc gia.
/// </summary>
public class GeographyUnitType
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public Guid? ParentTypeId { get; private set; }
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographyUnitType() { }

    public GeographyUnitType(
        string code,
        string name,
        Guid? parentTypeId = null,
        string? description = null,
        int sortOrder = 0)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_CODE", "Mã loại đơn vị địa lý không được để trống.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_NAME", "Tên loại đơn vị địa lý không được để trống.");
        if (parentTypeId.HasValue && parentTypeId.Value == Id)
            throw new BusinessRuleViolationException("CANNOT_PARENT_SELF", "Loại đơn vị địa lý không thể làm cha chính nó.");

        Code = code.Trim().ToUpperInvariant();
        Name = name.Trim();
        Description = description?.Trim();
        ParentTypeId = parentTypeId;
        SortOrder = sortOrder;
        IsActive = true;
    }

    public void UpdateDetails(string name, Guid? parentTypeId, string? description, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_NAME", "Tên loại đơn vị địa lý không được để trống.");
        if (parentTypeId.HasValue && parentTypeId.Value == Id)
            throw new BusinessRuleViolationException("CANNOT_PARENT_SELF", "Loại đơn vị địa lý không thể làm cha chính nó.");

        Name = name.Trim();
        ParentTypeId = parentTypeId;
        Description = description?.Trim();
        SortOrder = sortOrder;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Deactivate()
    {
        IsActive = false;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Activate()
    {
        IsActive = true;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>
/// Đơn vị địa lý. Quốc gia cũng là một GeographyUnit cấp gốc (CountryId = NULL).
/// </summary>
public class GeographyUnit
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UnitTypeId { get; private set; }
    public Guid? CountryId { get; private set; }
    public Guid? ParentUnitId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public bool IsActive { get; private set; } = true;
    public Guid? MergedIntoUnitId { get; private set; }
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographyUnit() { }

    public GeographyUnit(
        Guid unitTypeId,
        string code,
        Guid? countryId = null,
        Guid? parentUnitId = null)
    {
        if (unitTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_UNIT_TYPE_ID", "Định danh loại đơn vị địa lý không hợp lệ.");
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_CODE", "Mã đơn vị địa lý không được để trống.");
        if (parentUnitId.HasValue && parentUnitId.Value == Id)
            throw new BusinessRuleViolationException("CANNOT_PARENT_SELF", "Đơn vị địa lý không thể làm cha chính nó.");
        if (countryId.HasValue && countryId.Value == Id)
            throw new BusinessRuleViolationException("CANNOT_PARENT_SELF", "Đơn vị địa lý không thể tự làm quốc gia của chính nó.");

        UnitTypeId = unitTypeId;
        Code = code.Trim().ToUpperInvariant();
        CountryId = countryId;
        ParentUnitId = parentUnitId;
        IsActive = true;
    }

    /// <summary>
    /// Đổi đơn vị cha. Không sửa mã (Code bất biến sau khi tạo).
    /// </summary>
    public void ChangeParent(Guid? parentUnitId)
    {
        if (parentUnitId.HasValue && parentUnitId.Value == Id)
            throw new BusinessRuleViolationException("CANNOT_PARENT_SELF", "Đơn vị địa lý không thể làm cha chính nó.");

        ParentUnitId = parentUnitId;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void ChangeUnitType(Guid unitTypeId)
    {
        if (unitTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_UNIT_TYPE_ID", "Định danh loại đơn vị địa lý không hợp lệ.");

        UnitTypeId = unitTypeId;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>
    /// Đánh dấu đơn vị vừa thay đổi hiệu lực (đổi tên / sáp nhập).
    /// Bắt buộc để RowVersion của bảng gốc tiến lên: nếu không, client đang giữ
    /// RowVersion cũ vẫn ghi được và không phát hiện xung đột (AC02 + 409).
    /// </summary>
    public void Touch()
    {
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>
    /// Sáp nhập đơn vị vào đơn vị khác. Không xóa bản ghi gốc (giữ lịch sử địa chỉ).
    /// </summary>
    public void MergeInto(Guid mergedIntoUnitId)
    {
        if (mergedIntoUnitId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_MERGED_INTO_UNIT_ID", "Định danh đơn vị sáp nhập không hợp lệ.");
        if (mergedIntoUnitId == Id)
            throw new BusinessRuleViolationException("CANNOT_MERGE_SELF", "Đơn vị địa lý không thể sáp nhập vào chính nó.");

        MergedIntoUnitId = mergedIntoUnitId;
        IsActive = false;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Deactivate()
    {
        IsActive = false;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Activate()
    {
        IsActive = true;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>
/// Phiên bản hiệu lực của một đơn vị địa lý. Đổi tên/sáp nhập KHÔNG sửa dòng cũ:
/// đóng version hiện hành (EffectiveToUtc) và tạo version mới VersionNo + 1.
/// </summary>
public class GeographyUnitVersion
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UnitId { get; private set; }
    public int VersionNo { get; private set; } = 1;
    public string Name { get; private set; } = string.Empty;
    public DateTime EffectiveFromUtc { get; private set; }
    public DateTime? EffectiveToUtc { get; private set; }
    public Guid? SourceId { get; private set; }
    public string? SourceVersion { get; private set; }
    public string ChangeType { get; private set; } = "CREATE";
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographyUnitVersion() { }

    public GeographyUnitVersion(
        Guid unitId,
        int versionNo,
        string name,
        DateTime? effectiveFromUtc = null,
        Guid? sourceId = null,
        string? sourceVersion = null,
        string changeType = "CREATE")
    {
        if (unitId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_UNIT_ID", "Định danh đơn vị địa lý không hợp lệ.");
        if (versionNo < 1)
            throw new BusinessRuleViolationException("INVALID_VERSION_NO", "Số phiên bản phải bắt đầu từ 1.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_NAME", "Tên đơn vị địa lý không được để trống.");

        UnitId = unitId;
        VersionNo = versionNo;
        Name = name.Trim();
        EffectiveFromUtc = effectiveFromUtc ?? DateTime.UtcNow;
        SourceId = sourceId;
        SourceVersion = sourceVersion?.Trim();
        ChangeType = string.IsNullOrWhiteSpace(changeType) ? "CREATE" : changeType.Trim().ToUpperInvariant();
    }

    /// <summary>
    /// Đóng phiên bản hiện hành. EffectiveToUtc phải lớn hơn EffectiveFromUtc.
    /// </summary>
    public void Close(DateTime effectiveToUtc)
    {
        if (EffectiveToUtc.HasValue)
            throw new BusinessRuleViolationException("VERSION_ALREADY_CLOSED", "Phiên bản này đã được đóng hiệu lực trước đó.");
        if (effectiveToUtc <= EffectiveFromUtc)
            throw new BusinessRuleViolationException("INVALID_EFFECTIVE_RANGE", "Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu.");

        EffectiveToUtc = effectiveToUtc;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>
/// Batch import địa lý (staging). Trạng thái: PREVIEW / COMMITTED / FAILED.
/// </summary>
public class GeographyImportBatch
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string FileName { get; private set; } = string.Empty;
    public string ContentHash { get; private set; } = string.Empty;
    public Guid? SourceId { get; private set; }
    public string Status { get; private set; } = "PREVIEW";
    public int TotalRows { get; private set; }
    public int CreateCount { get; private set; }
    public int UpdateCount { get; private set; }
    public int UnchangedCount { get; private set; }
    public int ErrorCount { get; private set; }
    public DateTime? CommittedAtUtc { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographyImportBatch() { }

    public GeographyImportBatch(
        string fileName,
        string contentHash,
        Guid? sourceId = null,
        Guid? createdByUserId = null)
    {
        if (string.IsNullOrWhiteSpace(fileName))
            throw new BusinessRuleViolationException("INVALID_FILE_NAME", "Tên tệp import không được để trống.");
        if (string.IsNullOrWhiteSpace(contentHash))
            throw new BusinessRuleViolationException("INVALID_CONTENT_HASH", "Mã băm nội dung tệp import không được để trống.");

        FileName = fileName.Trim();
        ContentHash = contentHash.Trim();
        SourceId = sourceId;
        CreatedByUserId = createdByUserId;
        Status = "PREVIEW";
    }

    public void SetCounts(int totalRows, int createCount, int updateCount, int unchangedCount, int errorCount)
    {
        TotalRows = totalRows;
        CreateCount = createCount;
        UpdateCount = updateCount;
        UnchangedCount = unchangedCount;
        ErrorCount = errorCount;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void MarkCommitted()
    {
        Status = "COMMITTED";
        CommittedAtUtc = DateTime.UtcNow;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void MarkFailed()
    {
        Status = "FAILED";
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public bool IsCommitted => Status == "COMMITTED";
}

/// <summary>
/// Dòng import địa lý. Action: CREATE / UPDATE / UNCHANGED / ERROR. Lỗi được ghi theo từng dòng.
/// </summary>
public class GeographyImportRow
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid BatchId { get; private set; }
    public int RowNumber { get; private set; }
    public string Action { get; private set; } = "ERROR";
    public string? Code { get; private set; }
    public string? Name { get; private set; }
    public string? ParentCode { get; private set; }
    public string? UnitTypeCode { get; private set; }
    public string? CountryCode { get; private set; }
    public string? ErrorMessage { get; private set; }
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private GeographyImportRow() { }

    public GeographyImportRow(
        Guid batchId,
        int rowNumber,
        string action,
        string? code = null,
        string? name = null,
        string? parentCode = null,
        string? unitTypeCode = null,
        string? countryCode = null,
        string? errorMessage = null)
    {
        if (batchId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_BATCH_ID", "Định danh batch import không hợp lệ.");
        if (rowNumber < 1)
            throw new BusinessRuleViolationException("INVALID_ROW_NUMBER", "Số dòng import phải bắt đầu từ 1.");

        BatchId = batchId;
        RowNumber = rowNumber;
        Action = string.IsNullOrWhiteSpace(action) ? "ERROR" : action.Trim().ToUpperInvariant();
        Code = code?.Trim();
        Name = name?.Trim();
        ParentCode = parentCode?.Trim();
        UnitTypeCode = unitTypeCode?.Trim();
        CountryCode = countryCode?.Trim();
        ErrorMessage = errorMessage?.Trim();
    }

    public void SetAction(string action, string? errorMessage = null)
    {
        Action = string.IsNullOrWhiteSpace(action) ? "ERROR" : action.Trim().ToUpperInvariant();
        ErrorMessage = errorMessage?.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
