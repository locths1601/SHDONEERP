using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.Services;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// FEAT-26 — board (kanban một pipeline) và list cơ hội. Dữ liệu đọc qua SP (phạm vi trong fn_Crm_VisibleOpportunities);
/// service này ghép cột theo phiên bản pipeline đang chạy, cột "Phiên bản cũ" và trường tùy biến của thẻ / cột list.
/// </summary>
public class CrmOpportunityViewService : ICrmOpportunityViewService
{
    public const int MaxStageCodeFilter = 40;
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICrmOpportunityReadService _read;

    public CrmOpportunityViewService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICrmOpportunityReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    public async Task<Result<IReadOnlyList<CrmBoardPipelineOptionDto>>> GetBoardPipelinesAsync(CancellationToken ct = default)
    {
        if (!await CanUseAsync(ct))
            return Result<IReadOnlyList<CrmBoardPipelineOptionDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem cơ hội.");

        var pipelines = await _context.CrmPipelines.AsNoTracking()
            .Where(p => p.Status == CrmPipeline.Statuses.Active && p.CurrentPublishedVersionId != null)
            .OrderBy(p => p.DisplayOrder).ThenBy(p => p.Name)
            .ToListAsync(ct);
        var buIds = pipelines.Select(p => p.ScopeBusinessUnitId).Distinct().ToList();
        var buNames = await _context.BusinessUnits.AsNoTracking().Where(b => buIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => b.Name, ct);
        // Liệt kê mọi pipeline đang chạy cho người có quyền xem cơ hội (bất kỳ phạm vi) — tên pipeline là cấu hình,
        // không phải dữ liệu khách; thẻ / dòng luôn qua fn_Crm_VisibleOpportunities (AS-A-28).
        var list = new List<CrmBoardPipelineOptionDto>();
        foreach (var p in pipelines)
        {
            list.Add(new CrmBoardPipelineOptionDto
            {
                Id = p.Id,
                Code = p.Code,
                Name = p.Name,
                ScopeBusinessUnitId = p.ScopeBusinessUnitId,
                ScopeBusinessUnitName = buNames.GetValueOrDefault(p.ScopeBusinessUnitId),
                IsDefaultForScope = p.IsDefaultForScope,
                CurrentVersionId = p.CurrentPublishedVersionId
            });
        }
        return Result<IReadOnlyList<CrmBoardPipelineOptionDto>>.Ok(list);
    }

    public async Task<Result<CrmBoardDto>> GetBoardAsync(CrmOpportunityBoardQuery query, CancellationToken ct = default)
    {
        if (!await CanUseAsync(ct))
            return Result<CrmBoardDto>.Fail("FORBIDDEN", "Bạn không có quyền xem cơ hội.");
        if (query.PipelineId is not { } pipelineId)
            return Result<CrmBoardDto>.Fail("VALIDATION_ERROR", "Chọn pipeline để xem dạng kanban (không gộp nhiều pipeline trên một bảng).");
        var filterError = ValidateFilter(query);
        if (filterError is not null)
            return Result<CrmBoardDto>.Fail("VALIDATION_ERROR", filterError);

        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pipelineId, ct);
        if (pipeline is null)
            return Result<CrmBoardDto>.Fail("NOT_FOUND", "Không tìm thấy pipeline.");
        if (pipeline.CurrentPublishedVersionId is not { } versionId)
            return Result<CrmBoardDto>.Fail("VALIDATION_ERROR", "Pipeline chưa có phiên bản xuất bản.");

        var version = await _context.CrmPipelineVersions.AsNoTracking().FirstAsync(v => v.Id == versionId, ct);
        var stages = await _context.CrmPipelineStages.AsNoTracking().Where(s => s.PipelineVersionId == versionId).ToListAsync(ct);

        query.PerStageLimit = Math.Clamp(query.PerStageLimit <= 0 ? 50 : query.PerStageLimit, 1, 200);
        var (aggregates, cards) = await _read.GetBoardAsync(query, ct);
        var aggByCode = aggregates.ToDictionary(a => a.StageCode, StringComparer.OrdinalIgnoreCase);

        var columns = new List<CrmBoardColumnDto>();
        int Rank(string category) => category switch
        {
            CrmStageCategories.Won => 2,
            CrmStageCategories.Lost => 3,
            _ => 0
        };
        foreach (var s in stages.OrderBy(s => Rank(s.Category)).ThenBy(s => s.DisplayOrder))
        {
            aggByCode.TryGetValue(s.StageCode, out var agg);
            columns.Add(new CrmBoardColumnDto
            {
                StageCode = s.StageCode,
                StageName = s.Name,
                Category = s.Category,
                ColorToken = s.ColorToken,
                DisplayOrder = s.DisplayOrder,
                DefaultProbability = s.DefaultProbability,
                Count = agg?.Count ?? 0,
                TotalValue = agg?.TotalValue ?? 0,
                WeightedValue = agg?.WeightedValue ?? 0
            });
        }

        // Stage không còn trong phiên bản đang chạy → cột "Phiên bản cũ – …" (trước nhóm Thành công / Thất bại)
        var currentCodes = stages.Select(s => s.StageCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var legacy = aggregates.Where(a => !currentCodes.Contains(a.StageCode))
            .Select((a, i) => new CrmBoardColumnDto
            {
                StageCode = a.StageCode,
                StageName = $"Phiên bản cũ – {(string.IsNullOrWhiteSpace(a.StageName) ? a.StageCode : a.StageName)}",
                Category = string.IsNullOrWhiteSpace(a.Category) ? CrmStageCategories.Open : a.Category,
                IsLegacy = true,
                DisplayOrder = 10_000 + i,
                Count = a.Count,
                TotalValue = a.TotalValue,
                WeightedValue = a.WeightedValue
            }).ToList();
        var firstClosed = columns.FindIndex(c => c.Category is CrmStageCategories.Won or CrmStageCategories.Lost);
        columns.InsertRange(firstClosed < 0 ? columns.Count : firstClosed, legacy);

        // Thẻ + trường KANBAN_CARD
        var cardFields = await KanbanFieldsAsync(version.FormVersionId, ct);
        var rows = cards.ToList();
        await AttachCustomFieldsAsync(rows, cardFields, ct);
        foreach (var col in columns)
        {
            col.Cards = rows.Where(r => string.Equals(r.StageCode, col.StageCode, StringComparison.OrdinalIgnoreCase)).ToList();
            col.HasMore = col.Count > query.Offset + col.Cards.Count;
        }
        if (!string.IsNullOrWhiteSpace(query.StageCode))
            columns = columns.Where(c => string.Equals(c.StageCode, query.StageCode.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();

        return Result<CrmBoardDto>.Ok(new CrmBoardDto
        {
            PipelineId = pipeline.Id,
            PipelineCode = pipeline.Code,
            PipelineName = pipeline.Name,
            CurrentVersionId = version.Id,
            CurrentVersionNo = version.VersionNo,
            Columns = columns,
            CardFields = cardFields.Select(f => new CrmCardFieldDto { FieldCode = f.Code, Label = f.Label }).ToList(),
            TotalCount = aggregates.Sum(a => a.Count),
            TotalValue = aggregates.Sum(a => a.TotalValue),
            WeightedValue = aggregates.Sum(a => a.WeightedValue)
        });
    }

    public async Task<Result<PagedResult<CrmOpportunityRowDto>>> GetListAsync(CrmOpportunityListQuery query, CancellationToken ct = default)
    {
        if (!await CanUseAsync(ct))
            return Result<PagedResult<CrmOpportunityRowDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem cơ hội.");
        var filterError = ValidateFilter(query);
        if (filterError is not null)
            return Result<PagedResult<CrmOpportunityRowDto>>.Fail("VALIDATION_ERROR", filterError);
        if (query.Status is { } st && !string.IsNullOrWhiteSpace(st) && st is not ("Open" or "Won" or "Lost" or "All"))
            return Result<PagedResult<CrmOpportunityRowDto>>.Fail("VALIDATION_ERROR", "Trạng thái lọc chỉ nhận Open, Won, Lost hoặc All.");

        query.PageSize = Math.Clamp(query.PageSize <= 0 ? 50 : query.PageSize, 1, 200);
        var page = await _read.GetPagedAsync(query, ct);

        // Cột trường tùy biến: chỉ khi xem một pipeline (cột theo biểu mẫu phiên bản đang chạy)
        var codes = (query.CustomFieldCodes ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase).Take(20).ToList();
        if (codes.Count > 0 && query.PipelineId is { } pid && page.Items.Count > 0)
        {
            var formVersionId = await _context.CrmPipelines.AsNoTracking().Where(p => p.Id == pid)
                .Join(_context.CrmPipelineVersions.AsNoTracking(), p => p.CurrentPublishedVersionId, v => (Guid?)v.Id, (p, v) => v.FormVersionId)
                .FirstOrDefaultAsync(ct);
            if (formVersionId is { } fv)
            {
                var fields = (await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == fv && codes.Contains(f.FieldCode))
                        .Select(f => new { f.FieldCode, f.Label }).ToListAsync(ct))
                    .Select(f => (Code: f.FieldCode, Label: f.Label)).ToList();
                await AttachCustomFieldsAsync(page.Items.ToList(), fields, ct);
            }
        }
        return Result<PagedResult<CrmOpportunityRowDto>>.Ok(page);
    }

    public async Task<Result<IReadOnlyList<CrmListFieldOptionDto>>> GetListFieldsAsync(Guid pipelineId, CancellationToken ct = default)
    {
        if (!await CanUseAsync(ct))
            return Result<IReadOnlyList<CrmListFieldOptionDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem cơ hội.");
        var formVersionId = await _context.CrmPipelines.AsNoTracking().Where(p => p.Id == pipelineId)
            .Join(_context.CrmPipelineVersions.AsNoTracking(), p => p.CurrentPublishedVersionId, v => (Guid?)v.Id, (p, v) => v.FormVersionId)
            .FirstOrDefaultAsync(ct);
        if (formVersionId is not { } fv)
            return Result<IReadOnlyList<CrmListFieldOptionDto>>.Ok(Array.Empty<CrmListFieldOptionDto>());
        var fields = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == fv)
            .OrderBy(f => f.Label)
            .Select(f => new CrmListFieldOptionDto { FieldCode = f.FieldCode, Label = f.Label, ControlType = f.ControlType })
            .ToListAsync(ct);
        return Result<IReadOnlyList<CrmListFieldOptionDto>>.Ok(fields);
    }

    // =================================================================== helpers

    internal static string? ValidateFilter(CrmOpportunityFilter f)
    {
        if (f.PriorityTier is { } p && !string.IsNullOrWhiteSpace(p) && p is not ("Hot" or "Warm" or "Cold"))
            return "Mức ưu tiên chỉ nhận Hot, Warm hoặc Cold.";
        if (f.MinDaysInStage is < 0 or > 3650 || f.CreatedWithinDays is < 1 or > 3650 || f.IntakeStartWithinDays is < 1 or > 3650)
            return "Số ngày lọc phải trong khoảng 1–3650.";
        if (!string.IsNullOrWhiteSpace(f.StageCodes) && f.StageCodes.Split(',').Length > MaxStageCodeFilter)
            return $"Lọc tối đa {MaxStageCodeFilter} giai đoạn.";
        if (f.SearchTerm is { Length: > 200 })
            return "Từ khóa tìm kiếm tối đa 200 ký tự.";
        return null;
    }

    private async Task<List<(string Code, string Label)>> KanbanFieldsAsync(Guid? formVersionId, CancellationToken ct)
    {
        if (formVersionId is not { } fv) return new();
        var placements = await _context.FormFieldPlacements.AsNoTracking()
            .Where(p => p.FormVersionId == fv && p.Surface == FormSurfaces.KanbanCard)
            .OrderBy(p => p.ColumnOrder)
            .Select(p => p.FieldCode)
            .ToListAsync(ct);
        var codes = placements.Distinct(StringComparer.OrdinalIgnoreCase).Take(FormSurfaces.KanbanCardMaxFields).ToList();
        if (codes.Count == 0) return new();
        var labels = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == fv && codes.Contains(f.FieldCode))
            .ToDictionaryAsync(f => f.FieldCode, f => f.Label, StringComparer.OrdinalIgnoreCase, ct);
        return codes.Select(c => (c, labels.GetValueOrDefault(c) ?? c)).ToList();
    }

    private async Task AttachCustomFieldsAsync(List<CrmOpportunityRowDto> rows, List<(string Code, string Label)> fields, CancellationToken ct)
    {
        if (rows.Count == 0 || fields.Count == 0) return;
        var ids = rows.Select(r => r.Id).ToList();
        var codes = fields.Select(f => f.Code).ToList();
        var values = await _context.FormFieldValues.AsNoTracking()
            .Where(v => v.FormTargetType == CrmOpportunityService.OpportunityFormTargetType && ids.Contains(v.RecordId) && codes.Contains(v.FieldCode))
            .Select(v => new { v.RecordId, v.FieldCode, v.StringValue, v.DecimalValue, v.DateValue, v.BoolValue, v.SelectedItemId })
            .ToListAsync(ct);
        var itemIds = values.Where(v => v.SelectedItemId != null).Select(v => v.SelectedItemId!.Value).Distinct().ToList();
        var items = itemIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await _context.MasterDataItems.AsNoTracking().Where(i => itemIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.Name, ct);

        foreach (var row in rows)
        {
            row.CustomFields = fields.Select(f =>
            {
                var v = values.FirstOrDefault(x => x.RecordId == row.Id && string.Equals(x.FieldCode, f.Code, StringComparison.OrdinalIgnoreCase));
                string? text = v is null ? null
                    : v.SelectedItemId is { } sid ? items.GetValueOrDefault(sid)
                    : !string.IsNullOrWhiteSpace(v.StringValue) ? v.StringValue
                    : v.DecimalValue is { } d ? d.ToString("#,##0.##", Vi)
                    : v.DateValue is { } dt ? dt.ToString("dd/MM/yyyy", Vi)
                    : v.BoolValue is { } b ? (b ? "Có" : "Không")
                    : null;
                return new CrmCardFieldDto { FieldCode = f.Code, Label = f.Label, Value = text };
            }).ToList();
        }
    }

    private async Task<bool> CanUseAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid
            && (await _permissions.HasAnyScopePermissionAsync(uid, CrmOpportunityPermissions.View, ct)
                || await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadOwn, ct)));

}
