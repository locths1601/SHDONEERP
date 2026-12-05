using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

// FEAT-12 A2 + CR-FND03-02 — chuyển cơ hội đang mở sang phiên bản pipeline mới (Sprint A5).

public class CrmPipelineMigrationRequest
{
    public Guid FromVersionId { get; set; }

    /// <summary>Mặc định: phiên bản đang chạy của pipeline.</summary>
    public Guid? ToVersionId { get; set; }

    /// <summary>StageCode nguồn → StageCode đích. Thiếu thì khớp theo mã (stage cùng mã, đang mở).</summary>
    public Dictionary<string, string> StageMap { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    public bool DryRun { get; set; } = true;
    public string? Comment { get; set; }
}

public class CrmMigrationStageRowDto
{
    public string FromStageCode { get; set; } = string.Empty;
    public string? FromStageName { get; set; }
    public string? ToStageCode { get; set; }
    public string? ToStageName { get; set; }

    /// <summary>Auto (khớp mã) | Manual | Missing.</summary>
    public string MappingSource { get; set; } = "Auto";
    public int OpportunityCount { get; set; }

    /// <summary>Số cơ hội sẽ không đạt điều kiện Entry của stage đích (chỉ cảnh báo, không chặn).</summary>
    public int GateWarningCount { get; set; }
}

public class CrmMigrationTargetStageDto
{
    public string StageCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
}

public class CrmPipelineMigrationResultDto
{
    public bool DryRun { get; set; }
    public Guid FromVersionId { get; set; }
    public int FromVersionNo { get; set; }
    public Guid ToVersionId { get; set; }
    public int ToVersionNo { get; set; }
    public int TotalOpen { get; set; }
    public int Migrated { get; set; }
    public int Failed { get; set; }
    public List<CrmMigrationStageRowDto> Stages { get; set; } = new();
    public List<CrmMigrationTargetStageDto> TargetStages { get; set; } = new();
    public List<string> MissingMappings { get; set; } = new();
    public List<string> Errors { get; set; } = new();
}

public class CrmMigrationSourceDto
{
    public Guid VersionId { get; set; }
    public int VersionNo { get; set; }
    public string Status { get; set; } = string.Empty;
    public int OpenOpportunityCount { get; set; }
}

public class CrmMigrationSourcesDto
{
    public Guid PipelineId { get; set; }
    public Guid? CurrentVersionId { get; set; }
    public int? CurrentVersionNo { get; set; }
    public bool CanMigrate { get; set; }
    public List<CrmMigrationSourceDto> Sources { get; set; } = new();
}

public interface ICrmPipelineMigrationService
{
    Task<Result<CrmMigrationSourcesDto>> GetSourcesAsync(Guid pipelineId, CancellationToken ct = default);
    Task<Result<CrmPipelineMigrationResultDto>> MigrateAsync(Guid pipelineId, CrmPipelineMigrationRequest request, CancellationToken ct = default);
}

/// <summary>
/// Chuyển dữ liệu sang phiên bản mới: bảng ánh xạ stage (mặc định theo mã; stage bị xóa / đổi sang kết thúc phải ánh xạ tay),
/// chạy thử (số cơ hội theo stage, số cơ hội sẽ không đạt Entry của stage đích — chỉ cảnh báo), chạy thật theo lô 200.
/// Mỗi cơ hội: Wf instance sang phiên bản đích (Wf_History MIGRATE_VERSION) + bản chiếu PipelineVersionId / StageCode.
/// Quyền: crm.pipeline.configure theo khối của pipeline.
/// </summary>
public class CrmPipelineMigrationService : ICrmPipelineMigrationService
{
    public const int BatchSize = 200;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IWorkflowExecutionService _workflow;
    private readonly ICrmOpportunityService? _opportunities;
    private readonly IAuditLogService? _audit;

    public CrmPipelineMigrationService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IWorkflowExecutionService workflow, ICrmOpportunityService? opportunities = null, IAuditLogService? audit = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _workflow = workflow;
        _opportunities = opportunities;
        _audit = audit;
    }

    public async Task<Result<CrmMigrationSourcesDto>> GetSourcesAsync(Guid pipelineId, CancellationToken ct = default)
    {
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pipelineId, ct);
        if (pipeline is null)
            return Result<CrmMigrationSourcesDto>.Fail("NOT_FOUND", "Không tìm thấy pipeline.");
        if (!await CanViewAsync(ct))
            return Result<CrmMigrationSourcesDto>.Fail("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");

        var versions = await _context.CrmPipelineVersions.AsNoTracking()
            .Where(v => v.PipelineId == pipelineId && (v.Status == CrmPipelineVersion.Statuses.Published || v.Status == CrmPipelineVersion.Statuses.Superseded))
            .Select(v => new { v.Id, v.VersionNo, v.Status }).ToListAsync(ct);
        var openStatuses = new List<string> { CrmStageCategories.Open, CrmStageCategories.OnHold };
        var counts = await _context.CrmOpportunities.AsNoTracking()
            .Where(o => o.PipelineId == pipelineId && !o.IsDeleted && openStatuses.Contains(o.StageCategory))
            .GroupBy(o => o.PipelineVersionId).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);

        var current = versions.FirstOrDefault(v => v.Id == pipeline.CurrentPublishedVersionId);
        return Result<CrmMigrationSourcesDto>.Ok(new CrmMigrationSourcesDto
        {
            PipelineId = pipeline.Id,
            CurrentVersionId = current?.Id,
            CurrentVersionNo = current?.VersionNo,
            CanMigrate = await HasConfigureAsync(pipeline, ct),
            Sources = versions.Where(v => v.Id != pipeline.CurrentPublishedVersionId)
                .Select(v => new CrmMigrationSourceDto
                {
                    VersionId = v.Id, VersionNo = v.VersionNo, Status = v.Status,
                    OpenOpportunityCount = counts.FirstOrDefault(c => c.Key == v.Id)?.Count ?? 0
                })
                .OrderByDescending(v => v.VersionNo).ToList()
        });
    }

    public async Task<Result<CrmPipelineMigrationResultDto>> MigrateAsync(Guid pipelineId, CrmPipelineMigrationRequest request, CancellationToken ct = default)
    {
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pipelineId, ct);
        if (pipeline is null)
            return Fail("NOT_FOUND", "Không tìm thấy pipeline.");
        if (!await HasConfigureAsync(pipeline, ct))
            return Fail("FORBIDDEN", "Chuyển dữ liệu sang phiên bản mới cần quyền crm.pipeline.configure ở khối của pipeline.");

        var toId = request.ToVersionId ?? pipeline.CurrentPublishedVersionId;
        if (toId is null || toId != pipeline.CurrentPublishedVersionId)
            return Fail("VALIDATION_ERROR", "Chỉ chuyển sang phiên bản đang chạy của pipeline.");
        if (request.FromVersionId == toId)
            return Fail("VALIDATION_ERROR", "Phiên bản nguồn và đích trùng nhau.");

        var from = await LoadVersionAsync(request.FromVersionId, ct);
        var to = await LoadVersionAsync(toId.Value, ct);
        if (from is null || from.PipelineId != pipelineId || from.Status is not (CrmPipelineVersion.Statuses.Superseded or CrmPipelineVersion.Statuses.Published))
            return Fail("VALIDATION_ERROR", "Phiên bản nguồn không thuộc pipeline hoặc chưa từng xuất bản.");
        if (to is null)
            return Fail("NOT_FOUND", "Không tìm thấy phiên bản đích.");
        var toWfVersion = await _context.WorkflowDefinitionVersions.AsNoTracking()
            .Where(v => v.Id == to.WfDefinitionVersionId).Select(v => (int?)v.Version).FirstOrDefaultAsync(ct);
        if (toWfVersion is null)
            return Fail("VALIDATION_ERROR", "Phiên bản đích chưa biên dịch sang workflow; xuất bản lại pipeline.");

        var toDoc = CrmPipelineService.MapDocument(to, pipeline);
        var openCategories = new List<string> { CrmStageCategories.Open, CrmStageCategories.OnHold };
        var opps = await _context.CrmOpportunities.AsNoTracking()
            .Where(o => o.PipelineVersionId == from.Id && !o.IsDeleted && openCategories.Contains(o.StageCategory))
            .OrderBy(o => o.CreatedAtUtc).Select(o => new { o.Id, o.StageCode }).ToListAsync(ct);

        // ---- Bảng ánh xạ ----
        var result = new CrmPipelineMigrationResultDto
        {
            DryRun = request.DryRun,
            FromVersionId = from.Id,
            FromVersionNo = from.VersionNo,
            ToVersionId = to.Id,
            ToVersionNo = to.VersionNo,
            TotalOpen = opps.Count,
            TargetStages = to.Stages.Where(s => !CrmStageCategories.IsTerminal(s.Category)).OrderBy(s => s.DisplayOrder)
                .Select(s => new CrmMigrationTargetStageDto { StageCode = s.StageCode, Name = s.Name, Category = s.Category }).ToList()
        };
        var map = new Dictionary<string, CrmPipelineStage>(StringComparer.OrdinalIgnoreCase);
        foreach (var stage in from.Stages.Where(s => !CrmStageCategories.IsTerminal(s.Category)).OrderBy(s => s.DisplayOrder))
        {
            var count = opps.Count(o => o.StageCode == stage.StageCode);
            var row = new CrmMigrationStageRowDto { FromStageCode = stage.StageCode, FromStageName = stage.Name, OpportunityCount = count };
            CrmPipelineStage? target = null;
            if (request.StageMap.TryGetValue(stage.StageCode, out var manual) && !string.IsNullOrWhiteSpace(manual))
            {
                target = to.Stages.FirstOrDefault(s => string.Equals(s.StageCode, manual.Trim(), StringComparison.OrdinalIgnoreCase));
                if (target is null || CrmStageCategories.IsTerminal(target.Category))
                    return Fail("VALIDATION_ERROR", $"Stage đích '{manual}' không có trong v{to.VersionNo} hoặc là stage kết thúc.");
                row.MappingSource = "Manual";
            }
            else
            {
                target = to.Stages.FirstOrDefault(s => s.StageCode == stage.StageCode && !CrmStageCategories.IsTerminal(s.Category));
                row.MappingSource = target is null ? "Missing" : "Auto";
            }
            row.ToStageCode = target?.StageCode;
            row.ToStageName = target?.Name;
            if (target is null)
            {
                if (count > 0) result.MissingMappings.Add($"{stage.Name} ({stage.StageCode}) — {count} cơ hội");
            }
            else
            {
                map[stage.StageCode] = target;
            }
            result.Stages.Add(row);
        }

        // Cảnh báo điều kiện Entry của stage đích (không chặn)
        if (_opportunities is not null)
            foreach (var row in result.Stages.Where(r => r.ToStageCode is not null && r.OpportunityCount > 0))
                foreach (var o in opps.Where(o => o.StageCode == row.FromStageCode))
                    if (await _opportunities.WouldFailEntryAsync(o.Id, toDoc, row.ToStageCode!, ct))
                        row.GateWarningCount++;

        if (request.DryRun)
            return Result<CrmPipelineMigrationResultDto>.Ok(result, "Kết quả chạy thử.");
        if (result.MissingMappings.Count > 0)
            return Result<CrmPipelineMigrationResultDto>.Fail("CRM_MIGRATION_MAP_INCOMPLETE",
                "Còn stage chưa ánh xạ: " + string.Join("; ", result.MissingMappings));
        if (opps.Count == 0)
            return Result<CrmPipelineMigrationResultDto>.Ok(result, "Không có cơ hội đang mở ở phiên bản nguồn.");

        // ---- Chạy theo lô ----
        var actor = _currentUser.UserId;
        foreach (var batch in opps.Chunk(BatchSize))
        {
            var ids = batch.Select(b => b.Id).ToList();
            var tracked = await _context.CrmOpportunities.Where(o => ids.Contains(o.Id)).ToListAsync(ct);
            var migratedInBatch = 0;
            foreach (var opp in tracked)
            {
                if (!map.TryGetValue(opp.StageCode, out var target) || opp.WfInstanceId is not { } wf)
                {
                    result.Failed++;
                    result.Errors.Add($"{opp.OpportunityCode}: không có ánh xạ hoặc chưa gắn workflow.");
                    continue;
                }
                var step = await _workflow.PrepareMigrateVersionAsync(wf, new MigrateWorkflowVersionRequest
                {
                    TargetVersion = toWfVersion.Value,
                    TargetState = target.StageCode,
                    Comments = string.IsNullOrWhiteSpace(request.Comment)
                        ? $"Chuyển pipeline {pipeline.Code} v{from.VersionNo} → v{to.VersionNo}"
                        : request.Comment.Trim(),
                    HistoryPayloadJson = JsonSerializer.Serialize(new
                    {
                        migration = new { fromVersionNo = from.VersionNo, toVersionNo = to.VersionNo, fromStage = opp.StageCode, toStage = target.StageCode }
                    })
                }, ct);
                if (!step.Success)
                {
                    result.Failed++;
                    result.Errors.Add($"{opp.OpportunityCode}: {step.Message}");
                    continue;
                }
                try
                {
                    opp.MigrateToVersion(to.Id, target.StageCode, target.Category, target.DefaultProbability, actor);
                    migratedInBatch++;
                }
                catch (BusinessRuleViolationException ex)
                {
                    result.Failed++;
                    result.Errors.Add($"{opp.OpportunityCode}: {ex.Message}");
                }
            }
            try
            {
                await _context.SaveChangesAsync(ct);
                result.Migrated += migratedInBatch;
            }
            catch (DbUpdateConcurrencyException)
            {
                result.Failed += migratedInBatch;
                result.Errors.Add($"Lô {ids.Count} cơ hội bị thay đổi đồng thời — chạy lại để chuyển phần còn lại.");
                break;
            }
        }

        if (_audit is not null)
            await _audit.LogAsync(new AuditLogEntry
            {
                Action = "CRM_PIPELINE_MIGRATE",
                EntityName = "CrmPipeline",
                EntityId = pipeline.Id.ToString(),
                NewValues = JsonSerializer.Serialize(new
                {
                    pipeline = pipeline.Code, fromVersion = from.VersionNo, toVersion = to.VersionNo, result.Migrated, result.Failed,
                    stageMap = map.ToDictionary(k => k.Key, v => v.Value.StageCode)
                }),
                UserId = actor,
                UserName = _currentUser.Username,
                LegalEntityId = pipeline.ScopeLegalEntityId
            }, ct);

        return Result<CrmPipelineMigrationResultDto>.Ok(result,
            result.Failed == 0 ? $"Đã chuyển {result.Migrated} cơ hội sang v{to.VersionNo}." : $"Đã chuyển {result.Migrated}, lỗi {result.Failed} cơ hội.");
    }

    private Task<CrmPipelineVersion?> LoadVersionAsync(Guid id, CancellationToken ct) =>
        _context.CrmPipelineVersions.AsNoTracking().Include(v => v.Stages).Include(v => v.Requirements).Include(v => v.Transitions)
            .FirstOrDefaultAsync(v => v.Id == id, ct);

    private async Task<bool> HasConfigureAsync(CrmPipeline p, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid
            && await _permissions.HasPermissionAsync(uid, CrmPipelinePermissions.Configure, p.ScopeLegalEntityId, p.ScopeBusinessUnitId, null, ct));

    private async Task<bool> CanViewAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmPipelinePermissions.View, ct));

    private static Result<CrmPipelineMigrationResultDto> Fail(string code, string message) => Result<CrmPipelineMigrationResultDto>.Fail(code, message);
}
