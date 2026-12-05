import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, User, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

import { Button, SideDrawer } from '@/components/common';
import { BlockSkeleton } from '@/components/common/QueryState';
import { employeeService } from '@/services/employeeService';
import { enterToNext } from '@/lib/enterToNext';
import { useHasPermission } from '@/hooks/usePermission';
import {
  DUPLICATE_ERROR_CODES,
  DuplicateMatchesPanel,
  evaluateDuplicateGate,
  useDuplicateCheck,
  type DuplicateMatch,
  type DuplicateResolutionState,
} from '@/features/party-duplicates';
import { fieldId, sectionId } from './onboarding/FormSection';
import { PersonalStep } from './onboarding/PersonalStep';
import { WorkStep } from './onboarding/WorkStep';
import { useOnboardingDraft } from './onboarding/useOnboardingDraft';
import { useOnboardingLookups } from './onboarding/useOnboardingLookups';
import {
  buildOnboardRequest, contractEndDate, draftDisplayName, firstErrorPart, initialForm, isMeaningful, serializeDraft,
  syncStatusWithContract, validatePersonal, validateScreen2,
  type FieldErrors, type OnboardingForm, type PersonalForm, type SelectedExistingPerson,
} from './onboarding/onboardingForm';

interface EmployeeOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Tiếp nhận xong (hoặc chọn mở hồ sơ nhân sự đang làm từ kết quả trùng). */
  onSuccess: (employeeId: string) => void;
  /** Mở lại một bản nháp đã lưu (UX-08). */
  draftId?: string | null;
}

const EMPTY_DUP: DuplicateResolutionState = { ignoredPartyIds: [], reason: '' };
const SCREENS = [
  { screen: 1 as const, label: 'Lý lịch & kiểm tra trùng', icon: User },
  { screen: 2 as const, label: 'Công việc · hợp đồng · lương', icon: Building2 },
];

const splitFullName = (fullName: string) => {
  const parts = fullName.trim().split(/\s+/);
  return { lastName: parts.slice(0, -1).join(' '), firstName: parts[parts.length - 1] ?? '' };
};

/**
 * Tiếp nhận nhân sự 2 màn (HRM-EMP-001 mục 9.3, UX-02):
 * màn 1 lý lịch + kiểm tra trùng, màn 2 công việc · hợp đồng · lương · nhận lead. Tự lưu nháp (UX-08).
 */
export const EmployeeOnboardingModal: React.FC<EmployeeOnboardingModalProps> = ({ isOpen, onClose, onSuccess, draftId = null }) => {
  const queryClient = useQueryClient();
  const [screen, setScreen] = useState<1 | 2>(1);
  const [form, setForm] = useState<OnboardingForm>(() => initialForm());
  const [selectedPerson, setSelectedPerson] = useState<SelectedExistingPerson | null>(null);
  const [dupState, setDupState] = useState<DuplicateResolutionState>(EMPTY_DUP);
  /** Lỗi chỉ hiện sau lần bấm "Tiếp theo" / "Hoàn tất" đầu tiên của từng màn. */
  const [showErrors, setShowErrors] = useState<{ 1: boolean; 2: boolean }>({ 1: false, 2: false });
  const [submitting, setSubmitting] = useState(false);

  const rehire = selectedPerson?.mode === 'rehire';
  const canEditPii = useHasPermission('hrm.employee.pii.edit');
  const lookups = useOnboardingLookups(form.work, isOpen, rehire ? selectedPerson?.employeeId ?? undefined : undefined);
  const { codePreview, legalEntities, contractTypes, employeeStatusOptions, employmentTypeOptions, suggestedManager, positionIsFull, payComponents } = lookups;
  const codeIsGenerated = Boolean(codePreview?.hasRule && !codePreview.allowEditOnCreate);

  // ------------------------------------------------------------------ Kiểm tra trùng (mục 3.3)
  const p = form.personal;
  const duplicateCheck = useDuplicateCheck(
    { idNumber: p.citizenId, fullName: `${p.lastName} ${p.firstName}`, dateOfBirth: p.dateOfBirth, phone: p.phoneNumber, email: p.email },
    { context: 'HRM_ONBOARD', legalEntityId: form.work.legalEntityId, excludePartyId: selectedPerson?.partyId, enabled: isOpen }
  );
  const duplicateMatches: DuplicateMatch[] = useMemo(
    () => (duplicateCheck.data?.matches ?? []).filter((m) => m.partyId !== selectedPerson?.partyId),
    [duplicateCheck.data, selectedPerson?.partyId]
  );
  const duplicateGate = evaluateDuplicateGate(duplicateMatches, dupState);

  const chooseExisting = (match: DuplicateMatch, mode: 'existing' | 'rehire') => {
    const { lastName, firstName } = splitFullName(match.fullName);
    setSelectedPerson({
      mode,
      partyId: match.partyId,
      fullName: match.fullName,
      groupLabel: mode === 'rehire' ? 'Nhân sự đã nghỉ' : match.group === 'Student' ? 'Học viên' : 'Người đã có trong hệ thống',
      employeeId: match.employeeId,
      employeeCode: match.employeeCode,
    });
    setPersonal({
      lastName: lastName || p.lastName,
      firstName: firstName || p.firstName,
      dateOfBirth: match.dateOfBirth ? match.dateOfBirth.split('T')[0] : p.dateOfBirth,
    });
    setDupState((prev) => ({ ...prev, ignoredPartyIds: prev.ignoredPartyIds.filter((id) => id !== match.partyId) }));
  };

  // ------------------------------------------------------------------ Lỗi
  const validationCtx = {
    codeRequired: !selectedPerson?.employeeCode && !codePreview?.hasRule,
    duplicateBlockedMessage: duplicateGate.blocked ? duplicateGate.message ?? 'Hãy xử lý các kết quả trùng trước khi đi tiếp.' : null,
    positionIsFull,
    payComponents,
  };
  const errors1 = validatePersonal(form.personal, validationCtx);
  const errors2 = validateScreen2(form, validationCtx);
  const visibleErrors: FieldErrors = screen === 1 ? (showErrors[1] ? errors1 : {}) : showErrors[2] ? errors2 : {};

  // ------------------------------------------------------------------ Bản nháp (UX-08)
  const snapshot = useMemo(
    () => serializeDraft({ screen, form, selectedPerson, dupState }),
    [screen, form, selectedPerson, dupState]
  );
  const draft = useOnboardingDraft({
    draftId,
    enabled: isOpen,
    snapshot,
    meaningful: isMeaningful(form.personal),
    displayName: draftDisplayName(form.personal),
    legalEntityId: form.work.legalEntityId,
    paused: submitting,
    onLoaded: (d) => {
      setForm(d.form);
      setSelectedPerson(d.selectedPerson);
      setDupState(d.dupState);
      setScreen(d.screen);
    },
  });

  // ------------------------------------------------------------------ Giá trị gợi ý theo danh mục
  const setPersonal = (patch: Partial<PersonalForm>) => setForm((f) => ({ ...f, personal: { ...f.personal, ...patch } }));

  // Pháp nhân mặc định: pháp nhân đầu tiên người dùng được xem
  useEffect(() => {
    if (draft.loaded && legalEntities.length > 0 && !form.work.legalEntityId) {
      setForm((f) => (f.work.legalEntityId ? f : { ...f, work: { ...f.work, legalEntityId: legalEntities[0].id } }));
    }
  }, [draft.loaded, legalEntities, form.work.legalEntityId]);

  // Quản lý trực tiếp: tự điền người giữ chức vụ cấp trên nếu chưa chọn ai
  useEffect(() => {
    const managerId = suggestedManager?.employeeId;
    if (managerId) {
      setForm((f) => (f.work.directManagerEmployeeId ? f : { ...f, work: { ...f.work, directManagerEmployeeId: managerId } }));
    }
  }, [suggestedManager?.employeeId]);

  // Đồng bộ giá trị mặc định Trạng thái & Hình thức làm việc theo danh mục /hrm/setup khi đã tải xong
  useEffect(() => {
    if (!draft.loaded || employeeStatusOptions.length === 0) return;
    setForm((f) => {
      if (employeeStatusOptions.some((o) => o.value === f.work.status)) return f;
      return { ...f, work: { ...f.work, status: employeeStatusOptions[0].value } };
    });
  }, [draft.loaded, employeeStatusOptions]);

  useEffect(() => {
    if (!draft.loaded || employmentTypeOptions.length === 0) return;
    setForm((f) => {
      if (employmentTypeOptions.some((o) => String(o.value) === f.work.employmentType)) return f;
      return { ...f, work: { ...f.work, employmentType: String(employmentTypeOptions[0].value) } };
    });
  }, [draft.loaded, employmentTypeOptions]);

  // Loại HĐ chưa có trong danh mục của pháp nhân → chọn loại thử việc (hoặc loại đầu tiên) và tính lại ngày hết hạn
  useEffect(() => {
    if (!draft.loaded || contractTypes.length === 0) return;
    setForm((f) => {
      if (contractTypes.some((t) => t.code === f.contract.contractType)) return f;
      const type = contractTypes.find((t) => t.isProbation) ?? contractTypes[0];
      return {
        ...f,
        contract: { ...f.contract, contractType: type.code, effectiveTo: contractEndDate(type, f.contract.effectiveFrom) },
        work: syncStatusWithContract(f.work, type),
      };
    });
  }, [draft.loaded, contractTypes]);

  // Bấm "Tiếp theo" khi đang chờ ngừng gõ / đang kiểm tra trùng: kết quả trên màn có thể là của dữ liệu cũ
  // → chờ kiểm tra xong rồi mới quyết định đi tiếp (BUG-11).
  const [nextWhenChecked, setNextWhenChecked] = useState(false);
  const goNextRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!nextWhenChecked || duplicateCheck.isChecking) return;
    setNextWhenChecked(false);
    goNextRef.current();
  }, [nextWhenChecked, duplicateCheck.isChecking]);

  if (!isOpen) return null;

  // ------------------------------------------------------------------ Điều hướng
  /** Cuộn tới và focus ô lỗi đầu tiên. */
  const revealFirstError = (errors: FieldErrors) => {
    const part = firstErrorPart(errors);
    const firstKey = Object.keys(errors).find((k) => k.startsWith(`${part}.`));
    window.requestAnimationFrame(() => {
      const field = firstKey ? document.getElementById(fieldId(firstKey)) : null;
      const target = field ?? (part ? document.getElementById(sectionId(part)) : null);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (field && 'focus' in field) (field as HTMLElement).focus({ preventScroll: true });
    });
  };

  const reportErrors = (errors: FieldErrors) => {
    const count = Object.keys(errors).length;
    toast.error(count === 1 ? Object.values(errors)[0] : `Còn ${count} ô cần sửa — xem các ô báo đỏ.`);
    revealFirstError(errors);
  };

  const goNext = () => {
    if (duplicateCheck.isChecking) {
      setNextWhenChecked(true);
      return;
    }
    setShowErrors((s) => ({ ...s, 1: true }));
    if (Object.keys(errors1).length) return reportErrors(errors1);
    setScreen(2);
  };
  goNextRef.current = goNext;

  const handleClose = () => {
    if (submitting) return;
    draft.saveOnClose();
    onClose();
  };

  const submit = async () => {
    if (Object.keys(errors1).length) {
      setShowErrors({ 1: true, 2: true });
      setScreen(1);
      return reportErrors(errors1);
    }
    setShowErrors((s) => ({ ...s, 2: true }));
    if (Object.keys(errors2).length) return reportErrors(errors2);

    setSubmitting(true);
    try {
      const request = buildOnboardRequest(form, { selectedPerson, dupState, codeIsGenerated, positionIsFull, payComponents, canEditPii });
      const res = await employeeService.onboard(request);
      draft.finish();
      const name = `${p.lastName} ${p.firstName}`.trim();
      toast.success(rehire ? `Đã tái tuyển dụng ${name}.` : `Đã tiếp nhận ${name}.`);
      for (const key of ['employee-code-preview', 'employees', 'hrm-enterprise-contracts', 'hrm-enterprise-compensation', 'hrm-enterprise-events']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      onClose();
      onSuccess(res.id);
    } catch (err: any) {
      if (DUPLICATE_ERROR_CODES.has(err?.code)) {
        // Có người vừa được tạo trùng trong lúc nhập — quay lại màn 1 để xử lý kết quả trùng mới.
        setScreen(1);
        queryClient.invalidateQueries({ queryKey: ['party-duplicate-check'] });
      }
      toast.error(err?.response?.data?.message || err?.message || 'Không tiếp nhận được nhân sự.');
    } finally {
      setSubmitting(false);
    }
  };

  const codeLabel = rehire
    ? selectedPerson?.employeeCode ?? ''
    : codeIsGenerated || !p.employeeCode.trim()
      ? codePreview?.nextCode ?? 'mã tự cấp'
      : p.employeeCode.trim().toUpperCase();

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={handleClose}
      title={rehire ? 'Tái tuyển dụng' : 'Tiếp nhận nhân sự'}
      subtitle={draft.status || 'Tự lưu nháp khi đang nhập — đóng nhầm không mất dữ liệu.'}
      icon={<UserPlus className="h-4 w-4" />}
      bodyClassName="flex flex-1 flex-col overflow-hidden bg-slate-50/60 p-0 dark:bg-slate-950"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {screen === 2 && (
              <Button variant="outline" onClick={() => setScreen(1)} disabled={submitting} className="gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5" /> Quay lại
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => void draft.save(false)}
              disabled={submitting || draft.saving || !isMeaningful(form.personal)}
              title="Lưu lại để làm tiếp sau (chỉ bạn thấy)"
            >
              Lưu nháp
            </Button>
            <Button variant="outline" onClick={handleClose} disabled={submitting}>
              Đóng
            </Button>
            {screen === 1 ? (
              <Button onClick={goNext} isLoading={nextWhenChecked} className="gap-1.5">
                Tiếp theo <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button onClick={submit} disabled={submitting} className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? 'Đang lưu…' : rehire ? 'Hoàn tất tái tuyển dụng' : 'Hoàn tất tiếp nhận'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <nav aria-label="Các màn tiếp nhận" className="shrink-0 border-b border-slate-200 bg-white px-4 py-2.5 short:py-2 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
        <ol className="flex w-full items-center gap-2">
          {SCREENS.map((s, i) => {
            const Icon = s.icon;
            const done = screen > s.screen;
            const current = screen === s.screen;
            return (
              <React.Fragment key={s.screen}>
                <li>
                  <button
                    type="button"
                    disabled={!done || submitting}
                    onClick={() => setScreen(s.screen)}
                    aria-current={current ? 'step' : undefined}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium transition ${
                      current ? 'text-blue-700 dark:text-sky-300' : done ? 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer' : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-md ${
                        current ? 'bg-blue-600 text-white' : done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                      }`}
                    >
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                    </span>
                    {s.label}
                  </button>
                </li>
                {i < SCREENS.length - 1 && (
                  <li aria-hidden className={`h-0.5 flex-1 rounded-full ${done ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'}`} />
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </nav>

      <div className="flex-1 overflow-y-auto p-3 text-sm text-slate-700 dark:text-slate-200 sm:p-4" onKeyDown={enterToNext}>
        <div className="w-full min-w-0">
          {!draft.loaded ? (
            <BlockSkeleton blocks={3} />
          ) : screen === 1 ? (
            <PersonalStep
              value={form.personal}
              onChange={setPersonal}
              errors={visibleErrors}
              codePreview={codePreview}
              codeIsGenerated={codeIsGenerated}
              selectedPerson={selectedPerson}
              onClearSelectedPerson={() => setSelectedPerson(null)}
              canEditPii={canEditPii}
              duplicatePanel={
                <DuplicateMatchesPanel
                  matches={duplicateMatches}
                  isChecking={duplicateCheck.isChecking}
                  state={dupState}
                  onChange={setDupState}
                  onUseExisting={(m) => chooseExisting(m, 'existing')}
                  onRehire={(m) => chooseExisting(m, 'rehire')}
                  onOpenEmployee={(m) => {
                    if (!m.employeeId) return;
                    onClose();
                    onSuccess(m.employeeId);
                  }}
                />
              }
            />
          ) : (
            <WorkStep form={form} update={setForm} errors={visibleErrors} lookups={lookups} codeLabel={codeLabel} canEditPii={canEditPii} />
          )}
        </div>
      </div>
    </SideDrawer>
  );
};
