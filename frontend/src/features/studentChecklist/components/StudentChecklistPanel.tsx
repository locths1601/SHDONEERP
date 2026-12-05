import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDashed,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileArchive,
  FileWarning,
  Hourglass,
  MinusCircle,
  Pencil,
  Settings2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '../../../stores/authStore';
import { studentFinanceService } from '../../studentFinance/service';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input, Textarea } from '@/components/common/Input';
import { StatusBadge, type StatusTone } from '@/components/common/StatusBadge';
import { BlockSkeleton, QueryErrorState, asApiError, isConflictError } from '@/components/common/QueryState';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { cn, formatDateOnly, formatUtcDateOnly } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import {
  STUDENT_CHECKLIST_KEY,
  useApplicableChecklistTemplates,
  useApplyStudentChecklist,
  useStudentChecklist,
  useUpdateEnrollmentDate,
  useUpdateStudentChecklistItem,
  useAttachChecklistItemDocument,
} from '../hooks';
import {
  CHECKLIST_PERMISSIONS,
  ChecklistItemStatus,
  ITEM_STATUS_LABELS,
  PROGRESS_LEVEL_LABELS,
  REQUIREMENT_LEVEL_LABELS,
  RequirementLevel,
  StudentChecklistItem,
} from '../types';
import { DossierProgressBadge } from './DossierProgressCell';
import { DossierTrackingCard } from './DossierTrackingCard';

interface Props {
  partyId: string;
  canManage?: boolean;
}

/** Tông màu ngữ nghĩa cho trạng thái hạng mục (Rule 20 — StatusBadge). */
const STATUS_TONE: Record<ChecklistItemStatus, StatusTone> = {
  Pending: 'neutral',
  Submitted: 'info',
  Passed: 'success',
  NeedsSupplement: 'warning',
  NotApplicable: 'neutral',
};

const REQUIREMENT_TONE: Record<RequirementLevel, StatusTone> = {
  Required: 'danger',
  Conditional: 'purple',
  Optional: 'neutral',
};

const STATUS_ICON: Record<ChecklistItemStatus, React.ReactNode> = {
  Pending: <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600" />,
  Submitted: <Hourglass className="w-4 h-4 text-sky-500" />,
  Passed: <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
  NeedsSupplement: <AlertTriangle className="w-4 h-4 text-amber-500" />,
  NotApplicable: <MinusCircle className="w-4 h-4 text-slate-300 dark:text-slate-600" />,
};

type ItemFilter = 'all' | 'open' | 'overdue' | 'expired' | ChecklistItemStatus;

const isDone = (i: StudentChecklistItem) =>
  (i.status === 'Passed' || i.status === 'NotApplicable') && !i.isExpired;

const matchFilter = (i: StudentChecklistItem, f: ItemFilter) => {
  if (f === 'all') return true;
  if (f === 'open') return !isDone(i);
  // Quá hạn nộp (chưa đạt) tách riêng khỏi giấy tờ đã đạt nhưng hết hiệu lực — khớp cảnh báo ở danh sách.
  if (f === 'overdue') return i.isOverdue;
  if (f === 'expired') return i.status === 'Passed' && i.isExpired;
  return i.status === f;
};

const toDateInput = (v?: string | null) => (v ? v.slice(0, 10) : '');

export const StudentChecklistPanel: React.FC<Props> = ({ partyId, canManage }) => {
  const { data, isLoading, isError, error: loadError, refetch } = useStudentChecklist(partyId);
  const [enrollmentDate, setEnrollmentDate] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [filter, setFilter] = useState<ItemFilter>('all');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zipStage, setZipStage] = useState('');
  const [zipPassedOnly, setZipPassedOnly] = useState(false);
  const [zipping, setZipping] = useState(false);
  const canExport = useAuthStore((st) => st.hasPermission('student.directory.export'));
  const canViewTemplates = useHasPermission(CHECKLIST_PERMISSIONS.templateView);

  const exportZip = async () => {
    setZipping(true);
    try {
      const res = await studentFinanceService.exportChecklistZip(partyId, { stageCode: zipStage || undefined, passedOnly: zipPassedOnly });
      toast.success(`Đã tải ${res.fileName}${res.fileCount ? ` (${res.fileCount} file)` : ''}.`);
    } catch (err: unknown) {
      toast.error(asApiError(err).message || 'Không xuất được bộ hồ sơ.');
    } finally {
      setZipping(false);
    }
  };

  const hasChecklist = Boolean(data?.checklistId);
  const savedEnrollment = toDateInput(data?.checklistEnrollmentDate ?? data?.profileEnrollmentDate);

  useEffect(() => {
    setEnrollmentDate(savedEnrollment || toDateInput(data?.profileCreatedAtUtc));
  }, [savedEnrollment, data?.profileCreatedAtUtc]);

  const applicable = useApplicableChecklistTemplates(partyId, enrollmentDate || undefined, Boolean(data) && !hasChecklist);
  const applyMutation = useApplyStudentChecklist();
  const enrollmentMutation = useUpdateEnrollmentDate();

  useEffect(() => {
    const list = applicable.data ?? [];
    if (list.length > 0 && !list.some((t) => t.id === selectedTemplateId)) setSelectedTemplateId(list[0].id);
    if (list.length === 0) setSelectedTemplateId('');
  }, [applicable.data, selectedTemplateId]);

  const items = data?.items ?? [];

  const filterCounts = useMemo(() => {
    const c: Record<ItemFilter, number> = {
      all: items.length, open: 0, overdue: 0, expired: 0,
      Pending: 0, Submitted: 0, Passed: 0, NeedsSupplement: 0, NotApplicable: 0,
    };
    items.forEach((i) => {
      if (!isDone(i)) c.open += 1;
      if (i.isOverdue) c.overdue += 1;
      if (i.status === 'Passed' && i.isExpired) c.expired += 1;
      c[i.status] += 1;
    });
    return c;
  }, [items]);

  const stages = useMemo(() => {
    const groups = new Map<string, {
      name: string; order: number; start: string;
      all: StudentChecklistItem[]; items: StudentChecklistItem[];
    }>();
    items.forEach((i) => {
      const g = groups.get(i.stageCode) ?? { name: i.stageName, order: i.stageOrder, start: i.stageStartDate, all: [], items: [] };
      g.all.push(i);
      if (matchFilter(i, filter)) g.items.push(i);
      groups.set(i.stageCode, g);
    });
    return [...groups.entries()]
      .sort((a, b) => a[1].order - b[1].order)
      .filter(([, g]) => g.items.length > 0);
  }, [items, filter]);

  const stageOptions = useMemo(
    () =>
      [...new Map(items.map((i) => [i.stageCode, { name: i.stageName, order: i.stageOrder }])).entries()]
        .sort((a, b) => a[1].order - b[1].order),
    [items]
  );

  if (isLoading) {
    return <BlockSkeleton blocks={3} />;
  }

  if (isError || !data) {
    return <QueryErrorState error={loadError} onRetry={() => refetch()} title="Không tải được checklist hồ sơ" compact />;
  }

  const enrollmentChanged = Boolean(enrollmentDate) && enrollmentDate !== savedEnrollment;
  const templates = applicable.data ?? [];

  const enrollmentField = (
    <div>
      <label className={FIELD_LABEL} htmlFor="enroll-date" title="Mốc tính hạn hồ sơ">
        Ngày nhập học <span className="font-normal normal-case tracking-normal text-slate-400">(mốc tính hạn)</span>
      </label>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Input id="enroll-date" type="date" controlSize="sm" value={enrollmentDate}
            disabled={!canManage} onChange={(e) => setEnrollmentDate(e.target.value)} />
        </div>
        {canManage && enrollmentChanged && (
          <Button size="sm" variant="primary" className="shrink-0" isLoading={enrollmentMutation.isPending}
            onClick={() => enrollmentMutation.mutate({ partyId, enrollmentDate })}>Lưu</Button>
        )}
      </div>
      {!savedEnrollment && (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Chưa lưu ngày nhập học — đang tạm dùng ngày tạo hồ sơ.</p>
      )}
    </div>
  );

  const FILTERS: Array<{ key: ItemFilter; label: string; tone: string }> = [
    { key: 'all', label: 'Tất cả', tone: '' },
    { key: 'open', label: 'Chưa hoàn tất', tone: '' },
    { key: 'overdue', label: 'Quá hạn nộp', tone: 'text-rose-700 dark:text-rose-300' },
    { key: 'expired', label: 'Hết hiệu lực', tone: 'text-rose-700 dark:text-rose-300' },
    { key: 'NeedsSupplement', label: 'Cần bổ sung', tone: 'text-amber-700 dark:text-amber-300' },
    { key: 'Submitted', label: 'Chờ kiểm tra', tone: 'text-sky-700 dark:text-sky-300' },
    { key: 'Pending', label: 'Chưa nộp', tone: '' },
    { key: 'Passed', label: 'Đạt', tone: 'text-emerald-700 dark:text-emerald-300' },
  ];

  return (
    <div className="space-y-4 text-xs">
      <DossierTrackingCard partyId={partyId} canManage={canManage} />

      {!hasChecklist ? (
        /* ===== Chưa áp checklist: luồng 2 bước ===== */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="flex items-start gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Học viên chưa được áp checklist hồ sơ</h3>
              <p className="text-slate-500 mt-0.5">
                Xác nhận ngày nhập học, chọn bộ checklist đang có hiệu lực tại ngày đó rồi bấm "Áp checklist" để bắt đầu theo dõi tiến độ.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)] gap-x-4 gap-y-3 p-4">
            <div className="relative pl-7">
              <span className="absolute left-0 top-0 w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center">1</span>
              {enrollmentField}
            </div>

            <div className="relative pl-7">
              <span className={`absolute left-0 top-0 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                templates.length > 0 ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300'}`}>2</span>
              <label className={FIELD_LABEL} htmlFor="apply-template">
                Bộ checklist có hiệu lực tại ngày nhập học
              </label>

              {applicable.isLoading ? (
                <div className="h-8 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ) : templates.length === 0 ? (
                <div className="flex items-start gap-2 p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                  <div className="min-w-0">
                    <p className="font-semibold">Chưa có bộ checklist nào đang ban hành cho ngày {enrollmentDate ? formatDateOnly(enrollmentDate) : 'này'}.</p>
                    <p className="mt-0.5 text-amber-700 dark:text-amber-300">
                      Thử đổi ngày nhập học, hoặc ban hành một bộ checklist áp dụng cho pháp nhân của học viên.
                    </p>
                    {canViewTemplates && (
                      <Link to="/student-checklist-templates"
                        className="inline-flex items-center gap-1 mt-1.5 font-semibold text-sky-700 dark:text-sky-300 hover:underline">
                        <Settings2 className="w-3.5 h-3.5" /> Mở Cấu hình checklist hồ sơ
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <CustomSelect id="apply-template" size="sm" containerClassName="w-full sm:flex-1 min-w-0" value={selectedTemplateId} disabled={!canManage}
                    onChange={(v) => setSelectedTemplateId(v)}
                    options={templates.map((t) => ({
                      value: t.id,
                      label: `${t.name} (v${t.versionNo}) · ${t.legalEntityName ?? 'Tất cả pháp nhân'}`,
                    }))} />
                  {canManage && (
                    <Button size="sm" variant="primary" className="shrink-0" icon={<ClipboardCheck className="w-3.5 h-3.5" />}
                      disabled={!selectedTemplateId} isLoading={applyMutation.isPending}
                      onClick={() => applyMutation.mutate({ partyId, payload: { templateId: selectedTemplateId, enrollmentDate } })}>
                      Áp checklist
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* ===== Tổng quan: bộ checklist + tiến độ ===== */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
            {/* Panel nằm trong cột hẹp hơn màn hình (trang 360 ở 1024px, cửa sổ hồ sơ du học): chia 2 cột từ xl. */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 p-4">
              <div className="min-w-0 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Bộ checklist đang áp</div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5" title={data.templateName ?? ''}>
                      {data.templateName} <span className="font-normal text-slate-500">· v{data.templateVersionNo}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Áp ngày {formatUtcDateOnly(data.appliedAtUtc)}{data.appliedByName ? ` bởi ${data.appliedByName}` : ''}
                    </div>
                  </div>
                  <DossierProgressBadge level={data.progressLevel ?? 'OnTrack'} />
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">{data.progressPercent ?? 0}%</span>
                    <span
                      className="text-slate-500"
                      title={`Mức tiến độ: ${Object.values(PROGRESS_LEVEL_LABELS).slice(1).join(' · ')}. Hạng mục "Nếu có" chỉ tính khi chuyển khỏi trạng thái "Không áp dụng".`}
                    >
                      <strong className="text-slate-800 dark:text-slate-200">{data.passedItems ?? 0}</strong>/{data.countedItems ?? 0} hạng mục đạt
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1.5">
                    <div className={`h-full rounded-full transition-all ${data.progressLevel === 'Overdue' ? 'bg-rose-500' : data.progressLevel === 'Completed' ? 'bg-emerald-500' : 'bg-sky-500'}`}
                      style={{ width: `${data.progressPercent ?? 0}%` }} />
                  </div>
                </div>
              </div>

              <div className="xl:w-56 xl:border-l xl:pl-4 border-slate-100 dark:border-slate-800">{enrollmentField}</div>
            </div>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-px bg-slate-100 dark:bg-slate-800 border-t border-slate-100 dark:border-slate-800 [&>*]:bg-white dark:[&>*]:bg-slate-900">
              <div className="px-3 sm:px-4 py-2.5 min-w-0">
                <div className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> Giai đoạn hiện tại</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">{data.currentStageName ?? '—'}</div>
              </div>
              <div className="px-3 sm:px-4 py-2.5 min-w-0">
                <div className="text-[11px] text-slate-500 flex items-center gap-1"><CalendarClock className="w-3 h-3" /> Hạn gần nhất</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{data.nextDueDate ? formatDateOnly(data.nextDueDate) : '—'}</div>
              </div>
              <button type="button" onClick={() => setFilter('overdue')}
                className={`px-3 sm:px-4 py-2.5 min-w-0 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500/50 ${data.overdueItems ? '!bg-rose-50 dark:!bg-rose-950/40 hover:!bg-rose-100/70' : 'hover:!bg-slate-50 dark:hover:!bg-slate-800/60'}`}>
                <div className="text-[11px] text-slate-500 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Quá hạn</div>
                <div className={`text-lg font-bold leading-6 ${data.overdueItems ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-slate-100'}`}>{data.overdueItems ?? 0}</div>
              </button>
              <button type="button" onClick={() => setFilter('NeedsSupplement')}
                className="px-3 sm:px-4 py-2.5 min-w-0 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500/50 hover:!bg-slate-50 dark:hover:!bg-slate-800/60">
                <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate"><FileWarning className="w-3 h-3 shrink-0" /> Cần bổ sung · Chờ KT</div>
                <div className="text-lg font-bold leading-6 text-slate-900 dark:text-slate-100">
                  <span className={data.needsSupplementItems ? 'text-amber-700 dark:text-amber-300' : ''}>{data.needsSupplementItems ?? 0}</span>
                  <span className="text-slate-300 dark:text-slate-600 font-normal mx-1">·</span>
                  <span className={data.submittedItems ? 'text-sky-700 dark:text-sky-300' : ''}>{data.submittedItems ?? 0}</span>
                </div>
              </button>
            </div>
          </div>

          {data.overdueItemsCsv && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200">
              <FileWarning className="w-4 h-4 shrink-0 mt-0.5" />
              <span><strong>Hồ sơ quá hạn:</strong> {data.overdueItemsCsv}</span>
            </div>
          )}

          {/* ===== Lọc nhanh + tải ZIP: một hàng, tab cuộn ngang (Rule 25 §5) ===== */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div role="tablist" aria-label="Lọc hạng mục" className="flex flex-1 min-w-0 flex-nowrap items-center gap-1 overflow-x-auto pb-0.5">
              {FILTERS.filter((f) => f.key === 'all' || f.key === 'open' || filterCounts[f.key] > 0).map((f) => {
                const active = filter === f.key;
                return (
                  <Button key={f.key} type="button" role="tab" aria-selected={active} size="xs"
                    variant={active ? 'primary' : 'outline'}
                    className={cn('shrink-0 gap-1.5', !active && (f.tone || 'text-slate-600 dark:text-slate-300'))}
                    onClick={() => setFilter(f.key)}>
                    {f.label}
                    <span className={cn('tabular-nums text-[11px] px-1.5 rounded-full', active ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>
                      {filterCounts[f.key]}
                    </span>
                  </Button>
                );
              })}
            </div>

            {canExport && (
              <div className="flex items-center gap-1.5 shrink-0 min-w-0" aria-label="Tải bộ hồ sơ theo tên file chuẩn">
                <CustomSelect size="sm" containerClassName="min-w-0 flex-1 sm:flex-none sm:w-44" ariaLabel="Giai đoạn cần tải"
                  placeholder="Tất cả giai đoạn" value={zipStage} onChange={(v) => setZipStage(v)}
                  options={[
                    { value: '', label: 'Tất cả giai đoạn' },
                    ...stageOptions.map(([code, st]) => ({ value: code, label: st.name })),
                  ]} />
                <label className="inline-flex items-center gap-1 px-1 text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap" title="Chỉ tải file đã Đạt">
                  <input type="checkbox" checked={zipPassedOnly} onChange={(e) => setZipPassedOnly(e.target.checked)} className="rounded border-slate-300" />
                  Chỉ Đạt
                </label>
                <Button size="sm" variant="secondary" className="shrink-0" icon={<FileArchive className="w-3.5 h-3.5" />} isLoading={zipping} onClick={exportZip}
                  title="Tải ZIP bộ hồ sơ, đặt tên file theo Phụ lục 4A" aria-label="Tải ZIP bộ hồ sơ">
                  <span className="hidden md:inline">Tải ZIP</span>
                </Button>
              </div>
            )}
          </div>

          {/* ===== Hạng mục theo giai đoạn ===== */}
          {stages.map(([code, g]) => {
            const counted = g.all.filter((i) => i.isCounted);
            const passed = counted.filter((i) => i.status === 'Passed' && !i.isExpired).length;
            const pct = counted.length ? Math.round((passed / counted.length) * 100) : 100;
            const stageDone = g.all.every(isDone);
            const hasOverdue = g.all.some((i) => i.isOverdue || i.isExpired);
            const isCollapsed = collapsed[code] ?? (stageDone && filter === 'all');
            return (
              <div key={code} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
                <button type="button" onClick={() => setCollapsed((c) => ({ ...c, [code]: !isCollapsed }))}
                  aria-expanded={!isCollapsed}
                  className="w-full px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500/50 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-3 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors">
                  <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                  {stageDone
                    ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    : hasOverdue
                      ? <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                      : <CircleDashed className="w-4 h-4 text-sky-500 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{g.name}</div>
                    <div className="text-[11px] text-slate-500">Bắt đầu {formatDateOnly(g.start)} · {g.all.length} hạng mục</div>
                  </div>
                  <div className="hidden sm:flex items-center gap-2 shrink-0">
                    <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div className={`h-full rounded-full ${stageDone ? 'bg-emerald-500' : hasOverdue ? 'bg-rose-500' : 'bg-sky-500'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300 w-10 text-right">{passed}/{counted.length}</span>
                  </div>
                </button>
                {!isCollapsed && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {g.items.map((item) => (
                      <ChecklistItemRow key={item.id} item={item} canManage={canManage}
                        isEditing={editingId === item.id}
                        onEdit={() => setEditingId(item.id)}
                        onDone={() => setEditingId(null)} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {stages.length === 0 && (
            <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              Không có hạng mục nào khớp bộ lọc.
              {filter !== 'all' && (
                <Button type="button" variant="outline" size="xs" onClick={() => setFilter('all')}>Xem tất cả hạng mục</Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

interface RowProps {
  item: StudentChecklistItem;
  canManage?: boolean;
  isEditing: boolean;
  onEdit: () => void;
  onDone: () => void;
}

const ChecklistItemRow: React.FC<RowProps> = ({ item, canManage, isEditing, onEdit, onDone }) => {
  const qc = useQueryClient();
  const update = useUpdateStudentChecklistItem();
  const attach = useAttachChecklistItemDocument();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<ChecklistItemStatus>(item.status);
  const [issuedDate, setIssuedDate] = useState(toDateInput(item.issuedDate));
  const [receivedDate, setReceivedDate] = useState(toDateInput(item.receivedDate));
  const [note, setNote] = useState(item.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!isEditing) return;
    setConflict(false);
    setStatus(item.status);
    setIssuedDate(toDateInput(item.issuedDate));
    setReceivedDate(toDateInput(item.receivedDate));
    setNote(item.note ?? '');
    setError(null);
  }, [isEditing, item]);

  const save = async () => {
    if (status === 'NeedsSupplement' && !note.trim()) {
      setError('Ghi rõ nội dung cần bổ sung/chỉnh sửa.');
      return;
    }
    try {
      await update.mutateAsync({
        itemId: item.id,
        payload: {
          status,
          issuedDate: issuedDate || null,
          receivedDate: receivedDate || null,
          note: note.trim() || null,
          rowVersion: item.rowVersion,
        },
      });
      onDone();
    } catch (err: unknown) {
      if (isConflictError(err)) {
        setConflict(true);
        setError(null);
        return;
      }
      setError(asApiError(err).message || 'Không thể cập nhật.');
    }
  };

  const allowedStatuses = (Object.keys(ITEM_STATUS_LABELS) as ChecklistItemStatus[]).filter(
    (s) => s !== 'NotApplicable' || item.requirementLevel !== 'Required'
  );

  return (
    <div className={`px-4 py-3 ${isEditing ? 'bg-sky-50/40 dark:bg-sky-950/10' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'} ${item.status === 'NotApplicable' ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0" title={ITEM_STATUS_LABELS[item.status]}>{STATUS_ICON[item.status]}</span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className="font-medium text-[13px] text-slate-900 dark:text-slate-100"
                  title={[item.requirement, item.fileNamePattern ? `Tên file: ${item.fileNamePattern}` : '']
                    .filter(Boolean).join('\n') || undefined}
                >
                  {item.documentName}
                </span>
                <StatusBadge status={item.requirementLevel} label={REQUIREMENT_LEVEL_LABELS[item.requirementLevel]}
                  tone={REQUIREMENT_TONE[item.requirementLevel]} size="sm" />
                {item.submissionTiming === 'Later' && (
                  <StatusBadge status="Later" label="Bổ sung sau" tone="neutral" size="sm" />
                )}
              </div>
              {/* Yêu cầu là chữ tĩnh của mẫu: nằm trong tooltip tên hồ sơ, không thành dòng phụ (Rule 25 §6). */}
              {item.requirement && <span className="sr-only">{item.requirement}</span>}
            </div>

            <div className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-end sm:shrink-0 sm:text-right">
              <StatusBadge status={item.status} label={ITEM_STATUS_LABELS[item.status]} tone={STATUS_TONE[item.status]} size="sm" />
              {/* Hạn nộp chỉ còn ý nghĩa khi hạng mục chưa xong. */}
              {(item.isOverdue || (item.status !== 'Passed' && item.status !== 'NotApplicable')) && (
                <div className={`text-[11px] ${item.isOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500'}`}>
                  Hạn {formatDateOnly(item.dueDate)}{item.isOverdue ? ' · quá hạn' : ''}
                </div>
              )}
              {item.expiryDate && (
                <div className={`text-[11px] ${item.isExpired ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}`}>
                  Hiệu lực đến {formatDateOnly(item.expiryDate)}{item.isExpired ? ' · hết hạn' : ''}
                </div>
              )}
            </div>
          </div>

          {item.note && !isEditing && (
            <p className="mt-1.5 text-[11px] px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 break-words">
              <strong>Ghi chú:</strong> {item.note}
            </p>
          )}

          {(item.receivedDate || item.documentId || canManage) && !isEditing && (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {item.receivedDate ? `Nhận ${formatDateOnly(item.receivedDate)}` : ''}
                {item.receivedDate && item.checkedByName ? ' · ' : ''}
                {item.checkedByName ? `Kiểm tra: ${item.checkedByName}` : ''}
              </span>
              <div className="flex items-center gap-1">
                {item.documentId && (
                  <>
                    <Button asChild variant="ghost" size="xs" className="text-emerald-700 dark:text-emerald-400">
                      <a href={`/files/checklist-item/${item.id}`} target="_blank" rel="noopener noreferrer"
                        title="Mở bản scan ở tab mới (PDF / ảnh xem trực tiếp)">
                        <Eye className="w-3.5 h-3.5" />
                        Xem scan
                      </a>
                    </Button>
                    <IconButton icon={Download} label="Tải bản scan với tên file chuẩn (Phụ lục 4A)" size="xs"
                      className="text-emerald-700 dark:text-emerald-400"
                      onClick={() => studentFinanceService.downloadChecklistItem(item.id, item.documentCode)
                        .catch((err: unknown) => toast.error(asApiError(err).message || 'Không tải được bản scan.'))} />
                  </>
                )}
                {canManage && (
                  <>
                    <input ref={fileInputRef} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png"
                      aria-label={`Tải bản scan ${item.documentName}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) attach.mutate({ itemId: item.id, file: f });
                        e.target.value = '';
                      }} />
                    <Button type="button" variant="ghost" size="xs" isLoading={attach.isPending}
                      icon={<Upload className="w-3.5 h-3.5" />} onClick={() => fileInputRef.current?.click()}>
                      {attach.isPending ? 'Đang tải…' : item.documentId ? 'Thay scan' : 'Tải scan'}
                    </Button>
                    <Button type="button" variant="ghost" size="xs" className="text-sky-700 dark:text-sky-300"
                      icon={<Pencil className="w-3.5 h-3.5" />} onClick={onEdit}>
                      Cập nhật
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {isEditing && (
            <div className="mt-2.5 p-3 rounded-lg border border-sky-200 dark:border-sky-900/60 bg-white dark:bg-slate-900 space-y-3">
              <div>
                <div className={FIELD_LABEL}>Trạng thái</div>
                <div role="radiogroup" aria-label="Trạng thái hạng mục" className="flex flex-wrap gap-1">
                  {allowedStatuses.map((s) => (
                    <Button key={s} type="button" role="radio" aria-checked={status === s} size="xs"
                      variant={status === s ? 'primary' : 'outline'} className="gap-1.5"
                      onClick={() => setStatus(s)}>
                      <span className="[&>svg]:w-3.5 [&>svg]:h-3.5">{STATUS_ICON[s]}</span>
                      {ITEM_STATUS_LABELS[s]}
                    </Button>
                  ))}
                </div>
              </div>
              <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
                <Input type="date" controlSize="sm" id={`recv-${item.id}`} label="Ngày nhận hồ sơ" value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)} />
                <Input type="date" controlSize="sm" id={`issued-${item.id}`} label="Ngày cấp/công chứng" value={issuedDate}
                  helperText={item.validityDays ? `Hiệu lực ${item.validityDays} ngày kể từ ngày cấp` : undefined}
                  onChange={(e) => setIssuedDate(e.target.value)} />
              </div>
              <Textarea id={`note-${item.id}`} rows={2} label="Ghi chú / nội dung cần bổ sung" required={status === 'NeedsSupplement'}
                value={note} onChange={(e) => setNote(e.target.value)}
                placeholder={status === 'NeedsSupplement' ? 'VD: Bản công chứng đã quá 6 tháng, cần công chứng lại' : ''} />
              {error && <p role="alert" className={FIELD_ERROR}>{error}</p>}
              {conflict && (
                <div role="alert" className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200">
                  <span className="flex-1 min-w-0">Hạng mục đã được người khác cập nhật. Tải lại dữ liệu mới nhất rồi thao tác lại.</span>
                  <Button type="button" size="xs" variant="outline" className="shrink-0"
                    onClick={() => {
                      qc.invalidateQueries({ queryKey: STUDENT_CHECKLIST_KEY });
                      onDone();
                    }}>
                    Tải lại dữ liệu mới nhất
                  </Button>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={onDone} disabled={update.isPending}>Huỷ</Button>
                <Button size="sm" variant="primary" onClick={save} isLoading={update.isPending}>Lưu</Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
