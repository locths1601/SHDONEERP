import { CalendarDays } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_SCHEDULE_VIEW_PERMISSION } from './constants';
import { TaSchedulePage } from './pages/TaSchedulePage';

/** TA-1: Lịch làm việc (gán lịch tuần theo phạm vi, đổi ca theo ngày, bảng phân ca, lịch của nhân viên). */
export default defineTaArea({
  key: 'schedule',
  screens: [
    {
      path: 'ta/schedule',
      permission: TA_SCHEDULE_VIEW_PERMISSION,
      page: TaSchedulePage,
      nav: {
        group: 'ta',
        order: 50,
        label: 'Lịch làm việc',
        icon: CalendarDays,
        keywords: 'lich lam viec gan lich mau tuan doi ca theo ngay lich nhan vien schedule shift',
      },
    },
  ],
});
