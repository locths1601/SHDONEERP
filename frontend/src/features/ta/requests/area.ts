import { Briefcase, Clock, Clock4, FileClock, FileText, Files, Layers } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_SETUP_VIEW_PERMISSION } from '../setup';
import {
  TA_EXPLANATION_VIEW_PERMISSION,
  TA_LATE_EARLY_REQUEST_VIEW_PERMISSION,
  TA_LEAVE_REQUEST_VIEW_PERMISSION,
  TA_MISSION_REQUEST_VIEW_PERMISSION,
  TA_OT_REQUEST_VIEW_PERMISSION,
} from './constants';
import { MyLeaveRequestsPage } from './pages/MyLeaveRequestsPage';
import { TaApprovalLevelPage } from './pages/TaApprovalLevelPage';
import { TaMissionRequestPage } from './pages/TaMissionRequestPage';
import { TaExplanationPage } from './pages/TaExplanationPage';
import { TaLateEarlyRequestPage } from './pages/TaLateEarlyRequestPage';
import { TaOtRequestPage } from './pages/TaOtRequestPage';
import { TaRequestPage } from './pages/TaRequestPage';

/**
 * TA-4: Đơn từ có duyệt — đơn nghỉ, công tác, làm thêm giờ, giải trình công và vào trễ / ra sớm (HR + tự phục vụ). Tab "Đơn chấm công" của hộp chờ duyệt đăng ký ở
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
      path: 'ta/ot-requests',
      permission: TA_OT_REQUEST_VIEW_PERMISSION,
      page: TaOtRequestPage,
      nav: {
        group: 'ta',
        // Sau "Đơn công tác" (31); cùng feature `ta.requests` của migration 0099.
        order: 32,
        label: 'Đơn làm thêm giờ',
        icon: Clock,
        keywords: 'don lam them gio ot overtime tang ca nghi bu comp off dang ky bo sung duyet don',
      },
    },
    {
      path: 'ta/explanations',
      permission: TA_EXPLANATION_VIEW_PERMISSION,
      page: TaExplanationPage,
      nav: {
        group: 'ta',
        // Sau "Đơn làm thêm giờ" (32); cùng feature `ta.requests` của migration 0099.
        order: 33,
        label: 'Giải trình công',
        icon: FileClock,
        keywords: 'giai trinh cong thieu cham cong quen cham cong thieu gio vao thieu gio ra bo sung log explanation duyet don',
      },
    },
    {
      path: 'ta/late-early-requests',
      permission: TA_LATE_EARLY_REQUEST_VIEW_PERMISSION,
      page: TaLateEarlyRequestPage,
      nav: {
        group: 'ta',
        // Sau "Giải trình công" (33); cùng feature `ta.requests` của migration 0099.
        order: 34,
        label: 'Đơn vào trễ / ra sớm',
        icon: Clock4,
        keywords: 'don vao tre ra som di tre ve som nuoi con nho che do con nho mien tre late early duyet don',
      },
    },
    {
      // T29: cấp duyệt bổ sung theo điều kiện — cấu hình của HR (quyền cấu hình chấm công), ngay sau "Cấu hình chấm công" (70).
      path: 'ta/approval-levels',
      permission: TA_SETUP_VIEW_PERMISSION,
      page: TaApprovalLevelPage,
      nav: {
        group: 'ta',
        order: 71,
        label: 'Cấp duyệt bổ sung',
        icon: Layers,
        keywords: 'cap duyet bo sung nhieu cap duyet giam doc duyet nghi dai ngay cong tac nuoc ngoai ot vuot nguong approval level',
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
        label: 'Đơn công, phép & OT',
        icon: Files,
        keywords: 'don cua toi don nghi xin nghi phep nghi nua ngay nghi theo gio don cong tac lam viec tu xa wfh lam them gio ot tang ca vao tre ra som tao don leave mission overtime late early',
      },
    },
  ],
});
