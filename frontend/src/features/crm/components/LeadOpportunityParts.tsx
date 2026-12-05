import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Sparkles } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { DatePicker, Textarea } from '@/components/common/Input';
import { MoneyInput } from '@/components/common/MoneyInput';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useCrmPrograms } from '../hooks';
import { useQuery } from '@tanstack/react-query';
import { PIPELINE_KEYS } from '../pipelineHooks';
import { crmService } from '../service';
import { formatDateVi } from '../crmHelpers';
import { getStageCategoryMeta } from '../pipelineHelpers';
import { formatMoneyVi, opportunityErrorMessage } from '../opportunityHelpers';
import { useConvertLead, useLeadOpportunities } from '../opportunityHooks';
import type { CrmLeadDetailDto } from '../types';
import type { CrmOpportunityDto } from '../opportunityTypes';
import { IntakeSelect } from './OpportunityUi';

const isConflict = (err: unknown) => (err as { code?: string } | null)?.code === 'CONCURRENCY_CONFLICT';

// ------------------------------------------------------------------ chuyển lead → cơ hội

interface ConvertProps {
  isOpen: boolean;
  onClose: () => void;
  lead: CrmLeadDetailDto;
  onReload: () => Promise<unknown>;
  onConverted: (opp: CrmOpportunityDto) => void;
}

/** Chuyển lead Đủ điều kiện thành cơ hội: chương trình (bắt buộc), kỳ, pipeline (trống = mặc định), giá trị, ngày dự kiến chốt. */
export const ConvertLeadDialog: React.FC<ConvertProps> = ({ isOpen, onClose, lead, onReload, onConverted }) => {
  const convert = useConvertLead();
  const bu = lead.scopeBusinessUnitId ?? undefined;
  const programsQ = useCrmPrograms({ status: 'Active', businessUnitId: bu }, isOpen);
  const pipelineParams = { businessUnitId: bu, status: 'Active' };
  const pipelinesQ = useQuery({
    queryKey: [...PIPELINE_KEYS.all, 'list', pipelineParams],
    queryFn: () => crmService.getPipelines(pipelineParams),
    enabled: isOpen && Boolean(bu),
  });
  const [programId, setProgramId] = useState('');
  const [intakeId, setIntakeId] = useState('');
  const [pipelineId, setPipelineId] = useState('');
  const [estimatedValue, setEstimatedValue] = useState<number | null>(null);
  const [expectedClosingDate, setExpectedClosingDate] = useState('');
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setProgramId(lead.programId ?? '');
    setIntakeId('');
    setPipelineId('');
    setEstimatedValue(null);
    setExpectedClosingDate('');
    setComment('');
    setTouched(false);
    setError(null);
  }, [isOpen, lead.id, lead.programId]);

  const programs = programsQ.data ?? [];
  const program = programs.find((p) => p.id === programId);
  const programOptions: SelectOption[] = useMemo(
    () => [...programs].sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code)).map((p) => ({ value: p.id, label: p.name, sublabel: `${p.code} · ${p.countryCode}` })),
    [programs]
  );
  const pipelineOptions: SelectOption[] = useMemo(
    () =>
      (bu ? pipelinesQ.data ?? [] : [])
        .filter((p) => p.status === 'Active' && p.currentPublishedVersionId)
        .map((p) => ({ value: p.id, label: p.name, sublabel: `${p.code}${p.isDefaultForScope ? ' · mặc định khối' : ''}${program?.defaultPipelineId === p.id ? ' · mặc định chương trình' : ''}` })),
    [pipelinesQ.data, bu, program?.defaultPipelineId]
  );

  const errors = {
    programId: !programId ? 'Chọn chương trình' : undefined,
    intakeId: program?.requiresIntake && !intakeId ? 'Chương trình yêu cầu chọn kỳ nhập học' : undefined,
    estimatedValue: estimatedValue != null && estimatedValue < 0 ? 'Giá trị không âm' : undefined,
  };
  const valid = !errors.programId && !errors.intakeId && !errors.estimatedValue;

  const submit = async () => {
    setTouched(true);
    if (!valid) return;
    setError(null);
    try {
      const opp = await convert.mutateAsync({
        leadId: lead.id,
        payload: {
          programId,
          intakeId: intakeId || null,
          pipelineId: pipelineId || null,
          estimatedValue: estimatedValue ?? 0,
          expectedClosingDate: expectedClosingDate || null,
          comment: comment.trim() || null,
          rowVersion: lead.rowVersion ?? null,
        },
      });
      onClose();
      onConverted(opp);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !convert.isPending && onClose()}
      size="lg"
      title="Chuyển thành cơ hội"
      description={`${lead.leadCode} · ${lead.fullName}`}
      isDirty={Boolean(intakeId || pipelineId || estimatedValue != null || expectedClosingDate || comment) && !convert.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={convert.isPending}>
            Huỷ
          </Button>
          <Button icon={Sparkles} loading={convert.isPending} onClick={submit}>
            Tạo cơ hội
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error != null &&
          (isConflict(error) ? (
            <MutationErrorBanner
              error={error}
              isReloading={reloading}
              onReloadLatest={async () => {
                setReloading(true);
                try {
                  await onReload();
                  setError(null);
                } finally {
                  setReloading(false);
                }
              }}
            />
          ) : (
            <MutationErrorBanner error={{ ...(error as object), message: opportunityErrorMessage(error, 'Không chuyển được lead.') }} />
          ))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
          <CustomSelect
            label="Chương trình"
            required
            options={programOptions}
            value={programId || null}
            onChange={(v) => {
              setProgramId(v || '');
              setIntakeId('');
            }}
            searchable
            disabled={programsQ.isLoading}
            placeholder={programsQ.isLoading ? 'Đang tải…' : 'Chọn chương trình'}
            error={touched ? errors.programId : undefined}
            helperText={!programsQ.isLoading && programOptions.length === 0 ? 'Đơn vị của lead chưa có chương trình đang áp dụng.' : undefined}
          />
          <IntakeSelect programId={programId || null} value={intakeId} onChange={(v) => setIntakeId(v || '')} required={Boolean(program?.requiresIntake)} error={touched ? errors.intakeId : undefined} />
          <CustomSelect
            label="Pipeline"
            options={pipelineOptions}
            value={pipelineId || null}
            onChange={(v) => setPipelineId(v || '')}
            isClearable
            searchable
            disabled={pipelinesQ.isLoading}
            placeholder="Mặc định theo chương trình / đơn vị"
            helperText="Để trống: dùng pipeline mặc định của chương trình, rồi của đơn vị kinh doanh."
          />
          <MoneyInput label="Giá trị dự kiến" value={estimatedValue} onChange={setEstimatedValue} currencySuffix="đ" error={touched ? errors.estimatedValue : undefined} />
          <DatePicker label="Ngày dự kiến chốt" value={expectedClosingDate || null} onChange={(v) => setExpectedClosingDate(v || '')} isClearable minDate={new Date()} />
        </div>
        <Textarea label="Ghi chú (tuỳ chọn)" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Hiển thị trong lịch sử cơ hội" />
      </div>
    </Modal>
  );
};

// ------------------------------------------------------------------ thẻ "Cơ hội" trên lead

export const LeadOpportunitiesCard: React.FC<{ lead: CrmLeadDetailDto }> = ({ lead }) => {
  const q = useLeadOpportunities(lead.id);
  const forbidden = (q.error as { status?: number } | null)?.status === 403;
  const list = q.data ?? [];
  if (forbidden) return null;
  if (!q.isLoading && !q.isError && list.length === 0 && lead.status !== 'Qualified' && lead.status !== 'Converted') return null;
  return (
    <Card
      compact
      title={
        <span className="inline-flex items-center gap-1.5">
          <Briefcase className="w-4 h-4" /> Cơ hội {list.length > 0 && <span className="text-xs font-normal text-slate-500 tabular-nums">({list.length})</span>}
        </span>
      }
    >
      {q.isLoading ? (
        <p className="text-xs text-slate-500 py-2">Đang tải…</p>
      ) : q.isError ? (
        <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 py-1">
          Không tải được danh sách cơ hội.
          <Button size="xs" variant="outline" onClick={() => q.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-slate-500 py-2">Chưa có cơ hội. Lead đủ điều kiện có thể chuyển thành cơ hội bằng nút “Chuyển thành cơ hội”.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {list.map((o) => {
            const m = getStageCategoryMeta(o.stageCategory);
            return (
              <li key={o.id} className="py-2">
                <Link to={`/crm/opportunities/${o.id}`} className="block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 group">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[13px] font-medium text-blue-700 dark:text-sky-300 group-hover:underline tabular-nums shrink-0">{o.opportunityCode}</span>
                    <StatusBadge status={o.stageCode} label={o.stageName || o.stageCode} tone={m.tone} size="sm" />
                    <span className="ml-auto text-xs tabular-nums text-slate-700 dark:text-slate-200 shrink-0">{formatMoneyVi(o.estimatedValue)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {o.pipelineName} · {o.assignedToName ?? '—'} · {formatDateVi(o.createdAtUtc)}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};
