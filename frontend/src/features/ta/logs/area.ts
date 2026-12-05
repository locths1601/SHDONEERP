import { CalendarCheck, Fingerprint } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LOG_VIEW_PERMISSION } from './constants';
import { MyAttendancePage } from './pages/MyAttendancePage';
import { TaLogPage } from './pages/TaLogPage';

/** TA-2: Log chấm công (hồ sơ chấm công, log, nhập tệp; thiết bị ở ticket sau) + "Công của tôi" (chấm công web, T07). */
export default defineTaArea({
  key: 'logs',
  screens: [
    {
      path: 'ta/logs',
      permission: TA_LOG_VIEW_PERMISSION,
      page: TaLogPage,
      nav: {
        group: 'ta',
        order: 40,
        label: 'Log chấm công',
        icon: Fingerprint,
        keywords: 'log cham cong ho so cham cong ma cham cong may cham cong check-in web mobile mien cham cong attendance',
      },
    },
    {
      // Tự phục vụ: mọi người đã đăng nhập; backend lấy nhân viên từ tài khoản.
      path: 'me/attendance',
      permission: null,
      page: MyAttendancePage,
      nav: {
        group: 'me',
        order: 10,
        label: 'Công của tôi',
        icon: CalendarCheck,
        keywords: 'cong cua toi cham cong web check-in lich lam viec log cham cong bang cong cua toi my attendance',
      },
    },
  ],
});
