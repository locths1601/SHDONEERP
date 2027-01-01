using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Application.Modules.EOffice.Shared;

/// <summary>
/// Mã quyền Văn phòng số (rule 40, seed ở migration 20261210_0196) và kiểm tra quyền theo pháp nhân ở tầng service.
/// Policy của endpoint chỉ là cổng ngoài; service luôn kiểm tra lại quyền tại đúng pháp nhân của bản ghi.
/// </summary>
public static class EOfficePermissions
{
    public const string Module = "EOFFICE";

    public const string SettingManage = "eoffice.setting.manage";

    public const string NewsfeedView = "eoffice.newsfeed_post.view";
    public const string NewsfeedCreate = "eoffice.newsfeed_post.create";
    public const string NewsfeedApprove = "eoffice.newsfeed_post.approve";
    public const string NewsfeedManage = "eoffice.newsfeed_post.manage";

    // Lịch công tác (giữ mã eoffice.meeting.* đã seed ở 0196; tên hiển thị đổi ở 0199).
    public const string MeetingView = "eoffice.meeting.view";
    public const string MeetingCreate = "eoffice.meeting.create";
    public const string MeetingEdit = "eoffice.meeting.edit";
    public const string MeetingManage = "eoffice.meeting.manage";
    public const string MeetingPublish = "eoffice.meeting.publish";
    public const string MeetingDelegate = "eoffice.meeting.delegate";
    public const string MeetingRoomManage = "eoffice.meeting_room.manage";

    // Hành chính — văn phòng phẩm (seed ở 0196).
    public const string StationeryRequestView = "eoffice.stationery_request.view";
    public const string StationeryRequestCreate = "eoffice.stationery_request.create";
    public const string StationeryRequestApprove = "eoffice.stationery_request.approve";
    public const string StationeryManage = "eoffice.stationery.manage";
    public const string StationeryImport = "eoffice.stationery.import";
    public const string StationeryExport = "eoffice.stationery.export";

    // Văn thư (EO-02..08)
    public const string IncomingDocView = "eoffice.incoming_doc.view";
    public const string IncomingDocCreate = "eoffice.incoming_doc.create";
    public const string IncomingDocEdit = "eoffice.incoming_doc.edit";
    public const string IncomingDocApprove = "eoffice.incoming_doc.approve";
    public const string IncomingDocExport = "eoffice.incoming_doc.export";
    public const string ConfidentialDocView = "eoffice.confidential_doc.view";
    public const string OutgoingDocView = "eoffice.outgoing_doc.view";
    public const string OutgoingDocCreate = "eoffice.outgoing_doc.create";
    public const string OutgoingDocEdit = "eoffice.outgoing_doc.edit";
    public const string OutgoingDocApprove = "eoffice.outgoing_doc.approve";
    public const string OutgoingDocManage = "eoffice.outgoing_doc.manage";
    public const string OutgoingDocExport = "eoffice.outgoing_doc.export";

    /// <summary>
    /// Fail-closed: chưa đăng nhập → không có quyền. Có <paramref name="legalEntityId"/> → cần quyền tại pháp nhân đó;
    /// <c>null</c> → cần quyền ở phạm vi toàn hệ thống (Global).
    /// </summary>
    public static Task<bool> HasAsync(IPermissionResolver permissionResolver, Guid? userId, string permissionCode, Guid? legalEntityId,
        CancellationToken ct = default)
    {
        if (!userId.HasValue) return Task.FromResult(false);
        return legalEntityId.HasValue
            ? permissionResolver.HasPermissionAsync(userId.Value, permissionCode, legalEntityId.Value, cancellationToken: ct)
            : permissionResolver.HasGlobalPermissionAsync(userId.Value, permissionCode, ct);
    }
}
