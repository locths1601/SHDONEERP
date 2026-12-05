import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  GraduationCap,
  MapPin,
  Paperclip,
  RefreshCw,
  Save,
  ShieldAlert,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import type { FieldErrors } from 'react-hook-form';
import {
  SideDrawer,
  Button,
  Tabs,
  type TabItem,
  Skeleton,
  ConfirmDialog,
  CustomSelect,
  type SelectOption,
} from '@/components/common';
import { legalEntityService } from '../../organization/services/legalEntityService';
import { branchService } from '../../organization/services/branchService';
import type { LegalEntityOption } from '../../organization/businessUnits';
import type { BranchOption } from '../../organization/branches';
import {
  STUDENT_DIRECTORY_QUERY_KEY,
  useCreateStudent,
  useStudentDirectoryDetail,
  useStudentDirectoryDocuments,
  useUpdateStudent,
  isStudentConcurrencyConflict,
  isStudentForbidden,
} from '../hooks/useStudentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';
import {
  StudentProfileFormProvider,
  StudentIdentitySection,
  useStudentProfileForm,
  countTabErrors,
  type StudentProfileFormValues,
} from './StudentProfileForm';
import { StudentEducationSection } from './StudentEducationSection';
import { StudentAddressSection } from './StudentAddressSection';
import { StudentEmergencyContactSection } from './StudentEmergencyContactSection';
import { StudentCareSection } from './StudentCareSection';
import { StudentDocumentsSection } from './StudentDocumentsSection';
import { StudentAspirationAndStaffSection } from './StudentAspirationAndStaffSection';
import { StudentFamilyFinanceSection } from './StudentFamilyFinanceSection';
import { DynamicFieldRenderer } from '../../systemForms/components/DynamicFieldRenderer';
import { HeartHandshake } from 'lucide-react';
import type { StudentProfileRequest } from '../types/studentDirectory';
import { detailToFormValues, toPayload } from './studentProfileMapping';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';

type StudentDrawerTab = 'general' | 'education' | 'address_contact' | 'family_finance' | 'documents';

/** Section phạm vi quản lý (Pháp nhân / Đơn vị kinh doanh / Cơ sở đào tạo). */
const StudentScopeSection: React.FC<{ isEditing?: boolean }> = ({ isEditing }) => {
  const { errors, watch, setValue } = useStudentProfileForm();

  const legalEntityId = watch('legalEntityId') || '';
  const branchId = watch('branchId') || '';
  const businessUnitId = watch('businessUnitId') || '';

  const legalEntitiesQuery = useQuery({
    queryKey: ['student-directory', 'legal-entity-lookup'],
    queryFn: () => legalEntityService.getLookup(),
    staleTime: 1000 * 60 * 5,
  });

  // Auto-select the first available Legal Entity in Create mode if none is selected
  useEffect(() => {
    if (!isEditing && !legalEntityId && legalEntitiesQuery.data && legalEntitiesQuery.data.length > 0) {
      setValue('legalEntityId', legalEntitiesQuery.data[0].id, {
        shouldDirty: false,
        shouldValidate: false,
      });
    }
  }, [isEditing, legalEntityId, legalEntitiesQuery.data, setValue]);

  const branchesQuery = useQuery({
    queryKey: ['student-directory', 'branch-lookup', legalEntityId],
    queryFn: () => branchService.getLookup(legalEntityId || undefined),
    enabled: Boolean(legalEntityId),
    staleTime: 1000 * 60 * 5,
  });

  const businessUnitsQuery = useQuery({
    queryKey: ['student-directory', 'business-unit-lookup', legalEntityId],
    queryFn: () => branchService.getBusinessUnits(legalEntityId || undefined),
    enabled: Boolean(legalEntityId),
    staleTime: 1000 * 60 * 5,
  });

  const legalEntityOptions: SelectOption[] = useMemo(
    () =>
      (legalEntitiesQuery.data ?? []).map((item: LegalEntityOption) => ({
        value: item.id,
        label: item.name,
        sublabel: item.code,
      })),
    [legalEntitiesQuery.data]
  );

  const branchOptions: SelectOption[] = useMemo(
    () =>
      (branchesQuery.data ?? []).map((item: BranchOption) => ({
        value: item.id,
        label: item.name,
        sublabel: item.code,
      })),
    [branchesQuery.data]
  );

  const businessUnitOptions: SelectOption[] = useMemo(
    () =>
      (businessUnitsQuery.data?.items ?? []).map((item) => ({
        value: item.id,
        label: item.name,
        sublabel: item.code,
      })),
    [businessUnitsQuery.data]
  );

  return (
    <div className={FORM_SECTION}>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
        <Building2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />
        <span>Phạm vi & Đơn vị trực thuộc</span>
      </div>

      <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-3')}>
        <CustomSelect
          label="Pháp nhân quản lý"
          required
          options={legalEntityOptions}
          value={legalEntityId || null}
          onChange={(value) => {
            setValue('legalEntityId', value || '', { shouldDirty: true, shouldValidate: true });
            setValue('businessUnitId', '', { shouldDirty: true });
            setValue('branchId', '', { shouldDirty: true });
          }}
          placeholder={legalEntitiesQuery.isLoading ? 'Đang tải pháp nhân...' : 'Chọn pháp nhân'}
          disabled={legalEntitiesQuery.isLoading}
          searchable
          error={errors.legalEntityId?.message}
        />

        <CustomSelect
          label="Đơn vị kinh doanh"
          options={businessUnitOptions}
          value={businessUnitId || null}
          onChange={(value) => {
            setValue('businessUnitId', value || '', { shouldDirty: true });
            setValue('branchId', '', { shouldDirty: true });
          }}
          placeholder={!legalEntityId ? 'Chọn pháp nhân trước' : 'Chọn đơn vị kinh doanh'}
          disabled={!legalEntityId || businessUnitsQuery.isLoading}
          searchable
          isClearable
          error={errors.businessUnitId?.message}
        />

        <CustomSelect
          label="Cơ sở (Campus đào tạo)"
          options={branchOptions}
          value={branchId || null}
          onChange={(value) => setValue('branchId', value || '', { shouldDirty: true })}
          placeholder={!legalEntityId ? 'Chọn pháp nhân trước' : 'Chọn cơ sở'}
          disabled={!legalEntityId || branchesQuery.isLoading}
          searchable
          isClearable
          error={errors.branchId?.message}
        />
      </div>
    </div>
  );
};

interface StudentProfileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** null = tạo mới; có giá trị = sửa hồ sơ đã tồn tại. */
  partyId?: string | null;
  /** Mặc định chọn pháp nhân khi tạo mới. */
  defaultLegalEntityId?: string;
  onSaved?: () => void;
}

/**
 * Component bên trong Drawer lắng nghe form state (errors, isDirty) để cập nhật Tab badges và Footer.
 * Giữ tất cả các tab section luôn được mount (dùng CSS display `block`/`hidden`) để:
 * 1) Chuyển tab tức thì (< 5ms), không fetch lại MasterData/Geography
 * 2) Không bao giờ làm mất DOM ref của React Hook Form ở các tab ẩn
 */
interface FormTabHostProps {
  activeTab: StudentDrawerTab;
  partyId?: string | null;
  isEditing: boolean;
  avatarUrl?: string | null;
  studentName?: string | null;
  studentCode?: string | null;
  onAvatarUpdated?: () => void;
  pendingAvatarUrl?: string | null;
  onPendingAvatarChange?: (file: File | null) => void;
  onDirtyChange: (isDirty: boolean) => void;
  onErrorOccurred: (errors: FieldErrors<StudentProfileFormValues>) => void;
}

const FormTabHost: React.FC<FormTabHostProps> = ({
  activeTab,
  partyId,
  isEditing,
  avatarUrl,
  studentName,
  studentCode,
  onAvatarUpdated,
  pendingAvatarUrl,
  onPendingAvatarChange,
  onDirtyChange,
  onErrorOccurred,
}) => {
  const { isDirty, errors, watch, setValue } = useStudentProfileForm();
  const customFields: Record<string, unknown> = watch('customFields') || {};

  const handleCustomFieldChange = (fieldCode: string, val: unknown) => {
    setValue('customFields', { ...customFields, [fieldCode]: val }, { shouldDirty: true });
  };

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    onErrorOccurred(errors);
  }, [errors, onErrorOccurred]);

  return (
    <div className="pt-1">
      <div className={activeTab === 'general' ? 'space-y-3 block' : 'hidden'}>
        <StudentIdentitySection
          partyId={partyId}
          isEditing={isEditing}
          avatarUrl={avatarUrl}
          studentName={studentName}
          studentCode={studentCode}
          onAvatarUpdated={onAvatarUpdated}
          pendingAvatarUrl={pendingAvatarUrl}
          onPendingAvatarChange={onPendingAvatarChange}
        />
        <StudentScopeSection isEditing={isEditing} />
        <StudentAspirationAndStaffSection />

        {/* Dynamic Fields for General section */}
        <DynamicFieldRenderer
          formCode="STUDENT_PROFILE"
          sectionKey="GENERAL"
          values={customFields}
          onChange={handleCustomFieldChange}
          showCardWrapper
        />
        <DynamicFieldRenderer
          formCode="STUDENT_PROFILE"
          sectionKey="GENERAL_EXTRA"
          values={customFields}
          onChange={handleCustomFieldChange}
          showCardWrapper
        />
      </div>

      <div className={activeTab === 'education' ? 'space-y-3 block' : 'hidden'}>
        <StudentEducationSection />
        <DynamicFieldRenderer
          formCode="STUDENT_PROFILE"
          sectionKey="EDUCATION"
          values={customFields}
          onChange={handleCustomFieldChange}
          showCardWrapper
        />
      </div>

      <div className={activeTab === 'address_contact' ? 'space-y-3 block' : 'hidden'}>
        <StudentAddressSection />
        <StudentEmergencyContactSection />
        <StudentCareSection />
        <DynamicFieldRenderer
          formCode="STUDENT_PROFILE"
          sectionKey="ADDRESS_CONTACT"
          values={customFields}
          onChange={handleCustomFieldChange}
          showCardWrapper
        />
      </div>

      <div className={activeTab === 'family_finance' ? 'space-y-3 block' : 'hidden'}>
        <StudentFamilyFinanceSection />
        <DynamicFieldRenderer
          formCode="STUDENT_PROFILE"
          sectionKey="FAMILY_FINANCE"
          values={customFields}
          onChange={handleCustomFieldChange}
          showCardWrapper
        />
      </div>

      <div className={activeTab === 'documents' ? 'space-y-3 block' : 'hidden'}>
        <StudentDocumentsSection partyId={partyId ?? null} canManage />
      </div>
    </div>
  );
};

/**
 * Drawer chi tiết / nhập hồ sơ học viên (STUDENT-DIR-01).
 *
 * Tối ưu theo chuẩn UX Enterprise:
 * - 4 Tab không gian làm việc nhất quán, sticky ở đỉnh vùng cuộn và giữ state khi chuyển tab.
 * - Sticky footer với cảnh báo dirty state.
 * - Nhận diện lỗi theo tab và tự động chuyển tab + focus ô lỗi đầu tiên khi submit lỗi.
 * - Hộp thoại cảnh báo rời đi khi có thay đổi chưa lưu (Unsaved changes guard).
 * - Xử lý xung đột phiên bản (409) và quyền hạn (403).
 */
export const StudentProfileDrawer: React.FC<StudentProfileDrawerProps> = ({
  isOpen,
  onClose,
  partyId,
  defaultLegalEntityId,
  onSaved,
}) => {
  const isEditing = Boolean(partyId);
  const [activeTab, setActiveTab] = useState<StudentDrawerTab>('general');
  const tabsBarRef = useRef<HTMLDivElement>(null);

  // Đổi tab thì cuộn về đầu nội dung (tránh mở tab mới ở giữa trang do giữ vị trí cuộn của tab cũ)
  useEffect(() => {
    const scroller = tabsBarRef.current?.closest('.overflow-y-auto');
    if (scroller) scroller.scrollTop = 0;
  }, [activeTab]);
  const queryClient = useQueryClient();
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [formErrors, setFormErrors] = useState<FieldErrors<StudentProfileFormValues>>({});
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarUrl, setPendingAvatarUrl] = useState<string | null>(null);
  const [isUploadingPendingAvatar, setIsUploadingPendingAvatar] = useState(false);
  const pendingPreviewRef = useRef<string | null>(null);

  const clearPendingAvatar = useCallback(() => {
    if (pendingPreviewRef.current) {
      URL.revokeObjectURL(pendingPreviewRef.current);
      pendingPreviewRef.current = null;
    }
    setPendingAvatarFile(null);
    setPendingAvatarUrl(null);
  }, []);

  const handlePendingAvatarChange = useCallback(
    (file: File | null) => {
      if (pendingPreviewRef.current) {
        URL.revokeObjectURL(pendingPreviewRef.current);
        pendingPreviewRef.current = null;
      }
      if (!file) {
        setPendingAvatarFile(null);
        setPendingAvatarUrl(null);
        return;
      }
      const previewUrl = URL.createObjectURL(file);
      pendingPreviewRef.current = previewUrl;
      setPendingAvatarFile(file);
      setPendingAvatarUrl(previewUrl);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (pendingPreviewRef.current) {
        URL.revokeObjectURL(pendingPreviewRef.current);
        pendingPreviewRef.current = null;
      }
    };
  }, []);

  const detailQuery = useStudentDirectoryDetail(isEditing ? (partyId ?? null) : null);
  const documentsQuery = useStudentDirectoryDocuments(isEditing ? (partyId ?? null) : null);
  const createMutation = useCreateStudent();
  const updateMutation = useUpdateStudent();

  const detail = detailQuery.data;

  const defaultValues = useMemo<Partial<StudentProfileFormValues>>(() => {
    if (!isEditing || !detail) {
      return {
        legalEntityId: defaultLegalEntityId ?? '',
        permanentAddress: { provinceUnitId: '', wardUnitId: '', detail: '' },
        temporaryAddress: { provinceUnitId: '', wardUnitId: '', detail: '' },
      };
    }

    return detailToFormValues(detail);
  }, [detail, isEditing, defaultLegalEntityId]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('general');
      setConflictMessage(null);
      setFormDirty(false);
      setFormErrors({});
      clearPendingAvatar();
    }
  }, [isOpen, partyId, clearPendingAvatar]);

  const hasUnsavedChanges = formDirty || Boolean(pendingAvatarFile);

  const handleRequestClose = () => {
    if (hasUnsavedChanges) {
      setConfirmCloseOpen(true);
    } else {
      onClose();
    }
  };

  const handleSubmit = async (values: StudentProfileFormValues) => {
    setConflictMessage(null);

    try {
      if (isEditing && partyId) {
        await updateMutation.mutateAsync({
          partyId,
          payload: toPayload(values, detail?.rowVersion) as StudentProfileRequest & {
            rowVersion: string;
          },
        });
      } else {
        const createdPartyId = await createMutation.mutateAsync(toPayload(values));
        if (pendingAvatarFile && createdPartyId) {
          setIsUploadingPendingAvatar(true);
          try {
            await studentDirectoryService.uploadAvatar(createdPartyId, pendingAvatarFile);
            queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
            queryClient.invalidateQueries({ queryKey: ['students-paged'] });
          } catch (avatarErr: unknown) {
            toast.warning(
              `Đã tạo hồ sơ học viên, nhưng tải ảnh đại diện chưa thành công: ${
                (avatarErr as { message?: string } | null)?.message || 'Vui lòng tải lại ảnh khi chỉnh sửa.'
              }`
            );
          } finally {
            setIsUploadingPendingAvatar(false);
          }
        }
      }

      clearPendingAvatar();
      setFormDirty(false);
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      if (isStudentConcurrencyConflict(err)) {
        // Giữ nguyên dữ liệu đang nhập: KHÔNG tự tải lại (form được key theo rowVersion — tải lại sẽ dựng lại form
        // và xoá thay đổi của người dùng). Người dùng chủ động bấm "Tải lại phiên bản mới nhất" khi đã đối chiếu xong.
        setConflictMessage(
          'Dữ liệu học viên đã bị thay đổi bởi người dùng khác trong hệ thống. Toàn bộ thông tin bạn vừa nhập vẫn được giữ nguyên - vui lòng tải lại phiên bản mới để đối chiếu.'
        );
        return;
      }
      if (isStudentForbidden(err)) {
        toast.error('Bạn không có quyền cập nhật hồ sơ trong phạm vi pháp nhân/cơ sở này.');
        return;
      }
    }
  };

  const handleFormError = (errors: FieldErrors<StudentProfileFormValues>) => {
    setFormErrors(errors);

    // Tự động nhảy sang tab đầu tiên có lỗi
    const generalCount = countTabErrors('general', errors);
    const eduCount = countTabErrors('education', errors);
    const addrCount = countTabErrors('address_contact', errors);

    const famCount = countTabErrors('family_finance', errors);

    if (generalCount > 0) {
      setActiveTab('general');
    } else if (eduCount > 0) {
      setActiveTab('education');
    } else if (addrCount > 0) {
      setActiveTab('address_contact');
    } else if (famCount > 0) {
      setActiveTab('family_finance');
    }

    toast.error('Thông tin hồ sơ chưa hợp lệ. Vui lòng kiểm tra các trường bị báo đỏ.');

    // Tự động focus ô nhập liệu lỗi đầu tiên sau khi chuyển tab
    setTimeout(() => {
      const firstInvalid = document.querySelector<HTMLElement>(
        '#student-profile-form [aria-invalid="true"], #student-profile-form input.border-red-500'
      );
      firstInvalid?.focus?.();
    }, 100);
  };

  const isSaving = createMutation.isPending || updateMutation.isPending || isUploadingPendingAvatar;
  const isLoadingDetail = isEditing && detailQuery.isLoading;

  const generalErrorCount = countTabErrors('general', formErrors);
  const educationErrorCount = countTabErrors('education', formErrors);
  const addressErrorCount = countTabErrors('address_contact', formErrors);
  const familyFinanceErrorCount = countTabErrors('family_finance', formErrors);
  const docCount = documentsQuery.data?.length ?? 0;

  const tabs: TabItem[] = useMemo(
    () => [
      {
        id: 'general',
        label: 'Thông tin chung',
        icon: <User className="w-4 h-4" />,
        count: generalErrorCount > 0 ? generalErrorCount : undefined,
      },
      {
        id: 'education',
        label: 'Học vấn & Nhân thân',
        icon: <GraduationCap className="w-4 h-4" />,
        count: educationErrorCount > 0 ? educationErrorCount : undefined,
      },
      {
        id: 'address_contact',
        label: 'Địa chỉ & Liên hệ',
        icon: <MapPin className="w-4 h-4" />,
        count: addressErrorCount > 0 ? addressErrorCount : undefined,
      },
      {
        id: 'family_finance',
        label: 'Gia đình & Tài chính',
        icon: <HeartHandshake className="w-4 h-4" />,
        count: familyFinanceErrorCount > 0 ? familyFinanceErrorCount : undefined,
      },
      {
        id: 'documents',
        label: 'Tài liệu đính kèm',
        icon: <Paperclip className="w-4 h-4" />,
        count: docCount > 0 ? docCount : undefined,
      },
    ],
    [generalErrorCount, educationErrorCount, addressErrorCount, familyFinanceErrorCount, docCount]
  );

  const stickyFooter = (
    <div className="w-full flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {hasUnsavedChanges ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>Có thay đổi chưa lưu</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400 hidden sm:inline">
            Nhấn <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">Esc</kbd> để đóng
          </span>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={handleRequestClose}
          disabled={isSaving}
        >
          Hủy bỏ
        </Button>
        <Button
          type="submit"
          form="student-profile-form"
          loading={isSaving}
          disabled={isSaving}
          icon={<Save className="w-4 h-4" />}
          variant="primary"
          size="md"
        >
          {isEditing ? 'Lưu thay đổi hồ sơ' : 'Tạo mới hồ sơ'}
        </Button>
      </div>
    </div>
  );

  const renderContent = () => {
    if (isLoadingDetail) {
      return (
        <div className="space-y-3 p-4">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      );
    }

    if (isEditing && detailQuery.isError) {
      return (
        <div className="p-4 space-y-3 text-center">
          <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-base font-bold text-slate-800 dark:text-slate-100">
              Không thể tải hồ sơ học viên
            </h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              {detailQuery.error?.message ||
                'Bạn không có quyền xem hồ sơ này hoặc máy chủ gặp sự cố.'}
            </p>
          </div>
          <Button
            variant="outline"
            size="md"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => detailQuery.refetch()}
          >
            Thử tải lại
          </Button>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div ref={tabsBarRef} className="sticky top-0 -mx-2.5 sm:-mx-4 px-2.5 sm:px-4 pt-0.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs z-20 border-b border-slate-200/80 dark:border-slate-800">
          <Tabs
            tabs={tabs}
            activeTab={activeTab}
            onChange={(tabId) => setActiveTab(tabId as StudentDrawerTab)}
            showDropdown={false}
            className="border-b-0 bg-transparent dark:bg-transparent"
          />
        </div>

        {conflictMessage && (
          <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30 p-4">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <div className="space-y-1.5 flex-1 text-xs text-amber-900 dark:text-amber-200">
              <p className="font-bold text-sm">Xung đột phiên bản dữ liệu (HTTP 409)</p>
              <p>{conflictMessage}</p>
              <Button
                type="button"
                size="md"
                variant="outline"
                icon={<RefreshCw className="w-3.5 h-3.5" />}
                className="mt-2 bg-white dark:bg-slate-800"
                loading={detailQuery.isFetching}
                onClick={async () => {
                  await detailQuery.refetch();
                  setConflictMessage(null);
                }}
              >
                Tải lại phiên bản mới nhất
              </Button>
            </div>
          </div>
        )}

        <StudentProfileFormProvider
          key={isEditing ? `edit-${partyId}-${detail?.rowVersion ?? ''}` : 'create-new'}
          defaultValues={defaultValues}
          onSubmit={handleSubmit}
          onError={handleFormError}
          isSubmitting={isSaving}
        >
          <FormTabHost
            activeTab={activeTab}
            partyId={partyId}
            isEditing={isEditing}
            avatarUrl={detail?.avatarUrl}
            studentName={detail?.fullName}
            studentCode={detail?.code}
            onAvatarUpdated={() => {
              detailQuery.refetch();
              onSaved?.();
            }}
            pendingAvatarUrl={pendingAvatarUrl}
            onPendingAvatarChange={handlePendingAvatarChange}
            onDirtyChange={setFormDirty}
            onErrorOccurred={setFormErrors}
          />
        </StudentProfileFormProvider>
      </div>
    );
  };

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={handleRequestClose}
        icon={<GraduationCap className="w-5 h-5" />}
        title={isEditing ? `Hồ sơ học viên: ${detail?.fullName || '...'}` : 'Thêm hồ sơ học viên'}
        subtitle={
          isEditing
            ? `Mã: ${detail?.code ?? 'Chưa có'} · Pháp nhân: ${detail?.legalEntityName ?? 'SHD Corp'}`
            : 'Tạo mới hồ sơ học viên độc lập (Party + vai trò Student)'
        }
        footer={stickyFooter}
        bodyClassName="flex-1 overflow-y-auto px-2.5 sm:px-4 pb-3 sm:pb-4 pt-0"
      >
        {renderContent()}
      </SideDrawer>

      <ConfirmDialog
        isOpen={confirmCloseOpen}
        onClose={() => setConfirmCloseOpen(false)}
        title="Bỏ qua các thay đổi chưa lưu?"
        message="Hồ sơ học viên đang có thông tin chỉnh sửa chưa được lưu vào hệ thống. Bạn có chắc chắn muốn thoát mà không lưu?"
        confirmLabel="Rời khỏi không lưu"
        cancelLabel="Tiếp tục chỉnh sửa"
        variant="warning"
        onConfirm={() => {
          setConfirmCloseOpen(false);
          clearPendingAvatar();
          setFormDirty(false);
          onClose();
        }}
      />
    </>
  );
};
