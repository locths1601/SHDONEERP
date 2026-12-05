/**
 * Điểm vào của module chấm công cho phần còn lại của ứng dụng.
 * Cấu trúc: `shared/` (dùng chung) + mỗi khu vực một thư mục (`setup/`, `schedule/`, …) tự đăng ký tuyến và mục menu
 * bằng `area.ts` — xem `shared/areaContract.ts` và `registry.ts`. Khu vực mới KHÔNG cần sửa file này.
 */
export { TA_AREAS, TA_ROUTES, taNavEntries } from './registry';
export type { TaNavEntry, TaRoute } from './registry';
export type { TaArea, TaNavGroupKey, TaScreen, TaScreenNav } from './shared';

// Barrel của TA-1 (giữ nguyên cho các import hiện có).
export { TaSetupPage } from './setup/pages/TaSetupPage';
export { TaSchedulePage } from './schedule/pages/TaSchedulePage';
export { TA_CATALOGS } from './setup/catalogs';
export * from './shared/utils/timeOffset';
export type * from './types';
