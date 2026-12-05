import { Clock, Hourglass, PiggyBank, Wallet } from 'lucide-react';
import { defineTaArea } from '../shared';
import { TA_LEAVE_BALANCE_VIEW_PERMISSION } from './constants';
import { MyCompOffPage } from './pages/MyCompOffPage';
import { MyLeaveBalancePage } from './pages/MyLeaveBalancePage';
import { TaCompOffLedgerPage } from './pages/TaCompOffLedgerPage';
import { TaLeaveBalancePage } from './pages/TaLeaveBalancePage';

/** TA-4: Quỹ phép — khai báo / nhập quỹ và số dư (HR) + quỹ của tôi (tự phục vụ); sổ nghỉ bù (T26) cho HR và tự phục vụ. */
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
    {
      // Quyền xem chung với quỹ phép (ta.leave_balance.view); điều chỉnh cần ta.leave_balance.edit.
      path: 'ta/comp-off-ledger',
      permission: TA_LEAVE_BALANCE_VIEW_PERMISSION,
      page: TaCompOffLedgerPage,
      nav: {
        group: 'ta',
        order: 61,
        label: 'Sổ nghỉ bù',
        icon: Hourglass,
        keywords: 'so nghi bu ot nghi bu comp off ledger he so ot het han dieu chinh',
      },
    },
    {
      path: 'me/comp-off',
      permission: null,
      page: MyCompOffPage,
      nav: {
        group: 'me',
        order: 31,
        label: 'Sổ nghỉ bù của tôi',
        icon: Clock,
        keywords: 'so nghi bu cua toi ot nghi bu con lai comp off',
      },
    },
  ],
});
