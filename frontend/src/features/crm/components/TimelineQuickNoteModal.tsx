import React, { useEffect, useState } from 'react';
import { CalendarClock, StickyNote } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Textarea } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { CONTROL_HEIGHT, CONTROL_RADIUS, CONTROL_TEXT, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useAddTimelineNote } from '../timelineHooks';
import { FOLLOW_UP_PRESETS, followUpPreset, localDateTimeToUtcIso, NOTE_MAX_LENGTH, validateQuickNote } from '../timelineHelpers';

export type QuickNoteMode = 'note' | 'followup';

interface Props {
  mode: QuickNoteMode | null;
  leadId: string;
  onClose: () => void;
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Thao tác nhanh trên Dòng thời gian (FEAT-27): "Ghi chú" và "Hẹn gọi lại" — nhật ký kênh Note (không tính là liên hệ khách,
 * không dừng SLA). Hẹn gọi lại đặt FollowUpDateUtc → nhắc NTF-CRM-05.
 */
export const TimelineQuickNoteModal: React.FC<Props> = ({ mode, leadId, onClose }) => {
  const add = useAddTimelineNote();
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isFollowUp = mode === 'followup';

  useEffect(() => {
    if (!mode) return;
    setNotes('');
    setFollowUp('');
    setErrors({});
  }, [mode]);

  const dirty = Boolean(notes.trim() || followUp);

  const submit = async () => {
    const e = validateQuickNote({ notes, followUpLocal: followUp, requireFollowUp: isFollowUp });
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await add.mutateAsync({ leadId, notes: notes.trim(), followUpDateUtc: isFollowUp ? localDateTimeToUtcIso(followUp) : null });
      onClose();
    } catch {
      // toast trong hook
    }
  };

  return (
    <Modal
      isOpen={Boolean(mode)}
      onClose={() => !add.isPending && onClose()}
      size="md"
      isDirty={dirty && !add.isPending}
      title={
        <span className="inline-flex items-center gap-2">
          {isFollowUp ? <CalendarClock className="w-4 h-4 text-amber-600" /> : <StickyNote className="w-4 h-4 text-amber-600" />}
          {isFollowUp ? 'Hẹn gọi lại' : 'Ghi chú nội bộ'}
        </span>
      }
      description={isFollowUp ? 'Hệ thống nhắc bạn đúng thời điểm hẹn.' : 'Chỉ nội bộ xem — không gửi cho khách.'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={add.isPending}>
            Huỷ
          </Button>
          <Button icon={isFollowUp ? CalendarClock : StickyNote} loading={add.isPending} onClick={() => void submit()}>
            {isFollowUp ? 'Đặt hẹn' : 'Lưu ghi chú'}
          </Button>
        </div>
      }
    >
      <div
        className="space-y-3"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            void submit();
          }
        }}
      >
        {isFollowUp && (
          <div className="space-y-1.5">
            <DatePicker
              label="Thời điểm gọi lại"
              required
              showTime
              value={followUp || null}
              minDate={todayIso()}
              onChange={(v) => {
                setFollowUp(v || '');
                setErrors((x) => ({ ...x, followUp: '' }));
              }}
              error={errors.followUp || undefined}
              isClearable
            />
            <div className="flex items-center gap-1.5 overflow-x-auto" role="group" aria-label="Chọn nhanh thời điểm">
              {FOLLOW_UP_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setFollowUp(followUpPreset(p.key));
                    setErrors((x) => ({ ...x, followUp: '' }));
                  }}
                  className={cn(
                    'shrink-0 whitespace-nowrap border border-slate-300 bg-white px-2.5 text-slate-700 hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                    CONTROL_HEIGHT.xs,
                    CONTROL_TEXT.xs,
                    CONTROL_RADIUS
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          {isFollowUp && <span className={FIELD_LABEL}>Cần nhắc gì *</span>}
          <Textarea
            label={isFollowUp ? undefined : 'Nội dung ghi chú *'}
            aria-label={isFollowUp ? 'Cần nhắc gì' : undefined}
            rows={4}
            autoFocus={!isFollowUp}
            maxLength={NOTE_MAX_LENGTH}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setErrors((x) => ({ ...x, notes: '' }));
            }}
            placeholder={isFollowUp ? 'VD: Gọi lại báo học phí kỳ tháng 3, phụ huynh bận họp…' : 'Thông tin nội bộ cho đồng nghiệp…'}
            error={errors.notes || undefined}
            helperText="Không tính là đã liên hệ khách và không dừng đồng hồ SLA. Ctrl + Enter để lưu."
          />
        </div>
      </div>
    </Modal>
  );
};
