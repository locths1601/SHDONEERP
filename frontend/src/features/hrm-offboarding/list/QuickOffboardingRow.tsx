import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button, CustomSelect, DatePicker, Input } from '@/components/common';
import { apiClient } from '@/lib/apiClient';
import { daysBetween, offboardingService, todayIso, useOffboardingMutation, type AccountLockMode } from '../api';
import { reasonOptions } from '../components';

interface LookupPerson {
  id: string;
  employeeCode: string;
  fullName: string;
  jobTitle?: string;
  department?: string;
  legalEntityName?: string | null;
  userId?: string | null;
}

/**
 * Dòng nhập nhanh trên lưới hồ sơ nghỉ việc (E5.2): Mã NV (gõ tìm) · Ngày nộp · Ngày làm việc cuối · Lý do · Tái tuyển · Khóa tài khoản · Ghi chú.
 * Enter hoặc "Lưu" để ghi nhận ngay (kênh "Tạo nhanh trên lưới"); lỗi hiện đỏ ngay dòng, dữ liệu đã gõ giữ nguyên.
 */
export const QuickOffboardingRow: React.FC = () => {
  const { data: people = [] } = useQuery({
    queryKey: ['hrm-employees-lookup', 'offboarding-quick'],
    queryFn: async () => (await apiClient.get<LookupPerson[]>('/hrm/employees/lookup', { onlyActive: true })) || [],
  });
  const [employeeId, setEmployeeId] = useState('');
  const [submitted, setSubmitted] = useState(todayIso());
  const [lastDay, setLastDay] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [rehire, setRehire] = useState<'' | 'yes' | 'no'>('');
  const [lockMode, setLockMode] = useState<AccountLockMode | ''>('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const person = people.find((p) => p.id === employeeId);
  const hasUser = Boolean(person?.userId);
  const { data: reasons = [] } = useQuery({
    queryKey: ['offboarding', 'reasons', employeeId],
    queryFn: () => offboardingService.reasonsForEmployee(employeeId),
    enabled: Boolean(employeeId),
  });
  const reason = useMemo(() => reasons.find((r) => r.id === reasonId), [reasons, reasonId]);
  useEffect(() => { setReasonId(''); setLockMode(''); setServerError(null); }, [employeeId]);

  const errors: Record<string, string> = {};
  if (!employeeId) errors.employee = 'Chọn nhân sự';
  if (!lastDay) errors.lastDay = 'Chọn ngày làm việc cuối';
  else if (lastDay < submitted) errors.lastDay = 'Trước ngày nộp đơn';
  if (!reasonId) errors.reason = 'Chọn lý do';
  if (hasUser && !lockMode) errors.lockMode = 'Chọn thời điểm khóa';

  const create = useOffboardingMutation(
    () => offboardingService.createDirect({
      employeeId, submittedDate: submitted, lastDay, terminationReasonId: reasonId, reasonNote: note.trim() || undefined,
      rehireEligible: rehire === '' ? undefined : rehire === 'yes', accountLockMode: hasUser ? (lockMode || undefined) : undefined,
      channel: 'QuickGrid',
    }),
    (r) => `Đã ghi nhận nghỉ việc ${person?.fullName ?? ''} (hồ sơ ${r.caseNumber}).`,
  );

  const save = () => {
    setShowErrors(true);
    setServerError(null);
    if (Object.keys(errors).length) return;
    create.mutate(undefined, {
      onSuccess: () => {
        setEmployeeId(''); setLastDay(''); setReasonId(''); setRehire(''); setLockMode(''); setNote(''); setShowErrors(false);
      },
      onError: (e: any) => setServerError(e?.message || 'Không lưu được.'),
    });
  };
  const onKey = (e: React.KeyboardEvent) => {
    // Bỏ qua Enter đã được ô chọn xử lý (chọn mục trong danh sách thả xuống) — tránh lưu nhầm.
    if (e.key === 'Enter' && !e.defaultPrevented && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      save();
    }
  };

  return (
    <div onKeyDown={onKey} className={`border-b border-slate-200 bg-blue-50/40 px-3 py-2.5 dark:border-slate-800 dark:bg-blue-950/10 ${serverError ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''}`}>
      {/* Rule 25 §6: gợi ý phím tắt → tooltip, nhãn nhóm chỉ còn "Tạo nhanh" */}
      <p className="mb-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-500" title="Nhấn Enter để lưu">Tạo nhanh</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4 2xl:grid-cols-[minmax(220px,3fr)_repeat(2,minmax(120px,1fr))_minmax(180px,2fr)_repeat(2,minmax(120px,1fr))_minmax(120px,2fr)_auto]">
        <div>
          <CustomSelect size="sm" searchable value={employeeId} onChange={setEmployeeId} ariaLabel="Nhân sự" placeholder="Mã NV / họ tên"
            error={showErrors ? errors.employee : undefined}
            options={people.map((p) => ({ value: p.id, label: `${p.fullName} · ${p.employeeCode}`, sublabel: [p.jobTitle, p.legalEntityName].filter(Boolean).join(' · ') }))} />
        </div>
        <div>
          <DatePicker size="sm" value={submitted} onChange={(v) => setSubmitted(v || todayIso())} placeholder="Ngày nộp" isClearable={false} />
        </div>
        <div>
          <DatePicker size="sm" value={lastDay} onChange={(v) => setLastDay(v || '')} placeholder="Ngày làm việc cuối" error={showErrors ? errors.lastDay : undefined} />
          {!(showErrors && errors.lastDay) && lastDay && lastDay >= submitted && <p className="mt-0.5 text-2xs text-slate-500">Báo trước {daysBetween(submitted, lastDay)} ngày</p>}
        </div>
        <div>
          <CustomSelect size="sm" ariaLabel="Lý do nghỉ việc" value={reasonId} onChange={(v) => setReasonId(v || '')} disabled={!employeeId}
            searchable={reasons.length > 8} placeholder={employeeId ? '— Lý do —' : 'Chọn nhân sự trước'}
            error={showErrors ? errors.reason : undefined} options={reasonOptions(reasons)} />
          {reason?.requiresExitInterview && <p className="mt-0.5 text-2xs text-slate-500">Cần phỏng vấn nghỉ việc</p>}
        </div>
        <div>
          <CustomSelect size="sm" ariaLabel="Được tái tuyển" value={rehire} onChange={(v) => setRehire((v || '') as '' | 'yes' | 'no')}
            placeholder={`Tái tuyển: ${reason ? (reason.defaultRehireEligible ? 'Có' : 'Không') : 'theo lý do'}`}
            options={[{ value: 'yes', label: 'Tái tuyển: Có' }, { value: 'no', label: 'Tái tuyển: Không' }]} />
        </div>
        <div>
          <CustomSelect size="sm" ariaLabel="Khóa tài khoản" value={lockMode} onChange={(v) => setLockMode((v || '') as AccountLockMode | '')}
            disabled={Boolean(employeeId) && !hasUser} placeholder={employeeId && !hasUser ? 'Không có tài khoản' : '— Khóa tài khoản —'}
            error={showErrors ? errors.lockMode : undefined}
            options={[{ value: 'Immediate', label: 'Khóa ngay' }, { value: 'AtLastDay', label: 'Cuối ngày làm việc cuối' }]} />
        </div>
        <div>
          <Input controlSize="sm" aria-label="Ghi chú" value={note} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNote(e.target.value)} placeholder="Ghi chú" />
        </div>
        <div className="flex items-start">
          <Button size="sm" className="gap-1" isLoading={create.isPending} onClick={save}><Save className="h-4 w-4" />Lưu</Button>
        </div>
      </div>
      {serverError && <p className="mt-1.5 text-xs font-medium text-rose-700">{serverError}</p>}
    </div>
  );
};
