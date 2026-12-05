import React, { useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Button, ChoiceButtons, DatePicker, Input, MoneyInput, Select, SideDrawer, Textarea, TimePicker } from '@/components/common';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, TaMutationBanner, formGrid, selectValue, toIsoDate, useDrawerInitialFocus } from '../../shared';
import {
  ATTACHMENT_ACCEPT,
  HALF_DAY_SESSION_LABELS,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MISSION_CURRENCY_OPTIONS,
  MISSION_KIND_LABELS,
  MISSION_KIND_OPTIONS,
  MISSION_UNITS,
  MISSION_UNIT_LABELS,
} from '../constants';
import { useCreateMissionRequest, useUploadRequestAttachment } from '../hooks/useTaRequests';
import type { TaHalfDaySession, TaMissionKind, TaMissionUnit, TaRequestAttachment, TaRequestScope } from '../types';
import { buildMissionPayload, missionCrossesMidnight, validateMissionForm, type MissionFormErrors, type MissionFormValues } from '../utils/mission';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 'me' = nhân viên tự lập (không có ô chọn nhân viên); 'hr' = HR lập thay. */
  scope: TaRequestScope;
}

const id = (k: string) => `ta-mission-form-${k}`;

const emptyValues = (): MissionFormValues => {
  const today = toIsoDate(new Date());
  return {
    employeeId: '',
    missionKind: 'Domestic',
    unit: 'Day',
    fromDate: today,
    toDate: today,
    halfDaySession: 'AM',
    startTime: '',
    endTime: '',
    location: '',
    countryCode: '',
    purpose: '',
    estimatedCost: null,
    currencyCode: 'VND',
    contactName: '',
    contactPhone: '',
  };
};

const UNIT_HELP: Record<TaMissionUnit, string> = {
  Day: 'Tính theo ca của ngày đó. Công tác vào ngày nghỉ tuần hoặc ngày lễ hãy chọn "Theo giờ".',
  MultiDay: 'Mỗi ngày làm việc trong khoảng tính theo ca của ngày đó; ngày nghỉ tuần và ngày lễ không tính.',
  HalfDay: 'Nửa ngày tách ở giờ nghỉ giữa ca; ca không có giờ nghỉ thì tách ở giữa giờ làm.',
  Hour: 'Ghi đúng giờ đi công tác — được ngoài giờ làm và vào ngày nghỉ.',
};

/**
 * Lập đơn công tác / làm việc từ xa: loại, đơn vị thời gian, địa điểm, mục đích, chi phí dự kiến, người liên hệ, tệp đính kèm.
 * Lưu nháp hoặc gửi duyệt ngay — cùng luồng duyệt với đơn nghỉ.
 */
export const MissionRequestFormDrawer: React.FC<Props> = ({ isOpen, onClose, scope }) => {
  const [values, setValues] = useState<MissionFormValues>(emptyValues);
  const [attachments, setAttachments] = useState<TaRequestAttachment[]>([]);
  const [errors, setErrors] = useState<MissionFormErrors>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const create = useCreateMissionRequest(scope);
  const upload = useUploadRequestAttachment(scope, 'Mission');
  const employeeId = scope === 'hr' ? values.employeeId || undefined : undefined;

  useEffect(() => {
    if (isOpen) {
      create.reset();
      upload.reset();
      setValues(emptyValues());
      setAttachments([]);
      setErrors({});
      setFileError(null);
      setDirty(false);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${id(scope === 'hr' ? 'employee' : 'location')}`);

  const set = (patch: Partial<MissionFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setDirty(true);
  };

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
    const found = validateMissionForm(values, { scope });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await create.mutateAsync(buildMissionPayload(values, { scope, attachmentIds: attachments.map((a) => a.documentId), submit }));
      onClose();
    } catch {
      // 403 / 409 / lỗi nghiệp vụ (chồng lấn, ngày nghỉ…): hiển thị ở banner trong form.
    }
  };

  const busy = create.isPending || upload.isPending;
  const isTrip = values.missionKind !== 'Wfh';
  const overseas = values.missionKind === 'Overseas';

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title={scope === 'hr' ? 'Lập đơn công tác thay nhân viên' : 'Tạo đơn công tác'}
      subtitle="Công tác trong nước, nước ngoài hoặc làm việc từ xa — gửi quản lý trực tiếp duyệt như đơn nghỉ."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button variant="outline" onClick={() => save(false)} disabled={busy}>
            Lưu nháp
          </Button>
          <Button onClick={() => save(true)} isLoading={create.isPending} disabled={upload.isPending}>
            Gửi duyệt
          </Button>
        </div>
      }
    >
      <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void save(true); }}>
        <TaMutationBanner error={create.error} />

        <FormSection title="Loại công tác">
          {scope === 'hr' && (
            <EmployeeSelect
              id={id('employee')}
              label="Nhân viên"
              required
              value={values.employeeId}
              onChange={(next) => {
                // Tệp đính kèm gắn với pháp nhân của nhân viên → tải lại khi đổi nhân viên.
                set({ employeeId: next });
                setAttachments([]);
              }}
              error={errors.employeeId}
              isClearable={false}
            />
          )}
          <ChoiceButtons<TaMissionKind>
            label="Loại"
            required
            value={values.missionKind}
            options={MISSION_KIND_OPTIONS}
            onChange={(missionKind) => set({ missionKind })}
          />
          <div className={formGrid(2)}>
            <Input
              id={id('location')}
              label={isTrip ? 'Địa điểm' : 'Nơi làm việc'}
              required={isTrip}
              maxLength={300}
              value={values.location}
              onChange={(e) => set({ location: e.target.value })}
              placeholder={isTrip ? 'Vd. Chi nhánh Đà Nẵng' : 'Vd. Tại nhà (không bắt buộc)'}
              error={errors.location}
            />
            {overseas && (
              <Input
                id={id('country')}
                label="Quốc gia (mã)"
                required
                maxLength={3}
                value={values.countryCode}
                onChange={(e) => set({ countryCode: e.target.value.toUpperCase() })}
                placeholder="Vd. JP"
                error={errors.countryCode}
                helperText={errors.countryCode ? undefined : 'Mã quốc gia 2–3 chữ cái: JP, KR, US, SG…'}
              />
            )}
          </div>
        </FormSection>

        <FormSection title="Thời gian">
          <ChoiceButtons<TaMissionUnit>
            label="Đơn vị"
            required
            value={values.unit}
            options={MISSION_UNITS.map((u) => ({ value: u, label: MISSION_UNIT_LABELS[u] }))}
            onChange={(unit) => set({ unit })}
          />
          {values.unit === 'MultiDay' ? (
            <div className={formGrid(2)}>
              <DatePicker id={id('from')} label="Từ ngày" required value={values.fromDate} error={errors.fromDate}
                onChange={(v) => set({ fromDate: v, toDate: values.toDate && v && values.toDate < v ? v : values.toDate })} />
              <DatePicker id={id('to')} label="Đến ngày" required value={values.toDate} minDate={values.fromDate || undefined} error={errors.toDate}
                onChange={(v) => set({ toDate: v })} />
            </div>
          ) : (
            <div className={formGrid(values.unit === 'Hour' ? 3 : 2)}>
              <DatePicker id={id('from')} label="Ngày" required value={values.fromDate} error={errors.fromDate} onChange={(v) => set({ fromDate: v })} />
              {values.unit === 'HalfDay' && (
                <ChoiceButtons<TaHalfDaySession>
                  label="Buổi"
                  required
                  value={values.halfDaySession}
                  options={(['AM', 'PM'] as TaHalfDaySession[]).map((s) => ({ value: s, label: HALF_DAY_SESSION_LABELS[s] }))}
                  onChange={(halfDaySession) => set({ halfDaySession })}
                />
              )}
              {values.unit === 'Hour' && (
                <>
                  <TimePicker id={id('start')} label="Từ giờ" required value={values.startTime} onChange={(v) => set({ startTime: v })} error={errors.startTime} />
                  <TimePicker id={id('end')} label="Đến giờ" required value={values.endTime} onChange={(v) => set({ endTime: v })} error={errors.endTime} />
                </>
              )}
            </div>
          )}
          <p className={FIELD_HELP}>
            {values.unit === 'Hour' && missionCrossesMidnight(values.startTime, values.endTime)
              ? 'Giờ kết thúc nhỏ hơn giờ bắt đầu: đơn được hiểu là kết thúc vào ngày hôm sau.'
              : UNIT_HELP[values.unit]}
          </p>
        </FormSection>

        <FormSection title="Mục đích và chi phí">
          <Textarea id={id('purpose')} label="Mục đích" rows={3} value={values.purpose} onChange={(e) => set({ purpose: e.target.value })} error={errors.purpose} />
          <div className={formGrid(2)}>
            <MoneyInput
              id={id('cost')}
              label="Chi phí dự kiến"
              value={values.estimatedCost}
              onChange={(estimatedCost) => set({ estimatedCost })}
              placeholder="Không có"
              error={errors.estimatedCost}
            />
            <Select
              id={id('currency')}
              label="Loại tiền"
              required={values.estimatedCost !== null}
              options={MISSION_CURRENCY_OPTIONS}
              value={values.currencyCode}
              onChange={(v: unknown) => set({ currencyCode: selectValue(v) })}
              isClearable={false}
              disabled={values.estimatedCost === null}
              error={errors.currencyCode}
            />
          </div>
        </FormSection>

        <FormSection title="Liên hệ và tệp đính kèm">
          <div className={formGrid(2)}>
            <Input id={id('contactName')} label="Người liên hệ" maxLength={200} value={values.contactName} onChange={(e) => set({ contactName: e.target.value })}
              placeholder={`Người liên hệ khi ${MISSION_KIND_LABELS[values.missionKind].toLowerCase()}`} error={errors.contactName} />
            <Input id={id('contactPhone')} label="Số điện thoại liên hệ" maxLength={50} inputMode="tel" value={values.contactPhone}
              onChange={(e) => set({ contactPhone: e.target.value })} error={errors.contactPhone} />
          </div>
          <div>
            <span className={FIELD_LABEL}>Tệp đính kèm</span>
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
            {fileError ? (
              <p role="alert" className={FIELD_ERROR}>{fileError}</p>
            ) : (
              <p className={FIELD_HELP}>Giấy mời, lịch trình… PDF, ảnh, Word hoặc Excel; mỗi tệp tối đa 10 MB, tối đa {MAX_ATTACHMENTS} tệp.</p>
            )}
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
