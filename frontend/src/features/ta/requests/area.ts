import { CalendarOff, FileText } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LEAVE_REQUEST_VIEW_PERMISSION } from './constants';
import { MyLeaveRequestsPage } from './pages/MyLeaveRequestsPage';
import { TaRequestPage } from './pages/TaRequestPage';

/** TA-4: Đơn từ có duyệt — đơn nghỉ (HR + tự phục vụ). Tab "Đơn chấm công" của hộp chờ duyệt đăng ký ở `approvalInboxTab.tsx`. */
export default defineTaArea({
  key: 'requests',
  screens: [
    {
      path: 'ta/requests',
      permission: TA_LEAVE_REQUEST_VIEW_PERMISSION,
      page: TaRequestPage,
      nav: {
        group: 'ta',
        order: 30,
        label: 'Đơn từ',
        icon: FileText,
        keywords: 'don tu don nghi phep nghi phep duyet don lap don thay leave request',
      },
    },
    {
      // Tự phục vụ: mọi người đã đăng nhập; backend lấy nhân viên từ tài khoản.
      path: 'me/leave-requests',
      permission: null,
      page: MyLeaveRequestsPage,
      nav: {
        group: 'me',
        order: 20,
        label: 'Đơn nghỉ của tôi',
        icon: CalendarOff,
        keywords: 'don nghi cua toi xin nghi phep nghi nua ngay nghi theo gio tao don leave',
      },
    },
  ],
});
