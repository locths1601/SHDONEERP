import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Archive, BadgeCheck, History, Route, Send, ShieldAlert, ShieldCheck, UserCheck, UsersRound } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Card } from '@/components/common/Card';
import { CollapsibleCard } from '@/components/common/CollapsibleCard';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { InfoRow } from '@/components/common/InfoRow';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatDateTimeVi, formatDateVi } from '../crmHelpers';
import { getStageCategoryMeta } from '../pipelineHelpers';
import {
  buildOpportunityUpdate,
  buildTransitionRequest,
  currentStageOf,
  decideStageClick,
  formatMoneyVi,
  gateFailuresFromError,
  opportunityHistoryLabel,
  resolveRequirements,
} from '../opportunityHelpers';
import { OPPORTUNITY_KEYS, previewTransition, toastOpportunityError, useCrmOpportunity, useTransitionOpportunity, useUpdateOpportunity } from '../opportunityHooks';
import type { CrmOpportunityDto, CrmOpportunityStageDto, CrmStageGatePreviewDto } from '../opportunityTypes';
import { IntakeStatusBadge } from '../components/CrmUi';
import { CrmTimelineCard } from '../components/CrmTimelineCard';
import { useCrmLead } from '../hooks';
import { quickLogState } from '../timelineHelpers';
import { TIMELINE_KEYS } from '../timelineHooks';
import { OpportunityPath, StageKeyFieldsPanel } from '../components/OpportunityPathBar';
import { OpportunityChecklistCard } from '../components/OpportunityChecklistCard';
import { StageGatePopup } from '../components/StageGatePopup';
import { LeadHouseholdCard } from '../components/LeadHouseholdCard';
import { LeadConsentPanel } from '../components/LeadConsentPanel';
import { RealizePartiesDialog } from '../components/RealizePartiesDialog';
import { useHasPermission } from '@/hooks/usePermission';
// B5 (FEAT-17): gửi tin 1-1 theo bối cảnh cơ hội + thẻ tin nhắn của lead
import { LeadMessagesCard } from '@/features/comm/components/LeadMessagesCard';
import { COMM_PERMISSIONS } from '@/features/comm/types';

const Dash = () => <span className="text-slate-400">—</span>;
const HOVER_PREFETCH_MS = 250;

const OverrideBadge: React.FC<{ title?: string }> = ({ title }) => (
  <span title={title} className="inline-flex items-center gap-1 h-5 px-1.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-semibold text-amber-800 dark:text-amber-200 whitespace-nowrap">
    <ShieldAlert className="w-3 h-3" /> Vượt điều kiện
  </span>
);

const StageBadge: React.FC<{ opp: CrmOpportunityDto }> = ({ opp }) => {
  const stage = currentStageOf(opp);
  const m = getStageCategoryMeta(opp.stageCategory);
  return <StatusBadge status={opp.stageCode} label={stage?.name ?? opp.stageCode} tone={m.tone} size="sm" />;
};

const HistoryTimeline: React.FC<{ opp: CrmOpportunityDto }> = ({ opp }) => {
  const name = (code: string) => opp.stages.find((s) => s.stageCode === code)?.name ?? code;
  const items = [...opp.history].sort((a, b) => b.occurredAtUtc.localeCompare(a.occurredAtUtc));
  if (items.length === 0) return <p className="text-xs text-slate-500 py-2">Chưa có biến động giai đoạn.</p>;
  return (
    <ol className="space-y-2.5">
      {items.map((h, i) => (
        <li key={`${h.occurredAtUtc}-${i}`} className="text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-slate-800 dark:text-slate-100">{opportunityHistoryLabel(h.action)}</span>
            {h.fromState && h.fromState !== h.toState && (
              <span className="text-slate-500">
                {name(h.fromState)} → {name(h.toState)}
              </span>
            )}
            {!h.fromState && h.toState && <span className="text-slate-500">→ {name(h.toState)}</span>}
            {h.gateOverridden && <OverrideBadge />}
          </div>
          <div className="text-slate-500 tabular-nums">
            {h.actorName ?? 'Hệ thống'} · {formatDateTimeVi(h.occurredAtUtc)}
          </div>
          {h.comments && <p className="mt-0.5 text-slate-600 dark:text-slate-300 break-words">“{h.comments}”</p>}
          {h.gateOverridden && h.overrideReason && (
            <p className="mt-0.5 rounded bg-amber-50 dark:bg-amber-950/30 px-2 py-1 text-amber-900 dark:text-amber-200 break-words">Lý do vượt: {h.overrideReason}</p>
          )}
        </li>
      ))}
    </ol>
  );
};

/** SCR-CRM-09 — Record cơ hội: Path bar có gate, key field, checklist, lịch sử. */
export const OpportunityDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: opp, isLoading, isError, error, refetch } = useCrmOpportunity(id);
  const transition = useTransitionOpportunity();
  const updateM = useUpdateOpportunity();

  const [previews, setPreviews] = useState<Record<string, CrmStageGatePreviewDto | undefined>>({});
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [popup, setPopup] = useState<CrmStageGatePreviewDto | null>(null);
  const [confirm, setConfirm] = useState<CrmStageGatePreviewDto | null>(null);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [realizeOpen, setRealizeOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const canSendMessage = useHasPermission(COMM_PERMISSIONS.messageSend);
  const hoverTimer = useRef<number | null>(null);
  // B6: điều kiện ghi nhật ký / ghi chú đi theo lead (endpoint nhật ký nằm trên lead) — thường đã có trong cache khi đi từ trang lead.
  const { data: lead } = useCrmLead(opp?.leadId);
  const stageNames = useMemo(() => Object.fromEntries((opp?.stages ?? []).map((s) => [s.stageCode, s.name])), [opp?.stages]);

  // Preview gắn với RowVersion: cơ hội đổi → bỏ kết quả cũ.
  const rv = opp?.rowVersion ?? '';
  useEffect(() => setPreviews({}), [rv, opp?.stageCode]);
  // Chuyển giai đoạn / sửa cơ hội → làm mới dòng thời gian (khóa cơ hội không nằm dưới khóa lead).
  useEffect(() => {
    if (rv) void qc.invalidateQueries({ queryKey: TIMELINE_KEYS.all });
  }, [rv, qc]);
  useEffect(() => () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
  }, []);

  const back = (
    <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => (opp ? navigate(`/crm/leads/${opp.leadId}`) : navigate(-1))} aria-label="Quay lại lead" title="Quay lại lead">
      <span className="hidden sm:inline">Lead</span>
    </Button>
  );

  if (isLoading) {
    return (
      <PageContainer compact title="Đang tải cơ hội…" breadcrumbs={[{ label: 'CRM' }, { label: 'Cơ hội' }]} actions={back}>
        <BlockSkeleton blocks={1} />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <BlockSkeleton blocks={2} className="lg:col-span-2" />
          <BlockSkeleton blocks={2} />
        </div>
      </PageContainer>
    );
  }

  if (isError || !opp) {
    const status = (error as { status?: number } | null)?.status;
    return (
      <PageContainer compact title="Cơ hội" breadcrumbs={[{ label: 'CRM' }, { label: 'Cơ hội' }]} actions={back}>
        {status === 404 || (!isError && !opp) ? (
          <EmptyState title="Không tìm thấy cơ hội" description="Cơ hội không tồn tại hoặc nằm ngoài phạm vi bạn được xem." action={{ label: 'Về danh sách lead', onClick: () => navigate('/crm/leads') }} />
        ) : (
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được cơ hội" />
        )}
      </PageContainer>
    );
  }

  const cap = opp.capabilities;
  const interactive = cap.canEdit || cap.canWin || cap.canClose;
  const current = currentStageOf(opp);
  const isLost = opp.stageCategory === 'Lost';
  const canRealize = cap.canEdit || cap.canWin;

  const fetchPreview = async (code: string, fresh = false): Promise<CrmStageGatePreviewDto> => {
    const key = OPPORTUNITY_KEYS.preview(opp.id, opp.rowVersion, code);
    if (fresh) qc.removeQueries({ queryKey: key });
    const p = await qc.fetchQuery({ queryKey: key, queryFn: () => previewTransition(opp.id, { toStageCode: code, fieldValues: {} }), staleTime: 30_000 });
    setPreviews((m) => ({ ...m, [code]: p }));
    return p;
  };

  const onHover = (s: CrmOpportunityStageDto) => {
    if (previews[s.stageCode]) return;
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => void fetchPreview(s.stageCode).catch(() => undefined), HOVER_PREFETCH_MS);
  };

  const onSelect = async (s: CrmOpportunityStageDto) => {
    setPendingCode(s.stageCode);
    try {
      const p = await fetchPreview(s.stageCode);
      const decision = decideStageClick(p);
      if (decision === 'not-allowed') toast.warning(`Pipeline không cho phép chuyển sang “${s.name}” từ giai đoạn hiện tại.`);
      else if (decision === 'forbidden') toast.error(`Bạn không có quyền chuyển sang “${s.name}”.`);
      else if (decision === 'direct') setConfirm(p);
      else setPopup(p);
    } catch (err) {
      toastOpportunityError(err, 'Không kiểm tra được điều kiện chuyển giai đoạn.');
    } finally {
      setPendingCode(null);
    }
  };

  const directTransition = async () => {
    if (!confirm) return;
    const p = confirm;
    try {
      await transition.mutateAsync({
        id: opp.id,
        payload: buildTransitionRequest({ toStageCode: p.toStageCode, rowVersion: opp.rowVersion, fieldValues: {}, checklistDrafts: {}, needsLostReason: false }),
      });
      toast.success(`Đã chuyển sang ${p.toStageName}`);
      setConfirm(null);
    } catch (err) {
      setConfirm(null);
      if (gateFailuresFromError(err).length || (err as { code?: string })?.code === 'CRM_STAGE_GATE_FAILED') {
        // Điều kiện đã đổi kể từ lúc xem trước → mở popup với kết quả mới.
        try {
          setPopup(await fetchPreview(p.toStageCode, true));
        } catch {
          /* toast bên dưới */
        }
      }
      toastOpportunityError(err, 'Không chuyển được giai đoạn.', canRealize ? { onOpenRealize: () => setRealizeOpen(true) } : undefined);
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') void refetch();
    }
  };

  const saveField = async (code: string, value: string): Promise<boolean> => {
    setSavingCode(code);
    try {
      await updateM.mutateAsync({ id: opp.id, payload: buildOpportunityUpdate(opp, code, value) });
      toast.success('Đã cập nhật');
      return true;
    } catch (err) {
      toastOpportunityError(err, 'Không lưu được thay đổi.');
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') void refetch();
      return false;
    } finally {
      setSavingCode(null);
    }
  };

  const warnings = confirm ? resolveRequirements(confirm.requirements).filter((r) => r.effectiveStatus === 'Fail' && !r.isBlocking) : [];

  return (
    <PageContainer
      compact
      title={opp.studentName}
      breadcrumbs={[{ label: 'CRM' }, { label: 'Lead', href: '/crm/leads' }, { label: opp.leadCode, href: `/crm/leads/${opp.leadId}` }, { label: opp.opportunityCode }]}
      headerMeta={
        <div className="flex items-center gap-2 min-w-0 text-xs text-slate-500">
          <span className="tabular-nums shrink-0">{opp.opportunityCode}</span>
          <StageBadge opp={opp} />
          {opp.hasOpenOverride && <OverrideBadge title="Giai đoạn hiện tại được vào bằng vượt điều kiện và còn điều kiện chặn chưa đạt" />}
          <span className="truncate hidden md:inline" title="Pipeline">
            <Route className="w-3.5 h-3.5 inline mr-0.5 -mt-0.5" />
            {opp.pipelineName} <span className="tabular-nums">v{opp.pipelineVersionNo}</span>
          </span>
          <span className="truncate hidden lg:inline" title="Người phụ trách">
            <UserCheck className="w-3.5 h-3.5 inline mr-0.5 -mt-0.5" />
            {opp.assignedToName ?? '—'}
          </span>
        </div>
      }
      actions={
        <div className="flex items-center gap-1.5 flex-nowrap">
          {back}
          {canSendMessage && (
            <Button size="sm" variant="outline" icon={Send} onClick={() => setSendOpen(true)} aria-label="Gửi tin" title="Gửi tin Zalo / SMS / Email cho khách">
              <span className="hidden sm:inline">Gửi tin</span>
            </Button>
          )}
          {canRealize && (
            <Button
              size="sm"
              variant="outline"
              icon={UsersRound}
              onClick={() => setRealizeOpen(true)}
              disabled={isLost}
              aria-label="Tạo hồ sơ khách hàng"
              title={isLost ? 'Cơ hội đã thất bại — không tạo hồ sơ khách hàng' : 'Tạo / liên kết hồ sơ khách hàng cho học sinh và người thân'}
            >
              <span className="hidden sm:inline">Tạo hồ sơ khách hàng</span>
            </Button>
          )}
        </div>
      }
    >
      <Card compact className="min-w-0">
        <div className="space-y-3 min-w-0">
          <OpportunityPath opportunity={opp} previews={previews} pendingCode={pendingCode} interactive={interactive} onHover={onHover} onSelect={(s) => void onSelect(s)} />
          {!interactive && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5" /> Bạn đang xem ở chế độ chỉ đọc.
            </p>
          )}
          <StageKeyFieldsPanel opportunity={opp} stage={current} canEdit={cap.canEdit} savingCode={savingCode} onSaveField={saveField} />
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <OpportunityChecklistCard opportunity={opp} canEdit={cap.canEdit} onReload={() => refetch()} />
          {/* B6 (FEAT-27): Dòng thời gian của lead theo phạm vi cơ hội — thay "Tin nhắn" + "Lịch sử giai đoạn". */}
          <CrmTimelineCard
            leadId={opp.leadId}
            opportunityId={opp.id}
            targetLabel={`${opp.opportunityCode} · ${opp.studentName}`}
            logState={quickLogState(lead ? { canLogConsultation: lead.capabilities.canLogConsultation, status: lead.status, assignedToUserId: lead.assignedToUserId } : null)}
            stageNames={stageNames}
            sendOpen={sendOpen}
            onSendOpenChange={setSendOpen}
          />
          <LeadHouseholdCard leadId={opp.leadId} />
          <LeadConsentPanel leadId={opp.leadId} />
          {/* Giữ thẻ cũ thu gọn một sprint (spec §6.7) rồi bỏ. */}
          <CollapsibleCard title="Thẻ cũ (sẽ bỏ)" icon={<Archive className="w-3.5 h-3.5" />} defaultOpen={false} summaryBadge="Tin nhắn · Lịch sử giai đoạn">
            <div className="p-3.5 space-y-4 min-w-0">
              <LeadMessagesCard
                leadId={opp.leadId}
                leadCode={opp.leadCode}
                opportunityId={opp.id}
                targetLabel={`${opp.opportunityCode} · ${opp.studentName}`}
                sendOpen={false}
                onSendOpenChange={(open) => open && setSendOpen(true)}
              />
              <Card
                compact
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-4 h-4" /> Lịch sử giai đoạn
                  </span>
                }
              >
                <HistoryTimeline opp={opp} />
              </Card>
            </div>
          </CollapsibleCard>
        </div>
        <div className="space-y-4 min-w-0">
          <Card compact title="Giá trị">
            <div className="text-[13px] space-y-2.5">
              <InfoRow label="Giá trị dự kiến">
                <span className="tabular-nums">{formatMoneyVi(opp.estimatedValue)}</span>
              </InfoRow>
              <InfoRow label="Xác suất">
                <span className="tabular-nums">{opp.probabilityPercent}%</span>
              </InfoRow>
              <InfoRow label="Dự kiến chốt">
                <span className="tabular-nums">{formatDateVi(opp.expectedClosingDate)}</span>
              </InfoRow>
              <InfoRow label="Vào giai đoạn">
                <span className="tabular-nums">{formatDateTimeVi(opp.stageEnteredAtUtc)}</span>
              </InfoRow>
              {opp.closedAtUtc && (
                <InfoRow label="Đóng lúc">
                  <span className="tabular-nums">{formatDateTimeVi(opp.closedAtUtc)}</span>
                </InfoRow>
              )}
              {opp.stageCategory === 'Lost' && (
                <InfoRow label="Lý do thất bại">
                  {opp.lostReasonText ?? <Dash />}
                  {opp.lostNotes && <p className="text-xs font-normal text-slate-500 break-words">{opp.lostNotes}</p>}
                </InfoRow>
              )}
            </div>
          </Card>
          <Card compact title="Chương trình & phụ trách">
            <div className="text-[13px] space-y-2.5">
              <InfoRow label="Chương trình">{opp.programName ?? <Dash />}</InfoRow>
              <InfoRow label="Kỳ nhập học">
                {opp.intakeName ? (
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    {opp.intakeName} {opp.intakeStatus && <IntakeStatusBadge status={opp.intakeStatus} />}
                  </span>
                ) : (
                  <Dash />
                )}
              </InfoRow>
              <InfoRow label="Người phụ trách">{opp.assignedToName ?? <Dash />}</InfoRow>
              <InfoRow label="Đơn vị kinh doanh">{opp.owningBusinessUnitName ?? <Dash />}</InfoRow>
              <InfoRow label="Thương hiệu">{opp.brandCode ?? <Dash />}</InfoRow>
              <InfoRow label="Hồ sơ học sinh">
                {opp.studentPartyId ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <BadgeCheck className="w-3.5 h-3.5" /> Đã có hồ sơ khách hàng
                  </span>
                ) : (
                  <span className="text-slate-500">Chưa tạo</span>
                )}
              </InfoRow>
              <InfoRow label="Lead">
                <Link to={`/crm/leads/${opp.leadId}`} className="text-blue-700 dark:text-sky-300 hover:underline tabular-nums">
                  {opp.leadCode}
                </Link>
              </InfoRow>
              <InfoRow label="Pipeline">
                <span title={`${opp.pipelineCode} · v${opp.pipelineVersionNo}`}>
                  {opp.pipelineName} <span className="text-xs text-slate-500 tabular-nums">v{opp.pipelineVersionNo}</span>
                </span>
              </InfoRow>
            </div>
          </Card>
        </div>
      </div>

      {popup && (
        <StageGatePopup
          key={popup.toStageCode}
          opportunity={opp}
          preview={popup}
          onClose={() => setPopup(null)}
          onTransitioned={() => setPopup(null)}
          onReload={() => refetch()}
          onOpenRealize={canRealize && !isLost ? () => setRealizeOpen(true) : undefined}
        />
      )}

      {canRealize && <RealizePartiesDialog isOpen={realizeOpen} opportunity={opp} onClose={() => setRealizeOpen(false)} onReloadOpportunity={() => refetch()} />}

      <ConfirmDialog
        isOpen={Boolean(confirm)}
        title={`Chuyển sang “${confirm?.toStageName ?? ''}”?`}
        message={
          <div className="space-y-2">
            <p>Cơ hội {opp.opportunityCode} đủ điều kiện để chuyển giai đoạn.</p>
            {warnings.length > 0 && (
              <ul className="rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 px-3 py-2 text-xs list-disc pl-6 space-y-0.5">
                {warnings.map((w, i) => (
                  <li key={i}>{w.message || w.requirementType}</li>
                ))}
              </ul>
            )}
          </div>
        }
        confirmLabel="Chuyển giai đoạn"
        variant={warnings.length ? 'warning' : 'primary'}
        loading={transition.isPending}
        onClose={() => !transition.isPending && setConfirm(null)}
        onConfirm={() => void directTransition()}
      />
    </PageContainer>
  );
};
