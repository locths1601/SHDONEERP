/**
 * Barrel cũ của TA-1 (thiết lập + lịch làm việc) — giữ để các import `features/ta/types` và `@/features/ta` hiện có không gãy.
 * Khu vực MỚI không thêm vào đây: kiểu nằm ở `<khu vực>/types.ts` và xuất qua `<khu vực>/index.ts`.
 */
export type * from './shared/types';
export type * from './setup/types';
export type * from './schedule/types';
