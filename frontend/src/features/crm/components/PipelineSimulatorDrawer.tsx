import React, { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, FlaskConical, Play, Plus, Trash2, XCircle } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { getStageCategoryMeta } from '../pipelineHelpers';
import { hasBlockingFailures, parseSampleValues, resolveRequirements, type SampleValueRow } from '../opportunityHelpers';
import { useSimulatePipeline } from '../opportunityHooks';
import { CRM_STATIC_FIELDS, type CrmPipelineStageDto } from '../types';
import type { CrmStageGatePreviewDto } from '../opportunityTypes';
import { GateRequirementGroups } from './OpportunityUi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  versionId: string;
  stages: CrmPipelineStageDto[];
  /** Có thay đổi chưa lưu — simulator chạy trên bản đã lưu. */
  hasUnsavedChanges?: boolean;
}

/** Simulator (SCR-CRM-07): chọn Từ → Đến + giá trị mẫu → kết quả gate như Stage Popup (chỉ đọc). */
export const PipelineSimulatorDrawer: React.FC<Props> = ({ isOpen, onClose, versionId, stages, hasUnsavedChanges }) => {
  const simulate = useSimulatePipeline();
  const listId = useId();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<SampleValueRow[]>([{ key: '', value: '' }]);
  const [result, setResult] = useState<CrmStageGatePreviewDto | null>(null);

  const stageOptions = useMemo(
    () => stages.map((s) => ({ value: s.stageCode, label: s.name, sublabel: `${s.stageCode} · ${getStageCategoryMeta(s.category).label}` })),
    [stages]
  );

  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    const open = stages.filter((s) => s.category !== 'Won' && s.category !== 'Lost');
    setFrom((f) => (f && stages.some((s) => s.stageCode === f) ? f : open[0]?.stageCode ?? ''));
    setTo((t) => (t && stages.some((s) => s.stageCode === t) ? t : open[1]?.stageCode ?? stages[1]?.stageCode ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, versionId]);

  const run = async () => {
    if (!from || !to || from === to) return;
    try {
      setResult(await simulate.mutateAsync({ versionId, payload: { fromStageCode: from, toStageCode: to, sampleValues: parseSampleValues(rows), opportunityId: null } }));
    } catch {
      setResult(null);
    }
  };

  const stageName = (code: string) => stages.find((s) => s.stageCode === code)?.name ?? code;
  const effective = result ? resolveRequirements(result.requirements) : [];
  const blocked = result ? hasBlockingFailures(result) : false;
  const verdict = !result
    ? null
    : !result.isTransitionAllowed
      ? { ok: false, text: 'Bước chuyển không tồn tại trong phiên bản này (chế độ Chặt chẽ).' }
      : blocked
        ? { ok: false, text: `Bị chặn — ${effective.filter((r) => r.isBlocking && r.effectiveStatus === 'Fail').length} điều kiện chưa đạt.` }
        : { ok: true, text: 'Đủ điều kiện chuyển.' };

  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} icon={<FlaskConical className="w-5 h-5" />} title="Chạy thử điều kiện" subtitle="Đánh giá gate với giá trị mẫu — không ghi dữ liệu">
      <div className="space-y-3">
        {hasUnsavedChanges && (
          <p className="rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs">Có thay đổi chưa lưu — chạy thử dùng cấu hình đã lưu của phiên bản này.</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-end">
          <CustomSelect label="Từ giai đoạn" options={stageOptions} value={from || null} onChange={(v) => setFrom(v || '')} />
          <ArrowRight className="hidden sm:block w-4 h-4 mb-2.5 text-slate-400" />
          <CustomSelect label="Đến giai đoạn" options={stageOptions.map((o) => ({ ...o, disabled: o.value === from }))} value={to || null} onChange={(v) => setTo(v || '')} error={from && to && from === to ? 'Chọn giai đoạn khác' : undefined} />
        </div>

        <div>
          <span className={FIELD_LABEL}>Giá trị mẫu</span>
          <ul className="space-y-1.5">
            {rows.map((r, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <Input
                  aria-label={`Mã trường dòng ${i + 1}`}
                  controlSize="sm"
                  list={listId}
                  value={r.key}
                  onChange={(e) => setRows((rs) => rs.map((x, idx) => (idx === i ? { ...x, key: e.target.value.replace(/\s/g, '') } : x)))}
                  placeholder="Mã trường (GPA_THPT)"
                  className="font-mono"
                />
                <span className="text-slate-400">=</span>
                <Input
                  aria-label={`Giá trị dòng ${i + 1}`}
                  controlSize="sm"
                  value={r.value}
                  onChange={(e) => setRows((rs) => rs.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))}
                  placeholder="Giá trị"
                />
                <button
                  type="button"
                  aria-label={`Xóa dòng ${i + 1}`}
                  title="Xóa dòng"
                  onClick={() => setRows((rs) => (rs.length === 1 ? [{ key: '', value: '' }] : rs.filter((_, idx) => idx !== i)))}
                  className="h-[26px] w-[26px] shrink-0 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus-visible:ring-2 focus-visible:ring-blue-500/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <datalist id={listId}>
            {CRM_STATIC_FIELDS.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <div className="mt-1.5 flex items-center gap-2">
            <Button size="sm" variant="outline" icon={Plus} onClick={() => setRows((rs) => [...rs, { key: '', value: '' }])}>
              Thêm dòng
            </Button>
            <Button size="sm" icon={Play} loading={simulate.isPending} disabled={!from || !to || from === to} onClick={() => void run()} className="ml-auto">
              Chạy thử
            </Button>
          </div>
          <p className={FIELD_HELP}>Số và true/false được hiểu theo kiểu; để trống giá trị = coi như chưa có. Checklist, hoạt động tư vấn đánh giá như cơ hội trống.</p>
        </div>

        {result && verdict && (
          <div className="space-y-2">
            <div
              role="status"
              className={cn(
                'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium',
                verdict.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              )}
            >
              {verdict.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              {stageName(result.fromStageCode || from)} → {result.toStageName || stageName(result.toStageCode || to)}: {verdict.text}
            </div>
            {(result.requiresComment || result.requiresLostReason || (result.popupFieldCodes ?? []).length > 0) && (
              <ul className="text-xs text-slate-600 dark:text-slate-300 list-disc pl-5 space-y-0.5">
                {result.requiresLostReason && <li>Yêu cầu chọn lý do thất bại.</li>}
                {result.requiresComment && <li>Yêu cầu ghi chú khi chuyển.</li>}
                {(result.popupFieldCodes ?? []).length > 0 && (
                  <li>
                    Popup hiển thị trường: <span className="font-mono">{result.popupFieldCodes.join(', ')}</span>
                  </li>
                )}
              </ul>
            )}
            <GateRequirementGroups items={effective} stageName={stageName} />
          </div>
        )}
      </div>
    </SideDrawer>
  );
};
