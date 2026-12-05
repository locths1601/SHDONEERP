using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// Mẫu checklist dùng trong điều kiện stage (SCR-CRM-12). Có phiên bản: Draft sửa được; Published bất biến;
/// thay đổi bản đã xuất bản = tạo VersionNo mới. Mã mục (ItemCode) nên trùng bộ DocumentCode của checklist hồ sơ du học
/// để handoff (§5.1 B). Quyền: xem = crm.pipeline.view hoặc crm.checklist.manage; quản trị = crm.checklist.manage.
/// </summary>
public partial class CrmChecklistTemplateService : ICrmChecklistTemplateService
{
    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,49}$")]
    private static partial Regex CodePattern();

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public CrmChecklistTemplateService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result<IReadOnlyList<CrmChecklistTemplateDto>>> ListAsync(string? status, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<IReadOnlyList<CrmChecklistTemplateDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem mẫu checklist.");
        var q = _context.CrmChecklistTemplates.AsNoTracking().Include(t => t.Items).AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
            q = q.Where(t => t.Status == status);
        var list = await q.OrderBy(t => t.Code).ThenByDescending(t => t.VersionNo).ToListAsync(ct);
        return Result<IReadOnlyList<CrmChecklistTemplateDto>>.Ok(list.Select(Map).ToList());
    }

    public async Task<Result<CrmChecklistTemplateDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Fail("FORBIDDEN", "Bạn không có quyền xem mẫu checklist.");
        var t = await _context.CrmChecklistTemplates.AsNoTracking().Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id, ct);
        return t is null ? Fail("NOT_FOUND", "Không tìm thấy mẫu checklist.") : Result<CrmChecklistTemplateDto>.Ok(Map(t));
    }

    public async Task<Result<CrmChecklistTemplateDto>> CreateAsync(SaveCrmChecklistTemplateRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Fail("FORBIDDEN", "Quản trị mẫu checklist cần quyền crm.checklist.manage.");
        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (!CodePattern().IsMatch(code))
            return Fail("VALIDATION_ERROR", "Mã mẫu bắt đầu bằng chữ, chỉ gồm A-Z, 0-9, _ (2–50 ký tự).");
        if (await _context.CrmChecklistTemplates.AnyAsync(t => t.Code == code, ct))
            return Fail("DUPLICATE_CODE", $"Mã mẫu checklist '{code}' đã tồn tại; tạo phiên bản mới thay vì tạo mẫu trùng mã.");
        var programError = await ValidateProgramAsync(request.ProgramId, ct);
        if (programError is not null)
            return Fail("VALIDATION_ERROR", programError);

        CrmChecklistTemplate template;
        try
        {
            template = new CrmChecklistTemplate(code, 1, request.Name, request.ProgramId, _currentUser.UserId);
            ReplaceItems(template, request.Items);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail("VALIDATION_ERROR", ex.Message);
        }
        _context.CrmChecklistTemplates.Add(template);
        await _context.SaveChangesAsync(ct);
        return await GetAsync(template.Id, ct);
    }

    public async Task<Result<CrmChecklistTemplateDto>> UpdateAsync(Guid id, SaveCrmChecklistTemplateRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Fail("FORBIDDEN", "Quản trị mẫu checklist cần quyền crm.checklist.manage.");
        var template = await _context.CrmChecklistTemplates.Include(t => t.Items).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null)
            return Fail("NOT_FOUND", "Không tìm thấy mẫu checklist.");
        if (!CrmProgramService.RowVersionMatches(template.RowVersion, request.RowVersion))
            return Fail("CONCURRENCY_CONFLICT", "Mẫu checklist đã bị thay đổi, vui lòng tải lại.");
        if (template.Status != CrmChecklistTemplate.Statuses.Draft)
            return Fail("CHECKLIST_NOT_EDITABLE", "Mẫu đã xuất bản là bất biến; tạo phiên bản mới để sửa.");
        var programError = await ValidateProgramAsync(request.ProgramId, ct);
        if (programError is not null)
            return Fail("VALIDATION_ERROR", programError);

        try
        {
            template.Rename(request.Name, request.ProgramId, _currentUser.UserId);
            // Xóa rồi chèn (tránh unique (TemplateId, ItemCode)) trong một transaction.
            var strategy = _context.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                var ownsTx = _context.Database.CurrentTransaction == null
                             && _context.Database.ProviderName != "Microsoft.EntityFrameworkCore.InMemory";
                await using var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;
                _context.CrmChecklistTemplateItems.RemoveRange(template.Items);
                await _context.SaveChangesAsync(ct);
                template.Items.Clear();
                ReplaceItems(template, request.Items);
                _context.CrmChecklistTemplateItems.AddRange(template.Items);
                await _context.SaveChangesAsync(ct);
                if (tx is not null)
                    await tx.CommitAsync(ct);
            });
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail("VALIDATION_ERROR", ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Fail("CONCURRENCY_CONFLICT", "Mẫu checklist đã bị thay đổi, vui lòng tải lại.");
        }
        return await GetAsync(id, ct);
    }

    public async Task<Result<CrmChecklistTemplateDto>> PublishAsync(Guid id, string? rowVersion, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Fail("FORBIDDEN", "Quản trị mẫu checklist cần quyền crm.checklist.manage.");
        var template = await _context.CrmChecklistTemplates.Include(t => t.Items).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null)
            return Fail("NOT_FOUND", "Không tìm thấy mẫu checklist.");
        if (!CrmProgramService.RowVersionMatches(template.RowVersion, rowVersion))
            return Fail("CONCURRENCY_CONFLICT", "Mẫu checklist đã bị thay đổi, vui lòng tải lại.");
        try
        {
            template.Publish(_currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail(ex.Code, ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return await GetAsync(id, ct);
    }

    public async Task<Result<CrmChecklistTemplateDto>> CreateNewVersionAsync(Guid id, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Fail("FORBIDDEN", "Quản trị mẫu checklist cần quyền crm.checklist.manage.");
        var source = await _context.CrmChecklistTemplates.AsNoTracking().Include(t => t.Items).FirstOrDefaultAsync(t => t.Id == id, ct);
        if (source is null)
            return Fail("NOT_FOUND", "Không tìm thấy mẫu checklist.");
        if (await _context.CrmChecklistTemplates.AnyAsync(t => t.Code == source.Code && t.Status == CrmChecklistTemplate.Statuses.Draft, ct))
            return Fail("VALIDATION_ERROR", "Mẫu này đã có một bản nháp đang mở.");
        var next = await _context.CrmChecklistTemplates.Where(t => t.Code == source.Code).MaxAsync(t => t.VersionNo, ct) + 1;

        var draft = new CrmChecklistTemplate(source.Code, next, source.Name, source.ProgramId, _currentUser.UserId);
        ReplaceItems(draft, source.Items.OrderBy(i => i.DisplayOrder).Select(i => new CrmChecklistTemplateItemDto
        {
            ItemCode = i.ItemCode, Label = i.Label, EvidenceType = i.EvidenceType, DocumentCode = i.DocumentCode,
            FieldCode = i.FieldCode, IsMandatory = i.IsMandatory, AllowWaive = i.AllowWaive, DisplayOrder = i.DisplayOrder
        }).ToList());
        _context.CrmChecklistTemplates.Add(draft);
        await _context.SaveChangesAsync(ct);
        return await GetAsync(draft.Id, ct);
    }

    private static void ReplaceItems(CrmChecklistTemplate template, IReadOnlyList<CrmChecklistTemplateItemDto> items)
    {
        var dup = items.GroupBy(i => (i.ItemCode ?? string.Empty).Trim().ToUpperInvariant()).FirstOrDefault(g => g.Count() > 1);
        if (dup is not null)
            throw new BusinessRuleViolationException("DUPLICATE_ITEM_CODE", $"Mã mục '{dup.Key}' bị trùng.");
        var order = 0;
        foreach (var i in items)
            template.Items.Add(new CrmChecklistTemplateItem(template.Id, i.ItemCode, i.Label, i.EvidenceType, i.DocumentCode,
                i.FieldCode, i.IsMandatory, i.AllowWaive, i.DisplayOrder == 0 ? ++order : i.DisplayOrder));
    }

    private async Task<string?> ValidateProgramAsync(Guid? programId, CancellationToken ct) =>
        programId is { } pid && !await _context.CrmPrograms.AnyAsync(p => p.Id == pid, ct) ? "Chương trình không tồn tại." : null;

    private static CrmChecklistTemplateDto Map(CrmChecklistTemplate t) => new()
    {
        Id = t.Id,
        Code = t.Code,
        VersionNo = t.VersionNo,
        Name = t.Name,
        ProgramId = t.ProgramId,
        Status = t.Status,
        RowVersion = CrmProgramService.ToBase64(t.RowVersion),
        Items = t.Items.OrderBy(i => i.DisplayOrder).Select(i => new CrmChecklistTemplateItemDto
        {
            ItemCode = i.ItemCode, Label = i.Label, EvidenceType = i.EvidenceType, DocumentCode = i.DocumentCode,
            FieldCode = i.FieldCode, IsMandatory = i.IsMandatory, AllowWaive = i.AllowWaive, DisplayOrder = i.DisplayOrder
        }).ToList()
    };

    private async Task<bool> CanViewAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && (await _permissions.HasAnyScopePermissionAsync(uid, CrmPipelinePermissions.View, ct)
                                                || await _permissions.HasAnyScopePermissionAsync(uid, CrmOpportunityPermissions.ChecklistManage, ct)));

    private async Task<bool> CanManageAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmOpportunityPermissions.ChecklistManage, ct));

    private static Result<CrmChecklistTemplateDto> Fail(string code, string message) => Result<CrmChecklistTemplateDto>.Fail(code, message);
}
