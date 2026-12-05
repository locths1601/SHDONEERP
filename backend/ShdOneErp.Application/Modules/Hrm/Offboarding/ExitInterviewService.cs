using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// Phát / hủy phiếu phỏng vấn nghỉ việc cho một hồ sơ nghỉ việc — chạy trong giao dịch của nghiệp vụ gọi (không tự lưu).
/// Chọn mẫu theo điều kiện (pháp nhân, nhóm lý do; mẫu cụ thể hơn và ưu tiên nhỏ hơn được chọn trước), chụp lại câu hỏi
/// của phiên bản biểu mẫu đang xuất bản (kèm lựa chọn và chỉ tiêu) vào phiếu.
/// </summary>
public class ExitInterviewIssuer
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly IShdOneErpDbContext _context;
    private readonly IEmailQueue _email;

    public ExitInterviewIssuer(IShdOneErpDbContext context, IEmailQueue email)
    {
        _context = context;
        _email = email;
    }

    public async Task<ExitInterview?> IssueAsync(OffboardingCase c, CancellationToken ct)
    {
        var existing = await _context.ExitInterviews.FirstOrDefaultAsync(x => x.OffboardingCaseId == c.Id, ct);
        if (existing != null) return existing;

        var groupId = await _context.TerminationReasons.AsNoTracking().Where(r => r.Id == c.TerminationReasonId).Select(r => (Guid?)r.GroupId).FirstOrDefaultAsync(ct);
        var candidates = await _context.ExitInterviewTemplates.AsNoTracking().Include(t => t.Fields)
            .Where(t => t.IsActive && (t.LegalEntityId == null || t.LegalEntityId == c.LegalEntityId) && (t.ReasonGroupId == null || t.ReasonGroupId == groupId))
            .ToListAsync(ct);
        ExitInterview? interview = null;
        foreach (var t in candidates.OrderByDescending(t => t.LegalEntityId.HasValue).ThenByDescending(t => t.ReasonGroupId.HasValue).ThenBy(t => t.Priority).ThenBy(t => t.Code))
        {
            var snap = await SnapshotAsync(t, ct);
            if (snap == null) continue;
            interview = new ExitInterview(c.Id, c.EmployeeId, c.LegalEntityId, c.LastDay, t.Id, t.Name, t.FormCode, snap.Value.VersionNo,
                JsonSerializer.Serialize(snap.Value.Questions, Json));
            break;
        }
        if (interview == null)
        {
            // Không có mẫu nào dùng được → vẫn ghi phiếu để HR thấy và miễn / thiết lập mẫu
            interview = new ExitInterview(c.Id, c.EmployeeId, c.LegalEntityId, c.LastDay, null, null, null, null, "[]");
            _context.ExitInterviews.Add(interview);
            return interview;
        }
        _context.ExitInterviews.Add(interview);
        await _email.EnqueueToEmployeeAsync(c.EmployeeId, new EmailContent("Mời bạn điền phiếu phỏng vấn nghỉ việc",
            "<p>Công ty mong nhận được chia sẻ của bạn trước khi nghỉ việc. Phiếu chỉ Phòng Nhân sự được xem; quản lý trực tiếp không xem được câu trả lời.</p>" +
            EmailLayout.Facts(("Số hồ sơ", c.CaseNumber), ("Hạn điền", interview.DueDate.ToString("dd/MM/yyyy"))) +
            "<p>Vào SHD OneERP → <b>Của tôi → Phiếu phỏng vấn nghỉ việc</b> để điền.</p>",
            "EXIT_INTERVIEW_INVITE", ExitInterviewService.EntityType, interview.Id), ct);
        return interview;
    }

    public async Task CancelAsync(Guid caseId, string reason, CancellationToken ct)
    {
        var interview = await _context.ExitInterviews.FirstOrDefaultAsync(x => x.OffboardingCaseId == caseId, ct);
        interview?.Cancel(reason);
    }

    /// <summary>Câu hỏi của phiên bản biểu mẫu đang xuất bản (null = biểu mẫu chưa xuất bản / không có câu hỏi).</summary>
    public async Task<(int VersionNo, List<ExitInterviewQuestionDto> Questions)?> SnapshotAsync(ExitInterviewTemplate template, CancellationToken ct)
    {
        var version = await (from d in _context.FormDefinitions.AsNoTracking()
                             join v in _context.FormVersions.AsNoTracking() on d.Id equals v.FormDefinitionId
                             where d.FormCode == template.FormCode && v.State == "PUBLISHED"
                             orderby v.VersionNo descending
                             select new { v.Id, v.VersionNo }).FirstOrDefaultAsync(ct);
        if (version == null) return null;
        var fields = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == version.Id && f.Visible)
            .OrderBy(f => f.DisplayOrder).ThenBy(f => f.FieldCode).ToListAsync(ct);
        if (fields.Count == 0) return null;
        var catalogIds = fields.Where(f => f.CatalogId.HasValue).Select(f => f.CatalogId!.Value).Distinct().ToList();
        var items = await _context.MasterDataItems.AsNoTracking().Where(i => catalogIds.Contains(i.CatalogId) && i.IsActive)
            .OrderBy(i => i.DisplayOrder).ThenBy(i => i.Name).ToListAsync(ct);
        var map = template.Fields.ToDictionary(f => f.FieldCode, f => f.MetricCode, StringComparer.OrdinalIgnoreCase);
        var metricCodes = map.Values.Distinct().ToList();
        var kinds = await _context.ExitInterviewMetrics.AsNoTracking().Where(m => metricCodes.Contains(m.Code)).ToDictionaryAsync(m => m.Code, m => m.ValueKind, ct);
        var questions = fields.Select(f =>
        {
            var metric = map.GetValueOrDefault(f.FieldCode);
            return new ExitInterviewQuestionDto
            {
                FieldCode = f.FieldCode, Label = f.Label, ControlType = f.ControlType, Required = f.Required, DisplayOrder = f.DisplayOrder,
                MetricCode = metric, MetricKind = metric != null ? kinds.GetValueOrDefault(metric) : null,
                Options = f.CatalogId.HasValue
                    ? items.Where(i => i.CatalogId == f.CatalogId).Select(i => new ExitInterviewOptionDto { Code = i.Code, Label = i.Name, Value = i.Value }).ToList()
                    : new List<ExitInterviewOptionDto>(),
            };
        }).ToList();
        return (version.VersionNo, questions);
    }
}

public interface IExitInterviewService
{
    // Nhân viên
    Task<Result<List<MyExitInterviewDto>>> GetMineAsync(CancellationToken ct = default);
    Task<Result<MyExitInterviewDto>> GetMyAsync(Guid id, CancellationToken ct = default);
    Task<Result<MyExitInterviewDto>> SubmitAsync(Guid id, SubmitExitInterviewRequest request, CancellationToken ct = default);
    Task<Result<MyExitInterviewDto>> DeclineAsync(Guid id, ExitInterviewReasonRequest request, CancellationToken ct = default);
    // HR
    Task<Result<PagedResult<ExitInterviewListItemDto>>> ListAsync(ExitInterviewListQuery query, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> GetAsync(Guid id, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> RemindAsync(Guid id, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> ExtendAsync(Guid id, ExtendExitInterviewRequest request, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> WaiveAsync(Guid id, ExitInterviewReasonRequest request, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> CompleteAsync(Guid id, ExitInterviewNoteRequest request, CancellationToken ct = default);
    Task<Result<ExitInterviewDto>> SaveNoteAsync(Guid id, ExitInterviewNoteRequest request, CancellationToken ct = default);
    Task<Result<ExitInterviewReportDto>> ReportAsync(ExitInterviewReportQuery query, CancellationToken ct = default);
    /// <summary>Job nền: nhắc một lần khi còn ≤ 2 ngày tới hạn điền.</summary>
    Task<int> SendDueRemindersAsync(DateTime today, CancellationToken ct = default);
}

public class ExitInterviewService : IExitInterviewService
{
    public const string ViewPermission = "hrm.exit_interview.view";
    public const string ConductPermission = "hrm.exit_interview.conduct";
    public const string EntityType = "HrmExitInterview";
    private const int MaxTextLength = 4000;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IExitInterviewReadService _read;
    private readonly IEmailQueue _email;

    public ExitInterviewService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IExitInterviewReadService read, IEmailQueue email)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _email = email;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    // =====================================================================================
    // Nhân viên tự điền (PO: chỉ nhân viên tự điền trên web)
    // =====================================================================================

    public async Task<Result<List<MyExitInterviewDto>>> GetMineAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<List<MyExitInterviewDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var rows = await _read.GetByEmployeeUserAsync(UserId.Value, ct);
        return Result<List<MyExitInterviewDto>>.Ok(rows.Where(r => r.Status != ExitInterviewStatuses.Cancelled).Select(ToMine).ToList());
    }

    public async Task<Result<MyExitInterviewDto>> GetMyAsync(Guid id, CancellationToken ct = default)
    {
        var row = await _read.GetByIdAsync(id, ct);
        if (row == null || !UserId.HasValue || row.EmployeeUserId != UserId || row.Status == ExitInterviewStatuses.Cancelled)
            return Result<MyExitInterviewDto>.Fail("NOT_FOUND", "Không tìm thấy phiếu phỏng vấn nghỉ việc.");
        return Result<MyExitInterviewDto>.Ok(ToMine(row));
    }

    public async Task<Result<MyExitInterviewDto>> SubmitAsync(Guid id, SubmitExitInterviewRequest request, CancellationToken ct = default)
    {
        var (entity, error) = await LoadMineAsync(id, request.RowVersionBase64, ct);
        if (error != null) return Result<MyExitInterviewDto>.Fail(error.Value.Code, error.Value.Message);
        var questions = ReadQuestions(entity!.QuestionsJson);
        if (questions.Count == 0) return Result<MyExitInterviewDto>.Fail("NO_QUESTIONS", "Phiếu chưa có câu hỏi — hãy liên hệ Phòng Nhân sự.");

        var (answers, errors) = Normalize(questions, request.Answers ?? new());
        if (errors.Count > 0)
            return Result<MyExitInterviewDto>.Fail("ANSWERS_INVALID", string.Join(" ", errors.Select(e => e.Message)));

        try
        {
            entity.Submit(JsonSerializer.Serialize(answers, Json), Today);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<MyExitInterviewDto>.Fail(ex.Code ?? "EXIT_INTERVIEW_LOCKED", ex.Message);
        }

        var old = await _context.ExitInterviewMetricValues.Where(v => v.ExitInterviewId == entity.Id).ToListAsync(ct);
        _context.ExitInterviewMetricValues.RemoveRange(old);
        foreach (var value in ToMetricValues(entity.Id, questions, answers)) _context.ExitInterviewMetricValues.Add(value);

        var caseNumber = await _context.OffboardingCases.AsNoTracking().Where(c => c.Id == entity.OffboardingCaseId).Select(c => c.CaseNumber).FirstAsync(ct);
        var name = await EmployeeNameAsync(entity.EmployeeId, ct);
        await NotifyByPermissionAsync(ViewPermission, entity.LegalEntityId, entity.EmployeeId, new EmailContent($"Phiếu phỏng vấn nghỉ việc đã gửi: {name}",
            $"<p><b>{EmailLayout.Encode(name)}</b> đã gửi phiếu phỏng vấn nghỉ việc.</p>" + EmailLayout.Facts(("Số hồ sơ", caseNumber)) +
            "<p>Vào SHD OneERP → <b>Nhân sự → Phỏng vấn nghỉ việc</b> để xem và hoàn tất.</p>",
            "EXIT_INTERVIEW_SUBMITTED", EntityType, entity.Id), ct);
        await _context.SaveChangesAsync(ct);
        return await GetMyAsync(id, ct);
    }

    public async Task<Result<MyExitInterviewDto>> DeclineAsync(Guid id, ExitInterviewReasonRequest request, CancellationToken ct = default)
    {
        var (entity, error) = await LoadMineAsync(id, request.RowVersionBase64, ct);
        if (error != null) return Result<MyExitInterviewDto>.Fail(error.Value.Code, error.Value.Message);
        try
        {
            entity!.Decline(request.Reason, Today);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<MyExitInterviewDto>.Fail(ex.Code ?? "EXIT_INTERVIEW_LOCKED", ex.Message);
        }
        var old = await _context.ExitInterviewMetricValues.Where(v => v.ExitInterviewId == entity.Id).ToListAsync(ct);
        _context.ExitInterviewMetricValues.RemoveRange(old);
        await CloseCaseIfDoneAsync(entity, ct);
        await _context.SaveChangesAsync(ct);
        return await GetMyAsync(id, ct);
    }

    private async Task<(ExitInterview? Entity, (string Code, string Message)? Error)> LoadMineAsync(Guid id, string? rowVersion, CancellationToken ct)
    {
        if (!UserId.HasValue) return (null, ("UNAUTHORIZED", "Không xác định được người dùng."));
        var entity = await _context.ExitInterviews.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null || entity.Status == ExitInterviewStatuses.Cancelled
            || !await _context.Employees.AsNoTracking().AnyAsync(e => e.Id == entity.EmployeeId && e.UserId == UserId, ct))
            return (null, ("NOT_FOUND", "Không tìm thấy phiếu phỏng vấn nghỉ việc."));
        if (!RowVersionMatches(entity.RowVersion, rowVersion))
            return (null, ("CONCURRENCY_CONFLICT", "Phiếu vừa được cập nhật (Phòng Nhân sự gia hạn / khóa). Vui lòng tải lại."));
        return (entity, null);
    }

    // =====================================================================================
    // HR
    // =====================================================================================

    public async Task<Result<PagedResult<ExitInterviewListItemDto>>> ListAsync(ExitInterviewListQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<ExitInterviewListItemDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, ViewPermission, ct);
        if (scope.IsEmpty) return Result<PagedResult<ExitInterviewListItemDto>>.Fail("FORBIDDEN", $"Cần quyền {ViewPermission}.");
        return Result<PagedResult<ExitInterviewListItemDto>>.Ok(await _read.GetPagedAsync(query, UserId.Value, scope, ct));
    }

    public async Task<Result<ExitInterviewDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        var row = await _read.GetByIdAsync(id, ct);
        if (row == null) return Fail("NOT_FOUND", "Không tìm thấy phiếu phỏng vấn nghỉ việc.");
        if (!await CanAtAsync(ViewPermission, row.LegalEntityId, ct)) return Fail("FORBIDDEN", "Bạn không được xem kết quả phỏng vấn nghỉ việc tại pháp nhân này.");
        var conduct = await CanAtAsync(ConductPermission, row.LegalEntityId, ct);
        var open = row.Status is ExitInterviewStatuses.Pending or ExitInterviewStatuses.Submitted;
        var dto = new ExitInterviewDto
        {
            Questions = ReadQuestions(row.QuestionsJson),
            Answers = ReadAnswers(row.AnswersJson),
            FormCode = row.FormCode, DeclineReason = row.DeclineReason, HrNote = row.HrNote, WaiveReason = row.WaiveReason, ClosedByName = row.ClosedByName,
            CanRemind = conduct && row.Status == ExitInterviewStatuses.Pending,
            CanExtend = conduct && open,
            CanWaive = conduct && open,
            CanComplete = conduct && row.Status == ExitInterviewStatuses.Submitted,
            CanEditNote = conduct && row.Status != ExitInterviewStatuses.Cancelled,
            RowVersionBase64 = row.RowVersion is { Length: > 0 } rv ? Convert.ToBase64String(rv) : null,
        };
        CopyListFields(row, dto);
        return Result<ExitInterviewDto>.Ok(dto);
    }

    public async Task<Result<ExitInterviewDto>> RemindAsync(Guid id, CancellationToken ct = default)
        => await ConductAsync(id, null, async entity =>
        {
            entity.MarkReminded();
            await SendReminderAsync(entity, ct);
            return "Đã gửi email nhắc nhân viên điền phiếu.";
        }, ct);

    public async Task<Result<ExitInterviewDto>> ExtendAsync(Guid id, ExtendExitInterviewRequest request, CancellationToken ct = default)
        => await ConductAsync(id, request.RowVersionBase64, async entity =>
        {
            entity.Extend(request.DueDate, Today);
            await _email.EnqueueToEmployeeAsync(entity.EmployeeId, new EmailContent("Gia hạn điền phiếu phỏng vấn nghỉ việc",
                "<p>Phòng Nhân sự đã gia hạn thời gian điền phiếu phỏng vấn nghỉ việc của bạn.</p>" +
                EmailLayout.Facts(("Hạn điền mới", entity.DueDate.ToString("dd/MM/yyyy"))) +
                "<p>Vào SHD OneERP → <b>Của tôi → Phiếu phỏng vấn nghỉ việc</b> để điền.</p>",
                "EXIT_INTERVIEW_EXTENDED", EntityType, entity.Id), ct);
            return $"Đã gia hạn tới {entity.DueDate:dd/MM/yyyy}.";
        }, ct);

    public async Task<Result<ExitInterviewDto>> WaiveAsync(Guid id, ExitInterviewReasonRequest request, CancellationToken ct = default)
        => await ConductAsync(id, request.RowVersionBase64, async entity =>
        {
            entity.Waive(UserId!.Value, request.Reason ?? string.Empty);
            await CloseCaseIfDoneAsync(entity, ct);
            return "Đã miễn phỏng vấn nghỉ việc.";
        }, ct);

    public async Task<Result<ExitInterviewDto>> CompleteAsync(Guid id, ExitInterviewNoteRequest request, CancellationToken ct = default)
        => await ConductAsync(id, request.RowVersionBase64, async entity =>
        {
            entity.Complete(UserId!.Value, request.Note);
            await CloseCaseIfDoneAsync(entity, ct);
            return "Đã hoàn tất — câu trả lời được khóa.";
        }, ct);

    public async Task<Result<ExitInterviewDto>> SaveNoteAsync(Guid id, ExitInterviewNoteRequest request, CancellationToken ct = default)
        => await ConductAsync(id, request.RowVersionBase64, entity =>
        {
            if (entity.Status == ExitInterviewStatuses.Cancelled)
                throw new BusinessRuleViolationException("EXIT_INTERVIEW_CANCELLED", "Phiếu đã hủy cùng hồ sơ nghỉ việc.");
            if (request.Note is { Length: > 2000 }) throw new BusinessRuleViolationException("NOTE_TOO_LONG", "Nhận xét tối đa 2000 ký tự.");
            entity.SetHrNote(request.Note);
            return Task.FromResult("Đã lưu nhận xét nội bộ.");
        }, ct, allowFinal: true);

    private async Task<Result<ExitInterviewDto>> ConductAsync(Guid id, string? rowVersion, Func<ExitInterview, Task<string>> action, CancellationToken ct,
        bool allowFinal = false)
    {
        if (!UserId.HasValue) return Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var entity = await _context.ExitInterviews.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null) return Fail("NOT_FOUND", "Không tìm thấy phiếu phỏng vấn nghỉ việc.");
        if (!await CanAtAsync(ConductPermission, entity.LegalEntityId, ct)) return Fail("FORBIDDEN", $"Cần quyền {ConductPermission}.");
        if (!RowVersionMatches(entity.RowVersion, rowVersion))
            return Fail("CONCURRENCY_CONFLICT", "Phiếu vừa được cập nhật (nhân viên gửi / người khác xử lý). Vui lòng tải lại.");
        if (!allowFinal && entity.IsFinal) return Fail("EXIT_INTERVIEW_FINAL", "Phiếu đã kết thúc.");
        string message;
        try
        {
            message = await action(entity);
        }
        catch (BusinessRuleViolationException ex)
        {
            _context.ChangeTracker.Clear();
            return Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        var result = await GetAsync(id, ct);
        return result.Success ? Result<ExitInterviewDto>.Ok(result.Data!, message) : result;
    }

    public async Task<Result<ExitInterviewReportDto>> ReportAsync(ExitInterviewReportQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<ExitInterviewReportDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, ViewPermission, ct);
        if (scope.IsEmpty) return Result<ExitInterviewReportDto>.Fail("FORBIDDEN", $"Cần quyền {ViewPermission}.");
        if (query.LegalEntityId.HasValue && !scope.Allows(query.LegalEntityId.Value))
            return Result<ExitInterviewReportDto>.Fail("FORBIDDEN", "Bạn không được xem báo cáo của pháp nhân này.");
        var to = (query.To ?? Today).Date;
        var from = (query.From ?? new DateTime(to.Year, 1, 1)).Date;
        if (from > to) return Result<ExitInterviewReportDto>.Fail("PERIOD_INVALID", "Từ ngày phải trước đến ngày.");
        if ((to - from).TotalDays > 3 * 366) return Result<ExitInterviewReportDto>.Fail("PERIOD_TOO_LONG", "Kỳ báo cáo tối đa 3 năm.");
        var report = await _read.GetReportAsync(from, to, query.LegalEntityId, query.ReasonGroupId, UserId.Value, scope, ct);
        report.From = from;
        report.To = to;
        var s = report.Summary;
        report.RegrettableRate = s.LeftCount > 0 ? Math.Round(100m * s.RegrettableCount / s.LeftCount, 1) : null;
        var asked = s.InterviewRequired - s.InterviewWaived;
        report.ResponseRate = asked > 0 ? Math.Round(100m * s.InterviewAnswered / asked, 1) : null;
        return Result<ExitInterviewReportDto>.Ok(report);
    }

    public async Task<int> SendDueRemindersAsync(DateTime today, CancellationToken ct = default)
    {
        var day = today.Date;
        var limit = day.AddDays(2);
        var due = await _context.ExitInterviews
            .Where(x => x.Status == ExitInterviewStatuses.Pending && x.ReminderCount == 0 && x.DueDate >= day && x.DueDate <= limit && x.QuestionsJson != "[]")
            .ToListAsync(ct);
        foreach (var entity in due)
        {
            entity.MarkReminded();
            await SendReminderAsync(entity, ct);
        }
        if (due.Count > 0) await _context.SaveChangesAsync(ct);
        return due.Count;
    }

    // =====================================================================================
    // Câu trả lời
    // =====================================================================================

    internal static (Dictionary<string, object?> Answers, List<(string FieldCode, string Message)> Errors) Normalize(
        IReadOnlyList<ExitInterviewQuestionDto> questions, Dictionary<string, JsonElement> raw)
    {
        var input = new Dictionary<string, JsonElement>(raw, StringComparer.OrdinalIgnoreCase);
        var answers = new Dictionary<string, object?>();
        var errors = new List<(string, string)>();
        foreach (var q in questions)
        {
            input.TryGetValue(q.FieldCode, out var v);
            var empty = v.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null
                        || (v.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(v.GetString()))
                        || (v.ValueKind == JsonValueKind.Array && v.GetArrayLength() == 0);
            if (empty)
            {
                if (q.Required) errors.Add((q.FieldCode, $"Câu \"{q.Label}\" là bắt buộc."));
                continue;
            }
            var codes = q.Options.Select(o => o.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
            switch (q.ControlType.ToUpperInvariant())
            {
                case "SELECT":
                case "RADIO":
                {
                    var code = v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : v.ToString();
                    var match = q.Options.FirstOrDefault(o => string.Equals(o.Code, code, StringComparison.OrdinalIgnoreCase));
                    if (match == null) errors.Add((q.FieldCode, $"Câu \"{q.Label}\": lựa chọn không hợp lệ."));
                    else answers[q.FieldCode] = match.Code;
                    break;
                }
                case "MULTISELECT":
                {
                    if (v.ValueKind != JsonValueKind.Array) { errors.Add((q.FieldCode, $"Câu \"{q.Label}\": cần chọn từ danh sách.")); break; }
                    var picked = v.EnumerateArray().Select(e => e.ValueKind == JsonValueKind.String ? e.GetString()! : e.ToString()).ToList();
                    if (picked.Any(p => !codes.Contains(p))) { errors.Add((q.FieldCode, $"Câu \"{q.Label}\": lựa chọn không hợp lệ.")); break; }
                    answers[q.FieldCode] = q.Options.Where(o => picked.Contains(o.Code, StringComparer.OrdinalIgnoreCase)).Select(o => o.Code).ToList();
                    break;
                }
                case "BOOLEAN":
                    if (v.ValueKind is JsonValueKind.True or JsonValueKind.False) answers[q.FieldCode] = v.GetBoolean();
                    else errors.Add((q.FieldCode, $"Câu \"{q.Label}\": hãy chọn Có hoặc Không."));
                    break;
                case "NUMBER":
                    if (v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var n)) answers[q.FieldCode] = n;
                    else if (v.ValueKind == JsonValueKind.String && decimal.TryParse(v.GetString(), NumberStyles.Number, CultureInfo.InvariantCulture, out var ns))
                        answers[q.FieldCode] = ns;
                    else errors.Add((q.FieldCode, $"Câu \"{q.Label}\": cần nhập số."));
                    break;
                case "DATE":
                    if (v.ValueKind == JsonValueKind.String && DateTime.TryParseExact(v.GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
                        answers[q.FieldCode] = d.ToString("yyyy-MM-dd");
                    else errors.Add((q.FieldCode, $"Câu \"{q.Label}\": ngày không hợp lệ."));
                    break;
                default:
                {
                    var text = v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : v.ToString();
                    if (text.Length > MaxTextLength) errors.Add((q.FieldCode, $"Câu \"{q.Label}\": tối đa {MaxTextLength} ký tự."));
                    else answers[q.FieldCode] = text;
                    break;
                }
            }
        }
        return (answers, errors);
    }

    internal static IEnumerable<ExitInterviewMetricValue> ToMetricValues(Guid interviewId, IReadOnlyList<ExitInterviewQuestionDto> questions,
        IReadOnlyDictionary<string, object?> answers)
    {
        foreach (var q in questions.Where(q => !string.IsNullOrEmpty(q.MetricCode)))
        {
            if (!answers.TryGetValue(q.FieldCode, out var value) || value == null) continue;
            switch (q.MetricKind)
            {
                case ExitInterviewMetricKinds.Scale5:
                {
                    var option = q.Options.FirstOrDefault(o => string.Equals(o.Code, value as string, StringComparison.OrdinalIgnoreCase));
                    decimal? number = value switch
                    {
                        decimal dec => dec,
                        _ => decimal.TryParse(option?.Value ?? option?.Code, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed) ? parsed : null,
                    };
                    if (number.HasValue) yield return new ExitInterviewMetricValue(interviewId, q.MetricCode!, q.FieldCode, number, option?.Code, option?.Label, null);
                    break;
                }
                case ExitInterviewMetricKinds.YesNo:
                    if (value is bool b) yield return new ExitInterviewMetricValue(interviewId, q.MetricCode!, q.FieldCode, b ? 1 : 0, b ? "YES" : "NO", b ? "Có" : "Không", null);
                    break;
                case ExitInterviewMetricKinds.Choice:
                {
                    var code = value is List<string> list ? list.FirstOrDefault() : value as string;
                    var option = q.Options.FirstOrDefault(o => string.Equals(o.Code, code, StringComparison.OrdinalIgnoreCase));
                    if (option != null) yield return new ExitInterviewMetricValue(interviewId, q.MetricCode!, q.FieldCode, null, option.Code, option.Label, null);
                    break;
                }
                default:
                    yield return new ExitInterviewMetricValue(interviewId, q.MetricCode!, q.FieldCode, null, null, null, Convert.ToString(value, CultureInfo.InvariantCulture));
                    break;
            }
        }
    }

    // =====================================================================================
    // Tiện ích
    // =====================================================================================

    /// <summary>Phiếu đã xong + hồ sơ đã qua ngày làm việc cuối → đóng hồ sơ nghỉ việc.</summary>
    private async Task CloseCaseIfDoneAsync(ExitInterview entity, CancellationToken ct)
    {
        if (!entity.IsFinal) return;
        var c = await _context.OffboardingCases.FirstOrDefaultAsync(x => x.Id == entity.OffboardingCaseId, ct);
        c?.Close();
    }

    private async Task SendReminderAsync(ExitInterview entity, CancellationToken ct)
        => await _email.EnqueueToEmployeeAsync(entity.EmployeeId, new EmailContent("Nhắc điền phiếu phỏng vấn nghỉ việc",
            "<p>Bạn chưa gửi phiếu phỏng vấn nghỉ việc. Câu trả lời chỉ Phòng Nhân sự được xem.</p>" +
            EmailLayout.Facts(("Hạn điền", entity.DueDate.ToString("dd/MM/yyyy"))) +
            "<p>Vào SHD OneERP → <b>Của tôi → Phiếu phỏng vấn nghỉ việc</b> để điền.</p>",
            "EXIT_INTERVIEW_REMINDER", EntityType, entity.Id), ct);

    private async Task NotifyByPermissionAsync(string permission, Guid legalEntityId, Guid employeeId, EmailContent content, CancellationToken ct)
    {
        var employeeUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
        var userIds = await (from m in _context.UserGroupMembers.AsNoTracking()
                             join gp in _context.UserGroupPermissions.AsNoTracking() on m.UserGroupId equals gp.UserGroupId
                             join p in _context.Permissions.AsNoTracking() on gp.PermissionId equals p.Id
                             join u in _context.Users.AsNoTracking() on m.UserId equals u.Id
                             where p.Code == permission && u.IsActive && (m.ScopeLegalEntityId == null || m.ScopeLegalEntityId == legalEntityId)
                             select m.UserId).Distinct().ToListAsync(ct);
        foreach (var id in userIds.Where(id => id != employeeUserId).Take(20))
            await _email.EnqueueToUserAsync(id, content, ct);
    }

    private async Task<string> EmployeeNameAsync(Guid employeeId, CancellationToken ct)
    {
        var e = await _context.Employees.AsNoTracking().Where(x => x.Id == employeeId).Select(x => new { x.PartyId, x.EmployeeCode }).FirstAsync(ct);
        var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == e.PartyId).Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
        return p == null ? e.EmployeeCode : $"{p.LastName} {p.FirstName}".Trim();
    }

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasPermissionAsync(UserId.Value, permission, legalEntityId, cancellationToken: ct);

    private static MyExitInterviewDto ToMine(ExitInterviewRow r)
    {
        var canRespond = r.Status is ExitInterviewStatuses.Pending or ExitInterviewStatuses.Submitted && Today <= r.DueDate;
        return new MyExitInterviewDto
        {
            Id = r.Id, CaseNumber = r.CaseNumber, TemplateName = r.TemplateName, Status = r.Status, DueDate = r.DueDate, LastDay = r.LastDay,
            SubmittedAtUtc = r.SubmittedAtUtc, CanRespond = canRespond, IsOverdue = r.IsOverdue,
            Questions = ReadQuestions(r.QuestionsJson),
            // Sau khi HR hoàn tất, nhân viên không xem lại câu trả lời (mục 3.1)
            Answers = r.Status == ExitInterviewStatuses.Completed ? new() : ReadAnswers(r.AnswersJson),
            DeclineReason = r.DeclineReason,
            RowVersionBase64 = r.RowVersion is { Length: > 0 } rv ? Convert.ToBase64String(rv) : null,
        };
    }

    private static void CopyListFields(ExitInterviewListItemDto from, ExitInterviewListItemDto to)
    {
        to.Id = from.Id; to.OffboardingCaseId = from.OffboardingCaseId; to.CaseNumber = from.CaseNumber; to.CaseStatus = from.CaseStatus;
        to.EmployeeId = from.EmployeeId; to.EmployeeCode = from.EmployeeCode; to.EmployeeName = from.EmployeeName; to.Department = from.Department;
        to.JobTitle = from.JobTitle; to.LegalEntityId = from.LegalEntityId; to.LegalEntityName = from.LegalEntityName; to.TemplateName = from.TemplateName;
        to.FormVersionNo = from.FormVersionNo; to.Status = from.Status; to.DueDate = from.DueDate; to.LastDay = from.LastDay; to.ReasonName = from.ReasonName;
        to.ReasonGroupName = from.ReasonGroupName; to.ReminderCount = from.ReminderCount; to.LastRemindedAtUtc = from.LastRemindedAtUtc;
        to.InvitedAtUtc = from.InvitedAtUtc; to.SubmittedAtUtc = from.SubmittedAtUtc; to.ClosedAtUtc = from.ClosedAtUtc; to.IsOverdue = from.IsOverdue;
        to.HasUserAccount = from.HasUserAccount; to.AccountLocked = from.AccountLocked;
    }

    internal static List<ExitInterviewQuestionDto> ReadQuestions(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<List<ExitInterviewQuestionDto>>(json, Json) ?? new(); }
        catch (JsonException) { return new(); }
    }

    private static Dictionary<string, JsonElement> ReadAnswers(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json, Json) ?? new(); }
        catch (JsonException) { return new(); }
    }

    private static bool RowVersionMatches(byte[] current, string? base64)
    {
        if (string.IsNullOrWhiteSpace(base64) || current.Length == 0) return true;
        try { return current.SequenceEqual(Convert.FromBase64String(base64)); }
        catch (FormatException) { return false; }
    }

    private static Result<ExitInterviewDto> Fail(string code, string message) => Result<ExitInterviewDto>.Fail(code, message);
}
