/**
 * Điểm vào DUY NHẤT của phần dùng chung trong module chấm công. Mọi khu vực (`features/ta/<khu vực>/`) import từ
 * `'../shared'` / `'../../shared'`, không import sâu vào `shared/...` và không import file nội bộ của khu vực khác.
 * File trong `shared/` không được import ngược lại khu vực nào (kiểm ở `__tests__/boundaries.test.ts`).
 */

// Đăng ký khu vực (tuyến + mục menu)
export * from './areaContract';

// Kiểu & hằng dùng chung
export type * from './types';
export * from './constants';

// Thành phần giao diện
export * from './components/TaBadges';
export * from './components/TaMutationBanner';
export * from './components/ConfirmConflictNote';
export * from './components/EmployeePicker';
export * from './components/formParts';

// Hook
export * from './hooks/useDrawerInitialFocus';
export * from './hooks/useRowConfirm';

// Hàm thuần
export * from './utils/dates';
export * from './utils/timeOffset';
export * from './utils/format';
export * from './utils/errors';
export * from './utils/errorToast';
export * from './utils/serverSort';
export * from './utils/excelTooltip';
