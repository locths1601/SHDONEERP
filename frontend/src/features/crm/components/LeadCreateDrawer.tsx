import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Save, ShieldCheck, Target, UserPlus, UserRound } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { useAuthStore } from '@/stores/authStore';
import { useAssignableUsers, useCreateLead, toastCrmError } from '../hooks';
import { isPlausiblePhone, PRIORITY_TIER_META, SUBMITTER_RELATION_LABELS } from '../crmHelpers';
import { deriveDuplicatePanelState, parseDuplicateLeadError, type DuplicateSubmitError } from '../duplicateHelpers';
import { useLeadDuplicateCheck } from '../duplicateHooks';
import { LeadDuplicateCheckPanel } from './LeadDuplicateCheckPanel';
import type { CreateCrmLeadRequest, PriorityTier, SubmitterRelation } from '../types';
import { buildInitialConsents, CAPTURE_METHOD_LABELS, householdErrorMessage, PARENT_RELATIONS, RELATION_LABELS, sortPurposes } from '../householdHelpers';
import { useConsentPurposes } from '../householdHooks';
import type { CrmConsentCaptureMethod, CrmParentRelation } from '../householdTypes';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { BranchSelect, BusinessUnitSelect, FORM_GRID_2, FormSection, LegalEntitySelect, ProgramSelect, useBusinessUnitLookup } from './CrmUi';

const ME = '__me__';
const NONE = '__none__';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Nhập họ tên (tối thiểu 2 ký tự)').max(200, 'Tối đa 200 ký tự'),
  phoneNumber: z.string().trim().min(1, 'Nhập số điện thoại').refine(isPlausiblePhone, 'Số điện thoại không hợp lệ (9–15 chữ số)'),
  email: z.string().trim().max(256).email('Email không hợp lệ').or(z.literal('')).optional(),
  submitterRelation: z.enum(['Self', 'Parent', 'Other']),
  programId: z.string().optional().nullable(),
  targetProgram: z.string().max(200, 'Tối đa 200 ký tự').optional().nullable(),
  legalEntityId: z.string().min(1, 'Chọn pháp nhân'),
  businessUnitId: z.string().min(1, 'Chọn đơn vị kinh doanh'),
  branchId: z.string().optional().nullable(),
  referralCode: z.string().max(50).optional().nullable(),
  brandCode: z.string().max(50).optional().nullable(),
  priorityTier: z.enum(['Hot', 'Warm', 'Cold']),
  assignee: z.string(),
  submitterParentRelation: z.enum(['Father', 'Mother', 'Guardian']),
  studentName: z.string().max(200, 'Tối đa 200 ký tự').optional().nullable(),
  studentDateOfBirth: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  fullName: '',
  phoneNumber: '',
  email: '',
  submitterRelation: 'Self',
  programId: null,
  targetProgram: '',
  legalEntityId: '',
  businessUnitId: '',
  branchId: null,
  referralCode: '',
  brandCode: '',
  priorityTier: 'Warm',
  assignee: ME,
  submitterParentRelation: 'Mother',
  studentName: '',
  studentDateOfBirth: '',
};

const RELATION_OPTIONS = (Object.keys(SUBMITTER_RELATION_LABELS) as SubmitterRelation[]).map((v) => ({
  value: v,
  label: SUBMITTER_RELATION_LABELS[v],
}));
const PARENT_RELATION_OPTIONS = PARENT_RELATIONS.map((v) => ({ value: v, label: RELATION_LABELS[v] }));
/** Phiếu giấy cần tải bằng chứng lên lead đã có → ghi nhận sau ở panel "Đồng ý liên lạc". */
const CREATE_CAPTURE_METHODS: CrmConsentCaptureMethod[] = ['VerbalCall', 'InPerson', 'Import'];
const CAPTURE_OPTIONS = CREATE_CAPTURE_METHODS.map((m) => ({ value: m, label: CAPTURE_METHOD_LABELS[m] }));
const CHECKBOX = 'h-4 w-4 rounded border-slate-300 accent-sky-600 shrink-0 mt-0.5';

const PRIORITY_OPTIONS = (Object.keys(PRIORITY_TIER_META) as PriorityTier[]).map((v) => ({ value: v, label: PRIORITY_TIER_META[v].label }));

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}

/**
 * Tạo lead thủ công (CreateCrmLeadRequest). Kiểm tra trùng tự động theo quy tắc CRM (FEAT-34) khi nhập SĐT / email / khối:
 * Chặn → khoá nút hoặc bắt nhập lý do vượt (nếu có quyền); Cảnh báo / khối khác → chỉ thông báo. 409 DUPLICATE_LEAD hiện ngay trong form.
 */
export const LeadCreateDrawer: React.FC<Props> = ({ isOpen, onClose, onCreated }) => {
  const me = useAuthStore((s) => s.user);
  const create = useCreateLead();
  const [submitDuplicate, setSubmitDuplicate] = useState<DuplicateSubmitError | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [consentCodes, setConsentCodes] = useState<string[]>([]);
  const [consentMethod, setConsentMethod] = useState<CrmConsentCaptureMethod>('VerbalCall');
  const [consentNote, setConsentNote] = useState('');
  const [consentErrors, setConsentErrors] = useState<{ note?: string; brand?: string }>({});
  const { data: buPage } = useBusinessUnitLookup();
  const purposesQuery = useConsentPurposes(isOpen);
  const purposes = sortPurposes(purposesQuery.data, true);

  const { control, register, handleSubmit, reset, watch, setValue, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });

  useEffect(() => {
    if (isOpen) {
      reset(EMPTY);
      setSubmitDuplicate(null);
      setOverrideReason('');
      setReasonError(undefined);
      setConsentCodes([]);
      setConsentMethod('VerbalCall');
      setConsentNote('');
      setConsentErrors({});
    }
  }, [isOpen, reset]);

  const legalEntityId = watch('legalEntityId');
  const businessUnitId = watch('businessUnitId');
  const branchId = watch('branchId');
  const { data: users = [], isLoading: usersLoading } = useAssignableUsers(businessUnitId, branchId, isOpen);
  const phoneNumber = watch('phoneNumber');
  const submitterRelation = watch('submitterRelation');
  const email = watch('email');

  const dupCheck = useLeadDuplicateCheck({ businessUnitId, phone: phoneNumber, email }, isOpen);
  const dupState = deriveDuplicatePanelState(dupCheck.data, submitDuplicate);

  // Đổi SĐT / email / khối → lỗi 409 cũ không còn đúng.
  useEffect(() => {
    setSubmitDuplicate(null);
    setReasonError(undefined);
  }, [phoneNumber, email, businessUnitId]);

  const assigneeOptions: SelectOption[] = useMemo(
    () => [
      { value: ME, label: `Tôi${me?.fullName ? ` (${me.fullName})` : ''}`, sublabel: 'Mặc định' },
      { value: NONE, label: 'Để trống (chưa giao)', sublabel: 'Trưởng nhóm sẽ phân công sau' },
      ...users.filter((u) => u.userId !== me?.id).map((u) => ({ value: u.userId, label: u.fullName, sublabel: u.email ?? undefined })),
    ],
    [users, me?.fullName, me?.id]
  );

  const onSubmit = handleSubmit(async (v) => {
    if (dupState.submitBlocked) return;
    const reason = overrideReason.trim();
    if (dupState.requiresOverrideReason && reason.length === 0) {
      setReasonError('Nhập lý do vẫn tạo lead dù trùng');
      return;
    }
    const cErrors: { note?: string; brand?: string } = {};
    if (consentCodes.length > 0 && consentMethod === 'VerbalCall' && !consentNote.trim()) cErrors.note = 'Ghi tóm tắt lời khách xác nhận qua điện thoại';
    if (purposes.some((p) => p.requiresBrand && consentCodes.includes(p.code)) && !v.brandCode?.trim())
      cErrors.brand = 'Mục đích theo thương hiệu — nhập "Thương hiệu" ở mục Nhu cầu';
    setConsentErrors(cErrors);
    if (cErrors.note || cErrors.brand) return;
    const forStudent = v.submitterRelation !== 'Self';
    const payload: CreateCrmLeadRequest = {
      fullName: v.fullName.trim(),
      phoneNumber: v.phoneNumber.trim(),
      email: v.email?.trim() || null,
      submitterRelation: v.submitterRelation,
      programId: v.programId || null,
      targetProgram: v.targetProgram?.trim() || null,
      legalEntityId: v.legalEntityId,
      businessUnitId: v.businessUnitId,
      branchId: v.branchId || null,
      campaignId: null,
      referralCode: v.referralCode?.trim() || null,
      brandCode: v.brandCode?.trim() || null,
      priorityTier: v.priorityTier,
      assignToUserId: v.assignee === ME || v.assignee === NONE ? null : v.assignee,
      leaveUnassigned: v.assignee === NONE,
      duplicateOverrideReason: dupState.requiresOverrideReason ? reason : null,
      studentName: forStudent ? v.studentName?.trim() || null : null,
      studentDateOfBirth: forStudent ? v.studentDateOfBirth || null : null,
      submitterParentRelation: v.submitterRelation === 'Parent' ? v.submitterParentRelation : null,
      consents: buildInitialConsents(consentCodes, purposes, { captureMethod: consentMethod, note: consentNote, brandCode: v.brandCode }),
    };
    try {
      const lead = await create.mutateAsync(payload);
      onClose();
      if (lead?.id) onCreated?.(lead.id);
    } catch (err) {
      const dup = parseDuplicateLeadError(err);
      if (dup) {
        setSubmitDuplicate(dup);
        return;
      }
      toastCrmError({ ...(err as object), message: householdErrorMessage(err, 'Không tạo được lead.') }, 'Không tạo được lead.');
    }
  });

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={(formState.isDirty || Boolean(overrideReason) || consentCodes.length > 0 || Boolean(consentNote)) && !create.isPending}
      icon={<UserPlus className="w-5 h-5" />}
      title="Tạo lead"
      subtitle="Ghi nhận khách hàng tiềm năng mới — số điện thoại / email được kiểm tra trùng tự động"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button
            icon={Save}
            loading={create.isPending}
            onClick={onSubmit}
            disabled={dupState.submitBlocked}
            title={dupState.submitBlocked ? 'Lead đã tồn tại trong khối và bạn không có quyền vượt trùng' : undefined}
          >
            Tạo lead
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <FormSection icon={<UserRound className="w-3.5 h-3.5" />} title="Thông tin liên hệ">
          <Controller
            control={control}
            name="submitterRelation"
            render={({ field }) => (
              <ChoiceButtons<SubmitterRelation> label="Người liên hệ là" value={field.value} onChange={field.onChange} options={RELATION_OPTIONS} />
            )}
          />
          {submitterRelation !== 'Self' && (
            <div className={FORM_GRID_2}>
              {submitterRelation === 'Parent' && (
                <Controller
                  control={control}
                  name="submitterParentRelation"
                  render={({ field }) => (
                    <ChoiceButtons<CrmParentRelation> label="Quan hệ với học sinh" value={field.value} onChange={field.onChange} options={PARENT_RELATION_OPTIONS} />
                  )}
                />
              )}
              <Input
                label="Họ tên học sinh"
                placeholder="Có thể bổ sung sau — bắt buộc trước khi chốt"
                {...register('studentName')}
                error={formState.errors.studentName?.message}
              />
              <Controller
                control={control}
                name="studentDateOfBirth"
                render={({ field }) => (
                  <DatePicker label="Ngày sinh học sinh" value={field.value || null} onChange={(val) => field.onChange(val || '')} isClearable maxDate={new Date()} />
                )}
              />
            </div>
          )}
          <div className={FORM_GRID_2}>
            <Input
              label={submitterRelation === 'Self' ? 'Họ tên' : 'Họ tên người liên hệ'}
              required
              placeholder="Nguyễn Văn A"
              {...register('fullName')}
              error={formState.errors.fullName?.message}
            />
            <Input
              label="Số điện thoại"
              required
              inputMode="tel"
              placeholder="0912 345 678"
              {...register('phoneNumber')}
              error={formState.errors.phoneNumber?.message}
            />
            <Input label="Email" type="email" placeholder="email@vidu.com" {...register('email')} error={formState.errors.email?.message} />
            <Controller
              control={control}
              name="priorityTier"
              render={({ field }) => (
                <ChoiceButtons<PriorityTier> label="Mức độ ưu tiên" value={field.value} onChange={field.onChange} options={PRIORITY_OPTIONS} />
              )}
            />
          </div>
          <LeadDuplicateCheckPanel
            state={dupState}
            isChecking={dupCheck.isChecking}
            checkFailed={dupCheck.isError}
            overrideReason={overrideReason}
            onOverrideReasonChange={(val) => {
              setOverrideReason(val);
              setReasonError(undefined);
            }}
            reasonError={reasonError}
          />
          {!businessUnitId && (phoneNumber || email) && (
            <p className="text-[11px] text-slate-500">Chọn đơn vị kinh doanh ở mục "Phạm vi & phụ trách" để kiểm tra trùng trong khối.</p>
          )}
        </FormSection>

        <FormSection icon={<Target className="w-3.5 h-3.5" />} title="Nhu cầu" hint="Chọn chương trình nếu đã rõ; nếu chưa, ghi mô tả tự do.">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="programId"
              render={({ field }) => <ProgramSelect value={field.value} onChange={(v) => field.onChange(v || null)} />}
            />
            <Input label="Nhu cầu / chương trình quan tâm (tự do)" placeholder="Ví dụ: Du học Hàn Quốc hệ tiếng" {...register('targetProgram')} error={formState.errors.targetProgram?.message} />
            <Input label="Mã giới thiệu" placeholder="Nếu có" {...register('referralCode')} />
            <Input label="Thương hiệu" placeholder="Mã thương hiệu (nếu có)" {...register('brandCode')} />
          </div>
        </FormSection>

        <FormSection
          icon={<ShieldCheck className="w-3.5 h-3.5" />}
          title="Đồng ý liên lạc"
          hint="Chỉ tick mục đích người liên hệ đã đồng ý rõ ràng. Không tick = Chưa rõ (không phải đồng ý)."
        >
          {purposesQuery.isLoading ? (
            <p className={FIELD_HELP}>Đang tải danh mục mục đích…</p>
          ) : purposesQuery.isError ? (
            <p className={FIELD_HELP}>
              {(purposesQuery.error as { status?: number })?.status === 403
                ? 'Bạn không có quyền xem danh mục đồng ý — có thể ghi nhận sau trên trang lead.'
                : 'Không tải được danh mục mục đích — có thể ghi nhận sau trên trang lead.'}
            </p>
          ) : purposes.length === 0 ? (
            <p className={FIELD_HELP}>Chưa cấu hình mục đích xử lý dữ liệu nào.</p>
          ) : (
            <>
              <fieldset>
                <legend className={FIELD_LABEL}>Mục đích đã đồng ý</legend>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                  {purposes.map((p) => {
                    const checked = consentCodes.includes(p.code);
                    return (
                      <label key={p.code} className="flex items-start gap-2 py-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          checked={checked}
                          onChange={() => setConsentCodes((c) => (checked ? c.filter((x) => x !== p.code) : [...c, p.code]))}
                        />
                        <span className="min-w-0">
                          <span className="block text-[13px] text-slate-800 dark:text-slate-100">{p.name}</span>
                          {(p.description || p.requiresBrand) && (
                            <span className="block text-[11px] text-slate-500">{[p.description, p.requiresBrand && 'Theo thương hiệu'].filter(Boolean).join(' · ')}</span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {consentErrors.brand && <p className={FIELD_ERROR}>{consentErrors.brand}</p>}
              </fieldset>
              {consentCodes.length > 0 && (
                <div className={FORM_GRID_2}>
                  <ChoiceButtons<CrmConsentCaptureMethod> label="Cách ghi nhận" value={consentMethod} onChange={setConsentMethod} options={CAPTURE_OPTIONS} />
                  <Textarea
                    label={consentMethod === 'VerbalCall' ? 'Ghi chú *' : 'Ghi chú (tuỳ chọn)'}
                    rows={2}
                    maxLength={1000}
                    value={consentNote}
                    onChange={(e) => {
                      setConsentNote(e.target.value);
                      setConsentErrors((x) => ({ ...x, note: undefined }));
                    }}
                    placeholder="Tóm tắt lời xác nhận của khách"
                    error={consentErrors.note}
                  />
                </div>
              )}
            </>
          )}
        </FormSection>

        <FormSection icon={<Building2 className="w-3.5 h-3.5" />} title="Phạm vi & phụ trách" hint="Lead thuộc đơn vị nào quyết định ai được xem và ai có thể nhận giao.">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="legalEntityId"
              render={({ field }) => (
                <LegalEntitySelect
                  required
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v || '');
                    setValue('businessUnitId', '');
                    setValue('branchId', null);
                    setValue('assignee', ME);
                  }}
                  error={formState.errors.legalEntityId?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="businessUnitId"
              render={({ field }) => (
                <BusinessUnitSelect
                  required
                  legalEntityId={legalEntityId || null}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v || '');
                    setValue('branchId', null);
                    setValue('assignee', ME);
                    // Chọn BU trước → tự điền pháp nhân.
                    const bu = buPage?.items.find((b) => b.id === v);
                    if (bu && !legalEntityId) setValue('legalEntityId', bu.legalEntityId, { shouldValidate: true });
                  }}
                  error={formState.errors.businessUnitId?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="branchId"
              render={({ field }) => (
                <BranchSelect
                  legalEntityId={legalEntityId || null}
                  businessUnitId={businessUnitId || null}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v || null);
                    setValue('assignee', ME);
                  }}
                  disabled={!businessUnitId}
                  placeholder={businessUnitId ? undefined : 'Chọn đơn vị kinh doanh trước'}
                />
              )}
            />
            <Controller
              control={control}
              name="assignee"
              render={({ field }) => (
                <CustomSelect
                  label="Người phụ trách"
                  options={assigneeOptions}
                  value={field.value}
                  onChange={(v) => field.onChange(v || ME)}
                  searchable
                  disabled={usersLoading && Boolean(businessUnitId)}
                  helperText={businessUnitId ? undefined : 'Chọn đơn vị kinh doanh để xem danh sách tư vấn viên.'}
                />
              )}
            />
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
