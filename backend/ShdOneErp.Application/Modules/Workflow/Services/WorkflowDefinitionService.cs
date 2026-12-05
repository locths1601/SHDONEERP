using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Exceptions;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Workflow;

namespace ShdOneErp.Application.Modules.Workflow.Services;

/// <summary>
/// Xuất bản phiên bản định nghĩa quy trình (CR-FND03, CRM Phase A).
/// - Lần đầu: tạo header Wf_Definitions + Wf_DefinitionVersions v1.
/// - Lần sau: thêm Wf_DefinitionVersions v(n+1) bất biến và cập nhật header trỏ tới bản mới.
/// - Định nghĩa legacy (header có nhưng chưa từng có bản ghi version): chụp lại JSON hiện tại
///   thành bản ghi của phiên bản hiện hành trước, để instance cũ vẫn chạy đúng schema đã ghim.
/// </summary>
public class WorkflowDefinitionService : IWorkflowDefinitionService
{
    private const string PublishedStatus = "Published";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;

    public WorkflowDefinitionService(IShdOneErpDbContext context, ICurrentUser currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Result<PublishedWorkflowDefinitionVersion>> PublishVersionAsync(
        PublishWorkflowDefinitionVersionRequest request,
        bool autoSave = true,
        CancellationToken cancellationToken = default)
    {
        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code) || code.Length > 50)
            return Fail("VALIDATION_ERROR", "Mã quy trình bắt buộc và tối đa 50 ký tự.");
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 150)
            return Fail("VALIDATION_ERROR", "Tên quy trình bắt buộc và tối đa 150 ký tự.");
        if (string.IsNullOrWhiteSpace(request.EntityType) || request.EntityType.Trim().Length > 100)
            return Fail("VALIDATION_ERROR", "Loại thực thể bắt buộc và tối đa 100 ký tự.");

        WorkflowSchema schema;
        try
        {
            schema = WorkflowStateMachineParser.ParseAndValidate(request.DefinitionJson);
        }
        catch (WorkflowException ex)
        {
            return Fail(ex.ErrorCode, ex.Message);
        }

        var entityType = request.EntityType.Trim();
        var definition = await _context.WorkflowDefinitions
            .FirstOrDefaultAsync(d => d.Code == code, cancellationToken);

        int newVersionNo;
        if (definition is null)
        {
            newVersionNo = 1;
            definition = new WorkflowDefinition(
                code: code,
                name: request.Name,
                entityType: entityType,
                initialState: schema.InitialState,
                definitionJson: request.DefinitionJson,
                description: request.Description,
                version: newVersionNo);
            _context.WorkflowDefinitions.Add(definition);
        }
        else
        {
            if (!string.Equals(definition.EntityType, entityType, StringComparison.OrdinalIgnoreCase))
                return Fail("WORKFLOW_ENTITY_TYPE_MISMATCH",
                    $"Quy trình '{code}' đã gắn với loại thực thể '{definition.EntityType}', không thể xuất bản cho '{entityType}'.");

            var existingVersions = await _context.WorkflowDefinitionVersions
                .Where(v => v.DefinitionId == definition.Id)
                .Select(v => v.Version)
                .ToListAsync(cancellationToken);

            if (existingVersions.Count == 0)
            {
                // Legacy: chụp lại schema đang chạy thành bản ghi bất biến của phiên bản hiện hành.
                _context.WorkflowDefinitionVersions.Add(new WorkflowDefinitionVersion(
                    definitionId: definition.Id,
                    version: definition.Version,
                    initialState: definition.InitialState,
                    definitionJson: definition.DefinitionJson,
                    status: PublishedStatus,
                    createdByUserId: null));
                existingVersions.Add(definition.Version);
            }

            newVersionNo = Math.Max(existingVersions.Max(), definition.Version) + 1;
            definition.UpdateDefinition(request.Name, request.Description, request.DefinitionJson, newVersionNo);
            definition.SetActive(true);
        }

        var version = new WorkflowDefinitionVersion(
            definitionId: definition.Id,
            version: newVersionNo,
            initialState: schema.InitialState,
            definitionJson: request.DefinitionJson,
            status: PublishedStatus,
            createdByUserId: _currentUser.UserId);
        _context.WorkflowDefinitionVersions.Add(version);

        if (autoSave)
            await _context.SaveChangesAsync(cancellationToken);

        return Result<PublishedWorkflowDefinitionVersion>.Ok(new PublishedWorkflowDefinitionVersion
        {
            DefinitionId = definition.Id,
            DefinitionVersionId = version.Id,
            Code = definition.Code,
            Version = newVersionNo
        }, $"Đã xuất bản quy trình '{definition.Code}' phiên bản {newVersionNo}.");
    }

    private static Result<PublishedWorkflowDefinitionVersion> Fail(string code, string message)
        => Result<PublishedWorkflowDefinitionVersion>.Fail(code, message);
}
