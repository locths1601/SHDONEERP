import React, { useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { FORM_GRID } from '@/lib/controlSize';
import { useAddConsultationLog } from '../hooks';
import { CHANNEL_LABELS, OUTCOME_META, RECOMMENDED_NOTE_LENGTH } from '../crmHelpers';
import type { CallOutcome, ConsultationChannel } from '../types';

const CHANNEL_OPTIONS = (Object.keys(CHANNEL_LABELS) as ConsultationChannel[]).map((v) => ({ value: v, label: CHANNEL_LABELS[v] }));
const OUTCOME_OPTIONS = (Object.keys(OUTCOME_META) as CallOutcome[]).map((v) => ({ value: v, label: OUTCOME_META[v].label }));

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Ghi nhật ký tư vấn ngay trên trang chi tiết lead (CreateConsultationLogRequest). */
export const ConsultationComposer: React.FC<{
  leadId: string;
  onDirtyChange?: (dirty: boolean) => void;
  /** B6: gọi sau khi lưu thành công (thẻ Dòng thời gian thu gọn khung ghi). */
  onSaved?: () => void;
}> = ({ leadId, onDirtyChange, onSaved }) => {
  const add = useAddConsultationLog();
  const [channel, setChannel] = useState<ConsultationChannel>('PhoneCall');
  const [outcome, setOutcome] = useState<CallOutcome | ''>('');
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState<string>('');
  const [minutes, setMinutes] = useState<string>('');
  const [errors, setErrors] = useState<{ outcome?: string; notes?: string; minutes?: string }>({});

  const setDirty = (next: { notes?: string; outcome?: string; followUp?: string; minutes?: string }) => {
    const n = next.notes ?? notes;
    const o = next.outcome ?? outcome;
    const f = next.followUp ?? followUp;
    const m = next.minutes ?? minutes;
    onDirtyChange?.(Boolean(n.trim() || o || f || m));
  };

  const noteLen = notes.trim().length;
  const shortNote = noteLen > 0 && noteLen < RECOMMENDED_NOTE_LENGTH;

  const submit = async () => {
    const next: typeof errors = {};
    if (!outcome) next.outcome = 'Chọn kết quả liên hệ';
    if (noteLen === 0) next.notes = 'Nhập nội dung tư vấn';
    const mins = minutes.trim() ? Number(minutes) : null;
    if (mins != null && (!Number.isFinite(mins) || mins < 0 || mins > 600)) next.minutes = 'Thời lượng 0–600 phút';
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      await add.mutateAsync({
        id: leadId,
        payload: {
          channel,
          callOutcome: outcome as CallOutcome,
          notes: notes.trim(),
          followUpDateUtc: followUp || null,
          durationSeconds: mins != null ? Math.round(mins * 60) : null,
        },
      });
      setOutcome('');
      setNotes('');
      setFollowUp('');
      setMinutes('');
      onDirtyChange?.(false);
      onSaved?.();
    } catch {
      // toast trong hook
    }
  };

  return (
    <div
      className="space-y-3"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          void submit();
        }
      }}
    >
      <ChoiceButtons<ConsultationChannel> label="Kênh" size="sm" value={channel} onChange={setChannel} options={CHANNEL_OPTIONS} className="overflow-x-auto" />
      <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
        <CustomSelect
          label="Kết quả"
          required
          options={OUTCOME_OPTIONS}
          value={outcome || null}
          onChange={(v) => {
            setOutcome(v as CallOutcome);
            setErrors((x) => ({ ...x, outcome: undefined }));
            setDirty({ outcome: v });
          }}
          placeholder="Chọn kết quả"
          error={errors.outcome}
        />
        <DatePicker
          label="Hẹn liên hệ lại"
          value={followUp || null}
          minDate={todayIso()}
          onChange={(v) => {
            setFollowUp(v ? v.slice(0, 10) : '');
            setDirty({ followUp: v });
          }}
          isClearable
        />
        <Input
          label="Thời lượng"
          type="number"
          min={0}
          step={1}
          suffix="phút"
          value={minutes}
          onChange={(e) => {
            setMinutes(e.target.value);
            setErrors((x) => ({ ...x, minutes: undefined }));
            setDirty({ minutes: e.target.value });
          }}
          error={errors.minutes}
        />
      </div>
      <Textarea
        label="Nội dung tư vấn *"
        rows={3}
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setErrors((x) => ({ ...x, notes: undefined }));
          setDirty({ notes: e.target.value });
        }}
        placeholder="Nhu cầu, mối quan tâm, thông tin đã cung cấp, bước tiếp theo…"
        error={errors.notes}
        helperText={
          shortNote
            ? `Nên ghi tối thiểu ${RECOMMENDED_NOTE_LENGTH} ký tự để đồng nghiệp hiểu bối cảnh (hiện ${noteLen}).`
            : 'Ctrl + Enter để lưu nhanh.'
        }
      />
      <div className="flex justify-end">
        <Button icon={MessageSquarePlus} loading={add.isPending} onClick={submit}>
          Ghi nhận tư vấn
        </Button>
      </div>
    </div>
  );
};
