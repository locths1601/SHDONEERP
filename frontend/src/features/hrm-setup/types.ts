import type { ReactNode } from 'react';

/**
 * Danh mục thiết lập nhân sự (HRM-SETUP-001 / S1).
 * Khớp với backend: api/v1/hrm/setup/{catalogKey}
 */
export type HrmSetupCatalogKey =
  | 'employee-statuses'
  | 'employment-types'
  | 'contract-types'
  | 'contract-amendment-types'
  | 'termination-reason-groups'
  | 'termination-reasons'
  | 'generations'
  | 'age-bands'
  | 'job-families'
  | 'jobs'
  | 'position-types'
  | 'pay-components';

export interface HrmSetupItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  /** Chỉ có ở danh mục có phạm vi: null = dùng chung tập đoàn. */
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  isGroupWide?: boolean;
  rowVersionBase64: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  /** Thuộc tính riêng từng danh mục. */
  [attribute: string]: unknown;
}

export interface HrmSetupListFilter {
  legalEntityId?: string;
  includeInactive: boolean;
  searchTerm?: string;
}

/** 'lookup' = chọn một mục đang dùng của danh mục khác (vd. nhóm lý do, nhóm chức danh), lọc theo phạm vi. */
export type HrmSetupFieldType = 'boolean' | 'number' | 'text' | 'select' | 'lookup';

export interface HrmSetupFieldOption {
  value: string;
  label: string;
}

export interface HrmSetupFieldDef {
  key: string;
  label: string;
  type: HrmSetupFieldType;
  helper?: string;
  required?: boolean;
  options?: HrmSetupFieldOption[];
  /** Danh mục nguồn khi type = 'lookup'. */
  lookupCatalog?: HrmSetupCatalogKey;
  /** Lookup không bắt buộc: nhãn của lựa chọn trống (vd. "Mọi chức vụ"). */
  emptyLabel?: string;
  defaultValue: unknown;
  min?: number;
  max?: number;
  /** Ẩn trường khi điều kiện trả về false (vd. số ngày thử việc chỉ hiện khi là HĐ thử việc). */
  visibleWhen?: (values: Record<string, unknown>) => boolean;
  /** Mốc pháp lý chưa được Pháp chế xác nhận — hiển thị nhãn TBD. */
  pendingLegalConfirmation?: boolean;
}

export interface HrmSetupColumnDef {
  key: string;
  label: string;
  width?: string;
  render: (item: HrmSetupItem) => ReactNode;
}

export interface HrmSetupCatalogDef {
  key: HrmSetupCatalogKey;
  label: string;
  shortLabel: string;
  /** Nhãn nút / tiêu đề form tạo mới, viết đúng hoa thường (không tự hạ chữ viết tắt). */
  createLabel: string;
  /** Ví dụ mã hiển thị làm placeholder ô Mã. */
  codeExample: string;
  description: string;
  /** true = có phạm vi pháp nhân (DEC-ORG-01); false = chỉ dùng chung tập đoàn. */
  scoped: boolean;
  /** Quyền quản trị riêng của danh mục (mặc định hrm.setup_catalog.manage). */
  managePermission?: string;
  fields: HrmSetupFieldDef[];
  columns: HrmSetupColumnDef[];
  /** Kiểm tra chéo trên form trước khi gửi (ngoài kiểm tra ở backend). */
  validate?: (values: Record<string, unknown>) => Record<string, string>;
}
