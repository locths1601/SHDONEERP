import { CalendarCheck } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_CALC_RUNS_PATH, TA_TIMECARD_MANAGE_PERMISSION, TA_TIMECARD_VIEW_PERMISSION } from './constants';
import { TaCalcRunsPage } from './pages/TaCalcRunsPage';
import { TaTimecardPage } from './pages/TaTimecardPage';

/** Bảng công (T11, T16) và lần tính công — tính lại nền + danh sách lần chạy (T17, màn không có mục menu, mở từ Bảng công). */
export default defineTaArea({
  key: 'timecard',
  screens: [
    {
      path: 'ta/timecards',
      permission: TA_TIMECARD_VIEW_PERMISSION,
      page: TaTimecardPage,
      nav: {
        group: 'ta',
        order: 10,
        label: 'Bảng công',
        icon: CalendarCheck,
        keywords: 'bang cong tinh cong tinh lai cham cong timecard',
      },
    },
    { path: TA_CALC_RUNS_PATH, permission: TA_TIMECARD_MANAGE_PERMISSION, page: TaCalcRunsPage },
  ],
});
