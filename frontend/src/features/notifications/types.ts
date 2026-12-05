/** FND-NTF / CRM-FEAT-16 — trung tâm thông báo (CRM Phase B — B1). */

export type NotificationSeverity = 'Info' | 'Warning' | 'Critical';
export type NotificationChannel = 'InApp' | 'Email' | 'Digest';

export const NOTIFICATION_PERMISSIONS = {
  /** Danh mục sự kiện thông báo (SCR-SYS-NTF). Hộp thư / tùy chọn: mọi người dùng đăng nhập. */
  manage: 'system.notification.manage',
} as const;

export interface NotificationItemDto {
  id: string;
  eventCode: string;
  module: string;
  title: string;
  body: string;
  deepLink?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  severity: NotificationSeverity | string;
  isRead: boolean;
  isArchived: boolean;
  createdAtUtc: string;
  readAtUtc?: string | null;
}

/** PagedResult chuẩn của backend (`items, page, pageSize, totalItems, totalPages`). */
export interface NotificationPage {
  items: NotificationItemDto[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface NotificationQuery {
  unreadOnly?: boolean;
  archived?: boolean;
  module?: string | null;
  severity?: string | null;
  pageNumber?: number;
  pageSize?: number;
}

export interface NotificationCountsDto {
  unread: number;
  unreadCritical: number;
}

export interface NotificationPreferenceRowDto {
  eventCode: string;
  module: string;
  name: string;
  severity: NotificationSeverity | string;
  isMandatory: boolean;
  /** Danh sách kênh mặc định, phân cách dấu phẩy: "InApp,Email". */
  defaultChannels: string;
  /** null = theo mặc định của sự kiện. */
  inApp: boolean | null;
  email: boolean | null;
}

export interface NotificationPreferencesDto {
  events: NotificationPreferenceRowDto[];
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  digestEnabled: boolean;
  digestTime: string;
}

export interface NotificationEventDefinitionDto {
  id: string;
  code: string;
  module: string;
  name: string;
  severity: NotificationSeverity | string;
  isMandatory: boolean;
  defaultChannels: string;
  titleTemplate: string;
  bodyTemplate: string;
  deepLinkTemplate?: string | null;
  escalateAfterMinutes?: number | null;
  isActive: boolean;
  sentLast7Days: number;
  rowVersion?: string | null;
}

export type InboxTab = 'unread' | 'all' | 'archived';

// ------------------------------------------------------------------ nhật ký gửi (SCR-SYS-NTF — tab "Nhật ký gửi")

export type NotificationDeliveryStatus = 'Sent' | 'Skipped' | 'Pending' | 'Failed';

/** Một lần gửi thông báo tới một người nhận qua một kênh (`GET /system/notification-deliveries`). */
export interface NotificationDeliveryDto {
  id: string;
  notificationId: string;
  eventCode: string;
  eventName: string;
  title: string;
  recipientUserId: string;
  recipientName: string;
  channel: NotificationChannel | string;
  status: NotificationDeliveryStatus | string;
  /** Lý do bỏ qua / hoãn, có thể ghép bằng ";" — vd. "QuietHours;Digest". */
  skipReason: string | null;
  /** 0 = gửi gốc, 1 = đã leo thang tới quản lý. */
  escalationLevel: number;
  isRead: boolean;
  attemptedAtUtc: string;
}

export interface NotificationDeliveryPage {
  items: NotificationDeliveryDto[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface NotificationDeliveryQuery {
  eventCode?: string | null;
  channel?: string | null;
  status?: string | null;
  searchTerm?: string | null;
  /** yyyy-MM-dd (giờ địa phương). Bỏ trống cả hai → backend mặc định 7 ngày qua. */
  fromDate?: string | null;
  toDate?: string | null;
  pageNumber?: number;
  pageSize?: number;
}
