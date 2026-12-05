/**
 * Giá trị đại diện cho lựa chọn "không chọn pháp nhân" trong các ô chọn.
 * Không dùng chuỗi rỗng vì Select dùng chung coi '' là chưa chọn và hiển thị placeholder.
 */
export const GROUP_WIDE_SCOPE = '__GROUP_WIDE__';
export const ALL_SCOPES = '__ALL_SCOPES__';

export const HRM_SETUP_MANAGE_PERMISSION = 'hrm.setup_catalog.manage';

/** Mã lỗi backend gắn được vào một trường cụ thể — form hiển thị dưới ô, không bật thêm toast. */
export const FIELD_ERROR_CODES: ReadonlySet<string> = new Set(['DUPLICATE_CODE', 'RANGE_OVERLAP']);
