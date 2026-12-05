import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowDown, ArrowUp, ClipboardList, Gauge, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  Button, ConfirmDialog, CustomSelect, EmptyState, Input, Modal, PageContainer, Skeleton, StatusBadge, Switch, Tabs, Textarea,
  type SelectOption,
} from '@/components/common';
import { apiClient } from '@/lib/apiClient';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { Dash, HrmDataTable, type FixedColumn, type GridColumn } from '@/pages/hrm/components/columns';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useActiveLookupItems } from '@/features/hrm-setup/hooks/useHrmSetup';
import {
  CONTROL_LABELS, METRIC_KIND_LABELS, exitInterviewService, useExitCatalogs, useExitMetrics, useExitMutation, useExitTemplates,
  type ControlType, type ExitMetric, type ExitTemplate, type ExitTemplateQuestion, type MetricKind, type SaveExitTemplateRequest,
} from '../exitInterviewApi';

/**
 * Thiết lập → Phỏng vấn nghỉ việc (E5.3): mẫu phỏng vấn (điều kiện áp dụng + bộ câu hỏi) và chỉ tiêu chuẩn để báo cáo.
 * Lưu mẫu có câu hỏi thay đổi → server phát hành phiên bản biểu mẫu mới; phiếu đã phát giữ ảnh chụp câu hỏi cũ.
 */

// ------------------------------------------------------------------ hằng số & tiện ích

const ANY = '__any__';
const FORM_PREFIX = 'HRM_EXIT_INTERVIEW_';
const TEMPLATE_CODE_RE = /^[A-Z0-9_]{2,30}$/;
const METRIC_CODE_RE = /^[A-Z0-9_]{2,40}$/;
const LABEL_MAX = 500;
const MAX_QUESTIONS = 60;

const CHOICE_TYPES: ControlType[] = ['RADIO', 'SELECT', 'MULTISELECT'];
const CONTROL_TYPES = Object.keys(CONTROL_LABELS) as ControlType[];
const METRIC_KINDS = Object.keys(METRIC_KIND_LABELS) as MetricKind[];
/** Kiểu câu hỏi tương thích với từng loại chỉ tiêu (trùng quy tắc server). */
const METRIC_COMPAT: Record<MetricKind, ControlType[]> = {
  Scale5: ['RADIO', 'SELECT', 'NUMBER'],
  YesNo: ['BOOLEAN'],
  Choice: ['RADIO', 'SELECT'],
  Text: ['TEXT', 'TEXTAREA'],
};
const isChoice = (t: ControlType) => CHOICE_TYPES.includes(t);
const compatible = (kind: MetricKind, t: ControlType) => METRIC_COMPAT[kind].includes(t);

const panelCls = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';

let keySeq = 0;
const nextKey = () => `q${++keySeq}`;

interface DraftQuestion extends ExitTemplateQuestion { key: string }
interface Draft {
  code: string;
  name: string;
  description: string;
  legalEntityId: string | null;
  reasonGroupId: string | null;
  priority: string;
  isActive: boolean;
  questions: DraftQuestion[];
}
interface QuestionErrors { label?: string; catalog?: string; metric?: string }
interface DraftErrors {
  code?: string;
  name?: string;
  priority?: string;
  questions?: string;
  q: Record<string, QuestionErrors>;
  count: number;
}

const newQuestion = (): DraftQuestion => ({
  key: nextKey(), fieldCode: '', label: '', controlType: 'RADIO', required: true, catalogId: null, catalogName: null, displayOrder: 0, metricCode: null,
});

const toDraft = (t?: ExitTemplate): Draft => (t
  ? {
    code: t.code,
    name: t.name,
    description: t.description ?? '',
    legalEntityId: t.legalEntityId ?? null,
    reasonGroupId: t.reasonGroupId ?? null,
    priority: String(t.priority),
    isActive: t.isActive,
    questions: [...t.questions].sort((a, b) => a.displayOrder - b.displayOrder).map((q) => ({ ...q, key: nextKey() })),
  }
  : { code: '', name: '', description: '', legalEntityId: null, reasonGroupId: null, priority: '100', isActive: true, questions: [newQuestion()] });

/** Phần câu hỏi quyết định phiên bản biểu mẫu (không gồm gắn chỉ tiêu). */
const questionSignature = (qs: ExitTemplateQuestion[]) =>
  JSON.stringify(qs.map((q) => [q.fieldCode, q.label.trim(), q.controlType, q.required, isChoice(q.controlType) ? q.catalogId ?? null : null]));
const draftSignature = (d: Draft) =>
  JSON.stringify({ ...d, questions: d.questions.map(({ key: _k, catalogName: _c, displayOrder: _o, ...rest }) => rest) });

function validateDraft(d: Draft, isNew: boolean, metrics: ExitMetric[]): DraftErrors {
  const e: DraftErrors = { q: {}, count: 0 };
  const add = () => { e.count += 1; };
  if (isNew) {
    const code = d.code.trim();
    if (!code) { e.code = 'Nhập mã mẫu.'; add(); }
    else if (!TEMPLATE_CODE_RE.test(code)) { e.code = 'Mã gồm 2–30 ký tự A-Z, 0-9 hoặc dấu gạch dưới (_).'; add(); }
  }
  if (!d.name.trim()) { e.name = 'Nhập tên mẫu phỏng vấn.'; add(); }
  if (d.priority.trim() === '' || !/^\d{1,4}$/.test(d.priority.trim())) { e.priority = 'Nhập số nguyên từ 0 đến 9999.'; add(); }
  if (d.questions.length === 0) { e.questions = 'Mẫu phải có ít nhất một câu hỏi.'; add(); }
  if (d.questions.length > MAX_QUESTIONS) { e.questions = `Mẫu tối đa ${MAX_QUESTIONS} câu hỏi.`; add(); }

  const metricByCode = new Map(metrics.map((m) => [m.code, m]));
  const firstUse = new Map<string, number>();
  d.questions.forEach((q, i) => {
    const qe: QuestionErrors = {};
    const label = q.label.trim();
    if (!label) qe.label = 'Nhập nội dung câu hỏi.';
    else if (label.length > LABEL_MAX) qe.label = `Tối đa ${LABEL_MAX} ký tự (hiện ${label.length}).`;
    if (isChoice(q.controlType) && !q.catalogId) qe.catalog = 'Chọn danh mục lựa chọn cho câu hỏi dạng chọn.';
    if (q.metricCode) {
      const m = metricByCode.get(q.metricCode);
      if (!m || !m.isActive) qe.metric = `Chỉ tiêu ${q.metricCode} không có hoặc đã ngừng dùng — bỏ gắn hoặc chọn chỉ tiêu khác.`;
      else if (!compatible(m.valueKind, q.controlType))
        qe.metric = `Chỉ tiêu "${m.name}" cần câu hỏi kiểu ${METRIC_COMPAT[m.valueKind].map((t) => CONTROL_LABELS[t]).join(' / ')}.`;
      else if (firstUse.has(q.metricCode)) qe.metric = `Chỉ tiêu này đã gắn ở câu ${firstUse.get(q.metricCode)! + 1}; mỗi chỉ tiêu chỉ gắn một câu.`;
      else firstUse.set(q.metricCode, i);
    }
    const n = Object.keys(qe).length;
    if (n) { e.q[q.key] = qe; e.count += n; }
  });
  return e;
}

const conditionSummary = (t: ExitTemplate) =>
  `${t.legalEntityName || 'Mọi pháp nhân'} · ${t.reasonGroupName || 'Mọi nhóm lý do'} · Ưu tiên ${t.priority}`;

// ------------------------------------------------------------------ khối trạng thái dùng chung

const ErrorBlock: React.FC<{ message?: string; onRetry: () => void; retrying?: boolean }> = ({ message, onRetry, retrying }) => (
  <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
    <AlertTriangle className="h-5 w-5" aria-hidden />
    <p>{message || 'Không tải được dữ liệu.'}</p>
    <Button size="sm" variant="outline" isLoading={retrying} onClick={onRetry}><RefreshCw className="mr-1 h-4 w-4" />Thử lại</Button>
  </div>
);

const ListSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-2" aria-busy="true" aria-label="Đang tải">
    {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
  </div>
);

// ------------------------------------------------------------------ trang

type TabKey = 'templates' | 'metrics';

export const ExitInterviewSetupPage: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('templates');
  return (
    <PageContainer
      compact
      title="Thiết lập phỏng vấn nghỉ việc"
      subtitle="Mẫu phỏng vấn theo pháp nhân / nhóm lý do nghỉ việc và chỉ tiêu chuẩn dùng cho báo cáo"
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Quản trị Nhân sự (HRM)' }, { label: 'Thiết lập phỏng vấn nghỉ việc' }]}
      actions={(
        <Tabs
          size="sm"
          showDropdown={false}
          activeTab={tab}
          onChange={(id) => setTab(id as TabKey)}
          tabs={[
            { id: 'templates', label: 'Mẫu phỏng vấn', icon: <ClipboardList className="h-4 w-4" /> },
            { id: 'metrics', label: 'Chỉ tiêu chuẩn', icon: <Gauge className="h-4 w-4" /> },
          ]}
        />
      )}
    >
      {tab === 'templates' ? <TemplatesTab /> : <MetricsTab />}
    </PageContainer>
  );
};

// ------------------------------------------------------------------ tab mẫu phỏng vấn

type Mode = { kind: 'none' } | { kind: 'new' } | { kind: 'edit'; id: string };
const modeKey = (m: Mode) => (m.kind === 'edit' ? m.id : m.kind);

const TemplatesTab: React.FC = () => {
  const templatesQuery = useExitTemplates();
  const templates = templatesQuery.data ?? [];
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [mode, setMode] = useState<Mode>({ kind: 'none' });
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<Mode | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Lần đầu có dữ liệu: mở sẵn mẫu đầu tiên trên màn rộng.
  useEffect(() => {
    if (mode.kind === 'none' && isDesktop && templates.length > 0) setMode({ kind: 'edit', id: templates[0].id });
  }, [templates.length, isDesktop]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback((m: Mode) => {
    setMode(m);
    setDirty(false);
    if (!isDesktop) requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [isDesktop]);

  const request = (m: Mode) => {
    if (modeKey(m) === modeKey(mode)) return;
    if (dirty) setPending(m);
    else go(m);
  };

  const selected = mode.kind === 'edit' ? templates.find((t) => t.id === mode.id) : undefined;

  return (
    <div className="grid min-w-0 gap-x-4 gap-y-3 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
      <aside className={`${panelCls} flex min-w-0 flex-col p-3 lg:sticky lg:top-2 lg:max-h-[calc(100dvh-140px)] short:lg:max-h-[calc(100dvh-110px)]`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Mẫu phỏng vấn{templates.length > 0 && <span className="ml-1 font-normal text-slate-500">({templates.length})</span>}
          </h2>
          <Button size="sm" onClick={() => request({ kind: 'new' })} aria-label="Thêm mẫu phỏng vấn" title="Thêm mẫu phỏng vấn">
            <Plus className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Thêm mẫu</span>
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {templatesQuery.isLoading ? (
            <ListSkeleton />
          ) : templatesQuery.isError ? (
            <ErrorBlock message={(templatesQuery.error as Error | null)?.message} retrying={templatesQuery.isFetching} onRetry={() => void templatesQuery.refetch()} />
          ) : templates.length === 0 ? (
            <EmptyState
              className="p-4"
              icon={<ClipboardList className="h-5 w-5" />}
              title="Chưa có mẫu phỏng vấn"
              description="Tạo mẫu đầu tiên để hệ thống tự phát phiếu phỏng vấn khi nhân sự nghỉ việc."
              action={{ label: 'Tạo mẫu', onClick: () => request({ kind: 'new' }), icon: <Plus className="h-4 w-4" /> }}
            />
          ) : (
            <ul className="space-y-1.5">
              {templates.map((t) => {
                const active = mode.kind === 'edit' && mode.id === t.id;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => request({ kind: 'edit', id: t.id })}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full rounded-xl border px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                        active
                          ? 'border-blue-400 bg-blue-50 dark:border-sky-600 dark:bg-sky-950/40'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100" title={t.name}>{t.name}</span>
                        <StatusBadge size="sm" status={t.isActive ? 'Active' : 'Inactive'} label={t.isActive ? 'Đang dùng' : 'Ngừng dùng'} className="shrink-0" />
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500" title={t.formCode}>{t.code}</div>
                      <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400" title={conditionSummary(t)}>{conditionSummary(t)}</div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
                        <span>{t.publishedVersionNo ? `Phiên bản v${t.publishedVersionNo}` : 'Chưa phát hành'}</span>
                        <span>{t.questions.length} câu hỏi</span>
                        <span>{t.interviewCount} phiếu đã phát</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <div ref={editorRef} className="min-w-0 scroll-mt-16">
        {mode.kind === 'none' ? (
          <div className={`${panelCls} hidden p-8 text-center text-sm text-slate-500 lg:block`}>
            Chọn một mẫu bên trái để chỉnh sửa, hoặc bấm “Thêm mẫu”.
          </div>
        ) : mode.kind === 'edit' && !selected ? (
          <div className={`${panelCls} p-4 text-center text-sm text-slate-500`}>
            {templatesQuery.isFetching || templatesQuery.isLoading ? 'Đang tải mẫu…' : 'Không tìm thấy mẫu (có thể đã bị xóa).'}
          </div>
        ) : (
          <TemplateEditor
            key={modeKey(mode)}
            template={selected}
            onDirtyChange={setDirty}
            onCreated={(t) => go({ kind: 'edit', id: t.id })}
            onCancelNew={() => go(templates[0] && isDesktop ? { kind: 'edit', id: templates[0].id } : { kind: 'none' })}
          />
        )}
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        title="Bỏ thay đổi chưa lưu?"
        description="Mẫu đang sửa có thay đổi chưa lưu. Chuyển sang mục khác sẽ mất các thay đổi này."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Ở lại"
        destructive
        onConfirm={() => { if (pending) go(pending); setPending(null); }}
      />
    </div>
  );
};

// ------------------------------------------------------------------ trình sửa mẫu

interface TemplateEditorProps {
  template?: ExitTemplate;
  onDirtyChange: (dirty: boolean) => void;
  onCreated: (t: ExitTemplate) => void;
  onCancelNew: () => void;
}

const TemplateEditor: React.FC<TemplateEditorProps> = ({ template, onDirtyChange, onCreated, onCancelNew }) => {
  const isNew = !template;
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>('/organization/legal-entities/lookup')) || [],
  });
  const reasonGroupsQuery = useActiveLookupItems('termination-reason-groups', true);
  const metricsQuery = useExitMetrics();
  const catalogsQuery = useExitCatalogs();
  const metrics = metricsQuery.data ?? [];
  const catalogs = catalogsQuery.data ?? [];

  const [draft, setDraft] = useState<Draft>(() => toDraft(template));
  const [baseline, setBaseline] = useState(() => draftSignature(toDraft(template)));
  const [touched, setTouched] = useState(false);
  const [removeKey, setRemoveKey] = useState<string | null>(null);

  // Tải lại bản nháp khi server trả phiên bản mới của mẫu (sau khi lưu / người khác sửa).
  useEffect(() => {
    if (!template) return;
    const d = toDraft(template);
    setDraft(d);
    setBaseline(draftSignature(d));
    setTouched(false);
  }, [template?.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = draftSignature(draft) !== baseline;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const errors = useMemo(() => validateDraft(draft, isNew, metrics), [draft, isNew, metrics]);
  const showErr = touched;
  const questionsChanged = !isNew && questionSignature(draft.questions) !== questionSignature(template!.questions.slice().sort((a, b) => a.displayOrder - b.displayOrder));

  const patch = (p: Partial<Draft>) => { setDraft((d) => ({ ...d, ...p })); setTouched(true); };
  const updateQ = (key: string, p: Partial<DraftQuestion>) => {
    setDraft((d) => ({ ...d, questions: d.questions.map((q) => (q.key === key ? { ...q, ...p } : q)) }));
    setTouched(true);
  };
  const moveQ = (i: number, delta: -1 | 1) => setDraft((d) => {
    const qs = [...d.questions];
    [qs[i], qs[i + delta]] = [qs[i + delta], qs[i]];
    return { ...d, questions: qs };
  });
  const removeQ = (key: string) => setDraft((d) => ({ ...d, questions: d.questions.filter((q) => q.key !== key) }));
  const addQ = () => { setDraft((d) => ({ ...d, questions: [...d.questions, newQuestion()] })); };

  const changeControl = (q: DraftQuestion, controlType: ControlType) => {
    const metric = q.metricCode ? metrics.find((m) => m.code === q.metricCode) : undefined;
    updateQ(q.key, {
      controlType,
      catalogId: isChoice(controlType) ? q.catalogId ?? null : null,
      catalogName: isChoice(controlType) ? q.catalogName ?? null : null,
      metricCode: metric && !compatible(metric.valueKind, controlType) ? null : q.metricCode ?? null,
    });
  };

  // ---- lựa chọn
  const legalOptions: SelectOption[] = useMemo(() => {
    const opts: SelectOption[] = [{ value: ANY, label: 'Mọi pháp nhân' }, ...legalEntities.map((l) => ({ value: l.id, label: l.name }))];
    if (draft.legalEntityId && !legalEntities.some((l) => l.id === draft.legalEntityId))
      opts.push({ value: draft.legalEntityId, label: template?.legalEntityName || draft.legalEntityId });
    return opts;
  }, [legalEntities, draft.legalEntityId, template?.legalEntityName]);

  const reasonGroups = reasonGroupsQuery.data ?? [];
  const reasonOptions: SelectOption[] = useMemo(() => {
    const fits = reasonGroups.filter((g) => !g.legalEntityId || g.legalEntityId === draft.legalEntityId);
    const opts: SelectOption[] = [
      { value: ANY, label: 'Mọi nhóm lý do' },
      ...fits.map((g) => ({ value: g.id, label: g.name, sublabel: g.legalEntityId ? g.legalEntityName ?? undefined : 'Chung tập đoàn' })),
    ];
    if (draft.reasonGroupId && !fits.some((g) => g.id === draft.reasonGroupId))
      opts.push({ value: draft.reasonGroupId, label: template?.reasonGroupName || 'Nhóm lý do hiện tại', sublabel: 'Không còn trong danh sách đang dùng' });
    return opts;
  }, [reasonGroups, draft.legalEntityId, draft.reasonGroupId, template?.reasonGroupName]);

  const onLegalChange = (v: string) => {
    const legalEntityId = v === ANY || !v ? null : v;
    const group = reasonGroups.find((g) => g.id === draft.reasonGroupId);
    const keepGroup = !group || !group.legalEntityId || group.legalEntityId === legalEntityId;
    patch({ legalEntityId, reasonGroupId: keepGroup ? draft.reasonGroupId : null });
  };

  const catalogOptions = (q: DraftQuestion): SelectOption[] => {
    const opts: SelectOption[] = catalogs.map((c) => ({ value: c.id, label: c.name, sublabel: `${c.code} · ${c.itemCount} lựa chọn` }));
    if (q.catalogId && !catalogs.some((c) => c.id === q.catalogId))
      opts.push({ value: q.catalogId, label: q.catalogName || 'Danh mục hiện tại', sublabel: 'Không còn trong danh sách đang dùng' });
    return opts;
  };

  const metricOptions = (q: DraftQuestion): SelectOption[] => {
    const usedBy = new Map<string, number>();
    draft.questions.forEach((x, i) => { if (x.key !== q.key && x.metricCode && !usedBy.has(x.metricCode)) usedBy.set(x.metricCode, i); });
    const opts: SelectOption[] = [{ value: ANY, label: '— Không gắn chỉ tiêu —' }];
    metrics
      .filter((m) => (m.isActive && compatible(m.valueKind, q.controlType)) || m.code === q.metricCode)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
      .forEach((m) => {
        const used = usedBy.get(m.code);
        opts.push({
          value: m.code,
          label: m.name,
          sublabel: used !== undefined ? `${m.code} · đã gắn ở câu ${used + 1}` : `${m.code}${m.isActive ? '' : ' · ngừng dùng'}`,
          disabled: used !== undefined && m.code !== q.metricCode,
        });
      });
    if (q.metricCode && !metrics.some((m) => m.code === q.metricCode)) opts.push({ value: q.metricCode, label: q.metricCode, sublabel: 'Không tìm thấy chỉ tiêu' });
    return opts;
  };

  // ---- lưu
  const save = useExitMutation(
    (v: { id: string | null; body: SaveExitTemplateRequest }) =>
      (v.id ? exitInterviewService.updateTemplate(v.id, v.body) : exitInterviewService.createTemplate(v.body)),
    'Đã lưu mẫu phỏng vấn.',
  );

  const onSave = () => {
    setTouched(true);
    if (errors.count > 0) return;
    const body: SaveExitTemplateRequest = {
      code: isNew ? draft.code.trim().toUpperCase() : undefined,
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      legalEntityId: draft.legalEntityId,
      reasonGroupId: draft.reasonGroupId,
      priority: Number(draft.priority.trim()),
      isActive: draft.isActive,
      questions: draft.questions.map((q, i) => ({
        fieldCode: q.fieldCode || '',
        label: q.label.trim(),
        controlType: q.controlType,
        required: q.required,
        catalogId: isChoice(q.controlType) ? q.catalogId ?? null : null,
        displayOrder: (i + 1) * 10,
        metricCode: q.metricCode || null,
      })),
      rowVersionBase64: isNew ? null : template?.rowVersionBase64 ?? null,
    };
    save.mutate({ id: template?.id ?? null, body }, {
      onSuccess: (saved) => {
        if (isNew) { onDirtyChange(false); onCreated(saved); }
      },
    });
  };

  const resetDraft = () => {
    const d = toDraft(template);
    setDraft(d);
    setBaseline(draftSignature(d));
    setTouched(false);
  };

  const formCode = isNew ? `${FORM_PREFIX}${draft.code.trim().toUpperCase() || '…'}` : template!.formCode;
  const nextVersion = (template?.publishedVersionNo ?? 0) + 1;
  const removing = removeKey ? draft.questions.findIndex((q) => q.key === removeKey) : -1;

  return (
    <section className={`${panelCls} flex min-w-0 flex-col`} aria-label={isNew ? 'Tạo mẫu phỏng vấn' : `Sửa mẫu ${template!.name}`}>
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 short:py-2 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{isNew ? 'Mẫu phỏng vấn mới' : template!.name}</h2>
          <p className="truncate text-xs text-slate-500">
            Biểu mẫu <span className="font-mono">{formCode}</span>
            {!isNew && <> · {template!.publishedVersionNo ? `Phiên bản v${template!.publishedVersionNo}` : 'Chưa phát hành'} · {template!.interviewCount} phiếu đã phát</>}
          </p>
        </div>
        {!isNew && <StatusBadge status={template!.isActive ? 'Active' : 'Inactive'} label={template!.isActive ? 'Đang dùng' : 'Ngừng dùng'} className="shrink-0" />}
      </header>

      <div className="space-y-4 p-4 short:space-y-3">
        {/* Thông tin chung + điều kiện áp dụng */}
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input
            label="Tên mẫu" required value={draft.name} placeholder="VD: Phỏng vấn nghỉ việc — khối văn phòng"
            error={showErr ? errors.name : undefined}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch({ name: e.target.value })}
          />
          {isNew ? (
            <Input
              label="Mã mẫu" required value={draft.code} placeholder="VD: OFFICE" maxLength={30} className="font-mono uppercase"
              error={showErr ? errors.code : undefined}
              helperText={`Mã biểu mẫu: ${formCode}. Không đổi được sau khi tạo.`}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch({ code: e.target.value.toUpperCase().replace(/\s+/g, '_') })}
            />
          ) : (
            <Input label="Mã mẫu" value={template!.code} readOnly disabled className="font-mono" helperText="Không đổi được sau khi tạo." />
          )}
          <div className="sm:col-span-2">
            <Textarea
              label="Mô tả" rows={2} value={draft.description} placeholder="Áp dụng cho ai, mục đích…"
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => patch({ description: e.target.value })}
            />
          </div>
          <CustomSelect
            label="Pháp nhân áp dụng" options={legalOptions} value={draft.legalEntityId ?? ANY} onChange={onLegalChange}
          />
          <div>
            <CustomSelect
              label="Nhóm lý do nghỉ việc" options={reasonOptions} value={draft.reasonGroupId ?? ANY}
              onChange={(v) => patch({ reasonGroupId: v === ANY || !v ? null : v })}
              helperText={reasonGroupsQuery.isError ? 'Không tải được danh sách nhóm lý do — chỉ chọn được "Mọi nhóm lý do".' : undefined}
            />
          </div>
          <Input
            label="Độ ưu tiên" type="number" min={0} max={9999} required value={draft.priority}
            error={showErr ? errors.priority : undefined}
            helperText="Mẫu riêng pháp nhân / nhóm lý do được chọn trước; cùng mức thì số nhỏ hơn được chọn trước."
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch({ priority: e.target.value })}
          />
          <div>
            <span className={FIELD_LABEL}>Trạng thái</span>
            <label htmlFor="exit-tpl-active" className="flex h-[30px] items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
              <Switch id="exit-tpl-active" checked={draft.isActive} onCheckedChange={(v) => patch({ isActive: v })} />
              {draft.isActive ? 'Đang dùng — được chọn khi phát phiếu' : 'Ngừng dùng — không phát phiếu mới'}
            </label>
          </div>
        </div>

        {/* Câu hỏi */}
        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              {/* Rule 25 §6: ghi chú tĩnh về phiên bản → tooltip của tiêu đề nhóm */}
              <h3
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                title="Lưu khi câu hỏi thay đổi sẽ phát hành phiên bản biểu mẫu mới; phiếu đã phát vẫn giữ nguyên bộ câu hỏi lúc phát."
              >
                Câu hỏi ({draft.questions.length})
              </h3>
            </div>
            {(metricsQuery.isError || catalogsQuery.isError) && (
              <Button size="sm" variant="outline" onClick={() => { void metricsQuery.refetch(); void catalogsQuery.refetch(); }}>
                <RefreshCw className="mr-1 h-4 w-4" />Tải lại chỉ tiêu / danh mục
              </Button>
            )}
          </div>
          {showErr && errors.questions && <p className={`${FIELD_ERROR} mb-2`}>{errors.questions}</p>}

          <ol className="space-y-3">
            {draft.questions.map((q, i) => {
              const qe = showErr ? errors.q[q.key] ?? {} : {};
              const choice = isChoice(q.controlType);
              return (
                <li key={q.key} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Câu {i + 1}</span>
                      {q.fieldCode
                        ? <span className="truncate font-mono text-[11px] text-slate-500" title="Mã câu hỏi (không đổi)">{q.fieldCode}</span>
                        : <span className="text-[11px] text-slate-400">mã tự sinh khi lưu</span>}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" size="sm" aria-label={`Đưa câu ${i + 1} lên`} title="Lên" disabled={i === 0} onClick={() => moveQ(i, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Đưa câu ${i + 1} xuống`} title="Xuống" disabled={i === draft.questions.length - 1} onClick={() => moveQ(i, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Xóa câu ${i + 1}`} title="Xóa câu hỏi" disabled={draft.questions.length === 1}
                        onClick={() => (q.label.trim() || q.fieldCode ? setRemoveKey(q.key) : removeQ(q.key))}>
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </div>
                  </div>

                  <Textarea
                    aria-label={`Nội dung câu ${i + 1}`} rows={2} maxLength={LABEL_MAX + 50} value={q.label}
                    placeholder="VD: Bạn hài lòng thế nào với quản lý trực tiếp?"
                    error={qe.label}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateQ(q.key, { label: e.target.value })}
                  />

                  <div className={`${FORM_GRID} mt-3 sm:grid-cols-2 xl:grid-cols-3`}>
                    <CustomSelect
                      label="Kiểu trả lời" size="sm"
                      options={CONTROL_TYPES.map((t) => ({ value: t, label: CONTROL_LABELS[t] }))}
                      value={q.controlType}
                      onChange={(v) => changeControl(q, v as ControlType)}
                    />
                    {choice && (
                      <CustomSelect
                        label="Danh mục lựa chọn" required size="sm" searchable
                        placeholder={catalogsQuery.isLoading ? 'Đang tải…' : '— Chọn danh mục —'}
                        options={catalogOptions(q)} value={q.catalogId ?? ''} error={qe.catalog}
                        onChange={(v) => updateQ(q.key, { catalogId: v || null, catalogName: catalogs.find((c) => c.id === v)?.name ?? null })}
                      />
                    )}
                    <CustomSelect
                      label="Chỉ tiêu báo cáo" size="sm" searchable
                      placeholder={metricsQuery.isLoading ? 'Đang tải…' : '— Không gắn chỉ tiêu —'}
                      options={metricOptions(q)} value={q.metricCode ?? ANY} error={qe.metric}
                      helperText={!qe.metric ? 'Chỉ hiện chỉ tiêu hợp kiểu trả lời.' : undefined}
                      onChange={(v) => updateQ(q.key, { metricCode: v === ANY || !v ? null : v })}
                    />
                  </div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <Switch checked={q.required} onCheckedChange={(v) => updateQ(q.key, { required: v })} aria-label={`Câu ${i + 1} bắt buộc trả lời`} />
                    Bắt buộc trả lời
                  </label>
                </li>
              );
            })}
          </ol>
          <Button className="mt-3" variant="outline" size="sm" disabled={draft.questions.length >= MAX_QUESTIONS} onClick={addQ}>
            <Plus className="mr-1 h-4 w-4" />Thêm câu hỏi
          </Button>
        </div>
      </div>

      {/* Thanh thao tác dính đáy — luôn bấm được Lưu */}
      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur short:py-2 dark:border-slate-800 dark:bg-slate-900/95">
        <p className="min-w-0 flex-1 text-xs">
          {showErr && errors.count > 0 ? (
            <span className="font-medium text-red-500">Còn {errors.count} lỗi cần sửa trước khi lưu.</span>
          ) : questionsChanged ? (
            <span className="text-amber-700 dark:text-amber-300">Câu hỏi đã thay đổi — lưu sẽ phát hành phiên bản v{nextVersion}.</span>
          ) : dirty ? (
            <span className="text-slate-500">Có thay đổi chưa lưu.</span>
          ) : (
            <span className="text-slate-400">{isNew ? 'Điền thông tin và câu hỏi, rồi bấm Tạo mẫu.' : 'Chưa có thay đổi.'}</span>
          )}
        </p>
        <div className="flex shrink-0 gap-2">
          {isNew ? (
            <Button variant="outline" onClick={onCancelNew}>Hủy</Button>
          ) : (
            <Button variant="outline" disabled={!dirty || save.isPending} onClick={resetDraft}>Hoàn tác</Button>
          )}
          <Button isLoading={save.isPending} disabled={(showErr && errors.count > 0) || (!isNew && !dirty)} onClick={onSave}>
            {isNew ? 'Tạo mẫu' : 'Lưu mẫu'}
          </Button>
        </div>
      </footer>

      <ConfirmDialog
        open={removeKey !== null}
        onOpenChange={(o) => { if (!o) setRemoveKey(null); }}
        title={`Xóa câu ${removing + 1}?`}
        description="Câu hỏi sẽ bị bỏ khỏi mẫu khi bạn lưu (phát hành phiên bản mới). Phiếu đã phát trước đó không bị ảnh hưởng."
        confirmLabel="Xóa câu hỏi"
        destructive
        onConfirm={() => { if (removeKey) removeQ(removeKey); setRemoveKey(null); }}
      />
    </section>
  );
};

// ------------------------------------------------------------------ tab chỉ tiêu chuẩn

interface MetricDraft { code: string; name: string; valueKind: MetricKind; sortOrder: string; isActive: boolean }
const emptyMetric = (nextOrder: number): MetricDraft => ({ code: '', name: '', valueKind: 'Scale5', sortOrder: String(nextOrder), isActive: true });

const METRIC_FIRST_COL: FixedColumn<ExitMetric> = {
  label: 'Tên chỉ tiêu',
  sortValue: (m) => m.name,
  render: (m) => <span className="block min-w-0 truncate font-medium text-slate-900 dark:text-slate-100" title={m.name}>{m.name}</span>,
};
const METRIC_COLUMNS: GridColumn<ExitMetric>[] = [
  { id: 'code', label: 'Mã', defaultVisible: true, sortValue: (m) => m.code, render: (m) => <span className="font-mono text-xs text-slate-700 dark:text-slate-300">{m.code}</span> },
  { id: 'kind', label: 'Kiểu giá trị', defaultVisible: true, sortValue: (m) => METRIC_KIND_LABELS[m.valueKind], render: (m) => METRIC_KIND_LABELS[m.valueKind] ?? <Dash /> },
  { id: 'order', label: 'Thứ tự', defaultVisible: true, align: 'right', sortValue: (m) => m.sortOrder, render: (m) => <span className="tabular-nums">{m.sortOrder}</span> },
];

const MetricsTab: React.FC = () => {
  const metricsQuery = useExitMetrics();
  const metrics = useMemo(
    () => [...(metricsQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)),
    [metricsQuery.data],
  );
  const [editing, setEditing] = useState<ExitMetric | 'new' | null>(null);
  const nextOrder = (metrics.reduce((m, x) => Math.max(m, x.sortOrder), 0) || 0) + 10;

  return (
    <section className={`${panelCls} min-w-0 p-3`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          {/* Rule 25 §6: mô tả tĩnh của thẻ → tooltip của tiêu đề */}
          <h2
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            title="Gắn câu hỏi của mẫu vào chỉ tiêu để báo cáo gộp được giữa các mẫu / phiên bản."
          >
            Chỉ tiêu chuẩn{metrics.length > 0 && <span className="ml-1 font-normal text-slate-500">({metrics.length})</span>}
          </h2>
        </div>
        <Button size="sm" onClick={() => setEditing('new')} aria-label="Thêm chỉ tiêu" title="Thêm chỉ tiêu">
          <Plus className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Thêm chỉ tiêu</span>
        </Button>
      </div>

      {metricsQuery.isLoading ? (
        <ListSkeleton rows={5} />
      ) : metricsQuery.isError ? (
        <ErrorBlock message={(metricsQuery.error as Error | null)?.message} retrying={metricsQuery.isFetching} onRetry={() => void metricsQuery.refetch()} />
      ) : metrics.length === 0 ? (
        <EmptyState
          className="p-4"
          icon={<Gauge className="h-5 w-5" />}
          title="Chưa có chỉ tiêu"
          description="Thêm chỉ tiêu (VD: mức hài lòng với quản lý, có giới thiệu người quen không) để tổng hợp câu trả lời."
          action={{ label: 'Thêm chỉ tiêu', onClick: () => setEditing('new'), icon: <Plus className="h-4 w-4" /> }}
        />
      ) : (
        <>
          {/* Màn hẹp: dạng thẻ */}
          <ul className="space-y-2 md:hidden">
            {metrics.map((m) => (
              <li key={m.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{m.name}</div>
                    <div className="truncate font-mono text-[11px] text-slate-500">{m.code}</div>
                  </div>
                  <StatusBadge size="sm" status={m.isActive ? 'Active' : 'Inactive'} label={m.isActive ? 'Đang dùng' : 'Ngừng dùng'} className="shrink-0" />
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="min-w-0 truncate">{METRIC_KIND_LABELS[m.valueKind]} · Thứ tự {m.sortOrder}</span>
                  <Button variant="ghost" size="sm" aria-label={`Sửa chỉ tiêu ${m.name}`} title="Sửa" onClick={() => setEditing(m)}><Pencil className="h-4 w-4" /></Button>
                </div>
              </li>
            ))}
          </ul>

          {/* Từ md: lưới chuẩn HRM */}
          <div className="hidden min-w-0 md:block">
            <HrmDataTable<ExitMetric>
              rows={metrics}
              rowKey={(m) => m.id}
              gridStorageKey="hrm_exit_interview_metrics"
              onRowClick={setEditing}
              first={METRIC_FIRST_COL}
              columns={METRIC_COLUMNS}
              last={[
                {
                  label: 'Trạng thái',
                  sortValue: (m) => (m.isActive ? 1 : 0),
                  render: (m) => <StatusBadge size="sm" status={m.isActive ? 'Active' : 'Inactive'} label={m.isActive ? 'Đang dùng' : 'Ngừng dùng'} />,
                },
                {
                  label: '',
                  render: (m) => (
                    <Button variant="ghost" size="xs" aria-label={`Sửa chỉ tiêu ${m.name}`} title="Sửa"
                      onClick={(e: React.MouseEvent) => { e.stopPropagation(); setEditing(m); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        </>
      )}

      {editing !== null && (
        <MetricModal
          key={editing === 'new' ? 'new' : editing.id}
          metric={editing === 'new' ? undefined : editing}
          existingCodes={metrics.map((m) => m.code)}
          nextOrder={nextOrder}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
};

interface MetricModalProps { metric?: ExitMetric; existingCodes: string[]; nextOrder: number; onClose: () => void }

const MetricModal: React.FC<MetricModalProps> = ({ metric, existingCodes, nextOrder, onClose }) => {
  const isNew = !metric;
  const [d, setD] = useState<MetricDraft>(() => (metric
    ? { code: metric.code, name: metric.name, valueKind: metric.valueKind, sortOrder: String(metric.sortOrder), isActive: metric.isActive }
    : emptyMetric(nextOrder)));
  const [touched, setTouched] = useState(false);

  const errors = useMemo(() => {
    const e: { code?: string; name?: string; sortOrder?: string } = {};
    if (isNew) {
      const c = d.code.trim();
      if (!c) e.code = 'Nhập mã chỉ tiêu.';
      else if (!METRIC_CODE_RE.test(c)) e.code = 'Mã gồm 2–40 ký tự A-Z, 0-9 hoặc dấu gạch dưới (_).';
      else if (existingCodes.includes(c)) e.code = `Mã ${c} đã có.`;
    }
    if (!d.name.trim()) e.name = 'Nhập tên chỉ tiêu.';
    if (!/^-?\d{1,6}$/.test(d.sortOrder.trim())) e.sortOrder = 'Nhập số nguyên.';
    return e;
  }, [d, isNew, existingCodes]);
  const hasErrors = Object.keys(errors).length > 0;

  const save = useExitMutation(
    (body: Omit<ExitMetric, 'id'>) => (metric ? exitInterviewService.updateMetric(metric.id, body) : exitInterviewService.createMetric(body)),
    isNew ? 'Đã thêm chỉ tiêu.' : 'Đã lưu chỉ tiêu.',
  );
  const submit = () => {
    setTouched(true);
    if (hasErrors) return;
    save.mutate(
      { code: d.code.trim().toUpperCase(), name: d.name.trim(), valueKind: d.valueKind, sortOrder: Number(d.sortOrder.trim()), isActive: d.isActive },
      { onSuccess: onClose },
    );
  };
  const set = (p: Partial<MetricDraft>) => { setD((x) => ({ ...x, ...p })); setTouched(true); };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      title={isNew ? 'Thêm chỉ tiêu' : `Sửa chỉ tiêu ${metric!.code}`}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button isLoading={save.isPending} disabled={touched && hasErrors} onClick={submit}>{isNew ? 'Thêm' : 'Lưu'}</Button>
        </>
      )}
    >
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {isNew ? (
          <Input
            label="Mã chỉ tiêu" required maxLength={40} value={d.code} placeholder="VD: SAT_MANAGER" className="font-mono uppercase"
            error={touched ? errors.code : undefined}
            helperText="Không đổi được sau khi tạo (câu hỏi gắn theo mã)."
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ code: e.target.value.toUpperCase().replace(/\s+/g, '_') })}
          />
        ) : (
          <Input label="Mã chỉ tiêu" value={metric!.code} readOnly disabled className="font-mono" helperText="Không đổi được sau khi tạo (câu hỏi gắn theo mã)." />
        )}
        <Input
          label="Tên chỉ tiêu" required value={d.name} placeholder="VD: Mức hài lòng với quản lý trực tiếp"
          error={touched ? errors.name : undefined}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ name: e.target.value })}
        />
        <CustomSelect
          label="Kiểu giá trị" required
          options={METRIC_KINDS.map((k) => ({
            value: k, label: METRIC_KIND_LABELS[k], sublabel: `Câu hỏi: ${METRIC_COMPAT[k].map((t) => CONTROL_LABELS[t]).join(', ')}`,
          }))}
          value={d.valueKind}
          onChange={(v) => set({ valueKind: v as MetricKind })}
          helperText={!isNew ? 'Không đổi được kiểu khi chỉ tiêu đã có dữ liệu trả lời.' : undefined}
        />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input
            label="Thứ tự" type="number" required value={d.sortOrder}
            error={touched ? errors.sortOrder : undefined}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ sortOrder: e.target.value })}
          />
          <div>
            <span className={FIELD_LABEL}>Trạng thái</span>
            <label htmlFor="exit-metric-active" className="flex h-[30px] items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
              <Switch id="exit-metric-active" checked={d.isActive} onCheckedChange={(v) => set({ isActive: v })} />
              {d.isActive ? 'Đang dùng' : 'Ngừng dùng'}
            </label>
          </div>
        </div>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
};
