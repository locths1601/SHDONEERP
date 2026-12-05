using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quy trình <c>TA_TIMECARD_APPROVAL</c> (migration 0147) và thao tác "đưa đơn vị về chờ duyệt" dùng chung cho: dữ liệu bảng công
/// thay đổi (lưu dòng ngày công — <c>ShdOneErpDbContext.TaPeriods</c>), đơn vị nhận thêm nhân viên, HR gửi duyệt lại.
/// Instance quy trình của đối tượng duyệt được GIỮ NGUYÊN qua các lần về chờ duyệt: chuyển về trạng thái đầu với hành động
/// <see cref="ResetAction"/>, người được giao = người duyệt cấp 1 đã ghi lúc khởi tạo (payload), và một dòng lịch sử.
/// </summary>
public static class TaPeriodApprovalWorkflow
{
    public const string Code = "TA_TIMECARD_APPROVAL";
    public const string EntityType = "TaTimecardApproval";
    public const string ResetAction = "Reset";
    public const string ApprovePermission = "ta.timecard.approve";
    public const string DataChangedComment = "Dữ liệu bảng công của đơn vị thay đổi (tính lại / sửa tay / thêm nhân viên) — quay về chờ duyệt.";

    private const string PublishedStatus = "Published";

    private sealed record Payload(Guid OrgUnitId, Guid? FirstApproverUserId);

    /// <summary>Payload của instance: đơn vị và người duyệt cấp 1 (để về chờ duyệt không phải tính lại người duyệt).</summary>
    public static string PayloadJson(Guid orgUnitId, Guid? firstApproverUserId)
        => JsonSerializer.Serialize(new Payload(orgUnitId, firstApproverUserId));

    public static Guid? FirstApprover(string? payloadJson)
    {
        if (string.IsNullOrWhiteSpace(payloadJson)) return null;
        try
        {
            return JsonSerializer.Deserialize<Payload>(payloadJson)?.FirstApproverUserId;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Đưa đối tượng duyệt về chờ duyệt ở bước đầu và chuyển instance theo. Chỉ CHUẨN BỊ thay đổi (thêm dòng lịch sử vào
    /// <paramref name="context"/>); trả <c>false</c> khi đối tượng duyệt đang chờ ở bước đầu (không có gì để hủy).
    /// </summary>
    public static async Task<bool> ResetAsync(IShdOneErpDbContext context, TaTimecardApproval approval, Guid actorUserId, string comment, CancellationToken ct)
    {
        if (approval.Status == TaTimecardApprovalStatuses.Pending) return false;
        var instance = approval.WorkflowInstanceId.HasValue
            ? await context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == approval.WorkflowInstanceId.Value, ct)
            : null;
        var initialState = instance == null ? null : await InitialStateAsync(context, instance, ct);
        return Reset(context, approval, instance, initialState, actorUserId, comment);
    }

    /// <summary>Bản đồng bộ của <see cref="ResetAsync"/> — cho đường lưu của DbContext (sự kiện <c>SavingChanges</c> không async).</summary>
    public static bool ResetDuringSave(IShdOneErpDbContext context, TaTimecardApproval approval, Guid actorUserId, string comment)
    {
        if (approval.Status == TaTimecardApprovalStatuses.Pending) return false;
        var instance = approval.WorkflowInstanceId.HasValue
            ? context.WorkflowInstances.Include(i => i.Definition).FirstOrDefault(i => i.Id == approval.WorkflowInstanceId.Value)
            : null;
        var initialState = instance == null
            ? null
            : context.WorkflowDefinitionVersions.AsNoTracking()
                  .Where(v => v.DefinitionId == instance.DefinitionId && v.Version == instance.DefinitionVersion && v.Status == PublishedStatus)
                  .Select(v => v.InitialState).FirstOrDefault()
              ?? instance.Definition?.InitialState;
        return Reset(context, approval, instance, initialState, actorUserId, comment);
    }

    public static async Task<string?> InitialStateAsync(IShdOneErpDbContext context, WorkflowInstance instance, CancellationToken ct)
        => await context.WorkflowDefinitionVersions.AsNoTracking()
               .Where(v => v.DefinitionId == instance.DefinitionId && v.Version == instance.DefinitionVersion && v.Status == PublishedStatus)
               .Select(v => v.InitialState).FirstOrDefaultAsync(ct)
           ?? instance.Definition?.InitialState;

    private static bool Reset(IShdOneErpDbContext context, TaTimecardApproval approval, WorkflowInstance? instance, string? initialState,
        Guid actorUserId, string comment)
    {
        var firstStep = initialState ?? approval.CurrentStep ?? string.Empty;
        if (!approval.ResetToPending(firstStep)) return false;
        if (instance == null) return true;

        var fromState = instance.CurrentState;
        instance.TransitionTo(firstStep, WorkflowStatus.Pending, actorUserId, ResetAction,
            nextAssignedUserId: FirstApprover(instance.PayloadJson), comments: comment, workflowCode: instance.Definition?.Code ?? Code);
        context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, ResetAction, fromState, firstStep, actorUserId, comment));
        return true;
    }
}
