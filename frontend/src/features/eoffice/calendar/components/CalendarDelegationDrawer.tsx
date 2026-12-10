import { useState } from 'react';
import { CalendarDays, UserMinus } from 'lucide-react';
import { Button, ConfirmDialog, SideDrawer } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { useCalendarDelegations, useCreateCalendarDelegation, useRevokeCalendarDelegation } from '../hooks/useCalendar';
import type { CalendarDelegationPerson } from '../types';
import { PeoplePicker, type Person } from './PeoplePicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Mở lịch của người đã ủy quyền cho mình (lịch người khác, thấy đầy đủ nhờ ủy quyền). */
  onViewCalendar: (person: CalendarDelegationPerson) => void;
}

const MAX_DELEGATES = 10;

function PersonLine({ p, children }: { p: CalendarDelegationPerson; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1 truncate text-[13px] text-slate-800 dark:text-slate-100"
        title={[p.jobTitle, p.orgUnitName, `Từ ${formatUtcDateTime(p.createdAtUtc)}`].filter(Boolean).join(' · ')}>
        {p.fullName}
        {p.employeeCode && <span className="ml-1.5 font-mono text-2xs text-slate-500">{p.employeeCode}</span>}
        {!p.isActive && <span className="ml-1.5 text-2xs text-rose-600">· đã ngừng hoạt động</span>}
      </span>
      {children}
    </li>
  );
}

/**
 * Ủy quyền lịch (LCT-14): người có quyền eoffice.meeting.delegate thêm / thu hồi người được tạo, đổi, hủy lịch thay mình;
 * ai cũng thấy danh sách người đã ủy quyền cho mình để mở lịch của họ.
 */
export function CalendarDelegationDrawer({ isOpen, onClose, onViewCalendar }: Props) {
  const query = useCalendarDelegations(isOpen);
  const create = useCreateCalendarDelegation();
  const revoke = useRevokeCalendarDelegation();
  const [picked, setPicked] = useState<Person[]>([]);
  const [revoking, setRevoking] = useState<CalendarDelegationPerson | null>(null);
  const data = query.data;
  const delegateIds = new Set((data?.myDelegates ?? []).map((d) => d.userId));
  const toAdd = picked.filter((p) => !delegateIds.has(p.userId));
  const room = MAX_DELEGATES - (data?.myDelegates.length ?? 0);

  const addAll = async () => {
    for (const p of toAdd.slice(0, Math.max(0, room))) {
      try {
        await create.mutateAsync(p.userId);
      } catch {
        return; // Lỗi hiện ở banner; giữ người chưa thêm để thử lại.
      }
    }
    setPicked([]);
  };

  return (
    <>
      <SideDrawer isOpen={isOpen} onClose={onClose} title="Ủy quyền lịch"
        subtitle="Người được ủy quyền tạo, đổi, hủy lịch thay bạn và xem cả lịch riêng tư của bạn. Thu hồi có hiệu lực ngay.">
        {query.isError ? (
          <QueryErrorState error={query.error} onRetry={() => query.refetch()} title="Không tải được ủy quyền" compact />
        ) : !data ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
          </div>
        ) : (
          <div className="space-y-3">
            <MutationErrorBanner error={create.error ?? revoke.error} isReloading={query.isFetching}
              onReloadLatest={() => {
                create.reset();
                revoke.reset();
                void query.refetch();
              }} />

            <section className={FORM_SECTION} aria-label="Người đã ủy quyền cho tôi">
              <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Ủy quyền cho tôi</h3>
              {data.principals.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa ai ủy quyền lịch cho bạn.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.principals.map((p) => (
                    <PersonLine key={p.id} p={p}>
                      <Button size="xs" variant="outline" onClick={() => onViewCalendar(p)}>
                        <CalendarDays className="mr-1 h-3.5 w-3.5" />Xem lịch
                      </Button>
                    </PersonLine>
                  ))}
                </ul>
              )}
            </section>

            <section className={FORM_SECTION} aria-label="Người tôi đã ủy quyền">
              <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Tôi đã ủy quyền</h3>
              {data.myDelegates.length === 0 ? (
                <p className="text-xs text-slate-500">{data.canDelegate ? 'Bạn chưa ủy quyền cho ai.' : 'Bạn không có quyền ủy quyền lịch.'}</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.myDelegates.map((p) => (
                    <PersonLine key={p.id} p={p}>
                      <Button size="xs" variant="outline" className="text-rose-700 dark:text-rose-300" onClick={() => setRevoking(p)}>
                        <UserMinus className="mr-1 h-3.5 w-3.5" />Thu hồi
                      </Button>
                    </PersonLine>
                  ))}
                </ul>
              )}
              {data.canDelegate && room > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <PeoplePicker people={picked} onChange={setPicked} max={room} />
                  <div className="flex justify-end">
                    <Button onClick={() => void addAll()} disabled={toAdd.length === 0} isLoading={create.isPending}>
                      Ủy quyền{toAdd.length > 1 ? ` ${toAdd.length} người` : ''}
                    </Button>
                  </div>
                </div>
              )}
              {data.canDelegate && room <= 0 && <p className="text-xs text-amber-700">Đã đủ {MAX_DELEGATES} người được ủy quyền.</p>}
            </section>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        isOpen={!!revoking}
        onClose={() => setRevoking(null)}
        title="Thu hồi ủy quyền"
        description={revoking ? `${revoking.fullName} sẽ không tạo, đổi, hủy hay xem lịch riêng tư của bạn nữa, ngay lập tức.` : undefined}
        confirmLabel="Thu hồi"
        destructive
        isLoading={revoke.isPending}
        onConfirm={() => {
          if (!revoking) return;
          revoke.mutate({ id: revoking.id, rowVersionBase64: revoking.rowVersionBase64 }, { onSettled: () => setRevoking(null) });
        }}
      />
    </>
  );
}
