import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, CalendarCheck, ClipboardList, FileCheck2, MessagesSquare, ShieldCheck, TextCursorInput, Users } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { CHANNEL_LABELS, OUTCOME_META } from '../crmHelpers';
import { ACTIVITY_TYPES, emptyRequirement, PARTICIPANT_ROLE_LABELS, REQUIREMENT_TYPE_META, REQUIREMENT_TYPES, requirementParamError } from '../pipelineHelpers';
import { CRM_STATIC_FIELDS, type CrmRequirementType, type CrmStageRequirementDto } from '../types';
import { ChecklistTemplateSelect } from './ChecklistTemplateSelect';

const TYPE_ICONS: Record<CrmRequirementType, React.ReactNode> = {
  RequiredField: <TextCursorInput className="w-4 h-4" />,
  Checklist: <ClipboardList className="w-4 h-4" />,
  RequiredActivity: <MessagesSquare className="w-4 h-4" />,
  RequiredParticipant: <Users className="w-4 h-4" />,
  IntakeOpen: <CalendarCheck className="w-4 h-4" />,
  ConsentGranted: <ShieldCheck className="w-4 h-4" />,
};

const KIND_OPTIONS: { value: 'Entry' | 'Exit'; label: string }[] = [
  { value: 'Entry', label: 'Khi vào giai đoạn' },
  { value: 'Exit', label: 'Khi rời giai đoạn' },
];

const ACTIVITY_OPTIONS = ACTIVITY_TYPES.map((a) => ({ value: a, label: CHANNEL_LABELS[a] }));
const OUTCOME_OPTIONS = Object.entries(OUTCOME_META).map(([value, m]) => ({ value, label: m.label, sublabel: value }));
const ROLE_OPTIONS = Object.entries(PARTICIPANT_ROLE_LABELS).map(([value, label]) => ({ value, label, sublabel: value }));

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stageCode: string;
  stageName: string;
  /** Sửa requirement có sẵn (bỏ qua bước chọn loại). */
  initial?: CrmStageRequirementDto | null;
  defaultKind?: 'Entry' | 'Exit';
  onSave: (req: CrmStageRequirementDto) => void;
}

/** Wizard "Thêm điều kiện": B1 chọn loại → B2 tham số theo loại, chặn/cảnh báo, thông điệp. */
export const RequirementWizard: React.FC<Props> = ({ isOpen, onClose, stageCode, stageName, initial, defaultKind = 'Entry', onSave }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [req, setReq] = useState<CrmStageRequirementDto>(() => emptyRequirement(stageCode, 'RequiredField', defaultKind));
  const [touched, setTouched] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (!isOpen) return;
    setReq(initial ? { ...initial } : emptyRequirement(stageCode, 'RequiredField', defaultKind));
    setStep(initial ? 2 : 1);
    setTouched(false);
  }, [isOpen, initial, stageCode, defaultKind]);

  const patch = (p: Partial<CrmStageRequirementDto>) => setReq((r) => ({ ...r, ...p }));
  const paramError = requirementParamError(req);
  const type = req.requirementType as CrmRequirementType;
  const isDirty = touched || step === 2;

  const submit = () => {
    setTouched(true);
    if (paramError) return;
    onSave({ ...req, stageCode });
    onClose();
  };

  const body =
    step === 1 ? (
      <div role="radiogroup" aria-label="Loại điều kiện" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {REQUIREMENT_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => {
              setReq((r) => ({ ...emptyRequirement(stageCode, t, r.kind === 'Exit' ? 'Exit' : 'Entry'), isBlocking: r.isBlocking, message: r.message }));
              setStep(2);
            }}
            className="text-left rounded-lg border border-slate-200 dark:border-slate-700 p-3 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-sky-950/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-300 inline-flex items-center justify-center shrink-0">{TYPE_ICONS[t]}</span>
              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{REQUIREMENT_TYPE_META[t].label}</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{REQUIREMENT_TYPE_META[t].hint}</p>
          </button>
        ))}
      </div>
    ) : (
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-md bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
          <span className="text-sky-600 dark:text-sky-300">{TYPE_ICONS[type] ?? <FileCheck2 className="w-4 h-4" />}</span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold">{REQUIREMENT_TYPE_META[type]?.label ?? type}</div>
            <div className="text-xs text-slate-500">{REQUIREMENT_TYPE_META[type]?.hint}</div>
          </div>
        </div>

        <ChoiceButtons<'Entry' | 'Exit'> label="Đánh giá" value={req.kind === 'Exit' ? 'Exit' : 'Entry'} onChange={(v) => patch({ kind: v })} options={KIND_OPTIONS} />
        <p className={FIELD_HELP + ' !-mt-1'}>
          {req.kind === 'Exit' ? 'Chỉ đánh giá khi chuyển tiến; không đánh giá khi chuyển sang Thất bại hoặc lùi lại.' : 'Đánh giá khi cơ hội được chuyển vào giai đoạn này.'}
        </p>

        {type === 'RequiredField' && (
          <div>
            <Input
              label="Mã trường"
              required
              list={listId}
              value={req.fieldCode ?? ''}
              onChange={(e) => patch({ fieldCode: e.target.value.replace(/\s/g, '') })}
              placeholder="EstimatedValue hoặc mã field SYS-FORM (vd. GPA_THPT)"
              className="font-mono"
              helperText="Gợi ý từ danh sách trường tĩnh; có thể nhập mã field của form pipeline."
            />
            <datalist id={listId}>
              {CRM_STATIC_FIELDS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>
        )}
        {type === 'Checklist' && <ChecklistTemplateSelect value={req.checklistTemplateId ?? null} onChange={(v) => patch({ checklistTemplateId: v || null })} />}
        {type === 'RequiredActivity' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
            <CustomSelect label="Loại hoạt động" required options={ACTIVITY_OPTIONS} value={req.activityType ?? null} onChange={(v) => patch({ activityType: v || null })} />
            <CustomSelect
              label="Kết quả (tuỳ chọn)"
              options={OUTCOME_OPTIONS}
              value={req.activityOutcome ?? null}
              onChange={(v) => patch({ activityOutcome: v || null })}
              isClearable
              placeholder="Mọi kết quả"
            />
            <Input
              label="Số lần tối thiểu"
              required
              type="number"
              min={1}
              max={99}
              value={req.minCount ?? ''}
              onChange={(e) => patch({ minCount: e.target.value === '' ? null : Number(e.target.value) })}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
            />
          </div>
        )}
        {type === 'RequiredParticipant' && (
          <CustomSelect label="Vai trò" required options={ROLE_OPTIONS} value={req.participantRole ?? null} onChange={(v) => patch({ participantRole: v || null })} />
        )}
        {type === 'ConsentGranted' && (
          <Input
            label="Mã mục đích đồng ý"
            required
            value={req.consentPurposeCode ?? ''}
            onChange={(e) => patch({ consentPurposeCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
            placeholder="SHARE_WITH_PARTNER_INSTITUTION"
            className="font-mono uppercase"
          />
        )}
        {type === 'IntakeOpen' && <p className={FIELD_HELP}>Không cần tham số.</p>}
        {touched && paramError && <p className={FIELD_ERROR}>{paramError}</p>}

        <div>
          <span className={FIELD_LABEL}>Mức độ</span>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <Switch checked={req.isBlocking} onCheckedChange={(v) => patch({ isBlocking: v })} aria-label="Chặn chuyển giai đoạn" />
            {req.isBlocking ? 'Chặn — không cho chuyển khi chưa đạt' : 'Cảnh báo — vẫn cho chuyển, hiện nhắc màu vàng'}
          </label>
        </div>
        <Input
          label="Thông điệp cho tư vấn viên"
          maxLength={300}
          value={req.message ?? ''}
          onChange={(e) => patch({ message: e.target.value })}
          placeholder="Vd. Cần ít nhất 1 cuộc gọi đã liên hệ được trước khi lập lộ trình"
        />
      </div>
    );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      size="xl"
      title={initial ? 'Sửa điều kiện' : step === 1 ? 'Thêm điều kiện — chọn loại' : 'Thêm điều kiện — thiết lập'}
      description={`Giai đoạn: ${stageName} (${stageCode})`}
      footer={
        <div className="flex items-center gap-2 w-full">
          {step === 2 && !initial && (
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(1)}>
              Đổi loại
            </Button>
          )}
          <div className={cn('flex items-center gap-2 ml-auto')}>
            <Button variant="ghost" onClick={onClose}>
              Huỷ
            </Button>
            {step === 2 && <Button onClick={submit}>{initial ? 'Cập nhật' : 'Thêm điều kiện'}</Button>}
          </div>
        </div>
      }
    >
      {body}
    </Modal>
  );
};
