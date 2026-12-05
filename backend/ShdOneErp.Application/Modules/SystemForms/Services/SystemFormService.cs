using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.SystemForms.Services;

public class SystemFormService : ISystemFormService
{
    private readonly IShdOneErpDbContext _dbContext;
    private readonly ISystemFormReadService _readService;
    private readonly ICurrentUser _currentUser;

    public SystemFormService(
        IShdOneErpDbContext dbContext,
        ISystemFormReadService readService,
        ICurrentUser currentUser)
    {
        _dbContext = dbContext;
        _readService = readService;
        _currentUser = currentUser;
    }

    public async Task<Result<Guid>> CreateDefinitionAsync(CreateFormDefinitionRequest request, CancellationToken cancellationToken = default)
    {
        var existing = await _dbContext.FormDefinitions
            .AnyAsync(x => x.FormCode == request.FormCode.Trim().ToUpperInvariant(), cancellationToken);

        if (existing)
        {
            return Result<Guid>.Fail("DUPLICATE_FORM_CODE", $"Biểu mẫu với mã '{request.FormCode}' đã tồn tại.");
        }

        var formDef = new FormDefinition(
            request.FeatureId,
            request.FormCode,
            request.Name,
            request.TargetType);

        _dbContext.FormDefinitions.Add(formDef);

        // Tạo sẵn version 1 dạng DRAFT
        var version = new FormVersion(formDef.Id, 1, "DRAFT");
        _dbContext.FormVersions.Add(version);

        await _dbContext.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(formDef.Id);
    }

    public async Task<Result<FormDraftDetailsDto>> CreateDraftAsync(string formCode, CancellationToken cancellationToken = default)
    {
        var code = formCode.Trim().ToUpperInvariant();
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.FormCode == code, cancellationToken);

        if (formDef is null)
        {
            return Result<FormDraftDetailsDto>.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu '{formCode}'.");
        }

        var currentDraft = formDef.Versions.FirstOrDefault(x => x.State == "DRAFT");
        if (currentDraft is not null)
        {
            var existingDto = await _readService.GetDraftDetailsAsync(formCode, cancellationToken);
            return Result<FormDraftDetailsDto>.Ok(existingDto!);
        }

        // Clone từ latest Published version hoặc tạo mới version tiếp theo
        var latestPublished = formDef.Versions
            .Where(x => x.State == "PUBLISHED")
            .OrderByDescending(x => x.VersionNo)
            .FirstOrDefault();

        int nextVersionNo = (formDef.Versions.MaxBy(x => x.VersionNo)?.VersionNo ?? 0) + 1;
        var newDraft = new FormVersion(formDef.Id, nextVersionNo, "DRAFT");
        _dbContext.FormVersions.Add(newDraft);

        if (latestPublished is not null)
        {
            // Load chi tiết latest published để clone
            var publishedDetails = await _dbContext.FormVersions
                .Include(x => x.Fields)
                .Include(x => x.Placements)
                .Include(x => x.RepeatableGroups)
                    .ThenInclude(g => g.Columns)
                .FirstAsync(x => x.Id == latestPublished.Id, cancellationToken);

            foreach (var f in publishedDetails.Fields)
            {
                var clonedField = new FormField(
                    newDraft.Id,
                    f.FieldCode,
                    f.SectionKey,
                    f.Label,
                    f.ControlType,
                    f.BindingMode,
                    f.BindingKey,
                    f.CatalogId,
                    f.Required,
                    f.ReadOnly,
                    f.Visible,
                    f.DisplayOrder,
                    f.DataClassification,
                    f.ValidationJson,
                    f.DefaultValue);
                _dbContext.FormFields.Add(clonedField);
            }

            foreach (var p in publishedDetails.Placements)
            {
                var clonedPlacement = new FormFieldPlacement(
                    newDraft.Id,
                    p.FieldCode,
                    p.Surface,
                    p.GridKey,
                    p.TabKey,
                    p.SectionKey,
                    p.ColumnOrder,
                    p.DefaultVisible,
                    p.GridEditable,
                    p.Width);
                _dbContext.FormFieldPlacements.Add(clonedPlacement);
            }

            foreach (var g in publishedDetails.RepeatableGroups)
            {
                var clonedGroup = new FormRepeatableGroup(
                    newDraft.Id,
                    g.GroupCode,
                    g.Label,
                    g.BindingMode,
                    g.DrawerTabKey,
                    g.DrawerSectionKey,
                    g.BindingKey,
                    g.QuickEntryGridKey,
                    g.QuickEntryMode,
                    g.QuickEntrySummaryLabel,
                    g.MaxRows,
                    g.DisplayOrder);
                _dbContext.FormRepeatableGroups.Add(clonedGroup);

                foreach (var c in g.Columns)
                {
                    var clonedCol = new FormRepeatableColumn(
                        clonedGroup.Id,
                        c.ColumnCode,
                        c.Label,
                        c.ColumnType,
                        c.CatalogId,
                        c.Required,
                        c.ReadOnly,
                        c.DisplayOrder,
                        c.Width);
                    _dbContext.FormRepeatableColumns.Add(clonedCol);
                }
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        var draftDto = await _readService.GetDraftDetailsAsync(formCode, cancellationToken);
        return Result<FormDraftDetailsDto>.Ok(draftDto!);
    }

    public async Task<Result<FormDraftDetailsDto>> UpdateDraftAsync(string formCode, UpdateFormDraftRequest request, CancellationToken cancellationToken = default)
    {
        var code = formCode.Trim().ToUpperInvariant();
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.FormCode == code, cancellationToken);

        if (formDef is null)
        {
            return Result<FormDraftDetailsDto>.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu '{formCode}'.");
        }

        var draftVersion = formDef.Versions.FirstOrDefault(x => x.State == "DRAFT");
        if (draftVersion is null)
        {
            // Tự động tạo draft nếu chưa có
            var createDraftRes = await CreateDraftAsync(formCode, cancellationToken);
            if (!createDraftRes.Success) return createDraftRes;
            draftVersion = await _dbContext.FormVersions
                .FirstAsync(x => x.FormDefinitionId == formDef.Id && x.State == "DRAFT", cancellationToken);
        }

        // Xóa các fields, placements, groups cũ của draft
        var existingFields = await _dbContext.FormFields.Where(x => x.FormVersionId == draftVersion.Id).ToListAsync(cancellationToken);
        var existingPlacements = await _dbContext.FormFieldPlacements.Where(x => x.FormVersionId == draftVersion.Id).ToListAsync(cancellationToken);
        var existingGroups = await _dbContext.FormRepeatableGroups.Where(x => x.FormVersionId == draftVersion.Id).ToListAsync(cancellationToken);

        _dbContext.FormFields.RemoveRange(existingFields);
        _dbContext.FormFieldPlacements.RemoveRange(existingPlacements);
        _dbContext.FormRepeatableGroups.RemoveRange(existingGroups);

        // Thêm fields mới
        foreach (var f in request.Fields)
        {
            var field = new FormField(
                draftVersion.Id,
                f.FieldCode,
                f.SectionKey,
                f.Label,
                f.ControlType,
                f.BindingMode,
                f.BindingKey,
                f.CatalogId,
                f.Required,
                f.ReadOnly,
                f.Visible,
                f.DisplayOrder,
                f.DataClassification,
                f.ValidationJson,
                f.DefaultValue);
            _dbContext.FormFields.Add(field);
        }

        // Thêm placements mới
        foreach (var p in request.Placements)
        {
            var placement = new FormFieldPlacement(
                draftVersion.Id,
                p.FieldCode,
                p.Surface,
                p.GridKey,
                p.TabKey,
                p.SectionKey,
                p.ColumnOrder,
                p.DefaultVisible,
                p.GridEditable,
                p.Width);
            _dbContext.FormFieldPlacements.Add(placement);
        }

        // Thêm groups mới
        foreach (var g in request.RepeatableGroups)
        {
            var group = new FormRepeatableGroup(
                draftVersion.Id,
                g.GroupCode,
                g.Label,
                g.BindingMode,
                g.DrawerTabKey,
                g.DrawerSectionKey,
                g.BindingKey,
                g.QuickEntryGridKey,
                g.QuickEntryMode,
                g.QuickEntrySummaryLabel,
                g.MaxRows,
                g.DisplayOrder);
            _dbContext.FormRepeatableGroups.Add(group);

            foreach (var c in g.Columns)
            {
                var col = new FormRepeatableColumn(
                    group.Id,
                    c.ColumnCode,
                    c.Label,
                    c.ColumnType,
                    c.CatalogId,
                    c.Required,
                    c.ReadOnly,
                    c.DisplayOrder,
                    c.Width);
                _dbContext.FormRepeatableColumns.Add(col);
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        var draftDto = await _readService.GetDraftDetailsAsync(formCode, cancellationToken);
        return Result<FormDraftDetailsDto>.Ok(draftDto!);
    }

    public async Task<Result<FormDraftDetailsDto>> PreviewDraftAsync(string formCode, CancellationToken cancellationToken = default)
    {
        var draft = await _readService.GetDraftDetailsAsync(formCode, cancellationToken);
        if (draft is null)
        {
            return Result<FormDraftDetailsDto>.Fail("DRAFT_NOT_FOUND", $"Không tìm thấy bản nháp cho '{formCode}'.");
        }

        return Result<FormDraftDetailsDto>.Ok(draft);
    }

    public async Task<Result<FormPublishedSchemaDto>> PublishDraftAsync(string formCode, CancellationToken cancellationToken = default)
    {
        var code = formCode.Trim().ToUpperInvariant();
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.FormCode == code, cancellationToken);

        if (formDef is null)
        {
            return Result<FormPublishedSchemaDto>.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu '{formCode}'.");
        }

        var draftVersion = formDef.Versions.FirstOrDefault(x => x.State == "DRAFT");
        if (draftVersion is null)
        {
            return Result<FormPublishedSchemaDto>.Fail("NO_DRAFT_TO_PUBLISH", $"Không có bản nháp (Draft) nào để xuất bản cho '{formCode}'.");
        }

        // Validate draft trước khi publish
        var fields = await _dbContext.FormFields.Where(x => x.FormVersionId == draftVersion.Id).ToListAsync(cancellationToken);
        var placements = await _dbContext.FormFieldPlacements.Where(x => x.FormVersionId == draftVersion.Id).ToListAsync(cancellationToken);

        // Kiểm tra duplicate field code
        var duplicateCodes = fields.GroupBy(x => x.FieldCode).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicateCodes.Count > 0)
        {
            return Result<FormPublishedSchemaDto>.Fail("DUPLICATE_FIELD_CODE", $"Mã trường bị trùng lặp: {string.Join(", ", duplicateCodes)}");
        }

        // Kiểm tra Catalog bắt buộc khi ControlType là SELECT/MULTISELECT
        foreach (var f in fields)
        {
            if ((f.ControlType == "SELECT" || f.ControlType == "MULTISELECT" || f.ControlType == "RADIO") && f.BindingMode == "DYNAMIC_VALUE")
            {
                if (!f.CatalogId.HasValue)
                {
                    return Result<FormPublishedSchemaDto>.Fail("MISSING_CATALOG", $"Trường '{f.Label}' ({f.FieldCode}) chọn loại '{f.ControlType}' nhưng chưa gắn Danh mục nguồn (Catalog).");
                }
            }
        }

        // Kiểm tra vị trí hiển thị (CR-FORM-01): surface hợp lệ, giới hạn số trường trên thẻ kanban
        var surfaceError = FormSurfaces.Validate(placements.Select(p => (p.FieldCode, p.Surface)));
        if (surfaceError is not null)
        {
            return Result<FormPublishedSchemaDto>.Fail(surfaceError.Value.Code, surfaceError.Value.Message);
        }

        // Archive previous published versions
        var currentPublished = formDef.Versions.Where(x => x.State == "PUBLISHED").ToList();
        foreach (var p in currentPublished)
        {
            p.Archive();
        }

        // Publish draft
        draftVersion.Publish(_currentUser.Username ?? "ADMIN");

        await _dbContext.SaveChangesAsync(cancellationToken);

        var publishedDto = await _readService.GetPublishedSchemaAsync(formCode, cancellationToken);
        return Result<FormPublishedSchemaDto>.Ok(publishedDto!);
    }

    public async Task<Result<FormPublishedSchemaDto>> RollbackToVersionAsync(string formCode, int targetVersionNo, CancellationToken cancellationToken = default)
    {
        var code = formCode.Trim().ToUpperInvariant();
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.FormCode == code, cancellationToken);

        if (formDef is null)
        {
            return Result<FormPublishedSchemaDto>.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu '{formCode}'.");
        }

        var targetVersion = formDef.Versions.FirstOrDefault(x => x.VersionNo == targetVersionNo);
        if (targetVersion is null)
        {
            return Result<FormPublishedSchemaDto>.Fail("VERSION_NOT_FOUND", $"Không tìm thấy phiên bản #{targetVersionNo} của biểu mẫu '{formCode}'.");
        }

        // Tạo version mới tiếp theo, copy snapshot từ targetVersion rồi Publish ngay
        int nextVersionNo = formDef.Versions.Max(x => x.VersionNo) + 1;
        var rollbackVersion = new FormVersion(formDef.Id, nextVersionNo, "DRAFT");
        _dbContext.FormVersions.Add(rollbackVersion);

        var targetDetails = await _dbContext.FormVersions
            .Include(x => x.Fields)
            .Include(x => x.Placements)
            .Include(x => x.RepeatableGroups)
                .ThenInclude(g => g.Columns)
            .FirstAsync(x => x.Id == targetVersion.Id, cancellationToken);

        foreach (var f in targetDetails.Fields)
        {
            _dbContext.FormFields.Add(new FormField(
                rollbackVersion.Id, f.FieldCode, f.SectionKey, f.Label, f.ControlType,
                f.BindingMode, f.BindingKey, f.CatalogId, f.Required, f.ReadOnly,
                f.Visible, f.DisplayOrder, f.DataClassification, f.ValidationJson, f.DefaultValue));
        }

        foreach (var p in targetDetails.Placements)
        {
            _dbContext.FormFieldPlacements.Add(new FormFieldPlacement(
                rollbackVersion.Id, p.FieldCode, p.Surface, p.GridKey, p.TabKey,
                p.SectionKey, p.ColumnOrder, p.DefaultVisible, p.GridEditable, p.Width));
        }

        foreach (var g in targetDetails.RepeatableGroups)
        {
            var grp = new FormRepeatableGroup(
                rollbackVersion.Id, g.GroupCode, g.Label, g.BindingMode, g.DrawerTabKey,
                g.DrawerSectionKey, g.BindingKey, g.QuickEntryGridKey, g.QuickEntryMode,
                g.QuickEntrySummaryLabel, g.MaxRows, g.DisplayOrder);
            _dbContext.FormRepeatableGroups.Add(grp);

            foreach (var c in g.Columns)
            {
                _dbContext.FormRepeatableColumns.Add(new FormRepeatableColumn(
                    grp.Id, c.ColumnCode, c.Label, c.ColumnType, c.CatalogId,
                    c.Required, c.ReadOnly, c.DisplayOrder, c.Width));
            }
        }

        // Archive current published
        var currentPublished = formDef.Versions.Where(x => x.State == "PUBLISHED").ToList();
        foreach (var p in currentPublished)
        {
            p.Archive();
        }

        rollbackVersion.Publish($"ROLLBACK_TO_V{targetVersionNo}");
        await _dbContext.SaveChangesAsync(cancellationToken);

        var publishedDto = await _readService.GetPublishedSchemaAsync(formCode, cancellationToken);
        return Result<FormPublishedSchemaDto>.Ok(publishedDto!);
    }
}
