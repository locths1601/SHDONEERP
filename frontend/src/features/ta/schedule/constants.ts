import { TA_REFERENCE_ERROR_CODES } from '../shared';
import type { TaOverrideSource, TaResolvedSource, TaScheduleScopeType } from './types';

export const TA_SCHEDULE_VIEW_PERMISSION = 'ta.schedule.view';
export const TA_SCHEDULE_EDIT_PERMISSION = 'ta.schedule.edit';

/** Mã lỗi backend mà form gán lịch / đổi ca tự hiển thị trong ngăn kéo (không bật thêm toast). */
export const TA_SCHEDULE_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  ...TA_REFERENCE_ERROR_CODES,
  'SCHEDULE_OVERLAP',
  'SCOPE_ID_REQUIRED',
  'INVALID_DATE_RANGE',
]);

export const SCOPE_TYPE_LABELS: Record<TaScheduleScopeType, string> = {
  Global: 'Toàn tập đoàn',
  LegalEntity: 'Pháp nhân',
  Branch: 'Chi nhánh',
  OrgUnit: 'Đơn vị',
  Employee: 'Nhân viên',
};

export const SCOPE_TYPE_OPTIONS = (['Employee', 'OrgUnit', 'Branch', 'LegalEntity', 'Global'] as TaScheduleScopeType[]).map(
  (v) => ({ value: v, label: SCOPE_TYPE_LABELS[v] })
);

export const OVERRIDE_SOURCE_LABELS: Record<TaOverrideSource, string> = {
  Manual: 'Thủ công',
  Import: 'Nhập Excel',
  MissionWeekend: 'Công tác cuối tuần',
};

/** Nhãn ngắn nguồn lịch (lưới / lịch tháng). */
export const RESOLVED_SOURCE_LABELS: Record<TaResolvedSource, { short: string; long: string }> = {
  DailyOverride: { short: 'Đổi ca', long: 'Đổi ca theo ngày' },
  Employee: { short: 'NV', long: 'Gán theo nhân viên' },
  OrgUnit: { short: 'Đơn vị', long: 'Gán theo đơn vị' },
  Branch: { short: 'CN', long: 'Gán theo chi nhánh' },
  LegalEntity: { short: 'PN', long: 'Gán theo pháp nhân' },
  Global: { short: 'Chung', long: 'Lịch chung tập đoàn' },
  None: { short: 'Chưa gán', long: 'Chưa gán lịch' },
};

export const MAX_BULK_EMPLOYEES = 200;
export const MAX_RANGE_DAYS = 62;
