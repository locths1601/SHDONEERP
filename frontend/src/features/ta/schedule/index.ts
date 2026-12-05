/**
 * Phần CÔNG KHAI của khu vực Lịch làm việc cho các khu vực TA khác (bảng công, đơn từ… cần lịch đã resolve của
 * nhân viên, quy tắc công lễ, nhãn nguồn lịch). Khu vực khác chỉ import từ `'../schedule'`, không import file nội bộ.
 */
export type * from './types';
export * from './constants';
export * from './services/taScheduleService';
export * from './hooks/useTaSchedule';
export * from './utils/schedule';
export * from './components/ScheduleBadges';
