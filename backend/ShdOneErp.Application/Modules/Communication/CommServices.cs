using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Communication;

namespace ShdOneErp.Application.Modules.Communication;

/// <summary>AS-B-11: từ Phase B, BrandCode nhập mới trên lead / cơ hội phải thuộc danh mục (khi danh mục đã có dữ liệu).</summary>
public static class CommBrandRules
{
    /// <summary>Trả thông báo lỗi, hoặc null nếu hợp lệ / để trống.</summary>
    public static async Task<string?> ValidateBrandCodeAsync(IShdOneErpDbContext context, string? brandCode, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(brandCode)) return null;
        var code = brandCode.Trim().ToUpperInvariant();
        if (!await context.CommBrands.AnyAsync(ct)) return null; // chưa khai báo danh mục → không chặn
        return await context.CommBrands.AnyAsync(b => b.Code == code && b.IsActive, ct)
            ? null
            : $"Thương hiệu {code} không có trong danh mục (hoặc đã ngừng dùng).";
    }

    private static readonly string[] SecretWords = { "password", "secret", "token", "apikey", "api_key", "privatekey", "private_key", "accesskey" };

    /// <summary>ConfigJson là object JSON và không chứa bí mật (chỉ được tham chiếu qua "secretRef").</summary>
    public static string? ValidateConfigJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return "Cấu hình phải là một object JSON.";
            foreach (var p in doc.RootElement.EnumerateObject())
            {
                var name = p.Name.Replace("-", "").ToLowerInvariant();
                if (name == "secretref") continue;
                if (SecretWords.Any(w => name.Contains(w)))
                    return $"Không lưu bí mật trong cấu hình (\"{p.Name}\"). Khai báo ở cấu hình máy chủ và tham chiếu bằng \"secretRef\".";
            }
            return null;
        }
        catch (JsonException)
        {
            return "Cấu hình không phải JSON hợp lệ.";
        }
    }
}

public class CommBrandService : ICommBrandService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;

    public CommBrandService(IShdOneErpDbContext context, ICurrentUser currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Result<Guid>> SaveBrandAsync(Guid? id, CommBrandDto r, CancellationToken ct = default)
    {
        if (!await _context.LegalEntities.AnyAsync(l => l.Id == r.LegalEntityId, ct))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Pháp nhân không tồn tại.");
        CommBrand? brand;
        try
        {
            if (id is { } bid)
            {
                brand = await _context.CommBrands.FirstOrDefaultAsync(b => b.Id == bid, ct);
                if (brand is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy thương hiệu.");
                if (!string.IsNullOrWhiteSpace(r.RowVersion) && Convert.ToBase64String(brand.RowVersion) != r.RowVersion)
                    return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Thương hiệu đã bị người khác sửa, vui lòng tải lại.");
                brand.Update(r.Name, r.LegalEntityId, r.EmailFooterHtml, r.SmsSignature, r.IsActive, _currentUser.UserId);
            }
            else
            {
                var code = (r.Code ?? string.Empty).Trim().ToUpperInvariant();
                if (await _context.CommBrands.AnyAsync(b => b.Code == code, ct))
                    return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã thương hiệu {code} đã tồn tại.");
                brand = new CommBrand(code, r.Name, r.LegalEntityId, r.EmailFooterHtml, r.SmsSignature, _currentUser.UserId);
                if (!r.IsActive) brand.Update(r.Name, r.LegalEntityId, r.EmailFooterHtml, r.SmsSignature, false, _currentUser.UserId);
                _context.CommBrands.Add(brand);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(brand.Id, "Đã lưu thương hiệu.");
    }

    public async Task<Result<Guid>> SaveSenderIdentityAsync(Guid? id, CommSenderIdentityDto r, CancellationToken ct = default)
    {
        var brandCode = (r.BrandCode ?? string.Empty).Trim().ToUpperInvariant();
        if (!await _context.CommBrands.AnyAsync(b => b.Code == brandCode, ct))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Thương hiệu không tồn tại.");
        if (CommBrandRules.ValidateConfigJson(r.ConfigJson) is { } configError)
            return Result<Guid>.Fail("VALIDATION_ERROR", configError);
        var address = (r.SenderAddress ?? string.Empty).Trim();
        if (r.Channel == CommChannels.Email && !System.Net.Mail.MailAddress.TryCreate(address, out _))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Địa chỉ gửi email không hợp lệ.");

        CommSenderIdentity? identity;
        try
        {
            if (id is { } sid)
            {
                identity = await _context.CommSenderIdentities.FirstOrDefaultAsync(s => s.Id == sid, ct);
                if (identity is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy danh tính gửi.");
                if (identity.BrandCode != brandCode || identity.Channel != r.Channel)
                    return Result<Guid>.Fail("VALIDATION_ERROR", "Không đổi thương hiệu / kênh của danh tính gửi — tạo danh tính mới.");
                if (!string.IsNullOrWhiteSpace(r.RowVersion) && Convert.ToBase64String(identity.RowVersion) != r.RowVersion)
                    return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Danh tính gửi đã bị người khác sửa, vui lòng tải lại.");
                identity.Update(r.ProviderCode, address, r.DisplayName, r.ConfigJson, r.IsDefault, r.IsActive, _currentUser.UserId);
            }
            else
            {
                identity = new CommSenderIdentity(brandCode, r.Channel, r.ProviderCode, address, r.DisplayName, r.ConfigJson, r.IsDefault, _currentUser.UserId);
                if (!r.IsActive) identity.Update(r.ProviderCode, address, r.DisplayName, r.ConfigJson, r.IsDefault, false, _currentUser.UserId);
                _context.CommSenderIdentities.Add(identity);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }

        if (await _context.CommSenderIdentities.AnyAsync(s => s.Id != identity.Id && s.BrandCode == brandCode && s.Channel == identity.Channel
                                                              && s.SenderAddress == address, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", "Thương hiệu đã có danh tính gửi với địa chỉ này trên kênh này.");

        // Mỗi (thương hiệu × kênh) một danh tính mặc định
        if (identity.IsDefault)
            foreach (var other in await _context.CommSenderIdentities
                         .Where(s => s.Id != identity.Id && s.BrandCode == brandCode && s.Channel == identity.Channel && s.IsDefault).ToListAsync(ct))
                other.ClearDefault();

        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(identity.Id, "Đã lưu danh tính gửi.");
    }
}

public class CommTemplateService : ICommTemplateService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICommReadService _read;

    public CommTemplateService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICommReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    public async Task<Result<CommTemplateDetailDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        var dto = await _read.GetTemplateAsync(id, ct);
        if (dto is null) return Result<CommTemplateDetailDto>.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
        dto.CanEdit = await HasAsync(CommPermissions.TemplateManage, ct);
        dto.CanApprove = await HasAsync(CommPermissions.TemplateApprove, ct);
        return Result<CommTemplateDetailDto>.Ok(dto);
    }

    public async Task<Result<Guid>> CreateAsync(SaveCommTemplateRequest r, CancellationToken ct = default)
    {
        var code = (r.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (await _context.CommTemplates.AnyAsync(t => t.Code == code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã mẫu {code} đã tồn tại.");
        if (await ValidateMetaAsync(r, ct) is { } metaError) return Result<Guid>.Fail("VALIDATION_ERROR", metaError);

        CommTemplate template;
        try
        {
            template = new CommTemplate(code, r.Name, r.Channel, r.BrandCode, r.Language, r.MessageClass, r.ConsentPurposeCode, r.AllowSmsFallback,
                r.FallbackTemplateId, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }

        var body = r.Body ?? string.Empty;
        var check = CommMergeFields.Validate(template.Channel, template.MessageClass, r.Subject, body);
        if (!check.IsValid) return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", check.Errors), ToDetails(check.Errors));
        try
        {
            template.Versions.Add(new CommTemplateVersion(template.Id, 1, r.Subject, body, r.ParametersJson, _currentUser.UserId));
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        _context.CommTemplates.Add(template);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(template.Id, "Đã tạo mẫu tin (bản nháp v1).");
    }

    public async Task<Result> UpdateAsync(Guid id, SaveCommTemplateRequest r, CancellationToken ct = default)
    {
        var template = await _context.CommTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null) return Result.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
        if (!string.IsNullOrWhiteSpace(r.RowVersion) && Convert.ToBase64String(template.RowVersion) != r.RowVersion)
            return Result.Fail("CONCURRENCY_CONFLICT", "Mẫu tin đã bị người khác sửa, vui lòng tải lại.");
        if (r.Channel != template.Channel) return Result.Fail("VALIDATION_ERROR", "Không đổi kênh của mẫu — tạo mẫu mới.");
        if (await ValidateMetaAsync(r, ct) is { } metaError) return Result.Fail("VALIDATION_ERROR", metaError);
        if (r.MessageClass != template.MessageClass && await _context.CommTemplateVersions.AnyAsync(v => v.TemplateId == id
                && (v.Status == CommTemplateVersion.Statuses.Approved || v.Status == CommTemplateVersion.Statuses.PendingApproval), ct))
            return Result.Fail("VALIDATION_ERROR", "Mẫu đã có bản duyệt / chờ duyệt — không đổi loại tin (ảnh hưởng kiểm tra đồng ý).");
        try
        {
            template.Update(r.Name, r.BrandCode, r.Language, r.MessageClass, r.ConsentPurposeCode, r.AllowSmsFallback, r.FallbackTemplateId, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã lưu thông tin mẫu.");
    }

    /// <summary>Sửa bản nháp / bản bị từ chối mới nhất; nếu bản mới nhất đã duyệt → tạo phiên bản mới.</summary>
    public async Task<Result<Guid>> SaveDraftAsync(Guid id, SaveCommTemplateDraftRequest r, CancellationToken ct = default)
    {
        var template = await _context.CommTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
        if (template.Status == CommTemplate.Statuses.Archived) return Result<Guid>.Fail("VALIDATION_ERROR", "Mẫu đã lưu trữ — khôi phục trước khi sửa.");
        var check = CommMergeFields.Validate(template.Channel, template.MessageClass, r.Subject, r.Body ?? string.Empty);
        if (!check.IsValid) return Result<Guid>.Fail("VALIDATION_ERROR", string.Join(" ", check.Errors), ToDetails(check.Errors));

        var latest = await _context.CommTemplateVersions.Where(v => v.TemplateId == id).OrderByDescending(v => v.VersionNo).FirstOrDefaultAsync(ct);
        if (latest?.Status == CommTemplateVersion.Statuses.PendingApproval)
            return Result<Guid>.Fail("VALIDATION_ERROR", $"Phiên bản v{latest.VersionNo} đang chờ duyệt — chờ duyệt / từ chối rồi mới sửa tiếp.");
        try
        {
            if (latest is { IsEditable: true })
            {
                latest.SetContent(r.Subject, r.Body ?? string.Empty, r.ParametersJson);
                await _context.SaveChangesAsync(ct);
                return Result<Guid>.Ok(latest.Id, $"Đã lưu bản nháp v{latest.VersionNo}.");
            }
            var next = new CommTemplateVersion(id, (latest?.VersionNo ?? 0) + 1, r.Subject, r.Body ?? string.Empty, r.ParametersJson, _currentUser.UserId);
            _context.CommTemplateVersions.Add(next);
            template.MarkUpdated();
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(next.Id, $"Đã tạo bản nháp v{next.VersionNo}. Bản đang dùng vẫn giữ tới khi bản mới được duyệt.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
    }

    /// <summary>Gửi duyệt. Transactional / CustomerCare: người soạn có quyền duyệt → tự duyệt luôn. Marketing luôn chờ người khác duyệt (BR-CRM-039).</summary>
    public async Task<Result> SubmitAsync(Guid id, CancellationToken ct = default)
    {
        var template = await _context.CommTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null) return Result.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
        if (template.Status == CommTemplate.Statuses.Archived) return Result.Fail("VALIDATION_ERROR", "Mẫu đã lưu trữ.");
        var draft = await _context.CommTemplateVersions.Where(v => v.TemplateId == id).OrderByDescending(v => v.VersionNo).FirstOrDefaultAsync(ct);
        if (draft is not { IsEditable: true }) return Result.Fail("VALIDATION_ERROR", "Không có bản nháp để gửi duyệt.");
        var check = CommMergeFields.Validate(template.Channel, template.MessageClass, draft.Subject, draft.Body);
        if (!check.IsValid) return Result.Fail("VALIDATION_ERROR", string.Join(" ", check.Errors), ToDetails(check.Errors));

        draft.Submit();
        var selfApprove = template.MessageClass != CommMessageClasses.Marketing && await HasAsync(CommPermissions.TemplateApprove, ct);
        if (selfApprove)
        {
            await ApproveInternalAsync(template, draft, ct);
            await _context.SaveChangesAsync(ct);
            return Result.Ok($"Đã duyệt v{draft.VersionNo} (tự duyệt — mẫu {template.MessageClass}).");
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã gửi duyệt v{draft.VersionNo}.");
    }

    public async Task<Result> ApproveAsync(Guid id, Guid versionId, CancellationToken ct = default)
    {
        if (!await HasAsync(CommPermissions.TemplateApprove, ct)) return Result.Fail("FORBIDDEN", "Cần quyền comm.template.approve.");
        var template = await _context.CommTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        var version = await _context.CommTemplateVersions.FirstOrDefaultAsync(v => v.Id == versionId && v.TemplateId == id, ct);
        if (template is null || version is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiên bản mẫu.");
        if (template.MessageClass == CommMessageClasses.Marketing && version.AuthorUserId == _currentUser.UserId)
            return Result.Fail("COMM_SELF_APPROVAL", "Mẫu Marketing phải do người khác người soạn duyệt (BR-CRM-039).");
        try
        {
            await ApproveInternalAsync(template, version, ct);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã duyệt v{version.VersionNo}. Phiên bản này được dùng để gửi từ bây giờ.");
    }

    public async Task<Result> RejectAsync(Guid id, Guid versionId, string reason, CancellationToken ct = default)
    {
        if (!await HasAsync(CommPermissions.TemplateApprove, ct)) return Result.Fail("FORBIDDEN", "Cần quyền comm.template.approve.");
        var version = await _context.CommTemplateVersions.FirstOrDefaultAsync(v => v.Id == versionId && v.TemplateId == id, ct);
        if (version is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiên bản mẫu.");
        try
        {
            version.Reject(_currentUser.UserId, reason);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã từ chối v{version.VersionNo}.");
    }

    public async Task<Result> SetArchivedAsync(Guid id, bool archived, CancellationToken ct = default)
    {
        var template = await _context.CommTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (template is null) return Result.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
        if (archived) template.Archive(_currentUser.UserId);
        else template.Restore(_currentUser.UserId);
        await _context.SaveChangesAsync(ct);
        return Result.Ok(archived ? "Đã lưu trữ mẫu — không chọn được khi gửi tin." : "Đã khôi phục mẫu.");
    }

    public async Task<Result<CommTemplatePreviewDto>> PreviewAsync(CommTemplatePreviewRequest r, CancellationToken ct = default)
    {
        string channel = r.Channel ?? CommChannels.Email, messageClass = r.MessageClass ?? CommMessageClasses.CustomerCare;
        string? brandCode = r.BrandCode, subject = r.Subject, body = r.Body;
        if (r.TemplateId is { } tid)
        {
            var t = await _context.CommTemplates.AsNoTracking().FirstOrDefaultAsync(x => x.Id == tid, ct);
            if (t is null) return Result<CommTemplatePreviewDto>.Fail("NOT_FOUND", "Không tìm thấy mẫu tin.");
            channel = t.Channel;
            messageClass = t.MessageClass;
            brandCode = t.BrandCode ?? brandCode;
            if (body is null)
            {
                var latest = await _context.CommTemplateVersions.AsNoTracking().Where(v => v.TemplateId == tid).OrderByDescending(v => v.VersionNo).FirstOrDefaultAsync(ct);
                subject = latest?.Subject;
                body = latest?.Body;
            }
        }
        body ??= string.Empty;

        var values = new Dictionary<string, string?>();
        var result = new CommTemplatePreviewDto { Source = "Sample", SourceLabel = "Dữ liệu mẫu" };
        if (r.LeadId is not null || r.OpportunityId is not null)
        {
            var row = await _read.GetPreviewContextAsync(r.LeadId, r.OpportunityId, ct);
            if (row is null) return Result<CommTemplatePreviewDto>.Fail("NOT_FOUND", "Không tìm thấy lead / cơ hội hoặc bạn không có quyền xem.");
            values = ToValues(row);
            brandCode ??= row.BrandCode;
            result.Source = r.OpportunityId is not null ? "Opportunity" : "Lead";
            result.SourceLabel = r.OpportunityId is not null ? $"{row.OpportunityCode} — {row.LeadFullName}" : $"{row.LeadCode} — {row.LeadFullName}";
        }

        var brand = brandCode is null ? null : await _context.CommBrands.AsNoTracking().FirstOrDefaultAsync(b => b.Code == brandCode, ct);
        if (brand is not null) values["brand.name"] = brand.Name;
        values[CommMergeFields.UnsubscribeUrl] = "https://erp.shd.vn/p/unsubscribe/XEM-TRUOC";

        var sample = result.Source == "Sample";
        var check = CommMergeFields.Validate(channel, messageClass, subject, body);
        result.Errors = check.Errors.ToList();
        result.Warnings = check.Warnings.ToList();
        result.Subject = channel == CommChannels.Email ? CommMergeFields.Render(subject, values, sample) : null;
        result.Body = CommMergeFields.Render(body, values, sample);
        if (!sample)
            result.MissingFields = CommMergeFields.MissingFields(subject, values).Concat(CommMergeFields.MissingFields(body, values)).Distinct().ToList();
        if (channel == CommChannels.Email) result.EmailFooterHtml = brand?.EmailFooterHtml;
        if (channel == CommChannels.Sms)
        {
            var text = brand?.SmsSignature is { } sig ? $"{result.Body} {sig}" : result.Body;
            var m = CommMergeFields.SmsMeasure(text);
            result.SmsLength = m.Length;
            result.SmsSegments = m.Segments;
            result.SmsUnicode = m.IsUnicode;
            // Cảnh báo đoạn SMS theo nội dung thật đã trộn + chữ ký (không theo dữ liệu mẫu)
            result.Warnings.RemoveAll(w => w.StartsWith("SMS "));
            if (m.Segments > 1)
                result.Warnings.Add($"SMS dài {m.Length} ký tự {(m.IsUnicode ? "có dấu" : "không dấu")} (gồm chữ ký) → {m.Segments} đoạn (tính phí theo đoạn).");
            if (m.IsUnicode) result.Warnings.Add("SMS có dấu tiếng Việt: mỗi đoạn chỉ 70 ký tự; nên dùng không dấu (160 ký tự).");
        }
        return Result<CommTemplatePreviewDto>.Ok(result);
    }

    // ------------------------------------------------------------------ helpers

    private async Task ApproveInternalAsync(CommTemplate template, CommTemplateVersion version, CancellationToken ct)
    {
        version.Approve(_currentUser.UserId);
        foreach (var old in await _context.CommTemplateVersions
                     .Where(v => v.TemplateId == template.Id && v.Id != version.Id && v.Status == CommTemplateVersion.Statuses.Approved).ToListAsync(ct))
            old.Supersede();
        template.SetCurrentVersion(version.Id);

        // ZNS: mẫu phải được nhà cung cấp duyệt. Sandbox duyệt ngay; nhà cung cấp thật → Pending (đồng bộ ở B5).
        if (template.Channel == CommChannels.Zns)
        {
            var provider = await _context.CommSenderIdentities.AsNoTracking()
                .Where(s => s.Channel == CommChannels.Zns && s.IsActive && (template.BrandCode == null || s.BrandCode == template.BrandCode))
                .OrderByDescending(s => s.IsDefault).Select(s => s.ProviderCode).FirstOrDefaultAsync(ct) ?? CommProviders.Sandbox;
            version.SetExternal($"{(provider == CommProviders.Sandbox ? "SBX" : "ZNS")}-{template.Code}-V{version.VersionNo}",
                provider == CommProviders.Sandbox ? "Approved" : "Pending");
        }
    }

    private async Task<string?> ValidateMetaAsync(SaveCommTemplateRequest r, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(r.BrandCode))
        {
            var code = r.BrandCode.Trim().ToUpperInvariant();
            if (!await _context.CommBrands.AnyAsync(b => b.Code == code && b.IsActive, ct)) return $"Thương hiệu {code} không có trong danh mục.";
        }
        if (!string.IsNullOrWhiteSpace(r.ConsentPurposeCode))
        {
            var p = r.ConsentPurposeCode.Trim().ToUpperInvariant();
            if (!await _context.PrvConsentPurposes.AnyAsync(x => x.Code == p, ct)) return $"Mục đích đồng ý {p} không tồn tại.";
        }
        if (r.AllowSmsFallback && r.FallbackTemplateId is { } fb
            && !await _context.CommTemplates.AnyAsync(t => t.Id == fb && t.Channel == CommChannels.Sms && t.Status == CommTemplate.Statuses.Active, ct))
            return "Mẫu dự phòng phải là mẫu SMS đang dùng.";
        return null;
    }

    private async Task<bool> HasAsync(string permission, CancellationToken ct) =>
        _currentUser.IsAdmin || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, permission, ct));

    private static List<ErrorDetail> ToDetails(IEnumerable<string> errors) =>
        errors.Select(e => new ErrorDetail { Field = "body", Message = e }).ToList();

    private static Dictionary<string, string?> ToValues(CommPreviewContextRow r) => new()
    {
        ["lead.fullName"] = r.LeadFullName,
        ["lead.code"] = r.LeadCode,
        ["student.fullName"] = r.StudentFullName,
        ["contact.fullName"] = r.ContactFullName,
        ["owner.fullName"] = r.OwnerFullName,
        ["owner.phone"] = r.OwnerPhone,
        ["branch.name"] = r.BranchName,
        ["branch.address"] = r.BranchAddress,
        ["program.name"] = r.ProgramName,
        ["intake.name"] = r.IntakeName,
        ["intake.startDate"] = r.IntakeStartDate?.ToString("dd/MM/yyyy"),
        ["opportunity.code"] = r.OpportunityCode,
        ["followUp.dateTime"] = r.FollowUpAtUtc is { } f
            ? TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(f, DateTimeKind.Utc),
                ShdOneErp.Application.Common.Scheduling.CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time")).ToString("HH:mm dd/MM/yyyy")
            : null
    };
}
