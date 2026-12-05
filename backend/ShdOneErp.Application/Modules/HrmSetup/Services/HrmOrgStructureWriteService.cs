using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Application.Modules.HrmSetup.Services;

/// <summary>
/// Ghi chức vụ theo bộ phận, bộ chức vụ mẫu, thang cấp bậc (HRM-SETUP-001 / S3).
///  - Chức vụ của đơn vị: quyền <c>hrm.setup.position</c> tại pháp nhân của đơn vị. Bộ mẫu: quyền đó ở Global.
///  - Thang tập đoàn: <c>hrm.setup.grade</c> Global; thang pháp nhân / bộ phận: quyền đó tại pháp nhân.
///  - Khung lương chỉ đọc/ghi với <c>hrm.compensation.view</c> (DEC-ORG-06).
///  - Không xóa; chỉ ngừng / kích hoạt. Không ngừng mục đang có người giữ.
/// </summary>
public class HrmOrgStructureWriteService : IHrmOrgStructureWriteService
{
    public const string PositionPermission = "hrm.setup.position";
    public const string GradePermission = "hrm.setup.grade";
    public const string SalaryViewPermission = "hrm.compensation.view";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public HrmOrgStructureWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    // ================================================================ Chức vụ theo bộ phận

    public async Task<Result<Guid>> CreatePositionAsync(CreateOrgUnitPositionRequest r, CancellationToken ct = default)
    {
        var unit = await _context.OrgUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == r.OrgUnitId, ct);
        if (unit == null) return Result<Guid>.Fail("ORG_UNIT_NOT_FOUND", "Không tìm thấy đơn vị.");
        if (!await CanAsync(PositionPermission, unit.LegalEntityId, ct)) return Result<Guid>.Fail("FORBIDDEN", Forbidden(PositionPermission, unit.LegalEntityId));
        if (!IsUnitActive(unit)) return Result<Guid>.Fail("ORG_UNIT_INACTIVE", "Đơn vị đang ngừng hoạt động.");

        var code = HrmSetupCatalogItem.NormalizeCode(r.Code);
        if (await _context.OrgUnitPositions.AnyAsync(p => p.OrgUnitId == unit.Id && p.Code == code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã '{code}' đã có trong đơn vị này.");

        var entity = new OrgUnitPosition(unit.LegalEntityId, unit.Id, r.PositionTypeId, code, r.Name, r.Description, r.SortOrder, r.IsHead, r.HeadcountQuota);
        var check = await ValidatePositionAsync(entity, unit, r, ct);
        if (check != null) return Result<Guid>.Fail(check.ErrorCode!, check.Message!);

        entity.SetAttributes(r.IsHead, r.ReportsToOrgUnitPositionId, r.HeadcountQuota, r.DefaultJobId, r.MinGradeId, r.MaxGradeId, r.AllowConcurrent);
        _context.OrgUnitPositions.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Đã thêm chức vụ.");
    }

    public async Task<Result> UpdatePositionAsync(Guid id, UpdateOrgUnitPositionRequest r, CancellationToken ct = default)
    {
        var entity = await _context.OrgUnitPositions.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy chức vụ.");
        if (!await CanAsync(PositionPermission, entity.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(PositionPermission, entity.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;

        var unit = await _context.OrgUnits.AsNoTracking().FirstAsync(u => u.Id == entity.OrgUnitId, ct);
        var check = await ValidatePositionAsync(entity, unit, r, ct);
        if (check != null) return check;

        entity.UpdateBasics(r.Name, r.Description, r.SortOrder);
        entity.SetPositionType(r.PositionTypeId);
        entity.SetAttributes(r.IsHead, r.ReportsToOrgUnitPositionId, r.HeadcountQuota, r.DefaultJobId, r.MinGradeId, r.MaxGradeId, r.AllowConcurrent);
        entity.MarkUpdated();
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật chức vụ.");
    }

    public async Task<Result> ChangePositionStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken ct = default)
    {
        var entity = await _context.OrgUnitPositions.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy chức vụ.");
        if (!await CanAsync(PositionPermission, entity.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(PositionPermission, entity.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (activate)
        {
            if (entity.IsHead && await _context.OrgUnitPositions.AnyAsync(p => p.OrgUnitId == entity.OrgUnitId && p.Id != entity.Id && p.IsHead && p.IsActive, ct))
                return Result.Fail("HEAD_ALREADY_EXISTS", "Đơn vị đã có chức vụ trưởng đơn vị đang dùng. Hãy bỏ cờ trưởng đơn vị của một trong hai chức vụ.");
            entity.Activate();
        }
        else
        {
            if (await HasHoldersAsync(entity.Id, ct))
                return Result.Fail("HAS_DEPENDENT_RECORDS", "Chức vụ đang có người giữ. Hãy ghi nhận thay đổi cho những người này trước khi ngừng chức vụ.");
            if (await _context.OrgUnitPositions.AnyAsync(p => p.ReportsToOrgUnitPositionId == entity.Id && p.IsActive, ct))
                return Result.Fail("HAS_DEPENDENT_RECORDS", "Có chức vụ khác đang báo cáo cho chức vụ này. Hãy đổi cấp trên của các chức vụ đó trước.");
            entity.Deactivate();
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt chức vụ." : "Đã ngừng sử dụng chức vụ.");
    }

    public async Task<Result<GeneratePositionsResultDto>> GeneratePositionsFromTemplateAsync(Guid orgUnitId, CancellationToken ct = default)
    {
        var unit = await _context.OrgUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == orgUnitId, ct);
        if (unit == null) return Result<GeneratePositionsResultDto>.Fail("ORG_UNIT_NOT_FOUND", "Không tìm thấy đơn vị.");
        if (!await CanAsync(PositionPermission, unit.LegalEntityId, ct))
            return Result<GeneratePositionsResultDto>.Fail("FORBIDDEN", Forbidden(PositionPermission, unit.LegalEntityId));
        if (!IsUnitActive(unit)) return Result<GeneratePositionsResultDto>.Fail("ORG_UNIT_INACTIVE", "Đơn vị đang ngừng hoạt động.");

        var created = await StageTemplatePositionsAsync(unit, ct);
        if (created.Count == 0)
            return Result<GeneratePositionsResultDto>.Fail("NOTHING_TO_GENERATE", "Đơn vị đã có đủ các chức vụ trong bộ mẫu (hoặc loại đơn vị này chưa có bộ mẫu).");

        await _context.SaveChangesAsync(ct);
        return Result<GeneratePositionsResultDto>.Ok(new GeneratePositionsResultDto { CreatedCount = created.Count, CreatedNames = created },
            $"Đã thêm {created.Count} chức vụ theo bộ mẫu.");
    }

    public async Task<IReadOnlyList<string>> StageTemplatePositionsAsync(OrgUnit orgUnit, CancellationToken ct = default)
    {
        var templates = await _context.PositionTemplates.AsNoTracking()
            .Where(t => t.OrgUnitType == orgUnit.OrgUnitType && t.IsActive)
            .OrderBy(t => t.SortOrder)
            .ToListAsync(ct);
        if (templates.Count == 0) return Array.Empty<string>();

        var existing = await _context.OrgUnitPositions.AsNoTracking()
            .Where(p => p.OrgUnitId == orgUnit.Id)
            .Select(p => new { p.Code, p.IsHead, p.IsActive })
            .ToListAsync(ct);
        var existingCodes = existing.Select(e => e.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var hasHead = existing.Any(e => e.IsHead && e.IsActive);

        var names = new List<string>();
        foreach (var template in templates.Where(t => !existingCodes.Contains(t.PositionCode)))
        {
            if (template.IsHead && hasHead) continue;
            var position = OrgUnitPosition.FromTemplate(template, orgUnit.LegalEntityId, orgUnit.Id, orgUnit.Name);
            _context.OrgUnitPositions.Add(position);
            names.Add(position.Name);
            hasHead |= template.IsHead;
        }
        return names;
    }

    private async Task<Result?> ValidatePositionAsync(OrgUnitPosition entity, OrgUnit unit, IOrgUnitPositionAttributes r, CancellationToken ct)
    {
        var positionType = await _context.PositionTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == r.PositionTypeId, ct);
        if (positionType == null) return Result.Fail("POSITION_TYPE_NOT_FOUND", "Chức vụ chuẩn không tồn tại.");
        if (!positionType.IsActive && positionType.Id != entity.PositionTypeId)
            return Result.Fail("POSITION_TYPE_INACTIVE", "Chức vụ chuẩn đang ngừng sử dụng.");
        if (r.IsHead && !positionType.IsManagerial)
            return Result.Fail("HEAD_MUST_BE_MANAGERIAL", "Chức vụ trưởng đơn vị phải thuộc chức vụ chuẩn có tính quản lý.");

        if (r.IsHead && entity.IsActive &&
            await _context.OrgUnitPositions.AnyAsync(p => p.OrgUnitId == unit.Id && p.Id != entity.Id && p.IsHead && p.IsActive, ct))
            return Result.Fail("HEAD_ALREADY_EXISTS", "Đơn vị đã có chức vụ trưởng đơn vị. Mỗi đơn vị chỉ có một chức vụ trưởng.");

        if (r.ReportsToOrgUnitPositionId.HasValue)
        {
            var boss = await _context.OrgUnitPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == r.ReportsToOrgUnitPositionId.Value, ct);
            if (boss == null || !boss.IsActive) return Result.Fail("REPORTS_TO_NOT_FOUND", "Chức vụ cấp trên không tồn tại hoặc đang ngừng sử dụng.");
            if (boss.LegalEntityId != unit.LegalEntityId) return Result.Fail("REPORTS_TO_SCOPE_MISMATCH", "Chức vụ cấp trên phải cùng pháp nhân.");
            if (await WouldCreateCycleAsync(entity.Id, boss.Id, ct))
                return Result.Fail("REPORTS_TO_CYCLE", "Tuyến báo cáo bị vòng lặp: chức vụ cấp trên đang (gián tiếp) báo cáo cho chính chức vụ này.");
        }

        if (r.DefaultJobId.HasValue)
        {
            var job = await _context.Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == r.DefaultJobId.Value, ct);
            if (job == null || !job.IsActive) return Result.Fail("JOB_NOT_FOUND", "Chức danh mặc định không tồn tại hoặc đang ngừng sử dụng.");
            if (job.LegalEntityId.HasValue && job.LegalEntityId != unit.LegalEntityId)
                return Result.Fail("JOB_SCOPE_MISMATCH", "Chức danh mặc định phải là chức danh dùng chung hoặc của cùng pháp nhân.");
        }

        if (r.MinGradeId.HasValue || r.MaxGradeId.HasValue)
        {
            var scaleId = await ResolveGradeScaleIdAsync(unit, ct);
            var ids = new[] { r.MinGradeId, r.MaxGradeId }.Where(x => x.HasValue).Select(x => x!.Value).ToList();
            var grades = await _context.Grades.AsNoTracking().Where(g => ids.Contains(g.Id)).ToListAsync(ct);
            if (grades.Count != ids.Distinct().Count() || grades.Any(g => g.GradeScaleId != scaleId))
                return Result.Fail("GRADE_NOT_IN_SCALE", "Bậc tối thiểu / tối đa phải thuộc thang cấp bậc đang áp dụng cho đơn vị.");
            var min = grades.FirstOrDefault(g => g.Id == r.MinGradeId);
            var max = grades.FirstOrDefault(g => g.Id == r.MaxGradeId);
            if (min != null && max != null && min.Rank > max.Rank)
                return Result.Fail("INVALID_GRADE_RANGE", "Bậc tối thiểu phải thấp hơn hoặc bằng bậc tối đa.");
        }

        return null;
    }

    private async Task<bool> WouldCreateCycleAsync(Guid selfId, Guid bossId, CancellationToken ct)
    {
        var current = (Guid?)bossId;
        var guard = 0;
        while (current.HasValue && guard++ < 100)
        {
            if (current.Value == selfId) return true;
            var id = current.Value;
            current = await _context.OrgUnitPositions.AsNoTracking().Where(p => p.Id == id).Select(p => p.ReportsToOrgUnitPositionId).FirstOrDefaultAsync(ct);
        }
        return false;
    }

    private Task<bool> HasHoldersAsync(Guid positionId, CancellationToken ct)
    {
        var today = DateTime.UtcNow.Date;
        return _context.WorkAssignments.AnyAsync(w => w.OrgUnitPositionId == positionId && (w.EffectiveTo == null || w.EffectiveTo >= today), ct);
    }

    /// <summary>Thang áp dụng cho đơn vị (đơn vị gần nhất → pháp nhân → tập đoàn). Dùng chung với <see cref="AssignmentCatalogResolver"/>.</summary>
    internal async Task<Guid?> ResolveGradeScaleIdAsync(OrgUnit unit, CancellationToken ct)
        => await GradeScaleResolution.ResolveAsync(_context, unit, ct);

    private static bool IsUnitActive(OrgUnit unit) => string.Equals(unit.Status, "Active", StringComparison.OrdinalIgnoreCase);

    // ================================================================ Bộ chức vụ mẫu (Global)

    public async Task<Result<Guid>> CreatePositionTemplateAsync(CreatePositionTemplateRequest r, CancellationToken ct = default)
    {
        if (!await CanAsync(PositionPermission, null, ct)) return Result<Guid>.Fail("FORBIDDEN", Forbidden(PositionPermission, null));
        var type = await _context.PositionTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == r.PositionTypeId && t.IsActive, ct);
        if (type == null) return Result<Guid>.Fail("POSITION_TYPE_NOT_FOUND", "Chức vụ chuẩn không tồn tại hoặc đang ngừng sử dụng.");
        if (r.IsHead && !type.IsManagerial) return Result<Guid>.Fail("HEAD_MUST_BE_MANAGERIAL", "Chức vụ trưởng đơn vị phải thuộc chức vụ chuẩn có tính quản lý.");

        var entity = new PositionTemplate(r.OrgUnitType, r.PositionTypeId, r.PositionCode, r.DefaultName, r.IsHead, r.HeadcountQuota, r.SortOrder);
        if (await _context.PositionTemplates.AnyAsync(t => t.OrgUnitType == entity.OrgUnitType && t.PositionCode == entity.PositionCode, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Bộ mẫu của loại đơn vị này đã có mã '{entity.PositionCode}'.");
        if (r.IsHead && await _context.PositionTemplates.AnyAsync(t => t.OrgUnitType == entity.OrgUnitType && t.IsHead && t.IsActive, ct))
            return Result<Guid>.Fail("HEAD_ALREADY_EXISTS", "Bộ mẫu của loại đơn vị này đã có chức vụ trưởng đơn vị.");

        _context.PositionTemplates.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Đã thêm chức vụ vào bộ mẫu.");
    }

    public async Task<Result> UpdatePositionTemplateAsync(Guid id, UpdatePositionTemplateRequest r, CancellationToken ct = default)
    {
        if (!await CanAsync(PositionPermission, null, ct)) return Result.Fail("FORBIDDEN", Forbidden(PositionPermission, null));
        var entity = await _context.PositionTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy mục trong bộ mẫu.");
        var concurrency = CheckRowVersion(entity.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (r.IsHead && !entity.IsHead)
        {
            var type = await _context.PositionTypes.AsNoTracking().FirstAsync(t => t.Id == entity.PositionTypeId, ct);
            if (!type.IsManagerial) return Result.Fail("HEAD_MUST_BE_MANAGERIAL", "Chức vụ trưởng đơn vị phải thuộc chức vụ chuẩn có tính quản lý.");
            if (entity.IsActive && await _context.PositionTemplates.AnyAsync(t => t.OrgUnitType == entity.OrgUnitType && t.Id != id && t.IsHead && t.IsActive, ct))
                return Result.Fail("HEAD_ALREADY_EXISTS", "Bộ mẫu của loại đơn vị này đã có chức vụ trưởng đơn vị.");
        }

        entity.Update(r.DefaultName, r.IsHead, r.HeadcountQuota, r.SortOrder);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật bộ mẫu. Các đơn vị đã tạo không bị ảnh hưởng.");
    }

    public async Task<Result> ChangePositionTemplateStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken ct = default)
    {
        if (!await CanAsync(PositionPermission, null, ct)) return Result.Fail("FORBIDDEN", Forbidden(PositionPermission, null));
        var entity = await _context.PositionTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy mục trong bộ mẫu.");
        var concurrency = CheckRowVersion(entity.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (activate && entity.IsHead && await _context.PositionTemplates.AnyAsync(t => t.OrgUnitType == entity.OrgUnitType && t.Id != id && t.IsHead && t.IsActive, ct))
            return Result.Fail("HEAD_ALREADY_EXISTS", "Bộ mẫu của loại đơn vị này đã có chức vụ trưởng đơn vị đang dùng.");

        entity.SetActive(activate);
        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt mục trong bộ mẫu." : "Đã ngừng mục trong bộ mẫu.");
    }

    // ================================================================ Thang cấp bậc

    public async Task<Result<Guid>> CreateGradeScaleAsync(CreateGradeScaleRequest r, CancellationToken ct = default)
    {
        Guid? legalEntityId = r.LegalEntityId;
        if (r.ScopeType == GradeScaleScopes.OrgUnit)
        {
            if (!r.OrgUnitId.HasValue) return Result<Guid>.Fail("HRM_SETUP_SCALE_SCOPE_REQUIRED", "Thang theo bộ phận phải chọn bộ phận.");
            var unit = await _context.OrgUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == r.OrgUnitId.Value, ct);
            if (unit == null) return Result<Guid>.Fail("ORG_UNIT_NOT_FOUND", "Không tìm thấy bộ phận.");
            legalEntityId = unit.LegalEntityId;
        }
        else if (r.ScopeType == GradeScaleScopes.LegalEntity && legalEntityId.HasValue
                 && !await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId.Value, ct))
        {
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");
        }

        var scopeLegalEntity = r.ScopeType == GradeScaleScopes.Group ? null : legalEntityId;
        if (!await CanAsync(GradePermission, scopeLegalEntity, ct)) return Result<Guid>.Fail("FORBIDDEN", Forbidden(GradePermission, scopeLegalEntity));

        var entity = new GradeScale(r.Code, r.Name, r.Description, r.SortOrder, r.ScopeType, legalEntityId,
            r.ScopeType == GradeScaleScopes.OrgUnit ? r.OrgUnitId : null);
        if (await _context.GradeScales.AnyAsync(s => s.Code == entity.Code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã thang '{entity.Code}' đã tồn tại.");
        var scopeConflict = await FindActiveScaleInScopeAsync(entity, ct);
        if (scopeConflict != null)
            return Result<Guid>.Fail("SCALE_SCOPE_TAKEN", $"Phạm vi này đã có thang đang dùng: '{scopeConflict.Name}'. Mỗi phạm vi chỉ một thang.");

        _context.GradeScales.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Đã tạo thang cấp bậc.");
    }

    public async Task<Result> UpdateGradeScaleAsync(Guid id, UpdateGradeScaleRequest r, CancellationToken ct = default)
    {
        var entity = await _context.GradeScales.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy thang cấp bậc.");
        if (!await CanAsync(GradePermission, entity.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(GradePermission, entity.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;

        entity.UpdateBasics(r.Name, r.Description, r.SortOrder);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật thang cấp bậc.");
    }

    public async Task<Result> ChangeGradeScaleStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken ct = default)
    {
        var entity = await _context.GradeScales.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy thang cấp bậc.");
        if (!await CanAsync(GradePermission, entity.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(GradePermission, entity.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (activate)
        {
            var conflict = await FindActiveScaleInScopeAsync(entity, ct);
            if (conflict != null)
                return Result.Fail("SCALE_SCOPE_TAKEN", $"Phạm vi này đã có thang đang dùng: '{conflict.Name}'. Hãy ngừng thang đó trước.");
            entity.Activate();
        }
        else
        {
            var today = DateTime.UtcNow.Date;
            var inUse = await (from w in _context.WorkAssignments
                               join g in _context.Grades on w.GradeId equals g.Id
                               where g.GradeScaleId == id && (w.EffectiveTo == null || w.EffectiveTo >= today)
                               select w.Id).AnyAsync(ct);
            if (inUse)
                return Result.Fail("HAS_DEPENDENT_RECORDS", "Thang đang có nhân sự được xếp bậc. Hãy chuyển bậc cho những người này trước khi ngừng thang.");
            entity.Deactivate();
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt thang cấp bậc." : "Đã ngừng thang cấp bậc.");
    }

    private Task<GradeScale?> FindActiveScaleInScopeAsync(GradeScale scale, CancellationToken ct)
        => _context.GradeScales.AsNoTracking().FirstOrDefaultAsync(s =>
            s.Id != scale.Id && s.IsActive && s.ScopeType == scale.ScopeType
            && s.LegalEntityId == scale.LegalEntityId && s.OrgUnitId == scale.OrgUnitId, ct);

    // ================================================================ Bậc

    public async Task<Result<Guid>> CreateGradeAsync(Guid gradeScaleId, CreateGradeRequest r, CancellationToken ct = default)
    {
        var scale = await _context.GradeScales.AsNoTracking().FirstOrDefaultAsync(s => s.Id == gradeScaleId, ct);
        if (scale == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy thang cấp bậc.");
        if (!await CanAsync(GradePermission, scale.LegalEntityId, ct)) return Result<Guid>.Fail("FORBIDDEN", Forbidden(GradePermission, scale.LegalEntityId));

        var entity = new Grade(gradeScaleId, r.Code, r.Name, r.Description, r.Rank);
        if (await _context.Grades.AnyAsync(g => g.GradeScaleId == gradeScaleId && g.Code == entity.Code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Thang đã có bậc mã '{entity.Code}'.");
        if (await _context.Grades.AnyAsync(g => g.GradeScaleId == gradeScaleId && g.Rank == r.Rank, ct))
            return Result<Guid>.Fail("DUPLICATE_RANK", $"Thang đã có bậc ở thứ hạng {r.Rank}.");

        if (await CanViewSalaryAsync(ct)) entity.SetSalaryBand(r.SalaryMin, r.SalaryMid, r.SalaryMax);

        _context.Grades.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Đã thêm bậc.");
    }

    public async Task<Result> UpdateGradeAsync(Guid id, UpdateGradeRequest r, CancellationToken ct = default)
    {
        var entity = await _context.Grades.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy bậc.");
        var scale = await _context.GradeScales.AsNoTracking().FirstAsync(s => s.Id == entity.GradeScaleId, ct);
        if (!await CanAsync(GradePermission, scale.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(GradePermission, scale.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (r.Rank != entity.Rank && await _context.Grades.AnyAsync(g => g.GradeScaleId == entity.GradeScaleId && g.Id != id && g.Rank == r.Rank, ct))
            return Result.Fail("DUPLICATE_RANK", $"Thang đã có bậc ở thứ hạng {r.Rank}.");

        entity.Update(r.Name, r.Description, r.Rank);
        if (await CanViewSalaryAsync(ct)) entity.SetSalaryBand(r.SalaryMin, r.SalaryMid, r.SalaryMax);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật bậc.");
    }

    public async Task<Result> ChangeGradeStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken ct = default)
    {
        var entity = await _context.Grades.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy bậc.");
        var scale = await _context.GradeScales.AsNoTracking().FirstAsync(s => s.Id == entity.GradeScaleId, ct);
        if (!await CanAsync(GradePermission, scale.LegalEntityId, ct)) return Result.Fail("FORBIDDEN", Forbidden(GradePermission, scale.LegalEntityId));
        var concurrency = CheckRowVersion(entity.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (!activate)
        {
            var today = DateTime.UtcNow.Date;
            if (await _context.WorkAssignments.AnyAsync(w => w.GradeId == id && (w.EffectiveTo == null || w.EffectiveTo >= today), ct))
                return Result.Fail("HAS_DEPENDENT_RECORDS", "Bậc đang có nhân sự. Hãy chuyển bậc cho những người này trước.");
            if (await _context.OrgUnitPositions.AnyAsync(p => p.IsActive && (p.MinGradeId == id || p.MaxGradeId == id), ct))
                return Result.Fail("HAS_DEPENDENT_RECORDS", "Bậc đang là giới hạn tối thiểu / tối đa của chức vụ. Hãy đổi giới hạn đó trước.");
        }

        entity.SetActive(activate);
        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt bậc." : "Đã ngừng bậc.");
    }

    // ================================================================ Helpers

    private async Task<bool> CanAsync(string permission, Guid? legalEntityId, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return false;
        var userId = _currentUser.UserId.Value;
        return legalEntityId.HasValue
            ? await _permissionResolver.HasPermissionAsync(userId, permission, legalEntityId.Value, cancellationToken: ct)
            : await _permissionResolver.HasGlobalPermissionAsync(userId, permission, ct);
    }

    private async Task<bool> CanViewSalaryAsync(CancellationToken ct)
        => _currentUser.UserId.HasValue && await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, SalaryViewPermission, ct);

    private static string Forbidden(string permission, Guid? legalEntityId) => legalEntityId.HasValue
        ? $"Bạn không có quyền {permission} tại pháp nhân này."
        : $"Mục dùng chung tập đoàn cần quyền {permission} ở phạm vi toàn hệ thống (Global).";

    internal static Result? CheckRowVersion(byte[] current, string? rowVersionBase64)
    {
        byte[] client;
        try
        {
            client = Convert.FromBase64String(rowVersionBase64 ?? string.Empty);
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại trang.");
        }
        return current.SequenceEqual(client)
            ? null
            : Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
    }
}

/// <summary>Quy tắc chọn thang cấp bậc (HRM-SETUP-001 mục 5) cho tầng ghi.</summary>
internal static class GradeScaleResolution
{
    public static async Task<Guid?> ResolveAsync(IShdOneErpDbContext context, OrgUnit unit, CancellationToken ct)
    {
        var current = unit;
        var guard = 0;
        while (current != null && guard++ < 30)
        {
            var unitId = current.Id;
            var scaleId = await context.GradeScales.AsNoTracking()
                .Where(s => s.IsActive && s.ScopeType == GradeScaleScopes.OrgUnit && s.OrgUnitId == unitId)
                .Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct);
            if (scaleId.HasValue) return scaleId;
            if (!current.ParentOrgUnitId.HasValue) break;
            var parentId = current.ParentOrgUnitId.Value;
            current = await context.OrgUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == parentId, ct);
        }

        var legalEntityId = unit.LegalEntityId;
        return await context.GradeScales.AsNoTracking()
                   .Where(s => s.IsActive && s.ScopeType == GradeScaleScopes.LegalEntity && s.LegalEntityId == legalEntityId)
                   .Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct)
               ?? await context.GradeScales.AsNoTracking()
                   .Where(s => s.IsActive && s.ScopeType == GradeScaleScopes.Group)
                   .Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct);
    }
}
