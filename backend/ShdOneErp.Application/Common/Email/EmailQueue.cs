using System.Net;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Common.Email;

/// <summary>
/// Xếp email vào hàng đợi <c>Sys_EmailMessages</c> — chỉ thêm vào DbContext, KHÔNG lưu: mail được ghi cùng giao dịch với nghiệp vụ
/// (nghiệp vụ lỗi thì mail không đi). Job nền <c>EmailDispatchHostedService</c> gửi và thử lại.
/// </summary>
public interface IEmailQueue
{
    /// <summary>Gửi cho một người dùng: lấy email tài khoản, không có thì email liên hệ trên hồ sơ nhân sự.</summary>
    Task EnqueueToUserAsync(Guid userId, EmailContent content, CancellationToken ct = default);
    /// <summary>Gửi cho nhân sự: ưu tiên email tài khoản đăng nhập, sau đó email liên hệ trên hồ sơ.</summary>
    Task EnqueueToEmployeeAsync(Guid employeeId, EmailContent content, CancellationToken ct = default);
}

public sealed record EmailContent(string Subject, string BodyHtml, string Category, string? RelatedEntityType = null, Guid? RelatedEntityId = null);

public class EmailQueue : IEmailQueue
{
    private readonly IShdOneErpDbContext _context;

    public EmailQueue(IShdOneErpDbContext context) => _context = context;

    public async Task EnqueueToUserAsync(Guid userId, EmailContent content, CancellationToken ct = default)
    {
        var user = await _context.Users.AsNoTracking().Where(u => u.Id == userId)
            .Select(u => new { u.Email, u.FullName }).FirstOrDefaultAsync(ct);
        var address = user?.Email;
        if (string.IsNullOrWhiteSpace(address))
        {
            var employeeId = await _context.Employees.AsNoTracking().Where(e => e.UserId == userId).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
            if (employeeId.HasValue) address = await ContactEmailAsync(employeeId.Value, ct);
        }
        Add(address, user?.FullName, userId, content);
    }

    public async Task EnqueueToEmployeeAsync(Guid employeeId, EmailContent content, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId)
            .Select(e => new { e.UserId, e.PartyId }).FirstOrDefaultAsync(ct);
        if (employee == null) return;
        string? address = null, name = null;
        if (employee.UserId.HasValue)
        {
            var user = await _context.Users.AsNoTracking().Where(u => u.Id == employee.UserId.Value)
                .Select(u => new { u.Email, u.FullName }).FirstOrDefaultAsync(ct);
            address = user?.Email;
            name = user?.FullName;
        }
        if (string.IsNullOrWhiteSpace(address)) address = await ContactEmailAsync(employeeId, ct);
        if (name == null)
        {
            var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == employee.PartyId)
                .Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
            name = p == null ? null : $"{p.LastName} {p.FirstName}".Trim();
        }
        Add(address, name, employee.UserId, content);
    }

    private async Task<string?> ContactEmailAsync(Guid employeeId, CancellationToken ct)
    {
        var partyId = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => e.PartyId).FirstAsync(ct);
        return await _context.PartyContactMethods.AsNoTracking()
            .Where(c => c.PartyId == partyId && c.ContactType == ShdOneErp.Domain.Enums.ContactType.Email)
            .OrderByDescending(c => c.IsPrimary).Select(c => c.Value).FirstOrDefaultAsync(ct);
    }

    private void Add(string? address, string? name, Guid? userId, EmailContent c) =>
        _context.EmailMessages.Add(new EmailMessage(address, name, userId, c.Subject, EmailLayout.Wrap(c.Subject, c.BodyHtml), c.Category,
            c.RelatedEntityType, c.RelatedEntityId));
}

/// <summary>Khung HTML chung cho mọi email hệ thống.</summary>
public static class EmailLayout
{
    public static string Encode(string? s) => WebUtility.HtmlEncode(s ?? string.Empty);

    public static string Wrap(string title, string bodyHtml) => $"""
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;max-width:640px">
          <div style="background:#1f3864;color:#fff;padding:12px 16px;font-weight:bold">SHD OneERP</div>
          <div style="padding:16px;border:1px solid #e2e8f0;border-top:0">
            <h2 style="font-size:16px;margin:0 0 12px">{Encode(title)}</h2>
            {bodyHtml}
            <p style="margin-top:24px;font-size:12px;color:#64748b">Email gửi tự động từ hệ thống SHD OneERP — vui lòng không trả lời email này.</p>
          </div>
        </div>
        """;

    /// <summary>Bảng 2 cột nhãn / giá trị.</summary>
    public static string Facts(params (string Label, string? Value)[] rows) =>
        "<table style=\"border-collapse:collapse;margin:8px 0\">" +
        string.Concat(rows.Where(r => !string.IsNullOrWhiteSpace(r.Value)).Select(r =>
            $"<tr><td style=\"padding:4px 12px 4px 0;color:#64748b\">{Encode(r.Label)}</td><td style=\"padding:4px 0\"><b>{Encode(r.Value)}</b></td></tr>")) +
        "</table>";

    public static string Button(string text, string url) =>
        $"<p><a href=\"{Encode(url)}\" style=\"display:inline-block;background:#2563eb;color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none\">{Encode(text)}</a></p>";
}
