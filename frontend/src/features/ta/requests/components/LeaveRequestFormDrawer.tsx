import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Button, ChoiceButtons, DatePicker, Select, SideDrawer, Textarea, TimePicker } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { CONTROL_HEIGHT, FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useAuthStore } from '@/stores/authStore';
import { EmployeeSelect, FormSection, InlineError, TaMutationBanner, formGrid, formatNumberVi, selectValue, toIsoDate, useDrawerInitialFocus } from '../../shared';
import {
  ATTACHMENT_ACCEPT,
  HALF_DAY_SESSION_LABELS,
  LEAVE_UNIT_LABELS,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  TA_LEAVE_REQUEST_APPROVE_PERMISSION,
} from '../constants';
import { useCreateLeaveRequest, useLeaveTypeOptions, useUploadRequestAttachment } from '../hooks/useTaRequests';
import type { TaHalfDaySession, TaLeaveRequestResult, TaLeaveUnit, TaRequestAttachment, TaRequestScope } from '../types';
import { allowedLeaveUnits, buildLeavePayload, validateLeaveForm, type LeaveFormErrors, type LeaveFormValues } from '../utils/leave';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 'me' = nhân viên tự lập (không có ô chọn nhân viên); 'hr' = HR lập thay. */
  scope: TaRequestScope;
  /** Khoảng ngày điền sẵn khi mở ("yyyy-MM-dd"; vẫn sửa được). Không truyền = hôm nay. */
  initialRange?: { fromDate: string; toDate: string } | null;
  /** Chỉ `scope = 'hr'`: nhân viên cố định — hiện `EmployeeNameTag` thay ô chọn nhân viên, không đổi được. */
  lockedEmployee?: { employeeId: string; name: string; code: string } | null;
  /**
   * Gán phép nhanh từ bảng phân ca (spec roster overlay §9, chỉ `scope = 'hr'`): tiêu đề "Gán phép", không có "Lưu nháp"
   * (nháp không hiện trên roster); nút chính "Gán phép" = lập + gửi + duyệt luôn (`approveNow`) khi có `ta.leave_request.approve`,
   * không có quyền duyệt thì "Gửi duyệt" như đơn HR lập thay.
   */
  quickAssign?: boolean;
  /** Gọi khi lưu thành công (trước khi đóng) — vd. bảng phân ca tải lại. */
  onSaved?: (result: TaLeaveRequestResult) => void;
}

const id = (k: string) => `ta-leave-form-${k}`;

const emptyValues = (prefill: { employeeId?: string; fromDate?: string; toDate?: string } = {}): LeaveFormValues => {
  const today = toIsoDate(new Date());
  return {
    employeeId: prefill.employeeId ?? '',
    leaveTypeId: '',
    unit: 'Day',
    fromDate: prefill.fromDate ?? today,
    toDate: prefill.toDate ?? prefill.fromDate ?? today,
    halfDaySession: 'AM',
    startTime: '',
    endTime: '',
    reason: '',
  };
};

/**
 * Lập đơn nghỉ: cả ngày (khoảng ngày), nửa ngày (buổi) hoặc theo giờ. Lưu nháp hoặc gửi duyệt ngay.
 * Từ bảng phân ca (§9): `lockedEmployee` + `initialRange` + `quickAssign` → ngăn "Gán phép" (xem `Props`).
 */
export const LeaveRequestFormDrawer: React.FC<Props> = ({ isOpen, onClose, scope, initialRange, lockedEmployee, quickAssign = false, onSaved }) => {
  const locked = scope === 'hr' ? lockedEmployee ?? null : null;
  const assign = scope === 'hr' && quickAssign;
  const canApprove = useAuthStore((st) => st.hasPermission(TA_LEAVE_REQUEST_APPROVE_PERMISSION));
  const approveNow = assign && canApprove;
  const [values, setValues] = useState<LeaveFormValues>(emptyValues);
  const [attachments, setAttachments] = useState<TaRequestAttachment[]>([]);
  const [errors, setErrors] = useState<LeaveFormErrors>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const create = useCreateLeaveRequest(scope);
  const upload = useUploadRequestAttachment(scope);
  const employeeId = scope === 'hr' ? values.employeeId || undefined : undefined;
  const leaveTypes = useLeaveTypeOptions(scope, employeeId, isOpen);
  const options = useMemo(() => leaveTypes.data ?? [], [leaveTypes.data]);
  const leaveType = options.find((t) => t.id === values.leaveTypeId);
  const units = allowedLeaveUnits(leaveType);

  // Mở lại với nhân viên / khoảng ngày khác (bảng phân ca) cũng điền lại từ đầu.
  const prefillKey = `${locked?.employeeId ?? ''}|${initialRange?.fromDate ?? ''}|${initialRange?.toDate ?? ''}`;
  useEffect(() => {
    if (isOpen) {
      create.reset();
      upload.reset();
      setValues(emptyValues({ employeeId: locked?.employeeId, fromDate: initialRange?.fromDate, toDate: initialRange?.toDate }));
      setAttachments([]);
      setErrors({});
      setFileError(null);
      setDirty(false);
    }
  }, [isOpen, prefillKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${id(scope === 'hr' && !locked ? 'employee' : 'leaveType')}`);

  const set = (patch: Partial<LeaveFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setDirty(true);
  };

  // Loại nghỉ không cho đơn vị đang chọn → chuyển sang đơn vị đầu tiên được phép.
  useEffect(() => {
    if (leaveType && !units.includes(values.unit)) set({ unit: units[0] });
  }, [leaveType?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const typeOptions: SelectOption[] = options.map((t) => ({
    value: t.id,
    label: `${t.code} — ${t.name}`,
    sublabel: [t.requiresAttachment ? 'Cần tệp đính kèm' : '', t.maxDaysPerRequest ? `Tối đa ${formatNumberVi(t.maxDaysPerRequest)} ngày / đơn` : ''].filter(Boolean).join(' · ') || undefined,
  }));

  const addFiles = async (files: FileList | null) => {
    setFileError(null);
    for (const file of Array.from(files ?? [])) {
      if (attachments.length >= MAX_ATTACHMENTS) {
        setFileError(`Mỗi đơn tối đa ${MAX_ATTACHMENTS} tệp đính kèm.`);
        break;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setFileError(`Tệp "${file.name}" lớn hơn 10 MB.`);
        continue;
      }
      try {
        const stored = await upload.mutateAsync({ file, employeeId });
        setAttachments((list) => [...list, stored]);
        setDirty(true);
      } catch {
        // Lỗi đã báo bằng toast (sai định dạng, không có quyền…).
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const save = async (submit: boolean) => {
    const found = validateLeaveForm(values, leaveType, { scope, attachmentCount: attachments.length, submit });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      const result = await create.mutateAsync(
        buildLeavePayload(values, { scope, attachmentIds: attachments.map((a) => a.documentId), submit, approveNow: submit && approveNow })
      );
      onSaved?.(result);
      onClose();
    } catch {
      // 403 / 409 / lỗi nghiệp vụ (chồng lấn, ngoài giờ làm…): hiển thị ở banner trong form.
    }
  };

  const noProfile = scope === 'me' && leaveTypes.isSuccess && options.length === 0;
  const busy = create.isPending || upload.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title={assign ? 'Gán phép' : scope === 'hr' ? 'Lập đơn nghỉ thay nhân viên' : 'Tạo đơn nghỉ'}
      subtitle="Số phút nghỉ được tính theo ca của từng ngày; ngày nghỉ tuần và ngày lễ không tính."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          {/* Gán phép nhanh: nháp không hiện trên bảng phân ca → không cho lưu nháp. */}
          {!assign && (
            <Button variant="outline" onClick={() => save(false)} disabled={busy || noProfile}>
              Lưu nháp
            </Button>
          )}
          <Button
            onClick={() => save(true)}
            isLoading={create.isPending}
            disabled={upload.isPending || noProfile}
            title={approveNow ? 'Lập đơn, gửi và duyệt luôn' : undefined}
          >
            {approveNow ? 'Gán phép' : 'Gửi duyệt'}
          </Button>
        </div>
      }
    >
      <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void save(true); }}>
        <TaMutationBanner error={create.error} />
        {noProfile && (
          <InlineError>Chưa có loại nghỉ nào để chọn. Nếu tài khoản của bạn chưa gắn hồ sơ nhân sự, hãy liên hệ Phòng Nhân sự.</InlineError>
        )}

        <FormSection title="Loại nghỉ">
          {locked ? (
            <div>
              <span className={FIELD_LABEL}>Nhân viên</span>
              {/* Cao bằng ô nhập cỡ md đứng cạnh (Rule 20 §4) — chỉ hiển thị, không phải ô chọn. */}
              <div className={`flex min-w-0 items-center ${CONTROL_HEIGHT.md}`} data-testid="ta-leave-form-locked-employee">
                <EmployeeNameTag employeeId={locked.employeeId} name={locked.name} code={locked.code} />
              </div>
            </div>
          ) : scope === 'hr' && (
            <EmployeeSelect
              id={id('employee')}
              label="Nhân viên"
              required
              value={values.employeeId}
              onChange={(next) => {
                // Loại nghỉ và tệp đính kèm gắn với pháp nhân của nhân viên → chọn lại khi đổi nhân viên.
                set({ employeeId: next, leaveTypeId: '' });
                setAttachments([]);
              }}
              error={errors.employeeId}
              isClearable={false}
            />
          )}
          <Select
            id={id('leaveType')}
            label="Loại nghỉ"
            required
            options={typeOptions}
            value={values.leaveTypeId}
            onChange={(v: unknown) => set({ leaveTypeId: selectValue(v) })}
            searchable={typeOptions.length > 8}
            isClearable={false}
            disabled={scope === 'hr' && !values.employeeId}
            placeholder={leaveTypes.isLoading ? 'Đang tải loại nghỉ…' : scope === 'hr' && !values.employeeId ? 'Chọn nhân viên trước' : 'Chọn loại nghỉ'}
            error={errors.leaveTypeId}
          />
          <ChoiceButtons<TaLeaveUnit>
            label="Đơn vị nghỉ"
            required
            value={values.unit}
            options={units.map((u) => ({ value: u, label: LEAVE_UNIT_LABELS[u] }))}
            onChange={(unit) => set({ unit })}
          />
        </FormSection>

        <FormSection title="Thời gian nghỉ">
          {values.unit === 'Day' ? (
            <div className={formGrid(2)}>
              <DatePicker id={id('from')} label="Từ ngày" required value={values.fromDate} error={errors.fromDate}
                onChange={(v) => set({ fromDate: v, toDate: values.toDate && v && values.toDate < v ? v : values.toDate })} />
              <DatePicker id={id('to')} label="Đến ngày" required value={values.toDate} minDate={values.fromDate || undefined} error={errors.toDate}
                onChange={(v) => set({ toDate: v })} />
            </div>
          ) : (
            <div className={formGrid(values.unit === 'Hour' ? 3 : 2)}>
              <DatePicker id={id('from')} label="Ngày nghỉ" required value={values.fromDate} error={errors.fromDate} onChange={(v) => set({ fromDate: v })} />
              {values.unit === 'HalfDay' ? (
                <ChoiceButtons<TaHalfDaySession>
                  label="Buổi"
                  required
                  value={values.halfDaySession}
                  options={(['AM', 'PM'] as TaHalfDaySession[]).map((s) => ({ value: s, label: HALF_DAY_SESSION_LABELS[s] }))}
                  onChange={(halfDaySession) => set({ halfDaySession })}
                />
              ) : (
                <>
                  <TimePicker id={id('start')} label="Từ giờ" required value={values.startTime} onChange={(v) => set({ startTime: v })} error={errors.startTime} />
                  <TimePicker id={id('end')} label="Đến giờ" required value={values.endTime} onChange={(v) => set({ endTime: v })} error={errors.endTime} />
                </>
              )}
            </div>
          )}
          <p className={FIELD_HELP}>
            {values.unit === 'HalfDay'
              ? 'Nửa ngày tách ở giờ nghỉ giữa ca; ca không có giờ nghỉ thì tách ở giữa giờ làm.'
              : values.unit === 'Hour'
                ? 'Chỉ phần nằm trong giờ làm việc của ca mới được tính.'
                : 'Được chọn ngày đã qua. Ngày nghỉ tuần và ngày lễ trong khoảng không bị tính.'}
          </p>
        </FormSection>

        <FormSection title="Lý do và tệp đính kèm">
          <Textarea id={id('reason')} label="Lý do" rows={3} value={values.reason} onChange={(e) => set({ reason: e.target.value })} error={errors.reason} />
          <div>
            <span className={FIELD_LABEL}>
              Tệp đính kèm{leaveType?.requiresAttachment && <span className="ml-0.5 text-rose-500" aria-hidden="true">*</span>}
            </span>
            <div className="relative flex flex-wrap items-center gap-2">
              <input ref={fileInput} type="file" multiple accept={ATTACHMENT_ACCEPT} className="sr-only" aria-label="Chọn tệp đính kèm"
                onChange={(e) => void addFiles(e.target.files)} />
              <Button type="button" variant="outline" isLoading={upload.isPending} disabled={scope === 'hr' && !values.employeeId}
                onClick={() => fileInput.current?.click()}>
                <Paperclip className="mr-1.5 h-4 w-4" /> Thêm tệp
              </Button>
              {attachments.map((a) => (
                <span key={a.documentId} className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span className="truncate" title={a.fileName}>{a.fileName}</span>
                  <button type="button" aria-label={`Bỏ tệp ${a.fileName}`} title={`Bỏ tệp ${a.fileName}`}
                    className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                    onClick={() => { setAttachments((list) => list.filter((x) => x.documentId !== a.documentId)); setDirty(true); }}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            {errors.attachments || fileError ? (
              <p role="alert" className={FIELD_ERROR}>{errors.attachments ?? fileError}</p>
            ) : (
              <p className={FIELD_HELP}>PDF, ảnh, Word hoặc Excel; mỗi tệp tối đa 10 MB, tối đa {MAX_ATTACHMENTS} tệp.</p>
            )}
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
