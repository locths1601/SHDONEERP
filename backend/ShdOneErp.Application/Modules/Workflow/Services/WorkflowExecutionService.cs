using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Exceptions;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Workflow.Services;

public class WorkflowExecutionService : IWorkflowExecutionService
{
    private const string PublishedStatus = "Published";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IReadOnlyList<IWorkflowInstanceOwner> _owners;

    public WorkflowExecutionService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IEnumerable<IWorkflowInstanceOwner>? owners = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _owners = owners?.ToList() ?? new List<IWorkflowInstanceOwner>();
    }

    /// <summary>
    /// Quy trình có module chủ (<see cref="IWorkflowInstanceOwner"/>) không đi qua các cửa tự lưu của engine chung:
    /// trả lỗi <c>WORKFLOW_OWNED_BY_MODULE</c>; NULL khi quy trình không có chủ.
    /// </summary>
    private Result? RefuseIfOwned(string? workflowCode, string? entityType)
    {
        var owner = _owners.FirstOrDefault(o => o.Owns(workflowCode, entityType));
        return owner == null
            ? null
            : Result.Fail("WORKFLOW_OWNED_BY_MODULE", $"Quy trình này chỉ được xử lý tại {owner.OwnerName}, không qua chức năng quy trình chung.");
    }

    private async Task<Result?> RefuseIfOwnedAsync(Guid instanceId, CancellationToken cancellationToken)
    {
        if (_owners.Count == 0) return null;
        var instance = await _context.WorkflowInstances.AsNoTracking()
            .Where(i => i.Id == instanceId)
            .Select(i => new { i.EntityType, Code = i.Definition != null ? i.Definition.Code : null })
            .FirstOrDefaultAsync(cancellationToken);
        return instance == null ? null : RefuseIfOwned(instance.Code, instance.EntityType);
    }

    public async Task<Result<Guid>> StartAsync(StartWorkflowRequest request, CancellationToken cancellationToken = default)
    {
        if (RefuseIfOwned(request.WorkflowCode, request.EntityType) is { } owned)
            return Result<Guid>.Fail(owned.ErrorCode!, owned.Message!);

        var prepared = await PrepareStartAsync(request, cancellationToken);
        if (!prepared.Success || prepared.Data is null)
            return Result<Guid>.Fail(prepared.ErrorCode ?? "WORKFLOW_START_FAILED", prepared.Message ?? "Không thể khởi tạo quy trình.");

        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(prepared.Data.InstanceId, "Khởi tạo quy trình công việc thành công.");
    }

    public async Task<Result<WorkflowPreparedStep>> PrepareStartAsync(StartWorkflowRequest request, CancellationToken cancellationToken = default)
    {
        var requesterUserId = _currentUser.UserId ?? Guid.Empty;
        if (requesterUserId == Guid.Empty)
            return Result<WorkflowPreparedStep>.Fail("UNAUTHORIZED", "Không xác định được danh tính người dùng gửi yêu cầu.");

        // 1. Tìm bản ghi Definition active mới nhất theo mã
        var code = (request.WorkflowCode ?? string.Empty).Trim().ToUpperInvariant();
        var definition = await _context.WorkflowDefinitions
            .Where(d => d.Code == code && d.IsActive)
            .OrderByDescending(d => d.Version)
            .FirstOrDefaultAsync(cancellationToken);

        if (definition == null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_DEFINITION_NOT_FOUND", $"Không tìm thấy định nghĩa quy trình '{request.WorkflowCode}'.");

        // 2. Phân giải phiên bản cần ghim
        var versionNo = request.DefinitionVersion ?? definition.Version;
        var pinnedRowExists = await _context.WorkflowDefinitionVersions
            .AnyAsync(v => v.DefinitionId == definition.Id && v.Version == versionNo && v.Status == PublishedStatus, cancellationToken);
        if (versionNo != definition.Version && !pinnedRowExists)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_VERSION_NOT_FOUND", $"Quy trình '{definition.Code}' không có phiên bản xuất bản số {versionNo}.");

        var schemaJson = await ResolveSchemaJsonAsync(definition, versionNo, cancellationToken);
        if (schemaJson is null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_VERSION_NOT_FOUND", $"Quy trình '{definition.Code}' không có phiên bản xuất bản số {versionNo}.");

        var schema = WorkflowStateMachineParser.ParseAndValidate(schemaJson);

        // 3. Kiểm tra xem thực thể đã có quy trình Pending chưa
        var existingPending = await _context.WorkflowInstances
            .AnyAsync(i => i.DefinitionId == definition.Id &&
                           i.EntityId == request.EntityId &&
                           i.Status == WorkflowStatus.Pending, cancellationToken);

        if (existingPending)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_ALREADY_IN_PROGRESS", $"Thực thể '{request.EntityId}' đã có một quy trình đang chờ xử lý.");

        // 4. Khởi tạo instance với phạm vi LegalEntity và BusinessUnit
        var instance = new WorkflowInstance(
            definitionId: definition.Id,
            definitionVersion: versionNo,
            legalEntityId: request.LegalEntityId,
            entityType: request.EntityType,
            entityId: request.EntityId,
            initialState: schema.InitialState,
            requesterUserId: requesterUserId,
            payloadJson: request.PayloadJson,
            assignedUserGroupId: request.AssignedUserGroupId,
            assignedUserId: request.AssignedUserId,
            workflowCode: definition.Code,
            businessUnitId: request.BusinessUnitId);

        // 5. Thêm bản ghi lịch sử đầu tiên (Submit)
        var initialHistory = new WorkflowHistory(
            instanceId: instance.Id,
            action: "Submit",
            fromState: string.Empty,
            toState: schema.InitialState,
            actorUserId: requesterUserId,
            comments: string.IsNullOrWhiteSpace(request.InitialComment) ? "Khởi tạo và gửi quy trình phê duyệt" : request.InitialComment.Trim(),
            payloadJson: request.PayloadJson);

        _context.WorkflowInstances.Add(instance);
        _context.WorkflowHistories.Add(initialHistory);

        return Result<WorkflowPreparedStep>.Ok(new WorkflowPreparedStep
        {
            InstanceId = instance.Id,
            WorkflowCode = definition.Code,
            DefinitionVersion = versionNo,
            Action = "Submit",
            FromState = string.Empty,
            ToState = schema.InitialState,
            Status = instance.Status,
            HistoryId = initialHistory.Id
        });
    }

    public async Task<Result> ExecuteActionAsync(Guid instanceId, ExecuteWorkflowActionRequest request, CancellationToken cancellationToken = default)
    {
        if (await RefuseIfOwnedAsync(instanceId, cancellationToken) is { } owned) return owned;

        var prepared = await PrepareActionAsync(instanceId, request, cancellationToken);
        if (!prepared.Success || prepared.Data is null)
            return Result.Fail(prepared.ErrorCode ?? "WORKFLOW_ACTION_FAILED", prepared.Message ?? "Không thể thực hiện hành động.");

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Xung đột đồng thời: Quy trình đã được xử lý bởi một phiên khác.");
        }

        return Result.Ok($"Thực hiện hành động '{request.Action}' thành công. Trạng thái hiện tại: {prepared.Data.ToState}.");
    }

    public async Task<Result<WorkflowPreparedStep>> PrepareActionAsync(Guid instanceId, ExecuteWorkflowActionRequest request, CancellationToken cancellationToken = default)
    {
        var actorUserId = _currentUser.UserId ?? Guid.Empty;
        if (actorUserId == Guid.Empty)
            return Result<WorkflowPreparedStep>.Fail("UNAUTHORIZED", "Không xác định được danh tính người xử lý.");

        // 1. Tải instance kèm definition
        var instance = await _context.WorkflowInstances
            .Include(i => i.Definition)
            .FirstOrDefaultAsync(i => i.Id == instanceId, cancellationToken);

        if (instance == null || instance.Definition == null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_INSTANCE_NOT_FOUND", "Không tìm thấy phiên bản quy trình công việc.");

        // 2. Kiểm tra Concurrency
        if (!string.IsNullOrEmpty(request.RowVersionBase64))
        {
            byte[] expectedBytes;
            try
            {
                expectedBytes = Convert.FromBase64String(request.RowVersionBase64);
            }
            catch (FormatException)
            {
                return Result<WorkflowPreparedStep>.Fail("VALIDATION_ERROR", "RowVersion không đúng định dạng Base64.");
            }

            if (!instance.RowVersion.SequenceEqual(expectedBytes))
                return Result<WorkflowPreparedStep>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu quy trình đã bị cập nhật bởi người khác. Vui lòng tải lại trang.");
        }

        // 3. Kiểm tra trạng thái quy trình
        if (instance.Status != WorkflowStatus.Pending)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_TERMINATED", "Quy trình đã hoàn tất hoặc bị hủy bỏ, không thể thực hiện thêm thao tác.");

        // 4. Parse Schema của ĐÚNG phiên bản instance đã ghim
        var schemaJson = await ResolveSchemaJsonAsync(instance.Definition, instance.DefinitionVersion, cancellationToken);
        if (schemaJson is null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_VERSION_NOT_FOUND", $"Không tìm thấy phiên bản {instance.DefinitionVersion} của quy trình '{instance.Definition.Code}'.");

        var schema = WorkflowStateMachineParser.ParseAndValidate(schemaJson);

        // 5. Tìm transition hợp lệ
        var transition = schema.FindTransition(instance.CurrentState, request.Action);
        if (transition == null)
            return Result<WorkflowPreparedStep>.Fail("INVALID_TRANSITION", $"Hành động '{request.Action}' không hợp lệ từ trạng thái hiện tại '{instance.CurrentState}'.");

        // 6. Kiểm tra quyền hạn của người xử lý (Direct GBAC kèm LegalEntity và BusinessUnit scope)
        if (!string.IsNullOrEmpty(transition.RequiredPermission) && !_currentUser.IsAdmin)
        {
            var hasPerm = await _permissionResolver.HasPermissionAsync(
                userId: actorUserId,
                permissionCode: transition.RequiredPermission,
                legalEntityId: instance.LegalEntityId,
                businessUnitId: instance.BusinessUnitId,
                cancellationToken: cancellationToken);

            if (!hasPerm)
                return Result<WorkflowPreparedStep>.Fail("UNAUTHORIZED_TRANSITION", $"Bạn không có quyền '{transition.RequiredPermission}' để thực hiện hành động này.");
        }

        // 7. Kiểm tra yêu cầu ý kiến / comment
        if (transition.RequiresComment && string.IsNullOrWhiteSpace(request.Comments))
            return Result<WorkflowPreparedStep>.Fail("COMMENT_REQUIRED", "Hành động này bắt buộc phải nhập ý kiến hoặc lý do xử lý.");

        // --- Mọi kiểm tra đã đạt: từ đây mới thay đổi entity (bất biến "từ chối không ghi gì") ---
        var fromState = instance.CurrentState;
        var toState = transition.ToState;

        // 8. Thực hiện chuyển trạng thái (Entity Domain Logic)
        instance.TransitionTo(
            newState: toState,
            status: transition.TargetStatus,
            actorUserId: actorUserId,
            action: request.Action,
            nextAssignedUserGroupId: request.NextAssignedUserGroupId,
            nextAssignedUserId: request.NextAssignedUserId,
            comments: request.Comments,
            updatedPayloadJson: request.UpdatedPayloadJson,
            workflowCode: instance.Definition.Code);

        // 9. Ghi nhận lịch sử bất biến (Immutable History)
        var history = new WorkflowHistory(
            instanceId: instance.Id,
            action: request.Action,
            fromState: fromState,
            toState: toState,
            actorUserId: actorUserId,
            comments: request.Comments,
            payloadJson: request.HistoryPayloadJson ?? request.UpdatedPayloadJson);

        _context.WorkflowHistories.Add(history);

        return Result<WorkflowPreparedStep>.Ok(new WorkflowPreparedStep
        {
            InstanceId = instance.Id,
            WorkflowCode = instance.Definition.Code,
            DefinitionVersion = instance.DefinitionVersion,
            Action = request.Action,
            FromState = fromState,
            ToState = toState,
            Status = instance.Status,
            HistoryId = history.Id
        });
    }

    public const string MigrateVersionAction = "MIGRATE_VERSION";

    public async Task<Result<WorkflowPreparedStep>> PrepareMigrateVersionAsync(Guid instanceId, MigrateWorkflowVersionRequest request, CancellationToken cancellationToken = default)
    {
        var actorUserId = _currentUser.UserId ?? Guid.Empty;
        if (actorUserId == Guid.Empty)
            return Result<WorkflowPreparedStep>.Fail("UNAUTHORIZED", "Không xác định được danh tính người xử lý.");

        var instance = await _context.WorkflowInstances
            .Include(i => i.Definition)
            .FirstOrDefaultAsync(i => i.Id == instanceId, cancellationToken);
        if (instance == null || instance.Definition == null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_INSTANCE_NOT_FOUND", "Không tìm thấy phiên bản quy trình công việc.");
        if (instance.Status != WorkflowStatus.Pending)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_TERMINATED", "Quy trình đã hoàn tất hoặc bị hủy, không chuyển phiên bản.");
        if (request.TargetVersion == instance.DefinitionVersion)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_SAME_VERSION", "Instance đã ở phiên bản đích.");

        var targetJson = await _context.WorkflowDefinitionVersions
            .Where(v => v.DefinitionId == instance.DefinitionId && v.Version == request.TargetVersion && v.Status == PublishedStatus)
            .Select(v => v.DefinitionJson)
            .FirstOrDefaultAsync(cancellationToken);
        if (targetJson is null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_VERSION_NOT_FOUND", $"Quy trình '{instance.Definition.Code}' không có phiên bản xuất bản số {request.TargetVersion}.");

        var schema = WorkflowStateMachineParser.ParseAndValidate(targetJson);
        var targetState = (request.TargetState ?? string.Empty).Trim();
        var state = schema.GetState(targetState);
        if (state is null)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_STATE_NOT_FOUND", $"Trạng thái '{targetState}' không có trong phiên bản {request.TargetVersion}.");
        if (schema.GetAvailableTransitions(targetState).Count == 0)
            return Result<WorkflowPreparedStep>.Fail("WORKFLOW_TERMINAL_STATE", $"Không chuyển instance đang chạy vào trạng thái kết thúc '{targetState}'.");

        // --- Mọi kiểm tra đã đạt ---
        var fromState = instance.CurrentState;
        var fromVersion = instance.DefinitionVersion;
        instance.MigrateToVersion(request.TargetVersion, targetState);

        var history = new WorkflowHistory(
            instanceId: instance.Id,
            action: MigrateVersionAction,
            fromState: fromState,
            toState: targetState,
            actorUserId: actorUserId,
            comments: string.IsNullOrWhiteSpace(request.Comments) ? $"Chuyển phiên bản v{fromVersion} → v{request.TargetVersion}" : request.Comments.Trim(),
            payloadJson: request.HistoryPayloadJson);
        _context.WorkflowHistories.Add(history);

        return Result<WorkflowPreparedStep>.Ok(new WorkflowPreparedStep
        {
            InstanceId = instance.Id,
            WorkflowCode = instance.Definition.Code,
            DefinitionVersion = request.TargetVersion,
            Action = MigrateVersionAction,
            FromState = fromState,
            ToState = targetState,
            Status = instance.Status,
            HistoryId = history.Id
        });
    }

    public async Task<Result> CancelAsync(Guid instanceId, CancelWorkflowRequest request, CancellationToken cancellationToken = default)
    {
        if (await RefuseIfOwnedAsync(instanceId, cancellationToken) is { } owned) return owned;

        var actorUserId = _currentUser.UserId ?? Guid.Empty;
        if (actorUserId == Guid.Empty)
            return Result.Fail("UNAUTHORIZED", "Không xác định được danh tính người xử lý.");

        var instance = await _context.WorkflowInstances
            .Include(i => i.Definition)
            .FirstOrDefaultAsync(i => i.Id == instanceId, cancellationToken);

        if (instance == null || instance.Definition == null)
            return Result.Fail("WORKFLOW_INSTANCE_NOT_FOUND", "Không tìm thấy quy trình công việc.");

        if (instance.Status != WorkflowStatus.Pending)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình không ở trạng thái có thể hủy.");

        // Kiểm tra quyền hủy: người tạo hoặc Admin
        if (instance.RequesterUserId != actorUserId && !_currentUser.IsAdmin)
            return Result.Fail("FORBIDDEN_CANCEL", "Chỉ người khởi tạo hoặc Quản trị viên mới có quyền hủy bỏ quy trình.");

        var fromState = instance.CurrentState;
        instance.Cancel(actorUserId, request.Reason, instance.Definition.Code);

        var history = new WorkflowHistory(
            instanceId: instance.Id,
            action: "Cancel",
            fromState: fromState,
            toState: "Cancelled",
            actorUserId: actorUserId,
            comments: request.Reason);

        _context.WorkflowHistories.Add(history);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Xung đột đồng thời khi hủy quy trình.");
        }

        return Result.Ok("Đã hủy bỏ quy trình công việc thành công.");
    }

    public async Task<IReadOnlyList<AvailableTransitionDto>> GetAvailableTransitionsAsync(Guid instanceId, CancellationToken cancellationToken = default)
    {
        var actorUserId = _currentUser.UserId ?? Guid.Empty;

        var instance = await _context.WorkflowInstances
            .Include(i => i.Definition)
            .FirstOrDefaultAsync(i => i.Id == instanceId, cancellationToken);

        if (instance == null || instance.Definition == null || instance.Status != WorkflowStatus.Pending)
            return Array.Empty<AvailableTransitionDto>();
        // Quy trình có module chủ: endpoint chung không thực hiện được bước nào nên cũng không mời bước nào.
        if (RefuseIfOwned(instance.Definition.Code, instance.EntityType) != null)
            return Array.Empty<AvailableTransitionDto>();

        var schemaJson = await ResolveSchemaJsonAsync(instance.Definition, instance.DefinitionVersion, cancellationToken);
        if (schemaJson is null)
            return Array.Empty<AvailableTransitionDto>();

        var schema = WorkflowStateMachineParser.ParseAndValidate(schemaJson);
        var transitions = schema.GetAvailableTransitions(instance.CurrentState);

        var result = new List<AvailableTransitionDto>();
        foreach (var t in transitions)
        {
            // Kiểm tra quyền của actor có xét phạm vi LegalEntity và BusinessUnit
            if (!string.IsNullOrEmpty(t.RequiredPermission) && !_currentUser.IsAdmin)
            {
                var hasPerm = await _permissionResolver.HasPermissionAsync(
                    userId: actorUserId,
                    permissionCode: t.RequiredPermission,
                    legalEntityId: instance.LegalEntityId,
                    businessUnitId: instance.BusinessUnitId,
                    cancellationToken: cancellationToken);

                if (!hasPerm)
                    continue; // Bỏ qua transition nếu user không có quyền
            }

            var toState = schema.GetState(t.ToState);
            result.Add(new AvailableTransitionDto
            {
                Action = t.Action,
                ToState = t.ToState,
                ToStateName = toState?.Name ?? t.ToState,
                RequiresComment = t.RequiresComment,
                RequiredPermission = t.RequiredPermission
            });
        }

        return result;
    }

    /// <summary>
    /// Trả về JSON schema của phiên bản <paramref name="versionNo"/>.
    /// Ưu tiên bản ghi bất biến trong Wf_DefinitionVersions. Định nghĩa cũ (chưa từng xuất bản qua
    /// Wf_DefinitionVersions) dùng Wf_Definitions.DefinitionJson như hành vi trước đây.
    /// </summary>
    private async Task<string?> ResolveSchemaJsonAsync(
        WorkflowDefinition definition,
        int versionNo,
        CancellationToken cancellationToken)
    {
        var versionJson = await _context.WorkflowDefinitionVersions
            .Where(v => v.DefinitionId == definition.Id && v.Version == versionNo && v.Status == PublishedStatus)
            .Select(v => v.DefinitionJson)
            .FirstOrDefaultAsync(cancellationToken);

        if (versionJson is not null)
            return versionJson;

        var hasVersionRows = await _context.WorkflowDefinitionVersions
            .AnyAsync(v => v.DefinitionId == definition.Id, cancellationToken);

        if (!hasVersionRows)
            return definition.DefinitionJson; // định nghĩa legacy: chỉ có header

        return versionNo == definition.Version ? definition.DefinitionJson : null;
    }
}
