import React from 'react';
import { CreditCard, GraduationCap, Hash, Mail, MapPin, Phone, PhoneCall, Plus, Trash2, User, UserCheck, Users, FileText } from 'lucide-react';

import { Button, ChoiceButtons, DatePicker, Input, Switch } from '@/components/common';
import { NationalitySelect } from '@/features/system-geography/components/NationalitySelect';
import { MasterDataSelect } from '@/features/system-reference-data/components/MasterDataSelect';
import { StudentGeographySelect } from '@/features/studentDirectory/components/StudentGeographySelect';
import { FORM_GRID } from '@/lib/controlSize';
import type { EmployeeCodePreview } from '@/types/employee';
import { FormSection, SectionOff, SectionToggle, fieldId, sectionId } from './FormSection';
import {
  emptyDependentDraft, emptyEducationDraft,
  type DependentRelationship, type FieldErrors, type OnboardDependentDraft,
  type OnboardEducationDraft, type OnboardingEducationLevel, type PersonalForm, type SelectedExistingPerson,
} from './onboardingForm';

const GENDER_OPTIONS: { value: PersonalForm['gender']; label: string }[] = [
  { value: 'Male', label: 'Nam' },
  { value: 'Female', label: 'Nữ' },
  { value: 'Other', label: 'Khác' },
];

const SECONDARY_ADDRESS_TYPES: { value: 'CurrentContact' | 'TemporaryResidence'; label: string }[] = [
  { value: 'CurrentContact', label: 'Chỗ ở hiện tại' },
  { value: 'TemporaryResidence', label: 'Tạm trú' },
];

const RELATIONSHIP_OPTIONS: { value: DependentRelationship; label: string }[] = [
  { value: 'FATHER', label: 'Cha' },
  { value: 'MOTHER', label: 'Mẹ' },
  { value: 'SPOUSE', label: 'Vợ / chồng' },
  { value: 'CHILD', label: 'Con' },
  { value: 'SIBLING', label: 'Anh / chị / em' },
  { value: 'OTHER', label: 'Khác' },
];

const EDUCATION_LEVEL_OPTIONS: { value: OnboardingEducationLevel; label: string }[] = [
  { value: 'HIGH_SCHOOL', label: 'THPT' },
  { value: 'VOCATIONAL', label: 'Trung cấp' },
  { value: 'COLLEGE', label: 'Cao đẳng' },
  { value: 'BACHELOR', label: 'Đại học' },
  { value: 'MASTER', label: 'Thạc sĩ' },
  { value: 'DOCTOR', label: 'Tiến sĩ' },
  { value: 'CERTIFICATE', label: 'Chứng chỉ' },
];

interface PersonalStepProps {
  value: PersonalForm;
  onChange: (patch: Partial<PersonalForm>) => void;
  errors: FieldErrors;
  codePreview?: EmployeeCodePreview;
  codeIsGenerated: boolean;
  selectedPerson: SelectedExistingPerson | null;
  onClearSelectedPerson: () => void;
  canEditPii?: boolean;
  /** Bảng kết quả trùng (mục 3.3) — hiện ngay sau phần liên hệ. */
  duplicatePanel: React.ReactNode;
}

/** Màn 1 — lý lịch đầy đủ & kiểm tra trùng. */
export const PersonalStep: React.FC<PersonalStepProps> = ({
  value: p, onChange, errors, codePreview, codeIsGenerated, selectedPerson, onClearSelectedPerson, canEditPii = true, duplicatePanel,
}) => {
  const err = (key: keyof PersonalForm) => errors[`personal.${key}`];
  const id = (key: keyof PersonalForm) => fieldId(`personal.${key}`);
  const text = (key: keyof PersonalForm) => ({
    id: id(key),
    value: p[key] as string,
    error: err(key),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [key]: e.target.value } as Partial<PersonalForm>),
  });
  const rehire = selectedPerson?.mode === 'rehire';

  return (
    <div id={sectionId('personal')} className="space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Nhập CCCD hoặc số điện thoại trước — hệ thống báo ngay nếu người này đã có trong hệ thống.
      </p>

      {selectedPerson && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <span>
            {rehire ? 'Tái tuyển dụng' : 'Dùng hồ sơ có sẵn'}: <strong>{selectedPerson.fullName}</strong> ({selectedPerson.groupLabel}
            {selectedPerson.employeeCode ? ` · ${selectedPerson.employeeCode}` : ''})
          </span>
          <Button variant="ghost" size="sm" onClick={onClearSelectedPerson}>
            Bỏ chọn
          </Button>
        </div>
      )}

      <FormSection title="Mã nhân viên & họ tên" icon={<User className="h-4 w-4 text-blue-600" />}>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
          {rehire || codeIsGenerated ? (
            <Input
              id={id('employeeCode')}
              label="Mã nhân viên"
              icon={<Hash className="h-4 w-4 text-blue-600" />}
              className="font-mono font-semibold"
              value={rehire ? selectedPerson?.employeeCode ?? '' : codePreview?.nextCode ?? ''}
              placeholder={codePreview?.problem ?? 'Đang lấy mã…'}
              helperText={rehire ? 'Tái tuyển dụng giữ mã cũ.' : codePreview?.problem ?? 'Mã dự kiến — cấp chính thức khi hoàn tất.'}
              readOnly
              tabIndex={-1}
            />
          ) : (
            <Input
              {...text('employeeCode')}
              label="Mã nhân viên"
              required={!codePreview?.hasRule}
              icon={<Hash className="h-4 w-4 text-blue-600" />}
              className="font-mono font-semibold"
              placeholder={codePreview?.nextCode ?? 'VD: SHD260001'}
              helperText={codePreview?.hasRule ? `Để trống để dùng mã tự sinh ${codePreview.nextCode ?? ''}`.trim() : undefined}
            />
          )}
          <Input {...text('lastName')} label="Họ đệm" required placeholder="VD: Nguyễn Văn" autoComplete="off" />
          <Input {...text('firstName')} label="Tên" required placeholder="VD: Tuấn" autoComplete="off" />
        </div>
      </FormSection>

      <FormSection title="Giấy tờ & thông tin cá nhân" icon={<FileText className="h-4 w-4 text-emerald-600" />}>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
          <Input
            {...text('citizenId')}
            label="Số CCCD"
            icon={<CreditCard className="h-4 w-4 text-slate-400" />}
            placeholder="12 số trên thẻ căn cước"
            className="font-mono"
            inputMode="numeric"
            autoComplete="off"
          />
          <DatePicker
            id={id('dateOfBirth')}
            label="Ngày sinh"
            value={p.dateOfBirth}
            error={err('dateOfBirth')}
            onChange={(v) => onChange({ dateOfBirth: v })}
            size="md"
            isClearable
          />
          <ChoiceButtons label="Giới tính" value={p.gender} options={GENDER_OPTIONS} onChange={(v) => onChange({ gender: v })} />
          {p.citizenId.trim() && (
            <>
              <DatePicker
                id={id('citizenIdIssueDate')}
                label="Ngày cấp CCCD"
                value={p.citizenIdIssueDate}
                error={err('citizenIdIssueDate')}
                onChange={(v) => onChange({ citizenIdIssueDate: v })}
                size="md"
                isClearable
              />
              <Input {...text('citizenIdIssuingAuthority')} label="Nơi cấp CCCD" placeholder="VD: Cục Cảnh sát QLHC về TTXH" />
            </>
          )}
          <NationalitySelect
            id={id('nationality')}
            label="Quốc tịch"
            value={p.nationality}
            onChange={(v) => onChange({ nationality: v })}
            error={err('nationality')}
            modal
          />
          <MasterDataSelect
            id={id('religionItemId')}
            catalogCode="PERSON_RELIGION"
            label="Tôn giáo"
            value={p.religionItemId}
            onChange={(v) => onChange({ religionItemId: v })}
            error={err('religionItemId')}
            modal
          />
          <MasterDataSelect
            id={id('maritalStatusItemId')}
            catalogCode="STUDENT_MARITAL_STATUS"
            label="Tình trạng hôn nhân"
            value={p.maritalStatusItemId}
            onChange={(v) => onChange({ maritalStatusItemId: v })}
            error={err('maritalStatusItemId')}
            modal
          />
        </div>
      </FormSection>

      <FormSection title="Liên hệ" icon={<Phone className="h-4 w-4 text-violet-600" />}>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <Input
            {...text('phoneNumber')}
            label="Số điện thoại"
            required
            type="tel"
            icon={<Phone className="h-4 w-4 text-slate-400" />}
            placeholder="VD: 0912345678"
            className="font-mono"
            autoComplete="off"
          />
          <Input
            {...text('email')}
            label="Email"
            type="email"
            icon={<Mail className="h-4 w-4 text-slate-400" />}
            placeholder="VD: tuan.nguyen@shd.edu.vn"
            autoComplete="off"
          />
        </div>
      </FormSection>

      {duplicatePanel}
      {errors['personal.duplicates'] && (
        <p role="alert" className="text-sm font-medium text-rose-600">{errors['personal.duplicates']}</p>
      )}

      <FormSection title="Địa chỉ & liên hệ khẩn cấp" icon={<MapPin className="h-4 w-4 text-amber-600" />}>
        <div className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Địa chỉ thường trú
          </div>
          <StudentGeographySelect
            provinceUnitId={p.permanentProvinceUnitId || null}
            wardUnitId={p.permanentWardUnitId || null}
            onProvinceChange={(next) => onChange({ permanentProvinceUnitId: next ?? '', permanentWardUnitId: '' })}
            onWardChange={(next) => onChange({ permanentWardUnitId: next ?? '' })}
            modal
          />
          <Input
            {...text('permanentAddress')}
            label="Số nhà, đường / thôn xóm"
            icon={<MapPin className="h-4 w-4 text-slate-400" />}
            placeholder="VD: Số 25, ngõ 12 Trần Duy Hưng"
          />
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <SectionToggle
            id="onb-secondary-addr"
            checked={p.includeSecondaryAddress}
            onChange={(v) => onChange({ includeSecondaryAddress: v })}
            label="Thêm địa chỉ tạm trú / chỗ ở hiện tại"
          />
          {p.includeSecondaryAddress && (
            <div className="space-y-3 pt-1">
              <ChoiceButtons
                label="Loại địa chỉ"
                value={p.secondaryAddressType}
                options={SECONDARY_ADDRESS_TYPES}
                onChange={(v) => onChange({ secondaryAddressType: v })}
              />
              <StudentGeographySelect
                provinceUnitId={p.secondaryProvinceUnitId || null}
                wardUnitId={p.secondaryWardUnitId || null}
                onProvinceChange={(next) => onChange({ secondaryProvinceUnitId: next ?? '', secondaryWardUnitId: '' })}
                onWardChange={(next) => onChange({ secondaryWardUnitId: next ?? '' })}
                modal
              />
              <Input
                {...text('secondaryAddress')}
                label="Số nhà, đường / chi tiết"
                required
                icon={<MapPin className="h-4 w-4 text-slate-400" />}
                placeholder="VD: Căn hộ B12, chung cư..."
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
          <Input
            {...text('emergencyContactName')}
            label="Người liên hệ khẩn cấp"
            icon={<UserCheck className="h-4 w-4 text-slate-400" />}
            placeholder="Họ tên"
          />
          <Input
            {...text('emergencyContactPhone')}
            label="SĐT người liên hệ"
            type="tel"
            icon={<PhoneCall className="h-4 w-4 text-slate-400" />}
            className="font-mono"
          />
          <Input
            {...text('emergencyRelationship')}
            label="Quan hệ"
            icon={<Users className="h-4 w-4 text-slate-400" />}
            placeholder="Bố, mẹ, vợ / chồng…"
          />
        </div>
        {(Boolean(p.emergencyContactName.trim()) || Boolean(p.emergencyContactPhone.trim()) || Boolean(p.emergencyAddress.trim())) && (
          <Input
            {...text('emergencyAddress')}
            label="Địa chỉ người liên hệ (không bắt buộc)"
            placeholder="Nếu khác địa chỉ thường trú..."
          />
        )}
      </FormSection>

      <FormSection
        title={`Gia đình & người phụ thuộc${p.dependents.length ? ` (${p.dependents.length})` : ''}`}
        icon={<Users className="h-4 w-4 text-blue-600" />}
        description="Khai báo người thân / giảm trừ gia cảnh thuế TNCN (có thể bổ sung thêm trong hồ sơ 360°)."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ dependents: [...p.dependents, emptyDependentDraft()] })}
            className="gap-1"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm người thân
          </Button>
        }
      >
        {p.dependents.length === 0 ? (
          <SectionOff>Chưa khai báo người thân / người phụ thuộc.</SectionOff>
        ) : (
          <div className="space-y-3">
            {p.dependents.map((dep, idx) => {
              const updateDep = (patch: Partial<OnboardDependentDraft>) =>
                onChange({ dependents: p.dependents.map((row, i) => (i === idx ? { ...row, ...patch } : row)) });
              const removeDep = () => onChange({ dependents: p.dependents.filter((_, i) => i !== idx) });
              return (
                <div key={idx} className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Người thân #{idx + 1}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={removeDep} className="text-rose-600 hover:bg-rose-50">
                      <Trash2 className="h-3.5 w-3.5" /> Xóa
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                    <Input
                      id={fieldId(`personal.dependents.${idx}.fullName`)}
                      label="Họ tên"
                      required
                      value={dep.fullName}
                      error={errors[`personal.dependents.${idx}.fullName`]}
                      onChange={(e) => updateDep({ fullName: e.target.value })}
                    />
                    <DatePicker
                      id={fieldId(`personal.dependents.${idx}.dateOfBirth`)}
                      label="Ngày sinh"
                      value={dep.dateOfBirth}
                      error={errors[`personal.dependents.${idx}.dateOfBirth`]}
                      onChange={(v) => updateDep({ dateOfBirth: v || '' })}
                    />
                  </div>
                  <ChoiceButtons label="Quan hệ" value={dep.relationship} options={RELATIONSHIP_OPTIONS} onChange={(v) => updateDep({ relationship: v })} />
                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                    {canEditPii && (
                      <Input
                        id={fieldId(`personal.dependents.${idx}.citizenId`)}
                        label="Số CCCD"
                        className="font-mono"
                        value={dep.citizenId}
                        error={errors[`personal.dependents.${idx}.citizenId`]}
                        onChange={(e) => updateDep({ citizenId: e.target.value })}
                      />
                    )}
                    <Input
                      id={fieldId(`personal.dependents.${idx}.phoneNumber`)}
                      label="Số điện thoại"
                      type="tel"
                      className="font-mono"
                      value={dep.phoneNumber}
                      error={errors[`personal.dependents.${idx}.phoneNumber`]}
                      onChange={(e) => updateDep({ phoneNumber: e.target.value })}
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-sm">
                    <Switch checked={dep.isTaxDependent} onCheckedChange={(v) => updateDep({ isTaxDependent: v })} aria-label="Đăng ký giảm trừ gia cảnh" />
                    Đăng ký giảm trừ gia cảnh (thuế TNCN)
                  </label>
                  {dep.isTaxDependent && (
                    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                      <DatePicker
                        label="Giảm trừ từ"
                        value={dep.taxDependentFrom}
                        onChange={(v) => updateDep({ taxDependentFrom: v || '' })}
                      />
                      <DatePicker
                        id={fieldId(`personal.dependents.${idx}.taxDependentTo`)}
                        label="Đến (bỏ trống = chưa kết thúc)"
                        value={dep.taxDependentTo}
                        error={errors[`personal.dependents.${idx}.taxDependentTo`]}
                        onChange={(v) => updateDep({ taxDependentTo: v || '' })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </FormSection>

      <FormSection
        title={`Trình độ & bằng cấp${p.educations.length ? ` (${p.educations.length})` : ''}`}
        icon={<GraduationCap className="h-4 w-4 text-indigo-600" />}
        description="Bằng cấp chuyên môn, chứng chỉ ngoại ngữ / nghiệp vụ."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ educations: [...p.educations, emptyEducationDraft(p.educations.length === 0)] })}
            className="gap-1"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm trình độ
          </Button>
        }
      >
        {p.educations.length === 0 ? (
          <SectionOff>Chưa nhập thông tin trình độ / bằng cấp.</SectionOff>
        ) : (
          <div className="space-y-3">
            {p.educations.map((edu, idx) => {
              const updateEdu = (patch: Partial<OnboardEducationDraft>) =>
                onChange({
                  educations: p.educations.map((row, i) => {
                    if (i === idx) return { ...row, ...patch };
                    return patch.isHighest ? { ...row, isHighest: false } : row;
                  }),
                });
              const removeEdu = () => onChange({ educations: p.educations.filter((_, i) => i !== idx) });
              return (
                <div key={idx} className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Trình độ #{idx + 1}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={removeEdu} className="text-rose-600 hover:bg-rose-50">
                      <Trash2 className="h-3.5 w-3.5" /> Xóa
                    </Button>
                  </div>
                  <ChoiceButtons label="Cấp bậc" value={edu.level} options={EDUCATION_LEVEL_OPTIONS} onChange={(v) => updateEdu({ level: v })} />
                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                    <Input
                      id={fieldId(`personal.educations.${idx}.title`)}
                      label={edu.level === 'CERTIFICATE' ? 'Tên chứng chỉ' : 'Tên bằng'}
                      placeholder={edu.level === 'CERTIFICATE' ? 'VD: TOPIK 5, IELTS 6.5…' : 'VD: Cử nhân Ngôn ngữ Hàn'}
                      value={edu.title}
                      error={errors[`personal.educations.${idx}.title`]}
                      onChange={(e) => updateEdu({ title: e.target.value })}
                    />
                    <Input label="Chuyên ngành" value={edu.major} onChange={(e) => updateEdu({ major: e.target.value })} />
                    <Input label="Nơi đào tạo / cấp" value={edu.school} onChange={(e) => updateEdu({ school: e.target.value })} />
                    <div className={`${FORM_GRID} grid-cols-2`}>
                      <Input
                        id={fieldId(`personal.educations.${idx}.graduationYear`)}
                        label="Năm"
                        inputMode="numeric"
                        value={edu.graduationYear}
                        error={errors[`personal.educations.${idx}.graduationYear`]}
                        onChange={(e) => updateEdu({ graduationYear: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                      />
                      <Input label="Xếp loại" value={edu.classification} placeholder="Giỏi, Khá…" onChange={(e) => updateEdu({ classification: e.target.value })} />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-sm">
                    <Switch checked={edu.isHighest} onCheckedChange={(v) => updateEdu({ isHighest: v })} aria-label="Trình độ cao nhất" />
                    Trình độ cao nhất
                  </label>
                </div>
              );
            })}
          </div>
        )}
      </FormSection>
    </div>
  );
};
