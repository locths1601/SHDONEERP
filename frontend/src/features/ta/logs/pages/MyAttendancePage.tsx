import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Info } from 'lucide-react';
import { PageContainer, Tabs } from '@/components/common';
import { MyLeaveBalancePanel } from '../../balance';
import { MyConfirmationPanel } from '../../periods';
import { MyRequestsPanel } from '../../requests';
import { MyAttendanceTab } from '../components/MyAttendanceTab';

type MyAttendanceTabId = 'attendance' | 'requests' | 'leave-balance' | 'confirmation';

const DEFAULT_TAB: MyAttendanceTabId = 'attendance';

/**
 * Các tab của "Công của tôi". Mỗi tab là phần công khai (`index.ts`) của khu vực sở hữu nó; tab sau (vd. xác nhận công kỳ — T34)
 * thêm một dòng ở đây với panel lấy từ `index.ts` của khu vực đó. Panel tự giữ trạng thái của nó trên URL bằng tiền tố riêng.
 */
const TAB_ITEMS: { id: MyAttendanceTabId; label: string; shortLabel: string; description: string; render: () => React.ReactNode }[] = [
  {
    id: 'attendance',
    label: 'Chấm công',
    shortLabel: 'Chấm công',
    description: 'Chấm công trên web, lịch làm việc, log chấm công và công đã tính của bạn theo từng ngày.',
    render: () => <MyAttendanceTab />,
  },
  {
    id: 'requests',
    label: 'Đơn từ',
    shortLabel: 'Đơn từ',
    description: 'Tạo đơn nghỉ, đơn công tác; theo dõi duyệt và hủy đơn của chính bạn.',
    render: () => <MyRequestsPanel />,
  },
  {
    id: 'leave-balance',
    label: 'Quỹ phép',
    shortLabel: 'Quỹ phép',
    description: 'Quỹ phép còn lại của bạn theo từng loại nghỉ; đơn đang chờ duyệt đã được giữ chỗ.',
    render: () => <MyLeaveBalancePanel />,
  },
  {
    id: 'confirmation',
    label: 'Xác nhận công',
    shortLabel: 'Xác nhận',
    description: 'Xác nhận hoặc khiếu nại bảng công của kỳ khi Phòng Nhân sự mở xác nhận; quá hạn thì hệ thống tự xác nhận.',
    render: () => <MyConfirmationPanel />,
  },
];

/**
 * "Công của tôi" (TA tự phục vụ, T07) — nhà của mọi màn cá nhân về chấm công. Không cần quyền `ta.*`: máy chủ luôn suy ra
 * nhân viên từ tài khoản đăng nhập. Tab nằm trên URL (`tab`); đổi tab thì bỏ tham số của tab cũ.
 */
export const MyAttendancePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = (TAB_ITEMS.some((t) => t.id === rawTab) ? rawTab : DEFAULT_TAB) as MyAttendanceTabId;
  const tabDef = TAB_ITEMS.find((t) => t.id === activeTab)!;
  const changeTab = (tab: string) => setSearchParams(new URLSearchParams(tab === DEFAULT_TAB ? {} : { tab }), { replace: true });

  return (
    <PageContainer
      compact
      title="Công của tôi"
      subtitle="Chấm công, lịch làm việc, log, công đã tính, đơn từ, quỹ phép và xác nhận công của bạn"
      breadcrumbs={[{ label: 'Của tôi' }, { label: 'Công của tôi' }]}
      headerMeta={
        <span className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={tabDef.description}>
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="hidden truncate 2xl:inline">{tabDef.description}</span>
          <span className="sr-only 2xl:hidden">{tabDef.description}</span>
        </span>
      }
      actions={
        // QUY TẮC 2 HÀNG: tab nằm ở header, toolbar của lưới là hàng 2.
        <div className="w-full min-w-0 lg:w-[34rem]">
          <Tabs
            tabs={TAB_ITEMS.map(({ id, label, shortLabel }) => ({ id, label, shortLabel }))}
            activeTab={activeTab}
            onChange={changeTab}
            showDropdown
            size="sm"
            className="!border-b-0 !bg-transparent"
          />
        </div>
      }
    >
      {tabDef.render()}
    </PageContainer>
  );
};

export default MyAttendancePage;
