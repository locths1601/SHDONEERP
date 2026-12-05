import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, CheckCheck, CopyPlus, FilePenLine, FlaskConical, GitCompare, Save, Send, ShieldCheck, Trash2, Undo2, Upload } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { Textarea } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  buildSaveRequest,
  changeStageCategory,
  createStage,
  draftFromDocument,
  estimateCompiledTransitions,
  getPipelineVersionStatusMeta,
  isDraftDirty,
  issuesFromApiError,
  quickCheckPipeline,
  removeRequirementAt,
  removeStage,
  renameStageCode,
  reorderStages,
  seedLinearTransitions,
  setInitialStage,
  setRowTransitions,
  toggleTransition,
  TRANSITION_MODE_META,
  upsertRequirement,
  type PipelineDraft,
  type PipelineIssue,
} from '../pipelineHelpers';
import {
  toastPipelineError,
  useCreatePipelineDraft,
  useCrmPipeline,
  useCrmPipelineVersion,
  useDiscardPipelineDraft,
  usePipelineVersionAction,
  useSavePipelineVersion,
  useUnsavedChangesGuard,
  useValidatePipelineVersion,
} from '../pipelineHooks';
import type { CrmPipelineStageDto, CrmPipelineVersionDocumentDto, CrmStageCategory, CrmTransitionMode } from '../types';
import { PipelineVersionStatusBadge } from '../components/PipelineUi';
import { PipelineStageList } from '../components/PipelineStageList';
import { PipelineStageEditor, type IndexedRequirement } from '../components/PipelineStageEditor';
import { PipelineTransitionPanel } from '../components/PipelineTransitionPanel';
import { PipelineValidationPanel } from '../components/PipelineValidationPanel';
import { PipelineDiffDrawer } from '../components/PipelineDiffDrawer';
import { RequirementWizard } from '../components/RequirementWizard';
import { PipelineSimulatorDrawer } from '../components/PipelineSimulatorDrawer';
import { PipelineMigrationDrawer } from '../components/PipelineMigrationDrawer';
import { usePipelineMigrationSources } from '../migrationHooks';
import { shouldOfferMigration, totalOpenInOldVersions } from '../migrationTypes';

type VersionAction = 'submit' | 'publish' | 'reject';

const ACTION_DIALOG: Record<VersionAction, { title: string; message: string; confirm: string; commentLabel: string; commentRequired: boolean }> = {
  submit: {
    title: 'Gửi duyệt bản nháp?',
    message: 'Bản nháp sẽ bị khóa sửa cho tới khi người có quyền xuất bản duyệt hoặc từ chối.',
    confirm: 'Gửi duyệt',
    commentLabel: 'Ghi chú cho người duyệt',
    commentRequired: false,
  },
  publish: {
    title: 'Xuất bản phiên bản này?',
    message: 'Phiên bản đang chạy sẽ chuyển sang Superseded; cơ hội đang mở giữ phiên bản cũ. Cơ hội mới sẽ dùng cấu hình này.',
    confirm: 'Xuất bản',
    commentLabel: 'Ghi chú xuất bản',
    commentRequired: false,
  },
  reject: {
    title: 'Từ chối bản chờ xuất bản?',
    message: 'Bản sẽ trở về Nháp để người cấu hình sửa tiếp.',
    confirm: 'Từ chối',
    commentLabel: 'Lý do từ chối',
    commentRequired: true,
  },
};

const MODE_OPTIONS: { value: CrmTransitionMode; label: string }[] = [
  { value: 'Free', label: TRANSITION_MODE_META.Free.label },
  { value: 'Strict', label: TRANSITION_MODE_META.Strict.label },
];

const LIST_PATH = '/crm/admin/pipelines';

/** SCR-CRM-07 — Pipeline Designer (sửa bản Draft; chỉ xem bản Submitted / Published / Superseded). */
export const PipelineDesignerPage: React.FC = () => {
  const { pipelineId = '', versionId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = (location.state as { from?: string } | null)?.from ?? LIST_PATH;

  const pipelineQ = useCrmPipeline(pipelineId);
  const docQ = useCrmPipelineVersion(versionId);
  const doc = docQ.data && docQ.data.versionId === versionId ? docQ.data : undefined;
  const pipeline = pipelineQ.data;

  const saveM = useSavePipelineVersion();
  const validateM = useValidatePipelineVersion();
  const actionM = usePipelineVersionAction();
  const createDraftM = useCreatePipelineDraft();
  const discardM = useDiscardPipelineDraft();

  // ------------------------------------------------------------ trạng thái tài liệu
  const [draft, setDraft] = useState<PipelineDraft | null>(null);
  const [baseline, setBaseline] = useState<PipelineDraft | null>(null);
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const loadedRef = useRef<{ versionId: string; key: string } | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const [serverIssues, setServerIssues] = useState<PipelineIssue[] | null>(null);
  const [serverCheckedAt, setServerCheckedAt] = useState<Date | null>(null);
  const [serverSnapshot, setServerSnapshot] = useState<string | null>(null);

  const readOnly = !doc?.isEditable;
  const dirty = !readOnly && isDraftDirty(draft, baseline);

  const loadDoc = useCallback((d: CrmPipelineVersionDocumentDto) => {
    const next = draftFromDocument(d);
    setDraft(next);
    setBaseline(next);
    setRowVersion(d.rowVersion ?? null);
    loadedRef.current = { versionId: d.versionId, key: `${d.versionId}|${d.rowVersion ?? ''}|${d.status}` };
    setSelectedCode((cur) => (cur && next.stages.some((s) => s.stageCode === cur) ? cur : next.stages[0]?.stageCode ?? null));
  }, []);

  // Nạp tài liệu khi đổi phiên bản hoặc server trả bản mới; giữ thay đổi chưa lưu của cùng phiên bản (409 sẽ báo khi lưu).
  useEffect(() => {
    if (!doc) return;
    const key = `${doc.versionId}|${doc.rowVersion ?? ''}|${doc.status}`;
    const loaded = loadedRef.current;
    if (loaded?.key === key) return;
    if (loaded?.versionId === doc.versionId && dirty) return;
    if (loaded?.versionId !== doc.versionId) {
      setServerIssues(null);
      setServerCheckedAt(null);
      setConflict(null);
    }
    loadDoc(doc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, loadDoc]);

  const stages = draft?.stages ?? [];
  const selected = stages.find((s) => s.stageCode === selectedCode) ?? stages[0] ?? null;
  const quickIssues = useMemo(() => (draft && !readOnly ? quickCheckPipeline(draft) : []), [draft, readOnly]);
  const allIssues = useMemo(() => [...(serverIssues ?? []), ...quickIssues], [serverIssues, quickIssues]);
  const stale = Boolean(serverSnapshot && draft && JSON.stringify(buildSaveRequest(draft)) !== serverSnapshot);
  const requirementCounts = useMemo(() => {
    const m: Record<string, number> = {};
    (draft?.requirements ?? []).forEach((r) => (m[r.stageCode] = (m[r.stageCode] ?? 0) + 1));
    return m;
  }, [draft?.requirements]);
  const selectedRequirements: IndexedRequirement[] = useMemo(
    () => (draft && selected ? draft.requirements.map((req, index) => ({ req, index })).filter((x) => x.req.stageCode === selected.stageCode) : []),
    [draft, selected]
  );
  const estimated = draft ? estimateCompiledTransitions(draft) : 0;

  const update = (fn: (d: PipelineDraft) => PipelineDraft) => setDraft((d) => (d ? fn(d) : d));
  const patchSelected = (patch: Partial<CrmPipelineStageDto>) =>
    selected && update((d) => ({ ...d, stages: d.stages.map((s) => (s.stageCode === selected.stageCode ? { ...s, ...patch } : s)) }));

  // ------------------------------------------------------------ điều hướng có bảo vệ
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useUnsavedChangesGuard(dirty, setPendingHref);
  const go = (to: string) => (dirty ? setPendingHref(to) : navigate(to));
  const goVersion = (id: string) => go(`${LIST_PATH}/${pipelineId}/versions/${id}`);

  // ------------------------------------------------------------ lỗi thao tác
  const handleError = (err: unknown, fallback: string) => {
    const code = (err as { code?: string })?.code;
    if (code === 'CONCURRENCY_CONFLICT') {
      setConflict(err);
      return;
    }
    const issues = issuesFromApiError(err);
    if (issues.length) {
      setServerIssues(issues);
      setServerCheckedAt(new Date());
      setServerSnapshot(draft ? JSON.stringify(buildSaveRequest(draft)) : null);
    }
    toastPipelineError(err, fallback);
  };

  const save = async (silent = false): Promise<CrmPipelineVersionDocumentDto | null> => {
    if (!draft || !doc) return null;
    try {
      const res = await saveM.mutateAsync({ versionId: doc.versionId, payload: buildSaveRequest(draft, rowVersion) });
      loadDoc(res);
      setConflict(null);
      if (!silent) toast.success('Đã lưu nháp');
      return res;
    } catch (err) {
      handleError(err, 'Không lưu được bản nháp.');
      return null;
    }
  };

  const validate = async () => {
    if (!doc) return;
    if (dirty && !(await save(true))) return;
    try {
      const res = await validateM.mutateAsync(doc.versionId);
      const issues: PipelineIssue[] = [
        ...(res.errors ?? []).map((i) => ({ ...i, severity: 'error' as const })),
        ...(res.warnings ?? []).map((i) => ({ ...i, severity: 'warning' as const })),
      ];
      setServerIssues(issues);
      setServerCheckedAt(new Date());
      setServerSnapshot(draft ? JSON.stringify(buildSaveRequest(draft)) : null);
      if (res.errors?.length) toast.error(`Còn ${res.errors.length} lỗi cần sửa trước khi gửi duyệt`);
      else toast.success(`Cấu hình hợp lệ · ${res.compiledTransitionCount} chuyển giai đoạn sau biên dịch${res.warnings?.length ? ` · ${res.warnings.length} cảnh báo` : ''}`);
    } catch {
      // toast trong hook
    }
  };

  const reloadLatest = async () => {
    setReloading(true);
    try {
      const res = await docQ.refetch();
      if (res.data) loadDoc(res.data);
      void pipelineQ.refetch();
      setConflict(null);
    } finally {
      setReloading(false);
    }
  };

  // ------------------------------------------------------------ duyệt / xuất bản
  const [actionDialog, setActionDialog] = useState<{ action: VersionAction; comment: string; touched: boolean } | null>(null);
  const runAction = async () => {
    if (!actionDialog || !doc) return;
    const cfg = ACTION_DIALOG[actionDialog.action];
    if (cfg.commentRequired && actionDialog.comment.trim().length < 5) {
      setActionDialog({ ...actionDialog, touched: true });
      return;
    }
    let rv = rowVersion;
    if (actionDialog.action === 'submit' && dirty) {
      const saved = await save(true);
      if (!saved) return setActionDialog(null);
      rv = saved.rowVersion ?? null;
    }
    try {
      const res = await actionM.mutateAsync({ versionId: doc.versionId, action: actionDialog.action, payload: { comment: actionDialog.comment.trim() || null, rowVersion: rv } });
      loadDoc(res);
      setServerIssues(null);
      setActionDialog(null);
      void pipelineQ.refetch();
    } catch (err) {
      setActionDialog(null);
      handleError(err, `Không ${cfg.confirm.toLowerCase()} được.`);
    }
  };

  const createDraft = async () => {
    try {
      const res = await createDraftM.mutateAsync(pipelineId);
      navigate(`${LIST_PATH}/${pipelineId}/versions/${res.versionId}`);
    } catch (err) {
      if ((err as { code?: string })?.code === 'CRM_PIPELINE_DRAFT_EXISTS') {
        const fresh = await pipelineQ.refetch();
        toastPipelineError(err, '');
        if (fresh.data?.openDraftVersionId) navigate(`${LIST_PATH}/${pipelineId}/versions/${fresh.data.openDraftVersionId}`);
        return;
      }
      toastPipelineError(err, 'Không tạo được bản nháp.');
    }
  };

  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discard = async () => {
    if (!doc) return;
    try {
      await discardM.mutateAsync(doc.versionId);
      setConfirmDiscard(false);
      setBaseline(draft); // không còn gì để bảo vệ
      const target = pipeline?.currentPublishedVersionId;
      navigate(target ? `${LIST_PATH}/${pipelineId}/versions/${target}` : LIST_PATH, { replace: true });
    } catch {
      setConfirmDiscard(false);
    }
  };

  // ------------------------------------------------------------ giai đoạn & điều kiện
  const [diffOpen, setDiffOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  // Chuyển cơ hội đang mở từ phiên bản cũ sang phiên bản đang chạy (FEAT-12 A2) — chỉ hỏi API khi có quyền cấu hình và đã có v ≥ 2.
  const [migrationOpen, setMigrationOpen] = useState(false);
  const migrationQ = usePipelineMigrationSources(pipelineId, Boolean(pipelineQ.data?.capabilities?.canConfigure && (pipelineQ.data?.currentPublishedVersionNo ?? 0) > 1));
  const offerMigration = shouldOfferMigration(migrationQ.data);
  const [confirmRemoveStage, setConfirmRemoveStage] = useState<CrmPipelineStageDto | null>(null);
  const [wizard, setWizard] = useState<{ open: boolean; index: number | null; kind: 'Entry' | 'Exit' }>({ open: false, index: null, kind: 'Entry' });

  const setMode = (mode: CrmTransitionMode) =>
    update((d) => ({ ...d, transitionMode: mode, transitions: mode === 'Strict' && d.transitions.length === 0 ? seedLinearTransitions(d.stages) : d.transitions }));

  // ------------------------------------------------------------ render
  const ready = Boolean(doc && draft && loadedRef.current?.versionId === doc.versionId);
  if (!docQ.isError && !ready) {
    return (
      <PageContainer compact title="Pipeline Designer" breadcrumbs={[{ label: 'CRM' }, { label: 'Pipeline', href: LIST_PATH }]}>
        <BlockSkeleton blocks={4} />
      </PageContainer>
    );
  }
  if (docQ.isError || !doc || !draft) {
    return (
      <PageContainer compact title="Pipeline Designer" breadcrumbs={[{ label: 'CRM' }, { label: 'Pipeline', href: LIST_PATH }]}>
        <QueryErrorState error={docQ.error} onRetry={() => docQ.refetch()} title="Không tải được phiên bản pipeline" />
        <Button variant="outline" icon={ArrowLeft} onClick={() => navigate(LIST_PATH)}>
          Về danh sách pipeline
        </Button>
      </PageContainer>
    );
  }

  const status = doc.status;
  const isDraft = status === 'Draft';
  const isSubmitted = status === 'Submitted';
  const isPublished = status === 'Published';
  const openDraftId = pipeline?.openDraftVersionId && pipeline.openDraftVersionId !== doc.versionId ? pipeline.openDraftVersionId : null;
  const canCreateDraft = isPublished && !pipeline?.openDraftVersionId && Boolean(pipeline?.capabilities?.canConfigure);
  const canDiscard = isDraft && doc.isEditable && Boolean(pipeline?.currentPublishedVersionId);
  const busy = saveM.isPending || validateM.isPending || actionM.isPending;
  const versionOptions = [...(pipeline?.versions ?? [])]
    .sort((a, b) => b.versionNo - a.versionNo)
    .map((v) => ({ value: v.id, label: `v${v.versionNo}`, sublabel: getPipelineVersionStatusMeta(v.status).label }));
  // Lỗi máy chủ đã cũ (đã sửa sau lần kiểm tra) không chặn nút Gửi duyệt — server kiểm lại khi gửi.
  const errorCount = [...(stale ? [] : serverIssues ?? []), ...quickIssues].filter((i) => i.severity === 'error').length;

  const readOnlyNote = isSubmitted
    ? doc.canPublish
      ? 'Bản chờ xuất bản — xem lại cấu hình rồi Xuất bản hoặc Từ chối.'
      : 'Bản đang chờ xuất bản — không sửa được cho tới khi được duyệt hoặc từ chối.'
    : isPublished
      ? openDraftId
        ? 'Phiên bản đang chạy — chỉ xem. Đã có bản nháp đang mở.'
        : 'Phiên bản đang chạy — chỉ xem. Tạo bản nháp mới để thay đổi; cơ hội đang mở giữ phiên bản này.'
      : status === 'Superseded'
        ? 'Phiên bản cũ (đã thay thế) — chỉ xem.'
        : isDraft && !doc.isEditable
          ? 'Bạn không có quyền sửa bản nháp này.'
          : null;

  return (
    <PageContainer
      compact
      title={doc.pipelineName}
      breadcrumbs={[{ label: 'CRM' }, { label: 'Pipeline', href: LIST_PATH }, { label: doc.pipelineName }]}
      headerMeta={
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-mono text-slate-500 shrink-0">{doc.pipelineCode}</span>
          {versionOptions.length > 1 ? (
            <CustomSelect
              ariaLabel="Chọn phiên bản"
              size="sm"
              options={versionOptions}
              value={doc.versionId}
              onChange={(v) => v && v !== doc.versionId && goVersion(v)}
              containerClassName="w-36 shrink-0"
            />
          ) : (
            <span className="text-xs font-semibold tabular-nums shrink-0">v{doc.versionNo}</span>
          )}
          <PipelineVersionStatusBadge status={status} />
          {dirty && (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 shrink-0" aria-live="polite">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Chưa lưu
            </span>
          )}
        </div>
      }
      actions={
        <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto [scrollbar-width:none]">
          <Button variant="ghost" icon={ArrowLeft} onClick={() => go(backTo)} title="Về danh sách pipeline" aria-label="Về danh sách pipeline">
            <span className="hidden 2xl:inline">Danh sách</span>
          </Button>
          {offerMigration && (
            <Button
              variant="outline"
              icon={ArrowRightLeft}
              onClick={() => setMigrationOpen(true)}
              title={`Chuyển dữ liệu sang v${migrationQ.data?.currentVersionNo} — ${totalOpenInOldVersions(migrationQ.data)} cơ hội đang mở ở phiên bản cũ`}
              aria-label={`Chuyển dữ liệu sang v${migrationQ.data?.currentVersionNo}`}
              className="text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800"
            >
              <span className="hidden xl:inline">Chuyển dữ liệu sang v{migrationQ.data?.currentVersionNo}</span>
            </Button>
          )}
          <Button variant="outline" icon={GitCompare} onClick={() => setDiffOpen(true)} title="So sánh phiên bản" aria-label="So sánh phiên bản">
            <span className="hidden xl:inline">So sánh</span>
          </Button>
          <Button variant="outline" icon={FlaskConical} onClick={() => setSimOpen(true)} title="Chạy thử điều kiện chuyển giai đoạn" aria-label="Chạy thử điều kiện chuyển giai đoạn">
            <span className="hidden xl:inline">Chạy thử</span>
          </Button>
          {canDiscard && (
            <Button variant="outline" icon={Trash2} onClick={() => setConfirmDiscard(true)} title="Xóa bản nháp" aria-label="Xóa bản nháp" className="text-rose-700 dark:text-rose-300">
              <span className="hidden xl:inline">Xóa nháp</span>
            </Button>
          )}
          {openDraftId && (
            <Button variant="outline" icon={FilePenLine} onClick={() => goVersion(openDraftId)}>
              <span className="hidden sm:inline">Mở bản nháp</span>
            </Button>
          )}
          {canCreateDraft && (
            <Button variant="outline" icon={CopyPlus} loading={createDraftM.isPending} onClick={createDraft}>
              <span className="hidden sm:inline">Tạo bản nháp mới</span>
            </Button>
          )}
          {(isDraft || isSubmitted) && (
            <Button variant="outline" icon={ShieldCheck} loading={validateM.isPending} disabled={busy && !validateM.isPending} onClick={validate} title="Kiểm tra cấu hình (lưu nháp trước nếu có thay đổi)">
              <span className="hidden md:inline">Kiểm tra</span>
            </Button>
          )}
          {doc.isEditable && dirty && (
            <Button variant="outline" icon={Save} loading={saveM.isPending} disabled={busy && !saveM.isPending} onClick={() => save()}>
              <span className="hidden sm:inline">Lưu nháp</span>
            </Button>
          )}
          {isSubmitted && doc.canPublish && (
            <>
              <Button variant="outline" icon={Undo2} disabled={busy} onClick={() => setActionDialog({ action: 'reject', comment: '', touched: false })}>
                <span className="hidden sm:inline">Từ chối</span>
              </Button>
              <Button icon={Upload} disabled={busy} onClick={() => setActionDialog({ action: 'publish', comment: '', touched: false })}>
                Xuất bản
              </Button>
            </>
          )}
          {isDraft && doc.canSubmit && (
            <Button
              icon={Send}
              disabled={busy || errorCount > 0}
              title={errorCount > 0 ? 'Sửa hết lỗi trước khi gửi duyệt' : dirty ? 'Lưu nháp rồi gửi duyệt' : 'Gửi duyệt'}
              onClick={() => setActionDialog({ action: 'submit', comment: '', touched: false })}
            >
              Gửi duyệt
            </Button>
          )}
        </div>
      }
    >
      <MutationErrorBanner error={conflict} onReloadLatest={reloadLatest} isReloading={reloading} />
      {conflict != null && <p className="text-[11px] text-amber-700 dark:text-amber-300 -mt-1">Tải lại sẽ bỏ các thay đổi chưa lưu của bạn trên phiên bản này.</p>}

      {/* Hàng 2: chế độ chuyển + ghi chú thay đổi */}
      <div className="flex items-center gap-2 flex-nowrap min-w-0 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 short:py-1">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0 hidden sm:inline">Chế độ chuyển</span>
        {readOnly ? (
          <span className="text-xs font-semibold shrink-0" title={TRANSITION_MODE_META[draft.transitionMode === 'Strict' ? 'Strict' : 'Free'].hint}>
            {TRANSITION_MODE_META[draft.transitionMode === 'Strict' ? 'Strict' : 'Free'].label}
          </span>
        ) : (
          <span className="shrink-0" title={TRANSITION_MODE_META[draft.transitionMode === 'Strict' ? 'Strict' : 'Free'].hint}>
            <ChoiceButtons<CrmTransitionMode> ariaLabel="Chế độ chuyển giai đoạn" size="sm" value={draft.transitionMode as CrmTransitionMode} onChange={setMode} options={MODE_OPTIONS} className="shrink-0" />
          </span>
        )}
        {/* Mô tả chế độ là câu tĩnh — chỉ ở title của nút chọn chế độ (Rule 25 mục 6). */}
        <div className="flex-1 min-w-0 flex items-center gap-1.5 justify-end">
          {readOnly ? (
            draft.changeNote && (
              <span className="text-xs text-slate-600 dark:text-slate-300 truncate" title={draft.changeNote}>
                Ghi chú: {draft.changeNote}
              </span>
            )
          ) : (
            <input
              value={draft.changeNote ?? ''}
              onChange={(e) => update((d) => ({ ...d, changeNote: e.target.value }))}
              maxLength={500}
              placeholder="Ghi chú thay đổi của phiên bản này…"
              aria-label="Ghi chú thay đổi"
              className="h-[26px] w-full max-w-md min-w-0 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          )}
        </div>
      </div>

      {readOnlyNote && (
        <p className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 truncate" title={readOnlyNote}>
          {readOnlyNote}
        </p>
      )}

      <PipelineValidationPanel
        serverIssues={serverIssues}
        serverCheckedAt={serverCheckedAt}
        stale={stale}
        quickIssues={quickIssues}
        stageName={(code) => stages.find((s) => s.stageCode === code)?.name ?? null}
        onSelectStage={setSelectedCode}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(240px,280px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(240px,280px)_minmax(0,1fr)_minmax(320px,420px)] gap-3 min-w-0 items-start">
        <PipelineStageList
          stages={stages}
          selectedCode={selected?.stageCode ?? null}
          readOnly={readOnly}
          issues={allIssues}
          requirementCounts={requirementCounts}
          onSelect={setSelectedCode}
          onReorder={(a, o) => update((d) => ({ ...d, stages: reorderStages(d.stages, a, o) }))}
          onAdd={() => {
            const next = createStage(stages);
            const added = next.find((s) => !stages.some((x) => x.stageCode === s.stageCode));
            update((d) => ({ ...d, stages: next }));
            if (added) setSelectedCode(added.stageCode);
          }}
        />

        <div className="min-w-0 lg:max-h-[calc(100dvh-200px)] short:lg:max-h-[calc(100dvh-120px)] lg:overflow-y-auto lg:pr-1">
          {selected ? (
            <PipelineStageEditor
              key={selected.stageCode}
              stage={selected}
              requirements={selectedRequirements}
              issues={allIssues.filter((i) => i.stageCode === selected.stageCode)}
              readOnly={readOnly}
              onChange={patchSelected}
              onCategory={(c: CrmStageCategory) => update((d) => changeStageCategory(d, selected.stageCode, c))}
              onRenameCode={(code) => {
                if (!draft) return null;
                const next = renameStageCode(draft, selected.stageCode, code);
                if (!next) return `Mã ${code} đã được dùng cho giai đoạn khác`;
                setDraft(next);
                setSelectedCode(code);
                return null;
              }}
              onSetInitial={() => update((d) => ({ ...d, stages: setInitialStage(d.stages, selected.stageCode) }))}
              onRemove={() => setConfirmRemoveStage(selected)}
              onAddRequirement={(kind) => setWizard({ open: true, index: null, kind })}
              onEditRequirement={(index) => setWizard({ open: true, index, kind: 'Entry' })}
              onRemoveRequirement={(index) => update((d) => ({ ...d, requirements: removeRequirementAt(d.requirements, index) }))}
            />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
              {readOnly ? 'Phiên bản không có giai đoạn.' : 'Thêm giai đoạn ở cột trái để bắt đầu.'}
            </div>
          )}
        </div>

        <div className="min-w-0 lg:col-span-2 2xl:col-span-1">
          <PipelineTransitionPanel
            transitionMode={draft.transitionMode}
            estimatedTransitions={estimated}
            stages={stages}
            transitions={draft.transitions}
            readOnly={readOnly}
            onToggle={(from, to) => update((d) => ({ ...d, transitions: toggleTransition(d.transitions, d.stages, from, to) }))}
            onToggleRow={(from, checked) => update((d) => ({ ...d, transitions: setRowTransitions(d.transitions, d.stages, from, checked) }))}
          />
        </div>
      </div>

      {/* ------------------------------------------------------------ hộp thoại */}
      {selected && (
        <RequirementWizard
          isOpen={wizard.open}
          onClose={() => setWizard((w) => ({ ...w, open: false }))}
          stageCode={selected.stageCode}
          stageName={selected.name}
          initial={wizard.index != null ? draft.requirements[wizard.index] ?? null : null}
          defaultKind={wizard.kind}
          onSave={(req) => update((d) => ({ ...d, requirements: upsertRequirement(d.requirements, req, wizard.index) }))}
        />
      )}

      <PipelineSimulatorDrawer isOpen={simOpen} onClose={() => setSimOpen(false)} versionId={doc.versionId} stages={stages} hasUnsavedChanges={dirty} />

      {(offerMigration || migrationOpen) && <PipelineMigrationDrawer isOpen={migrationOpen} onClose={() => setMigrationOpen(false)} pipelineId={pipelineId} pipelineName={doc.pipelineName} />}
      <PipelineDiffDrawer isOpen={diffOpen} onClose={() => setDiffOpen(false)} versionId={doc.versionId} versionNo={doc.versionNo} versions={pipeline?.versions ?? []} hasUnsavedChanges={dirty} />

      {actionDialog && (
        <Modal
          isOpen
          onClose={() => !actionM.isPending && setActionDialog(null)}
          size="md"
          title={ACTION_DIALOG[actionDialog.action].title}
          footer={
            <>
              <Button variant="ghost" onClick={() => setActionDialog(null)} disabled={actionM.isPending || saveM.isPending}>
                Huỷ
              </Button>
              <Button
                variant={actionDialog.action === 'reject' ? 'danger' : 'primary'}
                icon={actionDialog.action === 'publish' ? Upload : actionDialog.action === 'reject' ? Undo2 : CheckCheck}
                loading={actionM.isPending || saveM.isPending}
                onClick={runAction}
              >
                {ACTION_DIALOG[actionDialog.action].confirm}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className={cn('text-sm', actionDialog.action === 'publish' ? 'rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 px-3 py-2' : 'text-slate-600 dark:text-slate-300')}>
              {ACTION_DIALOG[actionDialog.action].message}
            </p>
            {actionDialog.action === 'submit' && dirty && <p className="text-xs text-slate-500">Thay đổi chưa lưu sẽ được lưu trước khi gửi.</p>}
            <Textarea
              label={ACTION_DIALOG[actionDialog.action].commentLabel}
              required={ACTION_DIALOG[actionDialog.action].commentRequired}
              rows={3}
              maxLength={500}
              showCharCount
              value={actionDialog.comment}
              onChange={(e) => setActionDialog({ ...actionDialog, comment: e.target.value })}
              error={actionDialog.touched && actionDialog.comment.trim().length < 5 ? 'Nhập lý do (tối thiểu 5 ký tự)' : undefined}
            />
          </div>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={confirmDiscard}
        title={`Xóa bản nháp v${doc.versionNo}?`}
        message="Toàn bộ thay đổi trong bản nháp này sẽ bị xóa và không khôi phục được. Phiên bản đang chạy không bị ảnh hưởng."
        confirmLabel="Xóa bản nháp"
        variant="danger"
        loading={discardM.isPending}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={discard}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmRemoveStage)}
        title={`Xóa giai đoạn ${confirmRemoveStage?.name ?? ''}?`}
        message={`Giai đoạn ${confirmRemoveStage?.stageCode ?? ''} cùng ${requirementCounts[confirmRemoveStage?.stageCode ?? ''] ?? 0} điều kiện và các chuyển giai đoạn liên quan sẽ bị xóa khỏi bản nháp (chỉ áp dụng khi lưu).`}
        confirmLabel="Xóa giai đoạn"
        variant="danger"
        onClose={() => setConfirmRemoveStage(null)}
        onConfirm={() => {
          if (confirmRemoveStage) update((d) => removeStage(d, confirmRemoveStage.stageCode));
          setConfirmRemoveStage(null);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingHref)}
        title="Rời trang khi chưa lưu?"
        message="Bản nháp có thay đổi chưa lưu. Nếu rời trang, các thay đổi này sẽ mất."
        confirmLabel="Rời trang"
        cancelLabel="Ở lại"
        variant="warning"
        onClose={() => setPendingHref(null)}
        onConfirm={() => {
          const href = pendingHref;
          setPendingHref(null);
          setBaseline(draft);
          if (href) navigate(href);
        }}
      />
    </PageContainer>
  );
};
