/** Mã quyền Văn phòng số dùng ở frontend (seed ở migration 20261210_0196). */
export const EOFFICE_PERMISSIONS = {
  settingManage: 'eoffice.setting.manage',
  newsfeedView: 'eoffice.newsfeed_post.view',
  newsfeedCreate: 'eoffice.newsfeed_post.create',
  newsfeedApprove: 'eoffice.newsfeed_post.approve',
  newsfeedManage: 'eoffice.newsfeed_post.manage',
  meetingView: 'eoffice.meeting.view',
  meetingCreate: 'eoffice.meeting.create',
  meetingRoomManage: 'eoffice.meeting_room.manage',
} as const;

/** Mở được Văn bản đến / Văn bản đi (dùng chung cho menu và route). */
export const INCOMING_DOC_ACCESS = ['eoffice.incoming_doc.view', 'eoffice.incoming_doc.create', 'eoffice.incoming_doc.edit', 'eoffice.incoming_doc.approve'];
export const OUTGOING_DOC_ACCESS = ['eoffice.outgoing_doc.view', 'eoffice.outgoing_doc.create', 'eoffice.outgoing_doc.edit', 'eoffice.outgoing_doc.approve', 'eoffice.outgoing_doc.manage'];
/** Mở được Tổng quan: có quyền ở ít nhất một phân hệ có ô đếm (khớp EOfficeOverviewController). */
export const OVERVIEW_ACCESS = ['eoffice.meeting.view', 'eoffice.newsfeed_post.view', 'eoffice.stationery_request.view', ...INCOMING_DOC_ACCESS, ...OUTGOING_DOC_ACCESS];

export const EOFFICE_ROUTES = {
  overview: '/eoffice/overview',
  settings: '/eoffice/settings',
  newsfeed: '/eoffice/newsfeed',
  newsfeedReview: '/eoffice/newsfeed/review',
  calendar: '/eoffice/calendar',
  stationery: '/eoffice/stationery',
  incoming: '/eoffice/incoming',
  outgoing: '/eoffice/outgoing',
} as const;

export const DEFAULT_ROOM_BOOKING_START_MINUTES = 7 * 60;
export const DEFAULT_ROOM_BOOKING_END_MINUTES = 20 * 60;
export const UNIT_ABBREVIATION_MAX_LENGTH = 20;
/** Cùng quy tắc với backend: chữ không dấu, số, "-" hoặc "_", bắt đầu bằng chữ hoặc số. */
export const UNIT_ABBREVIATION_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/;
