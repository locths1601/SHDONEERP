import { CalendarCheck } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_TIMECARD_VIEW_PERMISSION } from './constants';
import { TaTimecardPage } from './pages/TaTimecardPage';

/** T11: Bảng công — xem kết quả tính công từng ngày của một nhân viên và chạy lại bộ tính công. */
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
  ],
});
