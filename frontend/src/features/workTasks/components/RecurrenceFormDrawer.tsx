import React, { useEffect, useMemo, useState } from 'react';
import { Repeat, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { DatePicker } from '@/components/common/DatePicker';
import { Skeleton } from '@/components/common/Skeleton';
import { cn, formatDateOnly } from '@/lib/utils';
import { useRecurrence, useSaveRecurrence } from '../hooks';
import { workTaskService } from '../service';
import {
  FREQUENCY_LABELS,
  PRIORITY_LABELS,
  SESSION_LABELS,
  todayIso,
  WEEKDAY_OPTIONS,
  type RecurrenceFrequency,
  type SaveRecurrenceRequest,
  type TaskPriority,
  type TaskRelation,
  type TaskSession,
} from '../types';
import { RelationEditor } from './RelationEditor';
import { UserPicker, type EntityPickerValue } from './EntityPicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  recurrenceId?: string | null;
}

const chip = (active: boolean) =>
  cn(
    'h-8 min-w-[2.5rem] px-2.5 rounded-lg border text-sm font-medium transition-colors',
    active
      ? 'bg-sky-600 border-sky-600 text-white'
      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400'
  );

/** Mẫu công việc định kỳ: theo ngày (sáng/chiều), theo tuần (các thứ), theo tháng (các ngày, cuối tháng). */
export const RecurrenceFormDrawer: React.FC<Props> = ({ isOpen, onClose, recurrenceId }) => {
  const isEdit = Boolean(recurrenceId);
  const { data: rec, isLoading } = useRecurrence(isOpen && recurrenceId ? recurrenceId : null);
  const save = useSaveRecurrence();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [assignee, setAssignee] = useState<EntityPickerValue | null>(null);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('Daily');
  const [sessions, setSessions] = useState<TaskSession[]>(['Morning']);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [daysOfMonth, setDaysOfMonth] = useState<number[]>([1]);
  const [workingDaysOnly, setWorkingDaysOnly] = useState(true);
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState<string | null>(null);
  const [estimatedHours, setEstimatedHours] = useState('');
  const [dueAfterDays, setDueAfterDays] = useState('0');
  const [aheadDays, setAheadDays] = useState('7');
  const [relations, setRelations] = useState<TaskRelation[]>([]);
  const [overrideFlow, setOverrideFlow] = useState(false);
  const [reviewer, setReviewer] = useState<EntityPickerValue | null>(null);
  const [approver, setApprover] = useState<EntityPickerValue | null>(null);
  const [preview, setPreview] = useState<{ date: string; session: string }[] | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (!isEdit) {
      setTitle(''); setDescription(''); setPriority('Normal'); setAssignee(null); setFrequency('Daily');
      setSessions(['Morning']); setDaysOfWeek([1, 2, 3, 4, 5]); setDaysOfMonth([1]); setWorkingDaysOnly(true);
      setStartDate(todayIso()); setEndDate(null); setEstimatedHours(''); setDueAfterDays('0'); setAheadDays('7');
      setRelations([]); setOverrideFlow(false); setReviewer(null); setApprover(null);
      return;
    }
    if (rec) {
      setTitle(rec.title); setDescription(rec.description ?? ''); setPriority(rec.priority);
      setAssignee({ id: rec.assigneeUserId, name: rec.assigneeName ?? '' });
      setFrequency(rec.frequency);
      setSessions(rec.sessions.split(',').filter(Boolean) as TaskSession[]);
      setDaysOfWeek((rec.daysOfWeek ?? '').split(',').filter(Boolean).map(Number));
      setDaysOfMonth((rec.daysOfMonth ?? '').split(',').filter(Boolean).map(Number));
      setWorkingDaysOnly(rec.workingDaysOnly);
      setStartDate(rec.startDate.slice(0, 10)); setEndDate(rec.endDate ? rec.endDate.slice(0, 10) : null);
      setEstimatedHours(rec.estimatedHours != null ? String(rec.estimatedHours) : '');
      setDueAfterDays(rec.dueAfterDays != null ? String(rec.dueAfterDays) : '');
      setAheadDays(String(rec.generateAheadDays));
      setRelations(rec.relations);
      const hasOverride = rec.requiresReviewOverride != null || rec.requiresApprovalOverride != null;
      setOverrideFlow(hasOverride);
      setReviewer(rec.reviewerUserId ? { id: rec.reviewerUserId, name: rec.reviewerName ?? '' } : null);
      setApprover(rec.approverUserId ? { id: rec.approverUserId, name: rec.approverName ?? '' } : null);
    }
  }, [isOpen, isEdit, rec]);

  const payload = useMemo<SaveRecurrenceRequest>(
    () => ({
      title: title.trim() || 'Xem trước',
      description: description.trim() || null,
      priority,
      estimatedHours: estimatedHours ? Number(estimatedHours) : null,
      dueAfterDays: dueAfterDays === '' ? null : Number(dueAfterDays),
      assigneeUserId: assignee?.id ?? null,
      frequency,
      sessions,
      daysOfWeek: frequency === 'Weekly' ? daysOfWeek : undefined,
      daysOfMonth: frequency === 'Monthly' ? daysOfMonth : undefined,
      workingDaysOnly: frequency === 'Daily' && workingDaysOnly,
      startDate,
      endDate,
      generateAheadDays: Number(aheadDays || '7'),
      requiresReview: overrideFlow ? Boolean(reviewer) : null,
      reviewerUserId: overrideFlow ? reviewer?.id ?? null : null,
      requiresApproval: overrideFlow ? Boolean(approver) : null,
      approverUserId: overrideFlow ? approver?.id ?? null : null,
      relations: relations.map((r) => ({ role: r.role, entityType: r.entityType, entityId: r.entityId ?? null, displayName: r.displayName, referenceCode: r.referenceCode ?? null })),
      rowVersion: rec?.rowVersion ?? null,
    }),
    [title, description, priority, estimatedHours, dueAfterDays, assignee, frequency, sessions, daysOfWeek, daysOfMonth, workingDaysOnly, startDate, endDate, aheadDays, overrideFlow, reviewer, approver, relations, rec]
  );

  // Xem trước 14 ngày tới — debounce khi đổi lịch.
  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(async () => {
      try {
        setPreviewError(null);
        setPreview(await workTaskService.previewRecurrence(payload, 14));
      } catch (e: any) {
        setPreview(null);
        setPreviewError(e?.message ?? 'Lịch lặp chưa hợp lệ.');
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, frequency, sessions, daysOfWeek, daysOfMonth, workingDaysOnly, startDate, endDate]);

  const toggleSession = (s: TaskSession) => {
    if (s === 'AllDay') return setSessions(['AllDay']);
    const base = sessions.filter((x) => x !== 'AllDay');
    const next = base.includes(s) ? base.filter((x) => x !== s) : [...base, s];
    setSessions(next.length ? next : [s]);
  };
  const toggle = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const valid =
    title.trim().length > 0 &&
    sessions.length > 0 &&
    (frequency !== 'Weekly' || daysOfWeek.length > 0) &&
    (frequency !== 'Monthly' || daysOfMonth.length > 0) &&
    !previewError;

  const submit = async () => {
    try {
      await save.mutateAsync({ id: recurrenceId, payload: { ...payload, title: title.trim() } });
      onClose();
    } catch {
      // toast trong hook
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      icon={<Repeat className="w-5 h-5" />}
      title={isEdit ? 'Sửa công việc định kỳ' : 'Tạo công việc định kỳ'}
      subtitle="Hệ thống tự sinh công việc theo lịch; sửa mẫu chỉ áp cho các lần sinh sau"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button icon={Save} loading={save.isPending} disabled={!valid} onClick={submit}>Lưu</Button>
        </div>
      }
    >
      {isEdit && isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="space-y-4">
          <Input label="Tiêu đề *" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} placeholder="Ví dụ: Kiểm tra inbox fanpage tư vấn" />
          <Textarea label="Mô tả" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <UserPicker label="Người thực hiện" value={assignee} onChange={setAssignee} placeholder="Mặc định: tôi" />
            <CustomSelect
              label="Ưu tiên"
              options={(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
              value={priority}
              onChange={(v) => setPriority(v as TaskPriority)}
            />
          </div>

          <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3">
            <h3 className="text-sm font-semibold">Lịch lặp</h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Tần suất">
              {(Object.keys(FREQUENCY_LABELS) as RecurrenceFrequency[]).map((f) => (
                <button key={f} type="button" className={chip(frequency === f)} onClick={() => setFrequency(f)}>
                  {FREQUENCY_LABELS[f]}
                </button>
              ))}
            </div>

            {frequency === 'Weekly' && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Các thứ trong tuần">
                {WEEKDAY_OPTIONS.map((d) => (
                  <button key={d.value} type="button" className={chip(daysOfWeek.includes(d.value))} onClick={() => setDaysOfWeek(toggle(daysOfWeek, d.value))}>
                    {d.label}
                  </button>
                ))}
              </div>
            )}
            {frequency === 'Monthly' && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-7 gap-1.5 max-w-sm" role="group" aria-label="Các ngày trong tháng">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <button key={d} type="button" className={chip(daysOfMonth.includes(d))} onClick={() => setDaysOfMonth(toggle(daysOfMonth, d))}>
                      {d}
                    </button>
                  ))}
                </div>
                <button type="button" className={chip(daysOfMonth.includes(-1))} onClick={() => setDaysOfMonth(toggle(daysOfMonth, -1))}>
                  Ngày cuối tháng
                </button>
                <p className="text-[11px] text-slate-500">Tháng không có ngày 29/30/31 sẽ bỏ qua ngày đó (chọn "Ngày cuối tháng" nếu cần chắc chắn).</p>
              </div>
            )}
            {frequency === 'Daily' && (
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={workingDaysOnly} onChange={(e) => setWorkingDaysOnly(e.target.checked)} />
                Chỉ ngày làm việc (T2–T6)
              </label>
            )}

            <div className="flex flex-wrap gap-2" role="group" aria-label="Buổi">
              {(['Morning', 'Afternoon', 'AllDay'] as TaskSession[]).map((s) => (
                <button key={s} type="button" className={chip(sessions.includes(s))} onClick={() => toggleSession(s)}>
                  {SESSION_LABELS[s]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DatePicker label="Bắt đầu từ" value={startDate} onChange={(v) => setStartDate(v || todayIso())} />
              <DatePicker label="Kết thúc (tuỳ chọn)" value={endDate} onChange={(v) => setEndDate(v || null)} isClearable />
              <Input label="Giờ ước tính mỗi lần" type="number" step="0.25" min="0" max="24" value={estimatedHours} onChange={(e) => setEstimatedHours(e.target.value)} placeholder="Mặc định theo buổi" />
              <Input label="Hạn sau (ngày)" type="number" min="0" max="365" value={dueAfterDays} onChange={(e) => setDueAfterDays(e.target.value)} helperText="0 = hạn trong ngày" />
              <Input label="Sinh trước (ngày)" type="number" min="0" max="31" value={aheadDays} onChange={(e) => setAheadDays(e.target.value)} />
            </div>

            <div className="text-xs">
              <div className="font-medium text-slate-600 dark:text-slate-300 mb-1">Xem trước 14 ngày</div>
              {previewError ? (
                <p className="text-red-600">{previewError}</p>
              ) : !preview ? (
                <Skeleton className="h-6 w-full" />
              ) : preview.length === 0 ? (
                <p className="text-slate-500">Không có lần nào trong 14 ngày tới.</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {preview.map((p) => (
                    <span key={`${p.date}-${p.session}`} className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300">
                      {formatDateOnly(p.date).slice(0, 5)} {p.session === 'Morning' ? 'S' : p.session === 'Afternoon' ? 'C' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold mb-2">Đầu mối & liên kết (sao chép sang từng lần sinh)</h3>
            <RelationEditor value={relations} onChange={setRelations} />
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            <label className="inline-flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={overrideFlow} onChange={(e) => setOverrideFlow(e.target.checked)} />
              Ghi đè người rà soát / phê duyệt
            </label>
            {!overrideFlow ? (
              <p className="text-xs text-slate-500">Mỗi lần sinh sẽ giải theo cấu hình rà soát & phê duyệt hiện hành.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <UserPicker label="Người rà soát (để trống = không)" value={reviewer} onChange={setReviewer} />
                <UserPicker label="Người phê duyệt (để trống = không)" value={approver} onChange={setApprover} />
              </div>
            )}
          </section>
        </div>
      )}
    </SideDrawer>
  );
};
