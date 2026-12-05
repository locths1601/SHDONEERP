import { CalendarClock } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_PERIOD_VIEW_PERMISSION } from './constants';
import { TaPeriodsPage } from './pages/TaPeriodsPage';

/** TA-5 (T30): Kỳ công — danh sách theo pháp nhân, tạo kỳ, chuyển trạng thái, khóa và mở lại. */
export default defineTaArea({
  key: 'periods',
  screens: [
    {
      // Không có mã quyền xem kỳ riêng: xem bằng quyền xem bảng công (Q-PERM-1, TBD – default applied).
      path: 'ta/periods',
      permission: TA_PERIOD_VIEW_PERMISSION,
      page: TaPeriodsPage,
      nav: {
        group: 'ta',
        order: 20,
        label: 'Kỳ công',
        icon: CalendarClock,
        keywords: 'ky cong khoa ky mo lai ky xac nhan cong duyet bang cong period lock',
      },
    },
  ],
});
