/**
 * Phần CÔNG KHAI của khu vực Log chấm công cho các khu vực TA khác (vd. "Công của tôi" cần biết nhân viên có được
 * check-in trên web không). Khu vực khác chỉ import từ `'../logs'`, không import file nội bộ.
 */
export type * from './types';
export * from './constants';
export * from './services/taLogService';
export * from './hooks/useTaLogs';
