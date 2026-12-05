import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { formatDateOnly } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { SESSION_LABELS, STATUS_LABELS, type MyDay } from '../types';

const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

/** Soạn báo cáo ngày dạng chữ từ dữ liệu "Hôm nay của tôi". Thuần — dễ kiểm thử. */
export const buildStandupText = (data: MyDay, fullName: string): string => {
  const [y, m, d] = data.summary.date.slice(0, 10).split('-').map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const lines: string[] = [`📋 Báo cáo công việc — ${weekday}, ${formatDateOnly(data.summary.date)} — ${fullName}`, ''];

  const prevLabel = data.summary.previousLogDate ? ` (${formatDateOnly(data.summary.previousLogDate)})` : '';
  lines.push(`✅ Hôm trước đã làm${prevLabel}:`);
  if (data.previousLogs.length === 0) lines.push('- (chưa ghi nhật ký)');
  data.previousLogs.forEach((l) => lines.push(`- ${l.taskTitle}: ${l.content.replace(/\s+/g, ' ').trim()} (${l.hours}h, ${l.progressPercent}%)`));
  lines.push('');

  const todo = data.tasks.filter((t) => t.status !== 'Cancelled');
  lines.push('🎯 Hôm nay:');
  if (todo.length === 0) lines.push('- (chưa có việc)');
  const order = { Morning: 1, Afternoon: 2, AllDay: 3 } as const;
  [...todo]
    .sort((a, b) => order[a.session] - order[b.session])
    .forEach((t) => {
      const tags: string[] = [];
      if (t.session !== 'AllDay') tags.push(SESSION_LABELS[t.session]);
      if (t.bucket !== 'Today') tags.push(t.isOverdue ? 'quá hạn' : 'tồn');
      if (t.status === 'Done') tags.push('đã xong');
      else if (t.status !== 'Todo') tags.push(STATUS_LABELS[t.status].toLowerCase());
      lines.push(`- ${t.title}${tags.length ? ` [${tags.join(', ')}]` : ''}`);
    });
  const plans = data.previousLogs.map((l) => l.nextPlan).filter(Boolean) as string[];
  plans.forEach((p) => lines.push(`- (dự định) ${p.replace(/\s+/g, ' ').trim()}`));
  lines.push('');

  const blocked = data.tasks.filter((t) => t.status === 'Blocked');
  const logDiffs = data.previousLogs.filter((l) => l.difficulty);
  lines.push('⚠️ Khó khăn / cần hỗ trợ:');
  if (blocked.length === 0 && logDiffs.length === 0) lines.push('- Không');
  blocked.forEach((t) => lines.push(`- ${t.title}: ${t.blockedReason ?? 'đang vướng'}`));
  logDiffs.forEach((l) => lines.push(`- ${l.taskTitle}: ${l.difficulty}`));

  return lines.join('\n');
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: MyDay | undefined;
}

export const StandupSummaryModal: React.FC<Props> = ({ isOpen, onClose, data }) => {
  const fullName = useAuthStore((s) => s.user?.fullName ?? '');
  const generated = useMemo(() => (data ? buildStandupText(data, fullName) : ''), [data, fullName]);
  const [text, setText] = useState(generated);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setText(generated);
      setCopied(false);
    }
  }, [isOpen, generated]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Đã sao chép — dán vào Zalo / Teams / email.');
    } catch {
      toast.error('Trình duyệt không cho sao chép tự động. Hãy bôi đen nội dung và nhấn Ctrl + C.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      title="Tóm tắt báo cáo ngày"
      description="Tự soạn từ nhật ký hôm trước, việc hôm nay và khó khăn. Có thể sửa trước khi sao chép."
      footer={
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => setText(generated)} disabled={text === generated}>
            Soạn lại
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Đóng
            </Button>
            <Button icon={copied ? Check : Copy} onClick={copy}>
              {copied ? 'Đã sao chép' : 'Sao chép'}
            </Button>
          </div>
        </div>
      }
    >
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCopied(false);
        }}
        aria-label="Nội dung báo cáo ngày"
        rows={16}
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 font-mono text-[13px] leading-relaxed"
      />
    </Modal>
  );
};
