import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Hợp đồng đăng ký của một KHU VỰC chấm công (thiết lập, lịch làm việc, log, bảng công, đơn từ, quỹ phép, kỳ công,
 * "công của tôi"…). Mỗi khu vực là một thư mục `features/ta/<khu vực>/` có file `area.ts`:
 *
 *   export default defineTaArea({
 *     key: 'logs',
 *     screens: [{ path: 'ta/logs', permission: 'ta.log.view', page: TaLogPage,
 *                 nav: { group: 'ta', order: 40, label: 'Log chấm công', icon: Fingerprint, keywords: '…' } }],
 *   });
 *
 * `features/ta/registry.ts` tự nạp mọi `area.ts`; App.tsx dựng tuyến và navigation.tsx dựng menu từ đó —
 * thêm khu vực KHÔNG phải sửa App.tsx, navigation.tsx hay file của khu vực khác.
 */

/** Nhóm menu mà TA được thêm mục: 'ta' = "Chấm công (TA)" (phân hệ Nhân sự), 'me' = "Của tôi" (màn tự phục vụ). */
export type TaNavGroupKey = 'ta' | 'me';

export interface TaScreenNav {
  group: TaNavGroupKey;
  /**
   * Thứ tự trong nhóm, tăng dần. Nhóm 'ta' dùng đúng `SortOrder` của `System_Features` (migration 0099):
   * timecards 10 · periods 20 · requests 30 · logs 40 · schedule 50 · leave-balance 60 · setup 70.
   */
  order: number;
  label: string;
  icon: LucideIcon;
  /** Từ khoá phụ (không dấu) cho ô tìm nhanh chức năng. */
  keywords?: string;
}

export interface TaScreen {
  /** Đường dẫn tuyến trong khung ứng dụng, không có "/" đầu: 'ta/setup'. Mục menu (nếu có) trỏ tới `/${path}`. */
  path: string;
  /** Quyền xem — dùng cho cả `RequireAuth` của tuyến lẫn điều kiện hiện mục menu. null = mọi người đã đăng nhập. */
  permission: string | null;
  page: ComponentType;
  /** Bỏ trống với màn không có mục menu (vd. màn chi tiết). */
  nav?: TaScreenNav;
}

export interface TaArea {
  /** Trùng tên thư mục của khu vực. */
  key: string;
  screens: TaScreen[];
}

export const defineTaArea = (area: TaArea): TaArea => area;
