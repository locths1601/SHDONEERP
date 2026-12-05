import React, { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Archive, CalendarClock, Clock3, History, Link2, MessageSquareText, PenLine, PhoneCall, Send, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Card } from '@/components/common/Card';
import { CollapsibleCard } from '@/components/common/CollapsibleCard';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { InfoRow } from '@/components/common/InfoRow';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useCrmLead } from '../hooks';
import {
  CONSENT_LABELS,
  formatDateTimeVi,
  formatDateVi,
  formatDuration,
  getLeadStatusMeta,
  HISTORY_ACTION_LABELS,
  LEAD_ACTION_META,
  pickUserActions,
  SUBMITTER_RELATION_LABELS,
} from '../crmHelpers';
import type { CrmLeadAvailableActionDto, CrmLeadDetailDto, CrmLeadUserAction, SubmitterRelation } from '../types';
import { LeadStatusBadge, PriorityBadge } from '../components/CrmUi';
import { LeadEditDrawer } from '../components/LeadEditDrawer';
import { AssignLeadDialog, LeadActionDialog } from '../components/LeadDialogs';
import { CrmTimelineCard } from '../components/CrmTimelineCard';
import { consultationChannelLabel, consultationOutcomeMeta, quickLogState } from '../timelineHelpers';
import { ConvertLeadDialog, LeadOpportunitiesCard } from '../components/LeadOpportunityParts';
import { LeadDuplicatesCard } from '../components/LeadDuplicatesCard';
import { LeadHouseholdCard } from '../components/LeadHouseholdCard';
import { LeadConsentPanel } from '../components/LeadConsentPanel';
import { LeadSlaStrip } from '../components/SlaUi';
import { useHasPermission } from '@/hooks/usePermission';
// B5 (FEAT-17): thẻ tin nhắn của lead — B6: chuyển vào "Thẻ cũ (sẽ bỏ)", tin nhắn nay nằm trong Dòng thời gian
import { LeadMessagesCard } from '@/features/comm/components/LeadMessagesCard';
import { COMM_PERMISSIONS } from '@/features/comm/types';
import { CRM_TOUR_KEYS, CrmTourButton, useCrmAutoTour } from '../onboarding';

const Dash = () => <span className="text-slate-400">—</span>;

const InfoCard: React.FC<{ lead: CrmLeadDetailDto; onEdit?: () => void }> = ({ lead, onEdit }) => (
  <Card
    compact
    title="Thông tin lead"
    actions={
      onEdit ? (
        <Button size="sm" variant="outline" icon={PenLine} onClick={onEdit}>
          Sửa
        </Button>
      ) : undefined
    }
  >
    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
      <InfoRow label="Điện thoại">
        <span className="tabular-nums" title={lead.isPhoneMasked ? 'Số đã được che' : undefined}>
          {lead.capabilities.canViewPii ? lead.phoneE164 || lead.phone || '—' : lead.phone || '—'}
        </span>
        {lead.isPhoneMasked && <span className="sr-only">(đã che)</span>}
      </InfoRow>
      <InfoRow label="Email">{lead.email || <Dash />}</InfoRow>
      <InfoRow label="Người liên hệ là">{SUBMITTER_RELATION_LABELS[lead.submitterRelation as SubmitterRelation] ?? lead.submitterRelation}</InfoRow>
      <InfoRow label="Ưu tiên">
        <PriorityBadge tier={lead.priorityTier} />
      </InfoRow>
      <InfoRow label="Nhu cầu tự do">{lead.targetProgram || <Dash />}</InfoRow>
      <InfoRow label="Pháp nhân">{lead.scopeLegalEntityName || <Dash />}</InfoRow>
      <InfoRow label="Đơn vị kinh doanh">{lead.scopeBusinessUnitName || <Dash />}</InfoRow>
      <InfoRow label="Cơ sở">{lead.scopeBranchName || <Dash />}</InfoRow>
      <InfoRow label="Chiến dịch">{lead.campaignName || <Dash />}</InfoRow>
      <InfoRow label="Mã giới thiệu">{lead.referralCode || <Dash />}</InfoRow>
      <InfoRow label="Thương hiệu">{lead.brandCode || <Dash />}</InfoRow>
      <InfoRow label="Đồng ý dữ liệu">{CONSENT_LABELS[lead.consentSummary] ?? lead.consentSummary}</InfoRow>
      <InfoRow label="Ngày tạo">
        <span className="tabular-nums">{formatDateTimeVi(lead.createdAtUtc)}</span>
      </InfoRow>
      <InfoRow label="Giao lúc">
        <span className="tabular-nums">{formatDateTimeVi(lead.assignedAtUtc)}</span>
      </InfoRow>
      <InfoRow label="Liên hệ đầu tiên">
        <span className="tabular-nums">{formatDateTimeVi(lead.firstContactedAtUtc)}</span>
      </InfoRow>
      {lead.isRecycled && <InfoRow label="Tái chăm sóc">Lead được tái sử dụng từ lead cũ</InfoRow>}
    </div>
  </Card>
);

const ConsultationTimeline: React.FC<{ lead: CrmLeadDetailDto }> = ({ lead }) => {
  const logs = [...lead.consultationLogs].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
  if (logs.length === 0)
    return (
      <EmptyState
        icon={<MessageSquareText className="w-6 h-6" />}
        title="Chưa có nhật ký tư vấn"
        description={lead.capabilities.canLogConsultation ? 'Sau mỗi cuộc gọi / buổi gặp, ghi nhận ngay ở khung phía trên để cả nhóm nắm bối cảnh.' : 'Nhật ký tư vấn sẽ hiện ở đây khi tư vấn viên ghi nhận.'}
        className="border-0 p-4"
      />
    );
  return (
    <ol className="relative space-y-3 before:absolute before:left-[11px] before:top-1 before:bottom-1 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
      {logs.map((l) => {
        const o = consultationOutcomeMeta(l.callOutcome);
        return (
          <li key={l.id} className="relative pl-8">
            <span className="absolute left-0 top-0.5 w-6 h-6 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300 flex items-center justify-center ring-4 ring-white dark:ring-slate-900">
              <PhoneCall className="w-3 h-3" />
            </span>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-100">{l.counselorName ?? 'Tư vấn viên'}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 dark:text-slate-300">{consultationChannelLabel(l.channel)}</span>
              {o && <StatusBadge status={l.callOutcome} label={o.label} tone={o.tone} size="sm" />}
              <span className="text-slate-500 tabular-nums ml-auto">{formatDateTimeVi(l.createdAtUtc)}</span>
            </div>
            <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">{l.notes}</p>
            {(l.followUpDateUtc || l.durationSeconds) && (
              <div className="mt-1 flex gap-3 text-[11px] text-slate-500">
                {l.followUpDateUtc && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="w-3 h-3" /> Hẹn lại {formatDateVi(l.followUpDateUtc)}
                  </span>
                )}
                {l.durationSeconds ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="w-3 h-3" /> {formatDuration(l.durationSeconds)}
                  </span>
                ) : null}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
};

const HistoryList: React.FC<{ lead: CrmLeadDetailDto }> = ({ lead }) => {
  const items = [...lead.history].sort((a, b) => b.occurredAtUtc.localeCompare(a.occurredAtUtc));
  if (items.length === 0) return <p className="text-xs text-slate-500 py-2">Chưa có biến động trạng thái.</p>;
  return (
    <ol className="space-y-2.5">
      {items.map((h, i) => (
        <li key={`${h.occurredAtUtc}-${i}`} className="text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-slate-800 dark:text-slate-100">{HISTORY_ACTION_LABELS[h.action] ?? h.action}</span>
            {h.fromState && h.fromState !== h.toState && (
              <span className="text-slate-500">
                {getLeadStatusMeta(h.fromState).label} → {getLeadStatusMeta(h.toState).label}
              </span>
            )}
          </div>
          <div className="text-slate-500 tabular-nums">
            {h.actorName ?? 'Hệ thống'} · {formatDateTimeVi(h.occurredAtUtc)}
          </div>
          {h.comments && <p className="mt-0.5 text-slate-600 dark:text-slate-300 break-words">“{h.comments}”</p>}
        </li>
      ))}
    </ol>
  );
};

const TouchpointList: React.FC<{ lead: CrmLeadDetailDto }> = ({ lead }) => {
  if (lead.touchpoints.length === 0) return <p className="text-xs text-slate-500 py-2">Lead tạo thủ công — chưa có điểm chạm marketing.</p>;
  return (
    <ul className="space-y-2">
      {lead.touchpoints.map((t) => (
        <li key={t.id} className="text-xs rounded-md border border-slate-200 dark:border-slate-800 p-2">
          <div className="flex items-center gap-2">
            <span className="font-medium">{[t.utmSource, t.utmMedium].filter(Boolean).join(' / ') || 'Nguồn không xác định'}</span>
            <span className="ml-auto text-slate-500 tabular-nums">{formatDateTimeVi(t.ingestedAtUtc)}</span>
          </div>
          {t.utmCampaign && <div className="text-slate-500">Chiến dịch: {t.utmCampaign}</div>}
          {t.landingPageUrl && (
            <div className="text-slate-500 truncate" title={t.landingPageUrl}>
              <Link2 className="w-3 h-3 inline mr-1" />
              {t.landingPageUrl}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

export const LeadDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = (location.state as { from?: string } | null)?.from ?? '/crm/leads';
  const { data: lead, isLoading, isError, error, refetch } = useCrmLead(id);
  const [editOpen, setEditOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<CrmLeadAvailableActionDto | null>(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const canSendMessage = useHasPermission(COMM_PERMISSIONS.messageSend);
  useCrmAutoTour(CRM_TOUR_KEYS.leadDetail, { ready: !isLoading && Boolean(lead) });

  const back = (
    <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate(backTo)} aria-label="Quay lại danh sách lead" title="Quay lại danh sách lead">
      <span className="hidden sm:inline">Danh sách</span>
    </Button>
  );

  if (isLoading) {
    return (
      <PageContainer compact title="Đang tải lead…" breadcrumbs={[{ label: 'CRM' }, { label: 'Lead', href: '/crm/leads' }]} actions={back}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <BlockSkeleton blocks={3} className="lg:col-span-2" />
          <BlockSkeleton blocks={2} />
        </div>
      </PageContainer>
    );
  }

  if (isError || !lead) {
    const notFound = (error as { status?: number } | null)?.status === 404 || (!isError && !lead);
    return (
      <PageContainer compact title="Lead" breadcrumbs={[{ label: 'CRM' }, { label: 'Lead', href: '/crm/leads' }]} actions={back}>
        {notFound ? (
          <EmptyState
            title="Không tìm thấy lead"
            description="Lead không tồn tại hoặc nằm ngoài phạm vi bạn được xem."
            action={{ label: 'Về danh sách lead', onClick: () => navigate('/crm/leads') }}
          />
        ) : (
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được lead" />
        )}
      </PageContainer>
    );
  }

  const actions = pickUserActions(lead.availableActions);
  const cap = lead.capabilities;
  const status = getLeadStatusMeta(lead.status);
  // A3: chuyển lead → cơ hội không nằm trong availableActions; chỉ lead Đủ điều kiện + quyền sửa.
  const canConvert = lead.status === 'Qualified' && cap.canEdit;
  const logState = quickLogState({ canLogConsultation: cap.canLogConsultation, status: lead.status, assignedToUserId: lead.assignedToUserId });

  return (
    <PageContainer
      compact
      title={lead.fullName}
      breadcrumbs={[{ label: 'CRM' }, { label: 'Lead', href: '/crm/leads' }, { label: lead.leadCode }]}
      headerMeta={
        <div className="flex items-center gap-2 min-w-0 text-xs text-slate-500">
          <span className="tabular-nums shrink-0">{lead.leadCode}</span>
          <LeadStatusBadge status={lead.status} />
          <span className="truncate hidden md:inline" title="Người phụ trách">
            <UserCheck className="w-3.5 h-3.5 inline mr-0.5 -mt-0.5" />
            {lead.assignedToName ?? <span className="text-amber-600 font-medium">Chưa giao</span>}
          </span>
          {(lead.programName || lead.programCode) && <span className="truncate hidden lg:inline">· {lead.programName ?? lead.programCode}</span>}
        </div>
      }
      actions={
        <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto max-w-full">
          {back}
          <CrmTourButton tourKey={CRM_TOUR_KEYS.leadDetail} size="sm" />
          {canSendMessage && (
            <Button size="sm" variant="outline" icon={Send} data-tour="crm-lead-send-btn" onClick={() => setSendOpen(true)} aria-label="Gửi tin" title="Gửi tin Zalo / SMS / Email cho khách">
              <span className="hidden sm:inline">Gửi tin</span>
            </Button>
          )}
          {cap.canAssign && (
            <Button size="sm" variant="outline" icon={UserCheck} onClick={() => setAssignOpen(true)}>
              {lead.assignedToUserId ? 'Chuyển giao' : 'Giao lead'}
            </Button>
          )}
          {canConvert && (
            <Button size="sm" icon={Sparkles} data-tour="crm-lead-convert-btn" onClick={() => setConvertOpen(true)}>
              Chuyển thành cơ hội
            </Button>
          )}
          {actions.map((a) => {
            const code = a.action.toUpperCase() as CrmLeadUserAction;
            const m = LEAD_ACTION_META[code];
            return (
              <Button key={a.action} size="sm" variant={m.variant === 'primary' ? 'primary' : 'outline'} className={m.variant === 'danger' ? 'text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40' : undefined} onClick={() => setPendingAction(a)}>
                {m.label}
              </Button>
            );
          })}
        </div>
      }
    >
      {/* B2 (FEAT-15): dải SLA phản hồi lần đầu — tự ẩn khi lead không chạy SLA; làm mới khi ghi tư vấn / giao lead (cùng khoá cache lead). */}
      <LeadSlaStrip leadId={lead.id} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
        <div className="lg:col-span-2 space-y-4 min-w-0">
          {!cap.canEdit && !cap.canLogConsultation && actions.length === 0 && !canConvert && (
            <div className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Bạn đang xem ở chế độ chỉ đọc{status.label ? ` (lead ${status.label.toLowerCase()})` : ''}.
            </div>
          )}
          {/* B6 (FEAT-27): một thẻ Dòng thời gian thay nhật ký tư vấn / điểm chạm / lịch sử / tin nhắn; thao tác nhanh ở đầu thẻ
              (mục tour "crm-lead-consultation" nằm ở hàng thao tác nhanh, "crm-lead-messages" là cả thẻ). */}
          <div data-tour="crm-lead-messages" className="min-w-0">
            <CrmTimelineCard
              leadId={lead.id}
              targetLabel={`${lead.leadCode} · ${lead.fullName}`}
              logState={logState}
              sendOpen={sendOpen}
              onSendOpenChange={setSendOpen}
              quickActionsTourId="crm-lead-consultation"
            />
          </div>
          <div data-tour="crm-lead-household">
            <LeadHouseholdCard leadId={lead.id} />
          </div>
          <div data-tour="crm-lead-consent">
            <LeadConsentPanel leadId={lead.id} />
          </div>
          {/* Giữ thẻ cũ thu gọn một sprint (spec §6.7) rồi bỏ. */}
          <CollapsibleCard title="Thẻ cũ (sẽ bỏ)" icon={<Archive className="w-3.5 h-3.5" />} defaultOpen={false} summaryBadge="Nhật ký · Tin nhắn · Điểm chạm · Lịch sử">
            <div className="p-3.5 space-y-4 min-w-0">
              <Card compact title={`Nhật ký tư vấn (${lead.consultationLogs.length})`}>
                <ConsultationTimeline lead={lead} />
              </Card>
              <LeadMessagesCard
                leadId={lead.id}
                leadCode={lead.leadCode}
                targetLabel={`${lead.leadCode} · ${lead.fullName}`}
                sendOpen={false}
                onSendOpenChange={(open) => open && setSendOpen(true)}
              />
              <Card compact title={`Điểm chạm (${lead.touchpoints.length})`}>
                <TouchpointList lead={lead} />
              </Card>
              <Card
                compact
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-4 h-4" /> Lịch sử vòng đời
                  </span>
                }
              >
                <HistoryList lead={lead} />
              </Card>
            </div>
          </CollapsibleCard>
        </div>
        <div className="space-y-4 min-w-0">
          <LeadOpportunitiesCard lead={lead} />
          <LeadDuplicatesCard
            leadId={lead.id}
            onMerged={(survivorId) => {
              if (survivorId !== lead.id) navigate(`/crm/leads/${survivorId}`, { state: { from: backTo } });
              else void refetch();
            }}
          />
          <InfoCard lead={lead} onEdit={cap.canEdit ? () => setEditOpen(true) : undefined} />
        </div>
      </div>

      {cap.canEdit && <LeadEditDrawer isOpen={editOpen} onClose={() => setEditOpen(false)} lead={lead} onReload={() => refetch()} />}
      {cap.canAssign && <AssignLeadDialog isOpen={assignOpen} onClose={() => setAssignOpen(false)} lead={lead} onReload={() => refetch()} />}
      <LeadActionDialog lead={lead} action={pendingAction} onClose={() => setPendingAction(null)} onReload={() => refetch()} />
      {canConvert && (
        <ConvertLeadDialog
          isOpen={convertOpen}
          onClose={() => setConvertOpen(false)}
          lead={lead}
          onReload={() => refetch()}
          onConverted={(opp) => navigate(`/crm/opportunities/${opp.id}`)}
        />
      )}
    </PageContainer>
  );
};
