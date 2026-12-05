import React, { useState } from 'react';
import { BookOpen, Contact, GraduationCap, Home, Plus, Sparkles, Trash2, User, Users } from 'lucide-react';
import { Button, ChoiceButtons, ConfirmDialog, DatePicker, Input, Switch, Textarea } from '@/components/common';
import { DuplicateMatchesPanel, evaluateDuplicateGate, useDuplicateCheck, type DuplicateResolutionState } from '@/features/party-duplicates';
import {
  ADDRESS_TYPE_OPTIONS, EDUCATION_LEVEL_OPTIONS, GENDER_OPTIONS, REASON_OPTIONS, RELATIONSHIP_OPTIONS,
  formatDate, genderLabel, hrmProfileService, resolutionPayload, useEmployeeProfile, useProfileMutation,
  type AddressType, type EducationLevel, type EmployeeProfile, type FamilyRelationship, type ProfileAddress,
  type ProfileChangeReason, type ProfileDependent, type ProfileEducation,
} from '../api';
import { InfoLine, ProfileCard } from './ProfileCard';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { FORM_GRID } from '@/lib/controlSize';
import { todayIso } from '@/lib/hrmFormat';
import { NationalitySelect } from '@/features/system-geography/components/NationalitySelect';
import { MasterDataSelect } from '@/features/system-reference-data/components/MasterDataSelect';

const ID_PATTERN = /^(\d{9}|\d{12})$/;
const PHONE_PATTERN = /^\+?[0-9 .\-()]{8,20}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const emptyDup: DuplicateResolutionState = { ignoredPartyIds: [], reason: '' };
const dateOnly = (v?: string | null) => (v ? v.slice(0, 10) : '');

/** Tab Lý lịch (HRM-EMP-001 mục 9.2): Thông tin cá nhân, Liên hệ, Địa chỉ, Gia đình & người phụ thuộc, Trình độ — mỗi thẻ sửa riêng. */
export const BackgroundTab: React.FC<{ employeeId: string }> = ({ employeeId }) => {
  const { data: p, isLoading, error, refetch } = useEmployeeProfile(employeeId);
  if (isLoading) return <BlockSkeleton blocks={4} className="xl:grid xl:grid-cols-2 xl:gap-4 xl:space-y-0" />;
  if (error || !p) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được lý lịch" compact />;
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 xl:grid-cols-2">
      <div className="space-y-4">
        <PersonalCard p={p} />
        <ContactCard p={p} />
        <SalesCard p={p} />
      </div>
      <div className="space-y-4">
        <AddressesCard p={p} />
        <DependentsCard p={p} />
        <EducationCard p={p} />
      </div>
    </div>
  );
};

const h = (p: EmployeeProfile, fieldKey: string) => ({ employeeId: p.employeeId, fieldKey, markers: p.history });

// ============================================================================ Thông tin cá nhân

interface PersonalForm {
  lastName: string;
  firstName: string;
  dateOfBirth: string;
  gender: string;
  nationality: string;
  religionItemId: string;
  maritalStatusItemId: string;
  citizenId: string;
  citizenIdIssueDate: string;
  citizenIdIssuingAuthority: string;
  reasonCode: ProfileChangeReason | '';
  reasonNote: string;
}

const PersonalCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState<PersonalForm | null>(null);
  const [dup, setDup] = useState<DuplicateResolutionState>(emptyDup);
  const canEditId = p.canEditPii && p.canViewPii;

  const start = () => {
    setF({
      lastName: p.lastName, firstName: p.firstName, dateOfBirth: dateOnly(p.dateOfBirth), gender: p.gender ?? '',
      nationality: p.nationality ?? 'Việt Nam', religionItemId: p.religionItemId ?? '', maritalStatusItemId: p.maritalStatusItemId ?? '',
      citizenId: p.citizenId ?? '', citizenIdIssueDate: dateOnly(p.citizenIdIssueDate),
      citizenIdIssuingAuthority: p.citizenIdIssuingAuthority ?? '', reasonCode: '', reasonNote: '',
    });
    setDup(emptyDup);
    setEditing(true);
  };

  const form = f ?? ({} as PersonalForm);
  const nameChanged = editing && (form.lastName.trim() !== p.lastName || form.firstName.trim() !== p.firstName);
  const dobChanged = editing && form.dateOfBirth !== dateOnly(p.dateOfBirth);
  const idChanged = editing && canEditId && form.citizenId.trim() !== (p.citizenId ?? '');
  // Điền lần đầu (ô đang trống) không phải "sửa" — không bắt lý do
  const needsReason = nameChanged || (dobChanged && Boolean(p.dateOfBirth)) || (idChanged && Boolean(p.citizenId));

  const duplicateCheck = useDuplicateCheck(
    { idNumber: idChanged ? form.citizenId : undefined, fullName: `${form.lastName ?? ''} ${form.firstName ?? ''}`, dateOfBirth: form.dateOfBirth || undefined },
    { context: 'HRM_EDIT', legalEntityId: p.legalEntityId, excludePartyId: p.partyId, enabled: editing && (nameChanged || dobChanged || idChanged) },
  );
  const matches = duplicateCheck.data?.matches ?? [];
  const gate = evaluateDuplicateGate(matches, dup);

  const errors: Record<string, string> = {};
  if (editing) {
    if (!form.lastName.trim()) errors.lastName = 'Nhập họ đệm.';
    if (!form.firstName.trim()) errors.firstName = 'Nhập tên.';
    if (form.dateOfBirth) {
      const dob = new Date(form.dateOfBirth);
      const limit = new Date(); limit.setFullYear(limit.getFullYear() - 15);
      if (dob > limit || dob.getFullYear() < 1930) errors.dateOfBirth = 'Người lao động phải từ đủ 15 tuổi.';
    }
    if (canEditId && form.citizenId.trim() && !ID_PATTERN.test(form.citizenId.trim())) errors.citizenId = 'CCCD gồm 12 chữ số (CMND cũ 9 số).';
    if (canEditId && idChanged && !form.citizenId.trim()) errors.citizenId = 'Không xóa được CCCD — nếu số cũ sai, hãy nhập số đúng.';
    if (needsReason && !form.reasonCode) errors.reasonCode = 'Chọn lý do sửa.';
    if (form.reasonCode === 'NEW_ID' && !idChanged) errors.reasonCode = '"Đổi CCCD mới" chỉ dùng khi nhập số CCCD mới.';
    if (needsReason && form.reasonCode === 'OTHER' && !form.reasonNote.trim()) errors.reasonNote = 'Ghi rõ lý do.';
  }
  const identityChanged = nameChanged || dobChanged || idChanged;
  // Lỗi đã hiện ngay dưới ô — cạnh nút Lưu chỉ nhắc chung, không lặp lại câu
  const blocked = Object.keys(errors).length > 0 ? 'Kiểm tra các ô báo đỏ.'
    : identityChanged && gate.blocked ? gate.message ?? 'Xử lý kết quả trùng trước khi lưu.' : null;

  const save = useProfileMutation(p.employeeId, () => hrmProfileService.updatePersonal(p.employeeId, {
    firstName: form.firstName.trim(), lastName: form.lastName.trim(), dateOfBirth: form.dateOfBirth || null, gender: form.gender || null,
    nationality: form.nationality.trim() || null,
    religionItemId: form.religionItemId || null,
    maritalStatusItemId: form.maritalStatusItemId || null,
    ...(canEditId ? {
      citizenId: form.citizenId.trim() || null, citizenIdIssueDate: form.citizenIdIssueDate || null,
      citizenIdIssuingAuthority: form.citizenIdIssuingAuthority.trim() || null,
    } : {}),
    reasonCode: needsReason ? (form.reasonCode || undefined) : undefined,
    reasonNote: needsReason ? form.reasonNote.trim() || undefined : undefined,
    duplicateResolution: resolutionPayload(dup),
    rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu thông tin cá nhân.');

  const set = (patch: Partial<PersonalForm>) => setF((prev) => (prev ? { ...prev, ...patch } : prev));
  const reasonOptions = REASON_OPTIONS.filter((o) => o.value !== 'NEW_ID' || idChanged);

  return (
    <ProfileCard
      title="Thông tin cá nhân" icon={<User className="h-4 w-4 text-blue-600" />}
      canEdit={p.canEdit} editing={editing} onEdit={start} onCancel={() => setEditing(false)}
      onSave={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })} saving={save.isPending} saveBlockedReason={blocked}
      editor={f && (
        <div className="space-y-3">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input id="pf-last" label="Họ đệm" required value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} error={errors.lastName} autoFocus />
            <Input id="pf-first" label="Tên" required value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} error={errors.firstName} />
            <DatePicker id="pf-dob" label="Ngày sinh" value={form.dateOfBirth} onChange={(v) => set({ dateOfBirth: v || '' })} error={errors.dateOfBirth} />
            <NationalitySelect id="pf-nat" label="Quốc tịch" value={form.nationality} onChange={(v) => set({ nationality: v })} />
            <MasterDataSelect
              id="pf-religion"
              catalogCode="PERSON_RELIGION"
              label="Tôn giáo"
              value={form.religionItemId}
              fallbackLabel={p.religionName}
              onChange={(v) => set({ religionItemId: v })}
            />
            <MasterDataSelect
              id="pf-marital"
              catalogCode="STUDENT_MARITAL_STATUS"
              label="Tình trạng hôn nhân"
              value={form.maritalStatusItemId}
              fallbackLabel={p.maritalStatusName}
              onChange={(v) => set({ maritalStatusItemId: v })}
            />
          </div>
          <ChoiceButtons label="Giới tính" value={form.gender} options={[...GENDER_OPTIONS]} onChange={(v) => set({ gender: v })} />
          {canEditId ? (
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
              <Input id="pf-cccd" label="Số CCCD" inputMode="numeric" value={form.citizenId} onChange={(e) => set({ citizenId: e.target.value })}
                error={errors.citizenId} helperText="12 chữ số" />
              <DatePicker id="pf-cccd-date" label="Ngày cấp" value={form.citizenIdIssueDate} onChange={(v) => set({ citizenIdIssueDate: v || '' })} />
              <Input id="pf-cccd-place" label="Nơi cấp" value={form.citizenIdIssuingAuthority} onChange={(e) => set({ citizenIdIssuingAuthority: e.target.value })}
                placeholder="Cục Cảnh sát QLHC về TTXH" />
            </div>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Sửa CCCD cần quyền xem và sửa thông tin nhạy cảm.
            </p>
          )}
          {needsReason && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
              <ChoiceButtons label="Lý do sửa họ tên / ngày sinh / CCCD" required value={form.reasonCode} options={reasonOptions}
                onChange={(v) => set({ reasonCode: v })} error={errors.reasonCode} />
              {form.reasonCode === 'NEW_ID' && <p className="text-xs text-amber-900 dark:text-amber-200">CCCD cũ ({p.citizenId}) được giữ lại ở trạng thái hết hiệu lực.</p>}
              {form.reasonCode === 'TYPO' && idChanged && <p className="text-xs text-amber-900 dark:text-amber-200">Số cũ bị sửa đè (không giữ lại số nhập sai).</p>}
              {(form.reasonCode === 'OTHER' || form.reasonCode === 'TYPO') && (
                <Input id="pf-reason-note" label={form.reasonCode === 'OTHER' ? 'Ghi rõ lý do' : 'Ghi chú (không bắt buộc)'} value={form.reasonNote}
                  onChange={(e) => set({ reasonNote: e.target.value })} error={errors.reasonNote} />
              )}
            </div>
          )}
          {identityChanged && <DuplicateMatchesPanel matches={matches} isChecking={duplicateCheck.isChecking} state={dup} onChange={setDup} />}
        </div>
      )}
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <InfoLine label="Họ và tên" value={p.fullName} history={h(p, 'personal.firstName')} />
        {p.history.some((m) => m.fieldKey === 'personal.lastName') && <InfoLine label="Họ đệm" value={p.lastName} history={h(p, 'personal.lastName')} />}
        <InfoLine label="Ngày sinh" value={formatDate(p.dateOfBirth)} history={h(p, 'personal.dateOfBirth')} />
        <InfoLine label="Giới tính" value={genderLabel(p.gender)} history={h(p, 'personal.gender')} />
        <InfoLine label="Quốc tịch" value={p.nationality} history={h(p, 'personal.nationality')} />
        <InfoLine label="Tôn giáo" value={p.religionName} history={h(p, 'personal.religion')} />
        <InfoLine label="Tình trạng hôn nhân" value={p.maritalStatusName} history={h(p, 'personal.maritalStatus')} />
        <InfoLine label="Số CCCD" value={p.citizenId ? <span className="font-mono">{p.citizenId}</span> : null} history={h(p, 'personal.citizenId')} />
        {p.canViewPii && (
          <InfoLine label="Ngày cấp · Nơi cấp" value={p.citizenIdIssueDate || p.citizenIdIssuingAuthority
            ? `${formatDate(p.citizenIdIssueDate)} · ${p.citizenIdIssuingAuthority ?? '—'}` : null} history={h(p, 'personal.citizenIdIssueDate')} />
        )}
        {p.formerCitizenIds.length > 0 && (
          <InfoLine label="CCCD cũ (hết hiệu lực)" value={
            <span className="space-y-0.5 text-right">
              {p.formerCitizenIds.map((c) => <span key={c.number} className="block font-mono text-slate-500">{c.number}</span>)}
            </span>
          } />
        )}
      </div>
    </ProfileCard>
  );
};

// ============================================================================ Liên hệ

const ContactCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dup, setDup] = useState<DuplicateResolutionState>(emptyDup);
  const phoneChanged = editing && phone.trim() !== (p.phoneNumber ?? '');
  const emailChanged = editing && email.trim().toLowerCase() !== (p.email ?? '').toLowerCase();
  const duplicateCheck = useDuplicateCheck(
    { phone: phoneChanged ? phone : undefined, email: emailChanged ? email : undefined },
    { context: 'HRM_EDIT', legalEntityId: p.legalEntityId, excludePartyId: p.partyId, enabled: editing && (phoneChanged || emailChanged) },
  );
  const matches = duplicateCheck.data?.matches ?? [];
  const gate = evaluateDuplicateGate(matches, dup);
  const error = !editing ? null
    : !phone.trim() ? 'Nhập số điện thoại.'
    : !PHONE_PATTERN.test(phone.trim()) ? 'Số điện thoại không hợp lệ.'
    : email.trim() && !EMAIL_PATTERN.test(email.trim()) ? 'Email không hợp lệ.'
    : (phoneChanged || emailChanged) && gate.blocked ? gate.message ?? 'Xử lý kết quả trùng trước khi lưu.' : null;

  const save = useProfileMutation(p.employeeId, () => hrmProfileService.updateContact(p.employeeId, {
    phoneNumber: phone.trim(), email: email.trim(), duplicateResolution: resolutionPayload(dup), rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu thông tin liên hệ.');

  return (
    <ProfileCard
      title="Liên hệ" icon={<Contact className="h-4 w-4 text-blue-600" />}
      canEdit={p.canEdit} editing={editing}
      onEdit={() => { setPhone(p.phoneNumber ?? ''); setEmail(p.email ?? ''); setDup(emptyDup); setEditing(true); }}
      onCancel={() => setEditing(false)} onSave={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })}
      saving={save.isPending} saveBlockedReason={error}
      editor={
        <div className="space-y-3">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input id="ct-phone" label="Số điện thoại" required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
            <Input id="ct-email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {(phoneChanged || emailChanged) && <DuplicateMatchesPanel matches={matches} isChecking={duplicateCheck.isChecking} state={dup} onChange={setDup} />}
        </div>
      }
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <InfoLine label="Số điện thoại" value={p.phoneNumber} history={h(p, 'contact.phone')} />
        <InfoLine label="Email" value={p.email} history={h(p, 'contact.email')} />
      </div>
    </ProfileCard>
  );
};

// ============================================================================ Nhận lead / tuyển sinh

const SalesCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ isSalesman: false, maxActiveLeads: '0', isAutoLeadAssigned: false, notes: '' });
  const max = Number(f.maxActiveLeads);
  const error = editing && (!Number.isInteger(max) || max < 0 || max > 10000) ? 'Số lead tối đa từ 0 đến 10.000.' : null;
  const save = useProfileMutation(p.employeeId, () => hrmProfileService.updateSales(p.employeeId, {
    isSalesman: f.isSalesman, maxActiveLeads: max, isAutoLeadAssigned: f.isSalesman && f.isAutoLeadAssigned, notes: f.notes.trim() || null,
    rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu.');
  return (
    <ProfileCard
      title="Nhận lead tuyển sinh & ghi chú" icon={<Sparkles className="h-4 w-4 text-emerald-600" />}
      canEdit={p.canEdit} editing={editing}
      onEdit={() => { setF({ isSalesman: p.isSalesman, maxActiveLeads: String(p.maxActiveLeads), isAutoLeadAssigned: p.isAutoLeadAssigned, notes: p.notes ?? '' }); setEditing(true); }}
      onCancel={() => setEditing(false)} onSave={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })}
      saving={save.isPending} saveBlockedReason={error}
      editor={
        <div className="space-y-3">
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={f.isSalesman} onCheckedChange={(v) => setF({ ...f, isSalesman: v })} aria-label="Nhận lead tuyển sinh" />
            Nhận lead tuyển sinh (tư vấn viên)
          </label>
          {f.isSalesman && (
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
              <Input id="sl-max" label="Số lead đang xử lý tối đa" inputMode="numeric" value={f.maxActiveLeads}
                onChange={(e) => setF({ ...f, maxActiveLeads: e.target.value.replace(/\D/g, '') })} />
              <label className="flex items-center gap-3 self-end pb-2 text-sm">
                <Switch checked={f.isAutoLeadAssigned} onCheckedChange={(v) => setF({ ...f, isAutoLeadAssigned: v })} aria-label="Tự động chia lead" />
                Tự động chia lead theo vòng
              </label>
            </div>
          )}
          <Textarea id="sl-notes" label="Ghi chú" rows={2} value={f.notes} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setF({ ...f, notes: e.target.value })} />
        </div>
      }
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <InfoLine label="Nhận lead tuyển sinh" value={p.isSalesman ? `Có · tối đa ${p.maxActiveLeads} lead${p.isAutoLeadAssigned ? ' · tự động chia' : ''}` : 'Không'}
          history={h(p, 'sales')} />
        <InfoLine label="Ghi chú" value={p.notes ? <span className="whitespace-pre-wrap font-normal">{p.notes}</span> : null} history={h(p, 'notes')} />
      </div>
    </ProfileCard>
  );
};

// ============================================================================ Danh sách có thêm / sửa / xóa (địa chỉ, gia đình, trình độ)

function useListEditor<T extends { id: string }, F>(toForm: (item?: T) => F) {
  const [editing, setEditing] = useState<{ id: string | null; form: F } | null>(null);
  return {
    editing,
    start: (item?: T) => setEditing({ id: item?.id ?? null, form: toForm(item) }),
    stop: () => setEditing(null),
    set: (patch: Partial<F>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e)),
  };
}

const RowActions: React.FC<{ canEdit: boolean; onEdit: () => void; onDelete: () => void; label: string; deleting?: boolean }> = ({ canEdit, onEdit, onDelete, label, deleting }) =>
  canEdit ? (
    <div className="flex shrink-0 items-center gap-1">
      <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Sửa ${label}`}>Sửa</Button>
      <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Xóa ${label}`} disabled={deleting} className="text-rose-600 hover:bg-rose-50">
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  ) : null;

/** Hỏi lại trước khi xóa một dòng (địa chỉ, người thân, trình độ). */
function useConfirmDelete() {
  const [pending, setPending] = useState<{ what: string; run: () => void } | null>(null);
  const dialog = (
    <ConfirmDialog
      isOpen={Boolean(pending)}
      title={`Xóa ${pending?.what ?? ''}?`}
      message="Lần xóa được ghi vào lịch sử hồ sơ."
      confirmLabel="Xóa"
      cancelLabel="Không xóa"
      variant="danger"
      onConfirm={() => { pending?.run(); setPending(null); }}
      onClose={() => setPending(null)}
    />
  );
  return { dialog, ask: (what: string, run: () => void) => setPending({ what, run }) };
}

// ---------------------------------------------------------------------------- Địa chỉ

interface AddressForm { addressType: AddressType; addressLine: string; contactPersonName: string; contactPhoneNumber: string; relationship: string; isPrimary: boolean }

const AddressesCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const ed = useListEditor<ProfileAddress, AddressForm>((a) => ({
    addressType: a?.addressType ?? (p.addresses.some((x) => x.addressType === 'PermanentResidence') ? 'CurrentContact' : 'PermanentResidence'),
    addressLine: a?.addressLine === '—' ? '' : a?.addressLine ?? '', contactPersonName: a?.contactPersonName ?? '',
    contactPhoneNumber: a?.contactPhoneNumber ?? '', relationship: a?.relationship ?? '', isPrimary: a?.isPrimary ?? true,
  }));
  const f = ed.editing?.form;
  const isEmergency = f?.addressType === 'EmergencyContact';
  const error = !f ? null
    : isEmergency && (!f.contactPersonName.trim() || !f.contactPhoneNumber.trim()) ? 'Liên hệ khẩn cấp cần họ tên và số điện thoại.'
    : isEmergency && !PHONE_PATTERN.test(f.contactPhoneNumber.trim()) ? 'Số điện thoại người liên hệ không hợp lệ.'
    : !isEmergency && !f.addressLine.trim() ? 'Nhập địa chỉ.' : null;
  const save = useProfileMutation(p.employeeId, () => hrmProfileService.saveAddress(p.employeeId, ed.editing!.id, {
    ...f!, addressLine: f!.addressLine.trim(), contactPersonName: isEmergency ? f!.contactPersonName.trim() : null,
    contactPhoneNumber: isEmergency ? f!.contactPhoneNumber.trim() : null, relationship: isEmergency ? f!.relationship.trim() : null,
    rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu địa chỉ.');
  const remove = useProfileMutation(p.employeeId, (id: string) => hrmProfileService.deleteAddress(p.employeeId, id, p.rowVersionBase64), 'Đã xóa địa chỉ.');
  const confirm = useConfirmDelete();

  return (
    <>
    {confirm.dialog}
    <ProfileCard
      title="Địa chỉ & liên hệ khẩn cấp" icon={<Home className="h-4 w-4 text-blue-600" />} history={h(p, 'address')}
      editing={Boolean(ed.editing)} onCancel={ed.stop} onSave={() => save.mutate(undefined, { onSuccess: ed.stop })} saving={save.isPending} saveBlockedReason={error}
      headerAction={p.canEdit && <Button variant="ghost" size="sm" onClick={() => ed.start()} className="gap-1"><Plus className="h-4 w-4" /> Thêm</Button>}
      editor={f && (
        <div className="space-y-3">
          {ed.editing?.id ? (
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{ADDRESS_TYPE_OPTIONS.find((o) => o.value === f.addressType)?.label}</p>
          ) : (
            <ChoiceButtons label="Loại" value={f.addressType} options={ADDRESS_TYPE_OPTIONS} onChange={(v) => ed.set({ addressType: v })} />
          )}
          {isEmergency && (
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
              <Input id="ad-person" label="Họ tên người liên hệ" required value={f.contactPersonName} onChange={(e) => ed.set({ contactPersonName: e.target.value })} autoFocus />
              <Input id="ad-rel" label="Quan hệ" value={f.relationship} onChange={(e) => ed.set({ relationship: e.target.value })} placeholder="Mẹ, vợ, anh trai…" />
              <Input id="ad-phone" label="Số điện thoại" required inputMode="tel" value={f.contactPhoneNumber} onChange={(e) => ed.set({ contactPhoneNumber: e.target.value })} />
            </div>
          )}
          <Input id="ad-line" label={isEmergency ? 'Địa chỉ người liên hệ (không bắt buộc)' : 'Địa chỉ'} required={!isEmergency} value={f.addressLine}
            onChange={(e) => ed.set({ addressLine: e.target.value })} placeholder="Số nhà, đường, phường / xã, tỉnh / thành phố" autoFocus={!isEmergency} />
        </div>
      )}
    >
      {p.addresses.length === 0 ? (
        <p className="text-sm text-slate-500">Chưa có địa chỉ. Bổ sung sau cũng được.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {p.addresses.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{a.addressTypeLabel}</div>
                {a.addressType === 'EmergencyContact' ? (
                  <div className="text-slate-800 dark:text-slate-100">
                    <span className="font-medium">{a.contactPersonName}</span>{a.relationship ? ` (${a.relationship})` : ''} · {a.contactPhoneNumber}
                    {a.addressLine && a.addressLine !== '—' && <div className="text-slate-500">{a.addressLine}</div>}
                  </div>
                ) : (
                  <div className="text-slate-800 dark:text-slate-100">{[a.addressLine, a.wardName, a.provinceName].filter(Boolean).join(', ')}</div>
                )}
              </div>
              <RowActions canEdit={p.canEdit} label={a.addressTypeLabel.toLowerCase()} onEdit={() => ed.start(a)} deleting={remove.isPending}
                onDelete={() => confirm.ask(`địa chỉ ${a.addressTypeLabel.toLowerCase()}`, () => remove.mutate(a.id))} />
            </li>
          ))}
        </ul>
      )}
    </ProfileCard>
    </>
  );
};

// ---------------------------------------------------------------------------- Gia đình & người phụ thuộc

interface DependentForm {
  fullName: string; relationship: FamilyRelationship; dateOfBirth: string; citizenId: string; phoneNumber: string;
  isTaxDependent: boolean; taxDependentFrom: string; taxDependentTo: string; notes: string;
}

const DependentsCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const canEditId = p.canEditPii && p.canViewPii;
  const ed = useListEditor<ProfileDependent, DependentForm>((d) => ({
    fullName: d?.fullName ?? '', relationship: d?.relationship ?? 'CHILD', dateOfBirth: dateOnly(d?.dateOfBirth), citizenId: d?.citizenId ?? '',
    phoneNumber: d?.phoneNumber ?? '', isTaxDependent: d?.isTaxDependent ?? false, taxDependentFrom: dateOnly(d?.taxDependentFrom),
    taxDependentTo: dateOnly(d?.taxDependentTo), notes: d?.notes ?? '',
  }));
  const f = ed.editing?.form;
  const error = !f ? null
    : !f.fullName.trim() ? 'Nhập họ tên người thân.'
    : f.dateOfBirth && f.dateOfBirth > todayIso() ? 'Ngày sinh không được sau hôm nay.'
    : canEditId && f.citizenId.trim() && !ID_PATTERN.test(f.citizenId.trim()) ? 'CCCD gồm 12 chữ số (CMND cũ 9 số).'
    : f.phoneNumber.trim() && !PHONE_PATTERN.test(f.phoneNumber.trim()) ? 'Số điện thoại không hợp lệ.'
    : f.isTaxDependent && f.taxDependentFrom && f.taxDependentTo && f.taxDependentTo < f.taxDependentFrom ? 'Ngày kết thúc giảm trừ phải sau ngày bắt đầu.' : null;
  const save = useProfileMutation(p.employeeId, () => hrmProfileService.saveDependent(p.employeeId, ed.editing!.id, {
    fullName: f!.fullName.trim(), relationship: f!.relationship, dateOfBirth: f!.dateOfBirth || null,
    citizenId: canEditId ? f!.citizenId.trim() : null, phoneNumber: f!.phoneNumber.trim() || null, isTaxDependent: f!.isTaxDependent,
    taxDependentFrom: f!.isTaxDependent ? f!.taxDependentFrom || null : null, taxDependentTo: f!.isTaxDependent ? f!.taxDependentTo || null : null,
    notes: f!.notes.trim() || null, rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu người thân.');
  const remove = useProfileMutation(p.employeeId, (id: string) => hrmProfileService.deleteDependent(p.employeeId, id, p.rowVersionBase64), 'Đã xóa người thân.');
  const confirm = useConfirmDelete();
  const taxCount = p.dependents.filter((d) => d.isTaxDependent).length;

  return (
    <>
    {confirm.dialog}
    <ProfileCard
      title="Gia đình & người phụ thuộc" icon={<Users className="h-4 w-4 text-blue-600" />} history={h(p, 'dependent')}
      editing={Boolean(ed.editing)} onCancel={ed.stop} onSave={() => save.mutate(undefined, { onSuccess: ed.stop })} saving={save.isPending} saveBlockedReason={error}
      headerAction={p.canEdit && <Button variant="ghost" size="sm" onClick={() => ed.start()} className="gap-1"><Plus className="h-4 w-4" /> Thêm</Button>}
      editor={f && (
        <div className="space-y-3">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input id="dp-name" label="Họ tên" required value={f.fullName} onChange={(e) => ed.set({ fullName: e.target.value })} autoFocus />
            <DatePicker id="dp-dob" label="Ngày sinh" value={f.dateOfBirth} onChange={(v) => ed.set({ dateOfBirth: v || '' })} />
          </div>
          <ChoiceButtons label="Quan hệ" value={f.relationship} options={RELATIONSHIP_OPTIONS} onChange={(v) => ed.set({ relationship: v })} />
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            {canEditId && <Input id="dp-cccd" label="Số CCCD" inputMode="numeric" value={f.citizenId} onChange={(e) => ed.set({ citizenId: e.target.value })} />}
            <Input id="dp-phone" label="Số điện thoại" inputMode="tel" value={f.phoneNumber} onChange={(e) => ed.set({ phoneNumber: e.target.value })} />
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={f.isTaxDependent} onCheckedChange={(v) => ed.set({ isTaxDependent: v })} aria-label="Đăng ký giảm trừ gia cảnh" />
            Đăng ký giảm trừ gia cảnh (người phụ thuộc thuế TNCN)
          </label>
          {f.isTaxDependent && (
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
              <DatePicker id="dp-tax-from" label="Giảm trừ từ" value={f.taxDependentFrom} onChange={(v) => ed.set({ taxDependentFrom: v || '' })} />
              <DatePicker id="dp-tax-to" label="Đến (bỏ trống = chưa kết thúc)" value={f.taxDependentTo} onChange={(v) => ed.set({ taxDependentTo: v || '' })} />
            </div>
          )}
          <Input id="dp-notes" label="Ghi chú" value={f.notes} onChange={(e) => ed.set({ notes: e.target.value })} />
        </div>
      )}
    >
      {p.dependents.length === 0 ? (
        <p className="text-sm text-slate-500">Chưa có người thân / người phụ thuộc.</p>
      ) : (
        <>
          {taxCount > 0 && <p className="mb-1 text-xs text-slate-500">{taxCount} người phụ thuộc đăng ký giảm trừ gia cảnh</p>}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {p.dependents.map((d) => (
              <li key={d.id} className="flex items-start gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-800 dark:text-slate-100">
                    {d.fullName} <span className="font-normal text-slate-500">· {d.relationshipLabel}</span>
                    {d.isTaxDependent && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">Giảm trừ</span>}
                  </div>
                  <div className="text-slate-500">
                    {[d.dateOfBirth && `Sinh ${formatDate(d.dateOfBirth)}`, d.citizenId && `CCCD ${d.citizenId}`, d.phoneNumber,
                      d.isTaxDependent && d.taxDependentFrom && `giảm trừ từ ${formatDate(d.taxDependentFrom)}${d.taxDependentTo ? ` đến ${formatDate(d.taxDependentTo)}` : ''}`]
                      .filter(Boolean).join(' · ') || '—'}
                  </div>
                </div>
                <RowActions canEdit={p.canEdit} label={d.fullName} onEdit={() => ed.start(d)} deleting={remove.isPending}
                  onDelete={() => confirm.ask(d.fullName, () => remove.mutate(d.id))} />
              </li>
            ))}
          </ul>
        </>
      )}
    </ProfileCard>
    </>
  );
};

// ---------------------------------------------------------------------------- Trình độ

interface EducationForm { level: EducationLevel; title: string; major: string; school: string; graduationYear: string; classification: string; isHighest: boolean }

const EducationCard: React.FC<{ p: EmployeeProfile }> = ({ p }) => {
  const ed = useListEditor<ProfileEducation, EducationForm>((x) => ({
    level: x?.level ?? 'BACHELOR', title: x?.title ?? '', major: x?.major ?? '', school: x?.school ?? '',
    graduationYear: x?.graduationYear ? String(x.graduationYear) : '', classification: x?.classification ?? '', isHighest: x?.isHighest ?? p.educations.length === 0,
  }));
  const f = ed.editing?.form;
  const year = f?.graduationYear ? Number(f.graduationYear) : null;
  const error = !f ? null
    : !f.title.trim() && !f.major.trim() && !f.school.trim() ? 'Nhập tên bằng / chứng chỉ, chuyên ngành hoặc nơi đào tạo.'
    : year != null && (year < 1950 || year > new Date().getFullYear() + 1) ? 'Năm tốt nghiệp không hợp lệ.' : null;
  const save = useProfileMutation(p.employeeId, () => hrmProfileService.saveEducation(p.employeeId, ed.editing!.id, {
    level: f!.level, title: f!.title.trim() || null, major: f!.major.trim() || null, school: f!.school.trim() || null,
    graduationYear: year, classification: f!.classification.trim() || null, isHighest: f!.isHighest, rowVersionBase64: p.rowVersionBase64,
  }), 'Đã lưu trình độ.');
  const remove = useProfileMutation(p.employeeId, (id: string) => hrmProfileService.deleteEducation(p.employeeId, id, p.rowVersionBase64), 'Đã xóa trình độ.');
  const confirm = useConfirmDelete();

  return (
    <>
    {confirm.dialog}
    <ProfileCard
      title="Trình độ" icon={<GraduationCap className="h-4 w-4 text-blue-600" />} history={h(p, 'education')}
      editing={Boolean(ed.editing)} onCancel={ed.stop} onSave={() => save.mutate(undefined, { onSuccess: ed.stop })} saving={save.isPending} saveBlockedReason={error}
      headerAction={p.canEdit && <Button variant="ghost" size="sm" onClick={() => ed.start()} className="gap-1"><Plus className="h-4 w-4" /> Thêm</Button>}
      editor={f && (
        <div className="space-y-3">
          <ChoiceButtons label="Trình độ" value={f.level} options={EDUCATION_LEVEL_OPTIONS} onChange={(v) => ed.set({ level: v })} />
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input id="ed-title" label={f.level === 'CERTIFICATE' ? 'Tên chứng chỉ' : 'Tên bằng'} value={f.title} onChange={(e) => ed.set({ title: e.target.value })}
              placeholder={f.level === 'CERTIFICATE' ? 'TOPIK 5, JLPT N2, IELTS 6.5…' : 'Cử nhân Ngôn ngữ Hàn'} autoFocus />
            <Input id="ed-major" label="Chuyên ngành" value={f.major} onChange={(e) => ed.set({ major: e.target.value })} />
            <Input id="ed-school" label="Nơi đào tạo / cấp" value={f.school} onChange={(e) => ed.set({ school: e.target.value })} />
            <div className={`${FORM_GRID} grid-cols-2`}>
              <Input id="ed-year" label="Năm" inputMode="numeric" value={f.graduationYear} onChange={(e) => ed.set({ graduationYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
              <Input id="ed-class" label="Xếp loại" value={f.classification} onChange={(e) => ed.set({ classification: e.target.value })} placeholder="Khá, Giỏi…" />
            </div>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={f.isHighest} onCheckedChange={(v) => ed.set({ isHighest: v })} aria-label="Trình độ cao nhất" />
            Trình độ cao nhất
          </label>
        </div>
      )}
    >
      {p.educations.length === 0 ? (
        <p className="text-sm text-slate-500">Chưa có thông tin trình độ.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {p.educations.map((x) => (
            <li key={x.id} className="flex items-start gap-3 py-2 text-sm">
              <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <div className="font-medium text-slate-800 dark:text-slate-100">
                  {x.levelLabel}{x.title ? ` · ${x.title}` : ''}
                  {x.isHighest && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900">Cao nhất</span>}
                </div>
                <div className="text-slate-500">{[x.major, x.school, x.graduationYear, x.classification && `loại ${x.classification}`].filter(Boolean).join(' · ') || '—'}</div>
              </div>
              <RowActions canEdit={p.canEdit} label={x.levelLabel} onEdit={() => ed.start(x)} deleting={remove.isPending}
                onDelete={() => confirm.ask(`trình độ ${x.levelLabel}`, () => remove.mutate(x.id))} />
            </li>
          ))}
        </ul>
      )}
    </ProfileCard>
    </>
  );
};
