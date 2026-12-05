import React, { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, ChevronRight, Inbox, User, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useAttention } from '../hooks';
import { ATTENTION_META, type AttentionItem, type AttentionKind } from '../types';
import { Avatar, PriorityFlag, Section } from './TaskUi';

type Group = 'all' | 'mine' | 'waiting' | 'team';

const GROUP_META: Record<Exclude<Group, 'all'>, { label: string; icon: React.ReactNode }> = {
  mine: { label: 'Của tôi', icon: <User className="w-3.5 h-3.5" /> },
  waiting: { label: 'Chờ tôi xử lý', icon: <Inbox className="w-3.5 h-3.5" /> },
  team: { label: 'Nhóm của tôi', icon: <Users className="w-3.5 h-3.5" /> },
};

const SEVERITY_BAR: Record<number, string> = {
  1: 'bg-red-500',
  2: 'bg-amber-400',
  3: 'bg-slate-300 dark:bg-slate-600',
};

const KIND_TONE: Partial<Record<AttentionKind, string>> = {
  MyOverdue: 'text-red-600 dark:text-red-400',
  MyBlocked: 'text-red-600 dark:text-red-400',
  MyReturned: 'text-amber-700 dark:text-amber-300',
  TeamBlocked: 'text-red-600 dark:text-red-400',
  TeamOverdue: 'text-red-600 dark:text-red-400',
  ReviewWaiting: 'text-violet-600 dark:text-violet-300',
  ApprovalWaiting: 'text-violet-600 dark:text-violet-300',
  MyDueToday: 'text-amber-700 dark:text-amber-300',
};

const Row: React.FC<{ item: AttentionItem; me?: string; onOpen: (id: string) => void }> = ({ item, me, onOpen }) => {
  const meta = ATTENTION_META[item.kind];
  const others = item.assigneeUserId !== me;
  return (
    <button
      type="button"
      onClick={() => onOpen(item.taskId)}
      className="group w-full text-left flex items-stretch gap-2.5 pl-0 pr-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors min-w-0"
    >
      <span className={cn('w-[3px] rounded-r-full shrink-0', SEVERITY_BAR[item.severity])} aria-hidden />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <PriorityFlag priority={item.priority} />
          <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate">{item.title}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] mt-0.5 min-w-0">
          <span className={cn('font-medium shrink-0', KIND_TONE[item.kind] ?? 'text-slate-500')}>{meta.label}</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className="text-slate-500 truncate">{meta.describe(item)}</span>
        </div>
      </div>
      {others && <Avatar name={item.assigneeName} size="xs" className="self-center" />}
      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 self-center shrink-0" aria-hidden />
    </button>
  );
};

/**
 * Khối "Cần chú ý": gom mọi việc cần xử lý — quá hạn, vướng, bị trả lại, chờ tôi duyệt, nhóm có vấn đề —
 * xếp theo mức độ, mỗi việc chỉ xuất hiện một lần. Tự làm mới mỗi 2 phút.
 */
export const AttentionPanel: React.FC<{ onOpen: (id: string) => void; className?: string; maxHeight?: string }> = ({ onOpen, className, maxHeight }) => {
  const me = useAuthStore((s) => s.user?.id);
  const { data, isLoading, isError, refetch } = useAttention();
  const [group, setGroup] = useState<Group>('all');

  const byGroup = useMemo(() => {
    const items = data?.items ?? [];
    return {
      all: items,
      mine: items.filter((i) => ATTENTION_META[i.kind].group === 'mine'),
      waiting: items.filter((i) => ATTENTION_META[i.kind].group === 'waiting'),
      team: items.filter((i) => ATTENTION_META[i.kind].group === 'team'),
    };
  }, [data]);
  const urgent = byGroup.all.filter((i) => i.severity === 1).length;
  const tabs = (['all', 'mine', 'waiting', 'team'] as Group[]).filter((g) => g === 'all' || g === 'mine' || byGroup[g].length > 0);
  const list = byGroup[group];

  return (
    <Section
      className={className}
      icon={<BellRing className={cn('w-4 h-4', urgent > 0 ? 'text-red-500' : 'text-slate-400')} />}
      title="Cần chú ý"
      count={byGroup.all.length || undefined}
      actions={urgent > 0 ? <span className="text-[11px] font-medium text-red-600">{urgent} khẩn</span> : undefined}
    >
      {tabs.length > 2 && (
        <div className="flex gap-1 px-2.5 pt-2" role="tablist" aria-label="Nhóm nhắc việc">
          {tabs.map((g) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={group === g}
              onClick={() => setGroup(g)}
              className={cn(
                'inline-flex items-center gap-1 h-[26px] sm:h-[20px] px-2 sm:px-1.5 rounded-md text-xs sm:text-[11px] font-medium transition-colors',
                group === g ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {g !== 'all' && GROUP_META[g].icon}
              {g === 'all' ? 'Tất cả' : GROUP_META[g].label}
              <span className="tabular-nums opacity-70">{byGroup[g].length}</span>
            </button>
          ))}
        </div>
      )}
      <div className={cn('overflow-y-auto py-1', maxHeight ?? 'max-h-[420px]')}>
        {isLoading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-9 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-4 text-center text-xs text-red-600">
            Không tải được nhắc việc.{' '}
            <button type="button" className="underline" onClick={() => refetch()}>
              Thử lại
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="flex items-center gap-2.5 px-3.5 py-2.5">
            <span className="w-7 h-7 rounded-full bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-slate-700 dark:text-slate-200">Không có việc cần chú ý</p>
              <p className="text-[11px] text-slate-500">Không quá hạn, không vướng, không có gì chờ bạn duyệt.</p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {list.map((i) => (
              <Row key={`${i.kind}-${i.taskId}`} item={i} me={me} onOpen={onOpen} />
            ))}
          </div>
        )}
      </div>
    </Section>
  );
};
