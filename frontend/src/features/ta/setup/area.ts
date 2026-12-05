import { Settings2 } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_SETUP_VIEW_PERMISSION } from './constants';
import { TaSetupPage } from './pages/TaSetupPage';

/** TA-1: Cấu hình chấm công (ca, mẫu lịch, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân). */
export default defineTaArea({
  key: 'setup',
  screens: [
    {
      path: 'ta/setup',
      permission: TA_SETUP_VIEW_PERMISSION,
      page: TaSetupPage,
      nav: {
        group: 'ta',
        order: 70,
        label: 'Cấu hình chấm công',
        icon: Settings2,
        keywords: 'cau hinh cham cong ca lam viec mau ngay mau tuan quy tac log tre som he so ot loai nghi phap nhan',
      },
    },
  ],
});
