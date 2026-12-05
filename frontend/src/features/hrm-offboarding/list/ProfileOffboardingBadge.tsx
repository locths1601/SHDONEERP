import React, { useState } from 'react';
import { DoorOpen } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { dmy, useOffboardingList } from '../api';
import { OffboardingCaseDrawer } from '../components';

/**
 * Đầu hồ sơ nhân sự (E5.2): "Sắp nghỉ dd/MM" (đã ghi nhận) hoặc "Đang xin nghỉ" (đơn đang duyệt) — bấm để mở hồ sơ nghỉ việc
 * (duyệt, đổi người duyệt, hủy nghỉ việc). Chỉ hiện với người có quyền xem hồ sơ nghỉ việc.
 */
export const ProfileOffboardingBadge: React.FC<{ employeeId: string }> = ({ employeeId }) => {
  const canView = useAuthStore((s) => s.hasPermission)('hrm.offboarding.view');
  const { data: page } = useOffboardingList({ employeeId, openOnly: true, pageSize: 5 }, canView);
  const data = page?.items ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data.find((c) => c.status === 'Recorded') ?? data.find((c) => c.status === 'InApproval');
  if (!open) return null;
  const recorded = open.status === 'Recorded';
  return (
    <>
      <button type="button" onClick={() => setOpenId(open.id)} title={`Hồ sơ ${open.caseNumber} · ${open.reasonName}`}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 hover:underline ${
          recorded ? 'bg-rose-50 text-rose-700 ring-rose-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
        <DoorOpen className="h-3.5 w-3.5" />
        {recorded ? `Sắp nghỉ ${dmy(open.lastDay).slice(0, 5)}` : `Đang xin nghỉ · ngày cuối ${dmy(open.lastDay)}`}
      </button>
      <OffboardingCaseDrawer caseId={openId} onClose={() => setOpenId(null)} />
    </>
  );
};
