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
