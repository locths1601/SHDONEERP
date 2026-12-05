using System.Security.Cryptography;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tính lại bảng công khi đơn được quyết định (T20, spec §5.2). Nguồn: sự kiện mà nhân duyệt ghi vào outbox cùng transaction với việc
/// đổi trạng thái đơn — <see cref="TaRequestApprovedEvent"/> (duyệt) và <see cref="TaRequestCancelledAfterApprovalEvent"/> (hủy đơn đã
/// duyệt), phát từ <c>TaRequestBase.MarkApproved / MarkCancelled</c>. Không sửa nhân duyệt: chỉ đăng ký nghe hai sự kiện đó.
///
/// Mỗi sự kiện → lần chạy hệ thống trigger <c>RequestApproved</c> cho đúng nhân viên, pháp nhân và khoảng ngày của đơn, cắt thành
/// đoạn tối đa 62 ngày (giới hạn một lần gọi engine). Lần chạy không có người yêu cầu: worker (T17) chạy dưới tài khoản dịch vụ tính công.
/// Mọi loại đơn (Leave, Mission, Ot, LateEarly, Explanation) đều kích hoạt — phase của engine nào đọc loại đơn nào là việc của engine.
///
/// Idempotent theo <see cref="TaRequestDomainEvent.EventId"/>: Id của lần chạy được suy ra từ EventId + số thứ tự đoạn, nên outbox xử lý
/// lại cùng sự kiện (thử lại sau lỗi, hai instance) không tạo lần chạy thứ hai.
/// </summary>
public sealed class TaTimecardRequestRecalculationHandler :
    IEventHandler<TaRequestApprovedEvent>,
    IEventHandler<TaRequestCancelledAfterApprovalEvent>
{
    private readonly ITaCalcRunQueue _queue;

    public TaTimecardRequestRecalculationHandler(ITaCalcRunQueue queue) => _queue = queue;

    public Task HandleAsync(TaRequestApprovedEvent domainEvent, CancellationToken cancellationToken = default)
        => QueueAsync(domainEvent, cancellationToken);

    public Task HandleAsync(TaRequestCancelledAfterApprovalEvent domainEvent, CancellationToken cancellationToken = default)
        => QueueAsync(domainEvent, cancellationToken);

    private async Task QueueAsync(TaRequestDomainEvent e, CancellationToken ct)
    {
        var chunk = 0;
        for (var from = e.FromDate; from <= e.ToDate; from = from.AddDays(TaCalcRunService.MaxDays), chunk++)
        {
            var to = from.AddDays(TaCalcRunService.MaxDays - 1);
            if (to > e.ToDate) to = e.ToDate;
            await _queue.EnqueueSystemRunAsync(TaCalcTriggers.RequestApproved, e.LegalEntityId, new[] { e.EmployeeId }, from, to,
                RunId(e.EventId, chunk), ct);
        }
    }

    /// <summary>Id cố định của đoạn thứ <paramref name="chunk"/> của một sự kiện: 16 byte đầu của SHA-256(EventId ‖ chunk).</summary>
    internal static Guid RunId(Guid eventId, int chunk)
    {
        Span<byte> input = stackalloc byte[20];
        eventId.TryWriteBytes(input);
        BitConverter.TryWriteBytes(input[16..], chunk);
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(input, hash);
        return new Guid(hash[..16]);
    }
}
