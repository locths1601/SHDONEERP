import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarDays, ClipboardList, Info, Link2, PenLine, Save, ShieldCheck } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { Skeleton } from '@/components/common/Skeleton';
import { useAuthStore } from '@/stores/authStore';
import { useReviewFlowPreview, useSaveTask, useTask } from '../hooks';
import {
  PRIORITY_LABELS,
  SESSION_LABELS,
  todayIso,
  type SaveTaskRequest,
  type TaskPriority,
  type TaskRelation,
  type TaskSession,
} from '../types';
import { RelationEditor } from './RelationEditor';
import { DatePresetChips } from './DatePresetChips';
import { UserPicker, type EntityPickerValue } from './EntityPicker';
import { SegmentedControl } from './TaskUi';

const PRIORITY_DOT: Record<TaskPriority, string> = {
  Low: 'bg-slate-300',
  Normal: 'bg-sky-400',
  High: 'bg-amber-500',
  Urgent: 'bg-red-500',
};

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">{children}</span>
);

/** Khối form có tiêu đề + icon — chia form dài thành các phần dễ quét. */
const FormSection: React.FC<{ icon: React.ReactNode; title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }> = ({
  icon,
  title,
  actions,
  children,
  className,
}) => (
  <section className={`space-y-3 ${className ?? ''}`}>
    <div className="flex items-center gap-2">
      <span className="w-6 h-6 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">{icon}</span>
      <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      <span className="flex-1 h-px bg-slate-100 dark:bg-slate-800" aria-hidden />
      {actions}
    </div>
    {children}
  </section>
);

const schema = z
  .object({
    title: z.string().trim().min(1, 'Nhập tiêu đề công việc').max(300, 'Tối đa 300 ký tự'),
    description: z.string().max(4000, 'Tối đa 4000 ký tự').optional().nullable(),
    priority: z.enum(['Low', 'Normal', 'High', 'Urgent']),
    session: z.enum(['AllDay', 'Morning', 'Afternoon']),
    plannedDate: z.string().min(1, 'Chọn ngày làm'),
    dueDate: z.string().optional().nullable(),
    estimatedHours: z
      .union([z.number(), z.nan()])
      .optional()
      .nullable()
      .refine((v) => v == null || Number.isNaN(v) || (v > 0 && v <= 999), 'Giờ ước tính phải > 0'),
    assignee: z.custom<EntityPickerValue | null>().optional().nullable(),
    overrideReviewFlow: z.boolean(),
    requiresReview: z.boolean(),
    reviewer: z.custom<EntityPickerValue | null>().optional().nullable(),
    requiresApproval: z.boolean(),
    approver: z.custom<EntityPickerValue | null>().optional().nullable(),
    relations: z.array(z.custom<TaskRelation>()),
  })
  .refine((v) => !v.dueDate || v.dueDate.slice(0, 10) >= v.plannedDate.slice(0, 10), {
    path: ['dueDate'],
    message: 'Hạn phải sau hoặc bằng ngày làm',
  })
  .refine((v) => !v.overrideReviewFlow || !v.requiresReview || v.reviewer, { path: ['reviewer'], message: 'Chọn người rà soát' })
  .refine((v) => !v.overrideReviewFlow || !v.requiresApproval || v.approver, { path: ['approver'], message: 'Chọn người phê duyệt' });

type FormValues = z.infer<typeof schema>;

interface TaskFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  taskId?: string | null;
  /** Giá trị khởi tạo khi tạo mới (vd. ngày đang xem ở "Hôm nay", buổi). */
  defaults?: Partial<Pick<SaveTaskRequest, 'plannedDate' | 'session'>>;
  onSaved?: (id: string) => void;
}

const PRIORITY_OPTIONS = (Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] }));
const SESSION_OPTIONS = (Object.keys(SESSION_LABELS) as TaskSession[]).map((s) => ({ value: s, label: SESSION_LABELS[s] }));

export const TaskFormDrawer: React.FC<TaskFormDrawerProps> = ({ isOpen, onClose, taskId, defaults, onSaved }) => {
  const isEdit = Boolean(taskId);
  const currentUser = useAuthStore((s) => s.user);
  const { data: task, isLoading } = useTask(isOpen && taskId ? taskId : null);
  const save = useSaveTask();

  const emptyValues = useMemo<FormValues>(
    () => ({
      title: '',
      description: '',
      priority: 'Normal',
      session: defaults?.session ?? 'AllDay',
      plannedDate: defaults?.plannedDate ?? todayIso(),
      dueDate: null,
      estimatedHours: null,
      assignee: null,
      overrideReviewFlow: false,
      requiresReview: false,
      reviewer: null,
      requiresApproval: false,
      approver: null,
      relations: [],
    }),
    [defaults?.plannedDate, defaults?.session]
  );

  const { control, register, handleSubmit, reset, watch, setValue, getValues, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (!isEdit) {
      reset(emptyValues);
      return;
    }
    if (task) {
      reset({
        title: task.title,
        description: task.description ?? '',
        priority: task.priority,
        session: task.session,
        plannedDate: task.plannedDate.slice(0, 10),
        dueDate: task.dueDate ? task.dueDate.slice(0, 10) : null,
        estimatedHours: task.estimatedHours ?? null,
        assignee: { id: task.assigneeUserId, name: task.assigneeName ?? '' },
        overrideReviewFlow: true,
        requiresReview: task.requiresReview,
        reviewer: task.reviewerUserId ? { id: task.reviewerUserId, name: task.reviewerName ?? '' } : null,
        requiresApproval: task.requiresApproval,
        approver: task.approverUserId ? { id: task.approverUserId, name: task.approverName ?? '' } : null,
        relations: task.relations,
      });
    }
  }, [isOpen, isEdit, task, reset, emptyValues]);

  const override = watch('overrideReviewFlow');
  const assignee = watch('assignee');
  const priority = watch('priority');
  const { data: flow } = useReviewFlowPreview(
    { assigneeUserId: assignee?.id ?? null, priority },
    isOpen && !override
  );
  const lockedFlow = isEdit && task && (task.status === 'InReview' || task.status === 'PendingApproval');

  const onSubmit = handleSubmit(async (v) => {
    const payload: SaveTaskRequest = {
      title: v.title.trim(),
      description: v.description?.trim() || null,
      priority: v.priority,
      session: v.session,
      plannedDate: v.plannedDate.slice(0, 10),
      dueDate: v.dueDate ? v.dueDate.slice(0, 10) : null,
      estimatedHours: v.estimatedHours == null || Number.isNaN(v.estimatedHours) ? null : v.estimatedHours,
      assigneeUserId: v.assignee?.id ?? null,
      orgUnitId: null,
      overrideReviewFlow: v.overrideReviewFlow,
      requiresReview: v.overrideReviewFlow ? v.requiresReview : false,
      reviewerUserId: v.overrideReviewFlow && v.requiresReview ? v.reviewer?.id ?? null : null,
      requiresApproval: v.overrideReviewFlow ? v.requiresApproval : false,
      approverUserId: v.overrideReviewFlow && v.requiresApproval ? v.approver?.id ?? null : null,
      relations: v.relations.map((r) => ({
        role: r.role,
        entityType: r.entityType,
        entityId: r.entityId ?? null,
        displayName: r.displayName,
        referenceCode: r.referenceCode ?? null,
        note: r.note ?? null,
      })),
      rowVersion: task?.rowVersion ?? null,
    };
    try {
      const id = await save.mutateAsync({ id: taskId, payload });
      onSaved?.(id || (taskId as string));
      onClose();
    } catch {
      // toast trong hook
    }
  });

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      icon={<ClipboardList className="w-5 h-5" />}
      title={isEdit ? `Sửa công việc ${task?.code ?? ''}` : 'Tạo công việc'}
      subtitle="Công việc làm gì, với ai, khi nào xong"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <span className="hidden md:inline mr-auto text-[11px] text-slate-400">
            <kbd className="px-1 rounded border border-slate-200 dark:border-slate-700">Ctrl</kbd> + <kbd className="px-1 rounded border border-slate-200 dark:border-slate-700">Enter</kbd> để lưu
          </span>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button icon={Save} loading={save.isPending} onClick={onSubmit} disabled={isEdit && isLoading} title="Lưu (Ctrl + Enter)">
            Lưu
          </Button>
        </div>
      }
    >
      {isEdit && isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      ) : (
        <form
          className="space-y-6"
          onSubmit={onSubmit}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void onSubmit();
            }
          }}
        >
          <FormSection icon={<PenLine className="w-3.5 h-3.5" />} title="Làm gì">
          <Input label="Tiêu đề *" placeholder="Ví dụ: Gọi xác nhận lịch phỏng vấn cho học viên" {...register('title')} error={formState.errors.title?.message} />
          <Textarea
            label="Mô tả — công việc này làm gì?"
            rows={3}
            placeholder="Mục tiêu, phạm vi, kết quả mong đợi…"
            {...register('description')}
            error={formState.errors.description?.message}
          />
          <Controller
            control={control}
            name="priority"
            render={({ field }) => (
              <div>
                <FieldLabel>Ưu tiên</FieldLabel>
                <SegmentedControl<TaskPriority>
                  ariaLabel="Ưu tiên"
                  value={field.value}
                  onChange={field.onChange}
                  className="max-w-full overflow-x-auto"
                  options={PRIORITY_OPTIONS.map((o) => ({
                    value: o.value as TaskPriority,
                    label: o.label,
                    icon: <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[o.value as TaskPriority]}`} aria-hidden />,
                  }))}
                />
              </div>
            )}
          />
          </FormSection>

          <FormSection icon={<CalendarDays className="w-3.5 h-3.5" />} title="Ai làm, khi nào">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            <Controller
              control={control}
              name="assignee"
              render={({ field }) => (
                <UserPicker
                  label="Người thực hiện"
                  value={field.value ?? null}
                  onChange={field.onChange}
                  placeholder={`Mặc định: ${currentUser?.fullName ?? 'tôi'}`}
                  disabled={Boolean(lockedFlow)}
                />
              )}
            />
            <Controller
              control={control}
              name="session"
              render={({ field }) => (
                <div>
                  <FieldLabel>Buổi</FieldLabel>
                  <SegmentedControl<TaskSession>
                    ariaLabel="Buổi"
                    value={field.value}
                    onChange={field.onChange}
                    className="w-full [&>button]:flex-1 [&>button]:justify-center [&>button]:h-9"
                    options={SESSION_OPTIONS.map((o) => ({ value: o.value as TaskSession, label: o.label }))}
                  />
                </div>
              )}
            />
            <Controller
              control={control}
              name="plannedDate"
              render={({ field }) => (
                <div>
                  <DatePicker label="Ngày làm *" value={field.value} onChange={(v) => field.onChange(v)} error={formState.errors.plannedDate?.message} />
                  <DatePresetChips
                    value={field.value}
                    onPick={(v) => {
                      if (!v) return;
                      field.onChange(v);
                      const due = getValues('dueDate');
                      if (due && due.slice(0, 10) < v) setValue('dueDate', v);
                    }}
                  />
                </div>
              )}
            />
            <Controller
              control={control}
              name="dueDate"
              render={({ field }) => (
                <div>
                  <DatePicker
                    label="Hạn hoàn thành"
                    value={field.value ?? null}
                    onChange={(v) => field.onChange(v || null)}
                    isClearable
                    error={formState.errors.dueDate?.message}
                  />
                  <DatePresetChips value={field.value} onPick={field.onChange} allowClear minDate={watch('plannedDate')?.slice(0, 10)} />
                </div>
              )}
            />
            <Input
              label="Giờ ước tính"
              type="number"
              step="0.25"
              min="0"
              placeholder="Mặc định 4h/buổi, 8h/cả ngày"
              {...register('estimatedHours', { valueAsNumber: true })}
              error={formState.errors.estimatedHours?.message as string | undefined}
            />
          </div>
          </FormSection>

          <FormSection icon={<Link2 className="w-3.5 h-3.5" />} title="Đầu mối & liên kết">
            <Controller
              control={control}
              name="relations"
              render={({ field }) => <RelationEditor value={field.value} onChange={field.onChange} />}
            />
          </FormSection>

          <FormSection
            icon={<ShieldCheck className="w-3.5 h-3.5" />}
            title="Rà soát & phê duyệt kết quả"
            actions={
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                <input type="checkbox" {...register('overrideReviewFlow')} disabled={Boolean(lockedFlow)} />
                Tự chọn người
              </label>
            }
          >
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 p-3 space-y-3">
            {lockedFlow && (
              <p className="text-xs text-amber-600">Công việc đã nộp kết quả — không đổi được người rà soát / phê duyệt.</p>
            )}
            {!override ? (
              <div className="flex gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Info className="w-4 h-4 shrink-0 text-sky-500" aria-hidden />
                <div className="space-y-0.5">
                  <div>
                    Theo cấu hình{flow?.ruleName ? ` "${flow.ruleName}"` : ''}: rà soát{' '}
                    <b>{flow?.requiresReview ? flow.reviewerName : 'không yêu cầu'}</b> · phê duyệt{' '}
                    <b>{flow?.requiresApproval ? flow.approverName : 'không yêu cầu'}</b>
                  </div>
                  {flow?.notes?.map((n) => (
                    <div key={n} className="text-amber-600">
                      {n}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      {...register('requiresReview')}
                      disabled={Boolean(lockedFlow)}
                      onChange={(e) => {
                        setValue('requiresReview', e.target.checked);
                        if (!e.target.checked) setValue('reviewer', null);
                      }}
                    />
                    Cần rà soát
                  </label>
                  {watch('requiresReview') && (
                    <Controller
                      control={control}
                      name="reviewer"
                      render={({ field }) => (
                        <UserPicker value={field.value ?? null} onChange={field.onChange} disabled={Boolean(lockedFlow)} error={formState.errors.reviewer?.message as string | undefined} />
                      )}
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      {...register('requiresApproval')}
                      disabled={Boolean(lockedFlow)}
                      onChange={(e) => {
                        setValue('requiresApproval', e.target.checked);
                        if (!e.target.checked) setValue('approver', null);
                      }}
                    />
                    Cần phê duyệt
                  </label>
                  {watch('requiresApproval') && (
                    <Controller
                      control={control}
                      name="approver"
                      render={({ field }) => (
                        <UserPicker value={field.value ?? null} onChange={field.onChange} disabled={Boolean(lockedFlow)} error={formState.errors.approver?.message as string | undefined} />
                      )}
                    />
                  )}
                </div>
              </div>
            )}
            </div>
          </FormSection>
        </form>
      )}
    </SideDrawer>
  );
};
