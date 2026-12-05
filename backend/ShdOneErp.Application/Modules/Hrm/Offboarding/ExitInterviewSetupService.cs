using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// Thiết lập phỏng vấn nghỉ việc: chỉ tiêu chuẩn và mẫu (điều kiện áp dụng + câu hỏi + ánh xạ chỉ tiêu).
/// Câu hỏi là trường của biểu mẫu động <c>HRM_EXIT_INTERVIEW_{mã}</c>: mỗi lần đổi câu hỏi xuất bản một phiên bản mới
/// (phiên bản cũ lưu trữ) — phiếu đã phát giữ ảnh chụp câu hỏi của phiên bản lúc phát nên không bị ảnh hưởng.
/// </summary>
public interface IExitInterviewSetupService
{
    Task<Result<List<ExitInterviewTemplateDto>>> GetTemplatesAsync(CancellationToken ct = default);
    Task<Result<ExitInterviewTemplateDto>> SaveTemplateAsync(Guid? id, SaveExitInterviewTemplateRequest request, CancellationToken ct = default);
    Task<Result<List<ExitInterviewMetricDto>>> GetMetricsAsync(CancellationToken ct = default);
    Task<Result<ExitInterviewMetricDto>> SaveMetricAsync(Guid? id, SaveExitInterviewMetricRequest request, CancellationToken ct = default);
    Task<Result<List<ExitInterviewChoiceCatalogDto>>> GetChoiceCatalogsAsync(CancellationToken ct = default);
}

public class ExitInterviewSetupService : IExitInterviewSetupService
{
    public const string ConfigPermission = "hrm.offboarding.config";
    public const string FeatureCode = "hrm.exit-interview";
    private const string SectionKey = "MAIN";

    private static readonly HashSet<string> ControlTypes = new(StringComparer.OrdinalIgnoreCase)
        { "TEXT", "TEXTAREA", "NUMBER", "DATE", "BOOLEAN", "SELECT", "RADIO", "MULTISELECT" };
    private static readonly HashSet<string> ChoiceTypes = new(StringComparer.OrdinalIgnoreCase) { "SELECT", "RADIO", "MULTISELECT" };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IExitInterviewReadService _read;

    public ExitInterviewSetupService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IExitInterviewReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    public async Task<Result<List<ExitInterviewTemplateDto>>> GetTemplatesAsync(CancellationToken ct = default)
    {
        if (!await CanConfigAnyAsync(ct)) return Result<List<ExitInterviewTemplateDto>>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        var items = (await _read.GetTemplatesAsync(ct)).ToList();
        foreach (var t in items) t.RowVersionBase64 = t.RowVersion is { Length: > 0 } rv ? Convert.ToBase64String(rv) : null;
        return Result<List<ExitInterviewTemplateDto>>.Ok(items);
    }

    public async Task<Result<List<ExitInterviewMetricDto>>> GetMetricsAsync(CancellationToken ct = default)
    {
        if (!await CanConfigAnyAsync(ct)) return Result<List<ExitInterviewMetricDto>>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        return Result<List<ExitInterviewMetricDto>>.Ok((await _read.GetMetricsAsync(ct)).ToList());
    }

    public async Task<Result<List<ExitInterviewChoiceCatalogDto>>> GetChoiceCatalogsAsync(CancellationToken ct = default)
    {
        if (!await CanConfigAnyAsync(ct)) return Result<List<ExitInterviewChoiceCatalogDto>>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        return Result<List<ExitInterviewChoiceCatalogDto>>.Ok((await _read.GetChoiceCatalogsAsync(ct)).ToList());
    }

    public async Task<Result<ExitInterviewMetricDto>> SaveMetricAsync(Guid? id, SaveExitInterviewMetricRequest request, CancellationToken ct = default)
    {
        if (!await CanConfigGlobalAsync(ct)) return Result<ExitInterviewMetricDto>.Fail("FORBIDDEN", $"Chỉ tiêu dùng chung toàn tập đoàn — cần quyền {ConfigPermission} toàn cục.");
        try
        {
            ExitInterviewMetric metric;
            if (id.HasValue)
            {
                metric = await _context.ExitInterviewMetrics.FirstOrDefaultAsync(m => m.Id == id, ct)
                         ?? throw new BusinessRuleViolationException("NOT_FOUND", "Không tìm thấy chỉ tiêu.");
                if (metric.ValueKind != request.ValueKind
                    && await _context.ExitInterviewMetricValues.AnyAsync(v => v.MetricCode == metric.Code, ct))
                    return Result<ExitInterviewMetricDto>.Fail("METRIC_IN_USE", "Chỉ tiêu đã có dữ liệu trả lời — không đổi được kiểu giá trị.");
                metric.Update(request.Name, request.ValueKind, request.SortOrder, request.IsActive);
            }
            else
            {
                var code = ExitInterviewMetric.NormalizeCode(request.Code);
                if (await _context.ExitInterviewMetrics.AnyAsync(m => m.Code == code, ct))
                    return Result<ExitInterviewMetricDto>.Fail("METRIC_CODE_EXISTS", $"Mã chỉ tiêu {code} đã có.");
                metric = new ExitInterviewMetric(code, request.Name, request.ValueKind, request.SortOrder);
                _context.ExitInterviewMetrics.Add(metric);
            }
            await _context.SaveChangesAsync(ct);
            return Result<ExitInterviewMetricDto>.Ok(new ExitInterviewMetricDto
            {
                Id = metric.Id, Code = metric.Code, Name = metric.Name, ValueKind = metric.ValueKind, SortOrder = metric.SortOrder, IsActive = metric.IsActive,
            }, "Đã lưu chỉ tiêu.");
        }
        catch (BusinessRuleViolationException ex)
        {
            _context.ChangeTracker.Clear();
            return Result<ExitInterviewMetricDto>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
    }

    public async Task<Result<ExitInterviewTemplateDto>> SaveTemplateAsync(Guid? id, SaveExitInterviewTemplateRequest request, CancellationToken ct = default)
    {
        if (!await CanConfigAtAsync(request.LegalEntityId, ct))
            return Result<ExitInterviewTemplateDto>.Fail("FORBIDDEN", request.LegalEntityId.HasValue
                ? $"Cần quyền {ConfigPermission} tại pháp nhân này." : $"Mẫu dùng chung tập đoàn — cần quyền {ConfigPermission} toàn cục.");
        try
        {
            ExitInterviewTemplate template;
            if (id.HasValue)
            {
                template = await _context.ExitInterviewTemplates.Include(t => t.Fields).FirstOrDefaultAsync(t => t.Id == id, ct)
                           ?? throw new BusinessRuleViolationException("NOT_FOUND", "Không tìm thấy mẫu phỏng vấn.");
                if (!await CanConfigAtAsync(template.LegalEntityId, ct))
                    return Result<ExitInterviewTemplateDto>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission} với mẫu hiện tại.");
                if (!string.IsNullOrWhiteSpace(request.RowVersionBase64) && !template.RowVersion.SequenceEqual(Convert.FromBase64String(request.RowVersionBase64)))
                    return Result<ExitInterviewTemplateDto>.Fail("CONCURRENCY_CONFLICT", "Mẫu vừa được người khác cập nhật. Vui lòng tải lại.");
            }
            else
            {
                var code = ExitInterviewTemplate.NormalizeCode(request.Code ?? string.Empty);
                if (await _context.ExitInterviewTemplates.AnyAsync(t => t.Code == code, ct))
                    return Result<ExitInterviewTemplateDto>.Fail("TEMPLATE_CODE_EXISTS", $"Mã mẫu {code} đã có.");
                template = new ExitInterviewTemplate(code, request.Name);
                if (await _context.FormDefinitions.AnyAsync(f => f.FormCode == template.FormCode, ct))
                    return Result<ExitInterviewTemplateDto>.Fail("FORM_CODE_EXISTS", $"Biểu mẫu {template.FormCode} đã tồn tại — hãy chọn mã mẫu khác.");
                _context.ExitInterviewTemplates.Add(template);
            }

            if (request.ReasonGroupId.HasValue && !await _context.TerminationReasonGroups.AnyAsync(g => g.Id == request.ReasonGroupId, ct))
                return Result<ExitInterviewTemplateDto>.Fail("REASON_GROUP_NOT_FOUND", "Không tìm thấy nhóm lý do nghỉ việc.");
            if (request.LegalEntityId.HasValue && !await _context.LegalEntities.AnyAsync(l => l.Id == request.LegalEntityId, ct))
                return Result<ExitInterviewTemplateDto>.Fail("LEGAL_ENTITY_NOT_FOUND", "Không tìm thấy pháp nhân.");

            var questions = await ValidateQuestionsAsync(request.Questions, ct);
            template.Rename(request.Name, request.Description);
            template.SetConditions(request.LegalEntityId, request.ReasonGroupId, request.Priority, request.IsActive);

            await PublishIfChangedAsync(template, request.Name, questions, ct);
            var newMapping = template.ReplaceMapping(questions.Where(q => !string.IsNullOrEmpty(q.MetricCode)).Select(q => (q.FieldCode, q.MetricCode!)));
            var oldRows = await _context.ExitInterviewTemplateFields.Where(f => f.TemplateId == template.Id).ToListAsync(ct);
            _context.ExitInterviewTemplateFields.RemoveRange(oldRows);
            foreach (var f in newMapping) _context.ExitInterviewTemplateFields.Add(f);
            await _context.SaveChangesAsync(ct);
        }
        catch (BusinessRuleViolationException ex)
        {
            _context.ChangeTracker.Clear();
            return Result<ExitInterviewTemplateDto>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
        catch (FormatException)
        {
            return Result<ExitInterviewTemplateDto>.Fail("CONCURRENCY_CONFLICT", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại.");
        }

        var all = await GetTemplatesAsync(ct);
        var saved = all.Data?.FirstOrDefault(t => t.Code == (id.HasValue ? all.Data.First(x => x.Id == id).Code : ExitInterviewTemplate.NormalizeCode(request.Code!)));
        return saved == null
            ? Result<ExitInterviewTemplateDto>.Fail("NOT_FOUND", "Đã lưu nhưng không đọc lại được mẫu.")
            : Result<ExitInterviewTemplateDto>.Ok(saved, "Đã lưu mẫu phỏng vấn.");
    }

    private async Task<List<ExitInterviewTemplateQuestionDto>> ValidateQuestionsAsync(List<ExitInterviewTemplateQuestionDto> input, CancellationToken ct)
    {
        if (input.Count == 0) throw new BusinessRuleViolationException("QUESTIONS_REQUIRED", "Mẫu phải có ít nhất một câu hỏi.");
        if (input.Count > 60) throw new BusinessRuleViolationException("QUESTIONS_TOO_MANY", "Mẫu tối đa 60 câu hỏi.");
        var metrics = await _context.ExitInterviewMetrics.AsNoTracking().ToDictionaryAsync(m => m.Code, ct);
        var catalogIds = input.Where(q => q.CatalogId.HasValue).Select(q => q.CatalogId!.Value).Distinct().ToList();
        var catalogs = await _context.MasterDataCatalogs.AsNoTracking().Where(c => catalogIds.Contains(c.Id) && c.IsActive).Select(c => c.Id).ToListAsync(ct);
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<ExitInterviewTemplateQuestionDto>();
        var n = 0;
        foreach (var q in input)
        {
            n++;
            var label = (q.Label ?? string.Empty).Trim();
            if (label.Length == 0) throw new BusinessRuleViolationException("QUESTION_LABEL_REQUIRED", $"Câu {n}: hãy nhập nội dung câu hỏi.");
            if (label.Length > 500) throw new BusinessRuleViolationException("QUESTION_LABEL_TOO_LONG", $"Câu {n}: tối đa 500 ký tự.");
            var control = (q.ControlType ?? "TEXT").Trim().ToUpperInvariant();
            if (!ControlTypes.Contains(control)) throw new BusinessRuleViolationException("QUESTION_TYPE_INVALID", $"Câu {n}: kiểu câu hỏi không hợp lệ.");
            if (ChoiceTypes.Contains(control) && (!q.CatalogId.HasValue || !catalogs.Contains(q.CatalogId.Value)))
                throw new BusinessRuleViolationException("QUESTION_CATALOG_REQUIRED", $"Câu {n}: hãy chọn danh mục lựa chọn đang dùng.");
            var code = string.IsNullOrWhiteSpace(q.FieldCode) ? null : q.FieldCode.Trim().ToLowerInvariant();
            if (code != null && (code.Length > 60 || code.Any(ch => !(char.IsAsciiLetterLower(ch) || char.IsAsciiDigit(ch) || ch == '_'))))
                throw new BusinessRuleViolationException("QUESTION_CODE_INVALID", $"Câu {n}: mã câu hỏi chỉ gồm chữ thường, số, dấu gạch dưới.");
            if (code == null)
            {
                var i = n;
                do code = $"q_{i++:00}"; while (used.Contains(code) || input.Any(x => string.Equals(x.FieldCode, code, StringComparison.OrdinalIgnoreCase)));
            }
            if (!used.Add(code)) throw new BusinessRuleViolationException("QUESTION_CODE_DUPLICATE", $"Câu {n}: mã câu hỏi {code} bị trùng.");

            string? metricCode = string.IsNullOrWhiteSpace(q.MetricCode) ? null : q.MetricCode.Trim().ToUpperInvariant();
            if (metricCode != null)
            {
                if (!metrics.TryGetValue(metricCode, out var metric) || !metric.IsActive)
                    throw new BusinessRuleViolationException("METRIC_NOT_FOUND", $"Câu {n}: chỉ tiêu {metricCode} không có hoặc đã ngừng dùng.");
                var ok = metric.ValueKind switch
                {
                    ExitInterviewMetricKinds.Scale5 => control is "RADIO" or "SELECT" or "NUMBER",
                    ExitInterviewMetricKinds.YesNo => control == "BOOLEAN",
                    ExitInterviewMetricKinds.Choice => control is "RADIO" or "SELECT",
                    _ => control is "TEXT" or "TEXTAREA",
                };
                if (!ok) throw new BusinessRuleViolationException("METRIC_TYPE_MISMATCH",
                    $"Câu {n}: chỉ tiêu \"{metric.Name}\" cần câu hỏi kiểu {KindHint(metric.ValueKind)}.");
            }
            result.Add(new ExitInterviewTemplateQuestionDto
            {
                FieldCode = code, Label = label, ControlType = control, Required = q.Required,
                CatalogId = ChoiceTypes.Contains(control) ? q.CatalogId : null, DisplayOrder = n * 10, MetricCode = metricCode,
            });
        }
        return result;
    }

    private static string KindHint(string kind) => kind switch
    {
        ExitInterviewMetricKinds.Scale5 => "chọn một (thang 1–5) hoặc số",
        ExitInterviewMetricKinds.YesNo => "Có / Không",
        ExitInterviewMetricKinds.Choice => "chọn một",
        _ => "văn bản",
    };

    /// <summary>Câu hỏi khác phiên bản đang xuất bản → xuất bản phiên bản mới (cùng giao dịch với mẫu).</summary>
    private async Task PublishIfChangedAsync(ExitInterviewTemplate template, string name, List<ExitInterviewTemplateQuestionDto> questions, CancellationToken ct)
    {
        var definition = await _context.FormDefinitions.FirstOrDefaultAsync(f => f.FormCode == template.FormCode, ct);
        if (definition == null)
        {
            var featureId = await _context.SystemFeatures.AsNoTracking().Where(f => f.Code == FeatureCode).Select(f => (Guid?)f.Id).FirstOrDefaultAsync(ct)
                            ?? throw new BusinessRuleViolationException("FEATURE_MISSING", "Chưa đăng ký tính năng hrm.exit-interview (chạy migration 20261127_0065).");
            definition = new FormDefinition(featureId, template.FormCode, $"Phỏng vấn nghỉ việc — {name}", template.FormCode);
            _context.FormDefinitions.Add(definition);
            _context.FormSections.Add(new FormSection(definition.Id, SectionKey, SectionKey, "Câu hỏi", 1));
        }
        else
        {
            definition.UpdateName($"Phỏng vấn nghỉ việc — {name}");
        }

        var versions = await _context.FormVersions.Where(v => v.FormDefinitionId == definition.Id).ToListAsync(ct);
        var published = versions.Where(v => v.State == "PUBLISHED").OrderByDescending(v => v.VersionNo).FirstOrDefault();
        if (published != null)
        {
            var current = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == published.Id).OrderBy(f => f.DisplayOrder).ToListAsync(ct);
            var same = current.Count == questions.Count && current.Zip(questions).All(p =>
                p.First.FieldCode == p.Second.FieldCode && p.First.Label == p.Second.Label && p.First.ControlType == p.Second.ControlType
                && p.First.Required == p.Second.Required && p.First.CatalogId == p.Second.CatalogId && p.First.Visible);
            if (same) return;
        }

        foreach (var v in versions.Where(v => v.State is "PUBLISHED" or "DRAFT")) v.Archive();
        var version = new FormVersion(definition.Id, (versions.Count == 0 ? 0 : versions.Max(v => v.VersionNo)) + 1, "DRAFT");
        version.Publish(_currentUser.Username ?? "HRM");
        _context.FormVersions.Add(version);
        foreach (var q in questions)
            _context.FormFields.Add(new FormField(version.Id, q.FieldCode, SectionKey, q.Label, q.ControlType, "DYNAMIC_VALUE", null, q.CatalogId,
                q.Required, false, true, q.DisplayOrder, "CONFIDENTIAL", null, null));
    }

    private async Task<bool> CanConfigAnyAsync(CancellationToken ct)
        => _currentUser.UserId.HasValue && await _permissions.HasAnyScopePermissionAsync(_currentUser.UserId.Value, ConfigPermission, ct);

    private async Task<bool> CanConfigGlobalAsync(CancellationToken ct)
        => _currentUser.UserId.HasValue && await _permissions.HasGlobalPermissionAsync(_currentUser.UserId.Value, ConfigPermission, ct);

    private async Task<bool> CanConfigAtAsync(Guid? legalEntityId, CancellationToken ct)
        => legalEntityId.HasValue
            ? _currentUser.UserId.HasValue && await _permissions.HasPermissionAsync(_currentUser.UserId.Value, ConfigPermission, legalEntityId, cancellationToken: ct)
            : await CanConfigGlobalAsync(ct);
}
