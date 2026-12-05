import { Briefcase, FileText, Files } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LEAVE_REQUEST_VIEW_PERMISSION, TA_MISSION_REQUEST_VIEW_PERMISSION } from './constants';
import { MyLeaveRequestsPage } from './pages/MyLeaveRequestsPage';
import { TaMissionRequestPage } from './pages/TaMissionRequestPage';
import { TaRequestPage } from './pages/TaRequestPage';

/**
 * TA-4: Đơn từ có duyệt — đơn nghỉ và đơn công tác (HR + tự phục vụ). Tab "Đơn chấm công" của hộp chờ duyệt đăng ký ở
 * `approvalInboxTab.tsx`. Mỗi loại đơn của HR là một màn có quyền xem riêng; ô chọn loại đơn trên thanh công cụ chuyển giữa chúng.
 */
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
      path: 'ta/mission-requests',
      permission: TA_MISSION_REQUEST_VIEW_PERMISSION,
      page: TaMissionRequestPage,
      nav: {
        group: 'ta',
        // Ngay sau "Đơn từ" (30); cùng feature `ta.requests` của migration 0099.
        order: 31,
        label: 'Đơn công tác',
        icon: Briefcase,
        keywords: 'don cong tac di cong tac lam viec tu xa wfh work from home mission business trip duyet don',
      },
    },
    {
      // Tự phục vụ: mọi người đã đăng nhập; backend lấy nhân viên từ tài khoản. Đường dẫn giữ từ T19.
      path: 'me/leave-requests',
      permission: null,
      page: MyLeaveRequestsPage,
      nav: {
        group: 'me',
        order: 20,
        label: 'Đơn của tôi',
        icon: Files,
        keywords: 'don cua toi don nghi xin nghi phep nghi nua ngay nghi theo gio don cong tac lam viec tu xa wfh tao don leave mission',
      },
    },
  ],
});
