/**
 * Phần CÔNG KHAI của khu vực Thiết lập cho các khu vực TA khác (lịch làm việc, đơn từ, bảng công… cần đọc ca,
 * mẫu ngày, mẫu tuần, loại nghỉ). Khu vực khác chỉ import từ `'../setup'`, không import file nội bộ của thư mục này.
 */
export type * from './types';
export * from './constants';
export * from './services/taSetupService';
export * from './hooks/useTaSetup';
export * from './utils/weeklyPattern';
export * from './components/SetupBadges';
export * from './components/WeekChips';
