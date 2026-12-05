import { PiggyBank, Wallet } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LEAVE_BALANCE_VIEW_PERMISSION } from './constants';
import { MyLeaveBalancePage } from './pages/MyLeaveBalancePage';
import { TaLeaveBalancePage } from './pages/TaLeaveBalancePage';

/** TA-4: Quỹ phép — khai báo / nhập quỹ và số dư (HR) + quỹ của tôi (tự phục vụ). Sổ nghỉ bù thêm ở T26. */
export default defineTaArea({
  key: 'balance',
  screens: [
    {
      path: 'ta/leave-balance',
      permission: TA_LEAVE_BALANCE_VIEW_PERMISSION,
      page: TaLeaveBalancePage,
      nav: {
        group: 'ta',
        order: 60,
        label: 'Quỹ phép',
        icon: Wallet,
        keywords: 'quy phep so du phep nam khai bao quy nhap quy phep nghi bu leave balance entitlement',
      },
    },
    {
      // Tự phục vụ: mọi người đã đăng nhập; backend lấy nhân viên từ tài khoản.
      path: 'me/leave-balance',
      permission: null,
      page: MyLeaveBalancePage,
      nav: {
        group: 'me',
        order: 30,
        label: 'Quỹ phép của tôi',
        icon: PiggyBank,
        keywords: 'quy phep cua toi so ngay phep con lai phep nam leave balance',
      },
    },
  ],
});
