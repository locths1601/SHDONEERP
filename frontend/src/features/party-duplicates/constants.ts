import type { DuplicateContext, DuplicateCriterion, DuplicatePersonGroup } from './types';

export const CRITERION_LABELS: Record<DuplicateCriterion, string> = {
  IdNumber: 'CCCD / Hộ chiếu',
  FullName: 'Họ tên',
  DateOfBirth: 'Ngày sinh',
  BirthYear: 'Năm sinh',
  Phone: 'SĐT',
  Email: 'Email',
};

export const CONTEXT_LABELS: Record<DuplicateContext, string> = {
  HRM_ONBOARD: 'Tiếp nhận nhân sự',
  HRM_EDIT: 'Sửa hồ sơ nhân sự',
  CRM_LEAD_INGEST: 'Nhập lead từ form / API',
  CRM_LEAD_CREATE: 'Tạo lead thủ công',
  CRM_PARTICIPANT: 'Người trong gia đình (CRM)',
  CRM_CONVERT: 'Tạo hồ sơ người khi chốt cơ hội',
};

/** Phân hệ của ngữ cảnh — để lọc danh sách quy tắc. */
export const CONTEXT_MODULE: Record<DuplicateContext, 'HRM' | 'CRM'> = {
  HRM_ONBOARD: 'HRM',
  HRM_EDIT: 'HRM',
  CRM_LEAD_INGEST: 'CRM',
  CRM_LEAD_CREATE: 'CRM',
  CRM_PARTICIPANT: 'CRM',
  CRM_CONVERT: 'CRM',
};

export const GROUP_LABELS: Record<DuplicatePersonGroup, string> = {
  EmployeeActive: 'Nhân sự đang làm',
  EmployeeFormer: 'Nhân sự đã nghỉ',
  Student: 'Học viên',
  Parent: 'Người thân / phụ huynh',
  Other: 'Người khác',
  CrmLead: 'Lead cùng khối (đang mở)',
  CrmLeadOtherBU: 'Lead khối khác',
};

/** Nhóm tìm là lead CRM (có mốc tương tác → tiêu chí được kèm cửa sổ "trong N ngày"). */
export const CRM_LEAD_GROUPS: readonly DuplicatePersonGroup[] = ['CrmLead', 'CrmLeadOtherBU'];

/** Tiêu chí được kèm cửa sổ thời gian khi tìm trong lead CRM. */
export const WINDOWABLE_CRITERIA: readonly DuplicateCriterion[] = ['Phone', 'Email'];

export const MAX_WINDOW_DAYS = 3650;

export const OVERRIDE_PERMISSION_OPTIONS = [
  { value: '', label: 'Không ai được vượt' },
  { value: 'party.duplicate.override', label: 'Quản trị dữ liệu' },
  { value: 'hrm.employee.duplicate_override', label: 'HR trưởng pháp nhân' },
  { value: 'crm.duplicate.override', label: 'Trưởng nhóm CRM' },
];

export const DUPLICATE_ERROR_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_BLOCKED',
  'DUPLICATE_UNCONFIRMED',
  'DUPLICATE_REASON_REQUIRED',
]);
