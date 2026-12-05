import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, ArrowRightLeft, CheckCircle2, FlaskConical, Loader2, XCircle } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Textarea } from '@/components/common/Input';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { FIELD_HELP, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { usePipelineMigrationDryRun, usePipelineMigrationSources, useExecutePipelineMigration } from '../migrationHooks';
import {
  buildMigrationRequest,
  canExecuteMigration,
  effectiveTarget,
  getMappingSourceMeta,
  migrationCandidates,
  migrationErrorMessage,
  overridesKey,
  setStageOverride,
  unmappedRows,
  type CrmPipelineMigrationResultDto,
  type StageOverrides,
} from '../migrationTypes';
import { getPipelineVersionStatusMeta } from '../pipelineHelpers';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  pipelineId: string;
  pipelineName?: string | null;
}

const SectionTitle: React.FC<{ step: number; title: string; hint?: string }> = ({ step, title, hint }) => (
  <div className="flex items-center gap-2 min-w-0">
    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0 tabular-nums">{step}</span>
    <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</h3>
    {hint && <span className="hidden md:inline text-[11px] text-slate-500 truncate min-w-0">{hint}</span>}
  </div>
);

/**
 * Chuyển cơ hội đang mở từ phiên bản cũ sang phiên bản đang chạy (FEAT-12 A2):
 * chọn phiên bản nguồn → chạy thử tự động (khớp theo mã) → sửa dòng "Chưa ánh xạ" → chạy thử lại → chuyển dữ liệu (xác nhận) → kết quả.
 */
export const PipelineMigrationDrawer: React.FC<Props> = ({ isOpen, onClose, pipelineId, pipelineName }) => {
  const sourcesQ = usePipelineMigrationSources(pipelineId, isOpen);
  const dryRun = usePipelineMigrationDryRun();
  const execute = useExecutePipelineMigration();

  const [fromVersionId, setFromVersionId] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<StageOverrides>({});
  const [preview, setPreview] = useState<CrmPipelineMigrationResultDto | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [runError, setRunError] = useState<unknown>(null);
  const [result, setResult] = useState<CrmPipelineMigrationResultDto | null>(null);
  const [comment, setComment] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const runSeq = useRef(0);

  const sources = sourcesQ.data;
  const candidates = useMemo(() => migrationCandidates(sources), [sources]);
  const currentNo = sources?.currentVersionNo ?? null;

  // Mở lại → làm sạch; chỉ có 1 phiên bản nguồn → chọn sẵn.
  useEffect(() => {
    if (!isOpen) return;
    setFromVersionId(null);
    setOverrides({});
    setPreview(null);
    setPreviewKey(null);
    setRunError(null);
    setResult(null);
    setComment('');
    setConfirmOpen(false);
  }, [isOpen, pipelineId]);

  useEffect(() => {
    if (isOpen && !fromVersionId && !result && candidates.length === 1) void pickSource(candidates[0].versionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, candidates.length]);

  const runDry = async (versionId: string, ov: StageOverrides) => {
    const seq = ++runSeq.current;
    setRunError(null);
    try {
      const res = await dryRun.mutateAsync({ pipelineId, payload: buildMigrationRequest(versionId, ov, true) });
      if (seq !== runSeq.current) return;
      setPreview(res);
      setPreviewKey(overridesKey(versionId, ov));
    } catch (e) {
      if (seq !== runSeq.current) return;
      setRunError(e);
    }
  };

  const pickSource = async (versionId: string) => {
    setFromVersionId(versionId);
    setOverrides({});
    setPreview(null);
    setPreviewKey(null);
    await runDry(versionId, {});
  };

  const stale = Boolean(preview && previewKey !== overridesKey(fromVersionId, overrides));
  const rows = preview?.stages ?? [];
  const unmapped = unmappedRows(rows, overrides);
  const executable = canExecuteMigration(preview, stale);
  const targetOptions = useMemo(
    () => (preview?.targetStages ?? []).map((s) => ({ value: s.stageCode, label: s.name, sublabel: s.stageCode })),
    [preview?.targetStages]
  );
  const gateWarnings = rows.reduce((s, r) => s + (r.gateWarningCount || 0), 0);
  const source = candidates.find((c) => c.versionId === fromVersionId) ?? sources?.sources.find((c) => c.versionId === fromVersionId);
  const busy = dryRun.isPending || execute.isPending;

  const doExecute = async () => {
    if (!fromVersionId) return;
    setRunError(null);
    try {
      const res = await execute.mutateAsync({ pipelineId, payload: buildMigrationRequest(fromVersionId, overrides, false, comment) });
      setResult(res);
      setConfirmOpen(false);
    } catch (e) {
      setConfirmOpen(false);
      setRunError(e);
      // Bảng ánh xạ thiếu (vd. pipeline vừa đổi) → chạy thử lại để thấy dòng thiếu.
      if ((e as { code?: string })?.code === 'CRM_MIGRATION_MAP_INCOMPLETE') void runDry(fromVersionId, overrides);
    }
  };

  const errorBanner = runError ? (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
      <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-semibold">{(runError as { code?: string }).code === 'CRM_MIGRATION_MAP_INCOMPLETE' ? 'Bảng ánh xạ chưa đủ' : 'Không thực hiện được'}</p>
        <p>{migrationErrorMessage(runError)}</p>
        {(runError as { traceId?: string }).traceId && <p className="text-2xs opacity-80">Mã tra cứu: {(runError as { traceId?: string }).traceId}</p>}
      </div>
    </div>
  ) : null;

  // ------------------------------------------------------------ nội dung
  let body: React.ReactNode;
  if (sourcesQ.isLoading) body = <BlockSkeleton blocks={3} />;
  else if (sourcesQ.isError) body = <QueryErrorState compact error={sourcesQ.error} onRetry={() => sourcesQ.refetch()} title="Không tải được phiên bản nguồn" />;
  else if (sources && !sources.canMigrate) body = <QueryErrorState compact error={{ status: 403 }} />;
  else if (result) {
    const ok = result.failed === 0;
    body = (
      <div className="space-y-3">
        <section className={cn(FORM_SECTION, 'flex items-start gap-3 space-y-0')}>
          {ok ? <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {ok ? 'Đã chuyển dữ liệu xong' : 'Đã chuyển dữ liệu — có cơ hội lỗi'} · v{result.fromVersionNo} <ArrowRight className="inline w-3.5 h-3.5" /> v{result.toVersionNo}
            </p>
            <dl className="mt-2 grid grid-cols-3 gap-x-6 gap-y-1 text-[13px] tabular-nums">
              <div>
                <dt className="text-[11px] uppercase text-slate-500">Cơ hội đang mở</dt>
                <dd className="font-semibold">{result.totalOpen}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-slate-500">Đã chuyển</dt>
                <dd className="font-semibold text-emerald-700 dark:text-emerald-400">{result.migrated}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-slate-500">Lỗi</dt>
                <dd className={cn('font-semibold', result.failed ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500')}>{result.failed}</dd>
              </div>
            </dl>
          </div>
        </section>
        {result.errors.length > 0 && (
          <section className={FORM_SECTION}>
            <h3 className="text-[13px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <XCircle className="w-4 h-4" /> Chi tiết lỗi ({result.errors.length})
            </h3>
            <ul className="max-h-[40dvh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {result.errors.map((e, i) => (
                <li key={i} className="py-1.5 break-words">
                  {e}
                </li>
              ))}
            </ul>
            <p className={FIELD_HELP}>Cơ hội lỗi vẫn ở phiên bản cũ — có thể chạy lại sau khi xử lý.</p>
          </section>
        )}
      </div>
    );
  } else if (candidates.length === 0) {
    body = (
      <EmptyState
        icon={<CheckCircle2 className="w-6 h-6" />}
        title="Không còn cơ hội ở phiên bản cũ"
        description={currentNo ? `Mọi cơ hội đang mở đã ở phiên bản đang chạy v${currentNo}.` : 'Pipeline chưa có phiên bản đang chạy.'}
      />
    );
  } else {
    body = (
      <div className="space-y-3">
        {errorBanner}
        <section className={FORM_SECTION}>
          <SectionTitle step={1} title="Chọn phiên bản nguồn" hint={currentNo ? `Đích: phiên bản đang chạy v${currentNo}` : undefined} />
          <div role="radiogroup" aria-label="Phiên bản nguồn" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {candidates.map((c) => {
              const checked = c.versionId === fromVersionId;
              const st = getPipelineVersionStatusMeta(c.status);
              return (
                <button
                  key={c.versionId}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={busy}
                  onClick={() => c.versionId !== fromVersionId && void pickSource(c.versionId)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-60',
                    checked ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/30 dark:border-blue-500' : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  )}
                >
                  <span className={cn('w-4 h-4 rounded-full border-2 shrink-0 inline-flex items-center justify-center', checked ? 'border-blue-600' : 'border-slate-300 dark:border-slate-600')}>
                    {checked && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold tabular-nums">v{c.versionNo}</span>
                      <StatusBadge status={c.status} label={st.label} tone={st.tone} size="sm" />
                    </span>
                    <span className="block text-[11px] text-slate-500 tabular-nums">{c.openOpportunityCount.toLocaleString('vi-VN')} cơ hội đang mở</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {fromVersionId && (
          <section className={FORM_SECTION}>
            <div className="flex items-center gap-2 min-w-0">
              <SectionTitle step={2} title={`Ánh xạ giai đoạn v${source?.versionNo ?? preview?.fromVersionNo ?? '?'} → v${preview?.toVersionNo ?? currentNo ?? '?'}`} />
              {dryRun.isPending && <Loader2 className="w-4 h-4 animate-spin text-slate-400 shrink-0" aria-label="Đang chạy thử" />}
            </div>
            {!preview && dryRun.isPending ? (
              <BlockSkeleton blocks={2} />
            ) : preview ? (
              <>
                <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                  <div className="relative min-w-[640px]">
                    <table className="w-full text-[13px] border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wide text-slate-500">
                          <th className="px-3 py-1.5 text-left font-semibold">Giai đoạn nguồn</th>
                          <th className="px-3 py-1.5 text-right font-semibold w-20">Cơ hội</th>
                          <th className="px-3 py-1.5 text-left font-semibold w-32">Ánh xạ</th>
                          <th className="px-3 py-1.5 text-left font-semibold min-w-[220px]">Giai đoạn đích</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const target = effectiveTarget(r, overrides);
                          const pendingOverride = r.fromStageCode in overrides && overrides[r.fromStageCode] !== r.toStageCode;
                          const mapping = target ? (pendingOverride ? 'Manual' : r.mappingSource) : 'Missing';
                          const meta = getMappingSourceMeta(mapping);
                          const missing = !target && r.opportunityCount > 0;
                          return (
                            <tr key={r.fromStageCode} className={cn('border-t border-slate-100 dark:border-slate-800 align-top', missing && 'bg-rose-50/60 dark:bg-rose-950/20', r.opportunityCount === 0 && 'opacity-60')}>
                              <td className="px-3 py-2">
                                <div className="font-medium truncate" title={r.fromStageName ?? r.fromStageCode}>
                                  {r.fromStageName ?? r.fromStageCode}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">{r.fromStageCode}</div>
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">{r.opportunityCount.toLocaleString('vi-VN')}</td>
                              <td className="px-3 py-2">
                                <StatusBadge status={mapping} label={meta.label} tone={meta.tone} size="sm" />
                              </td>
                              <td className="px-3 py-1.5">
                                <CustomSelect
                                  ariaLabel={`Giai đoạn đích cho ${r.fromStageName ?? r.fromStageCode}`}
                                  size="sm"
                                  options={targetOptions}
                                  value={target}
                                  onChange={(v) => setOverrides((o) => setStageOverride(o, r, v || null))}
                                  placeholder="Chọn giai đoạn đích"
                                  disabled={execute.isPending}
                                  error={missing ? 'Bắt buộc chọn' : undefined}
                                />
                                {!stale && r.gateWarningCount > 0 && (
                                  <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                    <span>{r.gateWarningCount} cơ hội sẽ chưa đạt điều kiện stage đích</span>
                                  </p>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {rows.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-3 py-4 text-center text-xs text-slate-500">
                              Phiên bản nguồn không có giai đoạn đang mở.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="tabular-nums">
                    Tổng <b>{preview.totalOpen.toLocaleString('vi-VN')}</b> cơ hội đang mở
                  </span>
                  {unmapped.length > 0 && <span className="text-rose-700 dark:text-rose-300">{unmapped.length} giai đoạn chưa ánh xạ</span>}
                  {!stale && gateWarnings > 0 && <span className="text-amber-700 dark:text-amber-300">{gateWarnings} cơ hội chưa đạt điều kiện stage đích (chỉ cảnh báo)</span>}
                  {stale && <span className="text-blue-700 dark:text-sky-300">Bảng ánh xạ đã đổi — bấm "Chạy thử lại" trước khi chuyển.</span>}
                </div>
                {preview.missingMappings.length > 0 && !stale && (
                  <ul className="rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 list-disc list-inside space-y-0.5">
                    {preview.missingMappings.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
          </section>
        )}

        {preview && (
          <section className={FORM_SECTION}>
            <SectionTitle step={3} title="Ghi chú (tuỳ chọn)" />
            <Textarea
              aria-label="Ghi chú chuyển dữ liệu"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder={`Chuyển pipeline v${preview.fromVersionNo} → v${preview.toVersionNo}`}
              helperText="Ghi vào lịch sử workflow của từng cơ hội."
            />
          </section>
        )}
      </div>
    );
  }

  const showActions = !result && sources?.canMigrate && candidates.length > 0;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={Boolean(preview && !result && Object.keys(overrides).length > 0 && !busy)}
      dirtyConfirmMessage="Bảng ánh xạ bạn đã chọn sẽ bị bỏ. Dữ liệu cơ hội chưa thay đổi."
      icon={<ArrowRightLeft className="w-5 h-5" />}
      title={currentNo ? `Chuyển dữ liệu sang v${currentNo}` : 'Chuyển dữ liệu sang phiên bản mới'}
      subtitle={pipelineName ?? 'Chuyển cơ hội đang mở từ phiên bản cũ sang phiên bản đang chạy'}
      footer={
        <div className="flex items-center gap-2 w-full">
          {showActions && executable && (
            <span className="hidden md:inline text-[11px] text-slate-500 mr-auto">Chạy thử không thay đổi dữ liệu.</span>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={execute.isPending}>
              Đóng
            </Button>
            {showActions && fromVersionId && (
              <Button variant="outline" icon={FlaskConical} loading={dryRun.isPending} disabled={execute.isPending} onClick={() => void runDry(fromVersionId, overrides)}>
                <span className="hidden sm:inline">Chạy thử lại</span>
                <span className="sm:hidden">Chạy thử</span>
              </Button>
            )}
            {showActions && (
              <Button
                icon={ArrowRightLeft}
                disabled={!executable || busy}
                title={
                  !preview
                    ? 'Chọn phiên bản nguồn và chạy thử trước'
                    : stale
                      ? 'Bảng ánh xạ đã đổi — chạy thử lại trước'
                      : preview.missingMappings.length > 0
                        ? 'Còn giai đoạn chưa ánh xạ'
                        : preview.totalOpen === 0
                          ? 'Không có cơ hội để chuyển'
                          : undefined
                }
                onClick={() => setConfirmOpen(true)}
              >
                Chuyển dữ liệu
              </Button>
            )}
          </div>
        </div>
      }
    >
      {body}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(o) => !o && !execute.isPending && setConfirmOpen(false)}
        title={`Chuyển ${preview?.totalOpen ?? 0} cơ hội sang v${preview?.toVersionNo ?? currentNo ?? ''}?`}
        variant="warning"
        confirmLabel="Chuyển dữ liệu"
        isLoading={execute.isPending}
        onConfirm={() => void doExecute()}
        description={
          <div className="space-y-2 text-left">
            <p>
              Mọi cơ hội đang mở ở v{preview?.fromVersionNo} sẽ chuyển sang phiên bản đang chạy v{preview?.toVersionNo} theo bảng ánh xạ giai đoạn. Thao tác ghi lịch sử workflow và
              không hoàn tác tự động.
            </p>
            {gateWarnings > 0 && (
              <p className="text-amber-700 dark:text-amber-300">{gateWarnings} cơ hội sẽ chưa đạt điều kiện của giai đoạn đích — vẫn được chuyển, cần bổ sung sau.</p>
            )}
          </div>
        }
      />
    </SideDrawer>
  );
};
