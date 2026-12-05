import React, { createContext, useContext, useMemo } from 'react';
import {
  useForm,
  useFormState,
  useWatch,
  type Control,
  type FieldErrors,
  type FieldPath,
  type FieldPathValue,
  type UseFormRegister,
  type UseFormSetValue,
} from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Camera,
  CreditCard,
  Eye,
  Phone,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  CustomSelect,
  DatePicker,
  type SelectOption,
  Input,
  UserAvatar,
} from '@/components/common';
import { cn, formatDateOnly } from '../../../lib/utils';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import type {
  StudentAcademicResult,
  StudentFamilyIncomePeriod,
  StudentFamilyMember,
} from '../types/studentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { StudentAvatarViewerModal } from './StudentAvatarViewerModal';

/**
 * Schema dùng chung cho Drawer hồ sơ học viên (create + update).
 * Server vẫn validate lại (FluentValidation) - schema FE chỉ để UX rõ ràng.
 */
export const studentProfileSchema = z
  .object({
    code: z.string().trim().max(50, 'Mã học viên tối đa 50 ký tự.').optional(),
    firstName: z
      .string({ required_error: 'Tên không được để trống.' })
      .trim()
      .min(1, 'Tên không được để trống.')
      .max(100),
    lastName: z
      .string({ required_error: 'Họ đệm không được để trống.' })
      .trim()
      .min(1, 'Họ đệm không được để trống.')
      .max(100),
    dateOfBirth: z.string().optional(),
    gender: z.string().optional(),
    nationality: z.string().optional(),

    phoneNumber: z.string().trim().max(50, 'Số điện thoại tối đa 50 ký tự.').optional(),
    email: z
      .string()
      .trim()
      .max(250)
      .email('Email không đúng định dạng.')
      .optional()
      .or(z.literal('')),

    identificationType: z.string().optional(),
    identificationNumber: z.string().trim().max(50).optional(),

    educationLevelItemId: z.string().optional(),
    degreeItemId: z.string().optional(),
    schoolItemId: z.string().optional(),
    additionalCertificates: z.string().max(2000).optional(),
    ethnicityItemId: z.string().optional(),
    maritalStatusItemId: z.string().optional(),

    lastContactDate: z.string().optional(),

    emergencyContact1Name: z.string().trim().max(200).optional(),
    emergencyContact1Phone: z.string().trim().max(50).optional(),
    emergencyContact2Name: z.string().trim().max(200).optional(),
    emergencyContact2Phone: z.string().trim().max(50).optional(),

    notes: z.string().max(4000).optional(),

    legalEntityId: z
      .string({ required_error: 'Vui lòng chọn pháp nhân quản lý.' })
      .min(1, 'Vui lòng chọn pháp nhân quản lý.'),
    businessUnitId: z.string().optional(),
    branchId: z.string().optional(),

    // Extension V3
    studyAbroadAspiration: z.string().max(4000).optional(),
    expectedDepartureMonth: z.string().optional(),
    enrollmentDate: z.string().optional(),
    trainingStatusItemId: z.string().optional(),
    highSchoolAbsentDays: z.union([z.number(), z.string()]).optional(),
    intakeTermItemId: z.string().optional(),
    targetSchoolItemId: z.string().optional(),
    visaResult: z.string().optional(),
    visaResultDate: z.string().optional(),
    departureDate: z.string().optional(),
    passportNumber: z.string().max(50).optional(),
    passportExpiryDate: z.string().optional(),
    processingStaffEmployeeId: z.string().optional(),
    processingStaffUserId: z.string().optional(),
    salesOwnerEmployeeId: z.string().optional(),
    salesOwnerUserId: z.string().optional(),
    internalNotes: z.string().max(4000).optional(),
    graduationYear: z.union([z.number(), z.string()]).optional(),
    highSchoolGpaGrade10: z.union([z.number(), z.string()]).optional(),
    highSchoolGpaGrade11: z.union([z.number(), z.string()]).optional(),
    highSchoolGpaGrade12: z.union([z.number(), z.string()]).optional(),
    // Các danh sách con chỉ khai báo kiểu (không đổi quy tắc kiểm tra lúc chạy) để các section con có kiểu rõ ràng.
    academicResults: z.array(z.custom<StudentAcademicResult>()).optional(),
    familyMembers: z.array(z.custom<StudentFamilyMember>()).optional(),
    familyIncomePeriods: z.array(z.custom<StudentFamilyIncomePeriod>()).optional(),
    customFields: z.record(z.unknown()).optional(),

    permanentAddress: z
      .object({
        provinceUnitId: z.string().optional(),
        wardUnitId: z.string().optional(),
        detail: z.string().max(500).optional(),
      })
      .optional(),
    temporaryAddress: z
      .object({
        provinceUnitId: z.string().optional(),
        wardUnitId: z.string().optional(),
        detail: z.string().max(500).optional(),
      })
      .optional(),
  })
  .superRefine((values, ctx) => {
    // BR06: liên hệ khẩn cấp phải có đủ tên + số điện thoại, hoặc để trống cả hai.
    const pairs: Array<[string, string, string]> = [
      ['emergencyContact1Name', 'emergencyContact1Phone', 'Người liên hệ 1'],
      ['emergencyContact2Name', 'emergencyContact2Phone', 'Người liên hệ 2'],
    ];

    pairs.forEach(([nameField, phoneField, label]) => {
      const name = (values as unknown as Record<string, string | undefined>)[nameField]?.trim();
      const phone = (values as unknown as Record<string, string | undefined>)[phoneField]?.trim();
      const hasName = Boolean(name);
      const hasPhone = Boolean(phone);

      if (hasName !== hasPhone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [hasName ? phoneField : nameField],
          message: `${label}: Phải nhập cả họ tên và số điện thoại, hoặc để trống cả hai.`,
        });
      }
    });
  });

export type StudentProfileFormValues = z.infer<typeof studentProfileSchema>;

export const TAB_FIELDS: Record<string, string[]> = {
  general: [
    'code',
    'firstName',
    'lastName',
    'dateOfBirth',
    'gender',
    'nationality',
    'phoneNumber',
    'email',
    'identificationType',
    'identificationNumber',
    'legalEntityId',
    'businessUnitId',
    'branchId',
    'studyAbroadAspiration',
    'expectedDepartureMonth',
    'enrollmentDate',
    'trainingStatusItemId',
    'highSchoolAbsentDays',
    'intakeTermItemId',
    'targetSchoolItemId',
    'visaResult',
    'visaResultDate',
    'departureDate',
    'passportNumber',
    'passportExpiryDate',
    'processingStaffEmployeeId',
    'processingStaffUserId',
    'salesOwnerEmployeeId',
    'salesOwnerUserId',
    'internalNotes',
  ],
  education: [
    'educationLevelItemId',
    'degreeItemId',
    'schoolItemId',
    'additionalCertificates',
    'ethnicityItemId',
    'maritalStatusItemId',
    'graduationYear',
    'highSchoolGpaGrade10',
    'highSchoolGpaGrade11',
    'highSchoolGpaGrade12',
    'academicResults',
  ],
  address_contact: [
    'permanentAddress',
    'temporaryAddress',
    'emergencyContact1Name',
    'emergencyContact1Phone',
    'emergencyContact2Name',
    'emergencyContact2Phone',
    'lastContactDate',
    'notes',
  ],
  family_finance: [
    'familyMembers',
    'familyIncomePeriods',
  ],
  documents: [],
};

export const countTabErrors = (
  tabId: string,
  errors: FieldErrors<StudentProfileFormValues>
): number => {
  const fields = TAB_FIELDS[tabId] || [];
  let count = 0;
  for (const field of fields) {
    if (errors[field as keyof StudentProfileFormValues]) {
      count++;
    }
  }
  return count;
};

export const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Nam' },
  { value: 'Female', label: 'Nữ' },
  { value: 'Other', label: 'Khác' },
];

export const IDENTIFICATION_TYPE_OPTIONS: SelectOption[] = [
  { value: 'CitizenId', label: 'CMND / Căn cước công dân (CCCD)' },
  { value: 'Passport', label: 'Hộ chiếu (Passport)' },
  { value: 'BirthCertificate', label: 'Giấy khai sinh' },
  { value: 'StudentId', label: 'Mã số học viên' },
];

interface StudentProfileFormContextValue {
  register: UseFormRegister<StudentProfileFormValues>;
  setValue: UseFormSetValue<StudentProfileFormValues>;
  control: Control<StudentProfileFormValues>;
  isDirty: boolean;
}

const StudentProfileFormContext = createContext<StudentProfileFormContextValue | null>(null);

/**
 * Truy cập form hồ sơ học viên từ các section con.
 */
export const useStudentProfileForm = () => {
  const context = useContext(StudentProfileFormContext);
  if (!context) {
    throw new Error('useStudentProfileForm phải nằm trong StudentProfileFormProvider.');
  }

  const { control } = context;
  const { errors, isDirty } = useFormState<StudentProfileFormValues>({ control });
  const values = useWatch<StudentProfileFormValues>({ control });

  const watch = <T extends FieldPath<StudentProfileFormValues>>(
    name: T
  ): FieldPathValue<StudentProfileFormValues, T> => {
    const path = name.split('.');
    let current: unknown = values;

    for (const key of path) {
      if (current === null || current === undefined) {
        return undefined as FieldPathValue<StudentProfileFormValues, T>;
      }
      current = (current as Record<string, unknown>)[key];
    }

    return current as FieldPathValue<StudentProfileFormValues, T>;
  };

  return { ...context, errors, watch, isDirty };
};

interface StudentProfileFormProviderProps {
  children: React.ReactNode;
  defaultValues: Partial<StudentProfileFormValues>;
  onSubmit: (values: StudentProfileFormValues) => void;
  onError?: (errors: FieldErrors<StudentProfileFormValues>) => void;
  isSubmitting?: boolean;
}

/**
 * Provider của form hồ sơ học viên: khởi tạo react-hook-form + zod resolver.
 */
export const StudentProfileFormProvider: React.FC<StudentProfileFormProviderProps> = ({
  children,
  defaultValues,
  onSubmit,
  onError,
  isSubmitting,
}) => {
  const methods = useForm<StudentProfileFormValues>({
    resolver: zodResolver(studentProfileSchema),
    defaultValues: {
      code: '',
      firstName: '',
      lastName: '',
      dateOfBirth: '',
      gender: '',
      nationality: 'Việt Nam',
      phoneNumber: '',
      email: '',
      identificationType: 'CitizenId',
      identificationNumber: '',
      educationLevelItemId: '',
      degreeItemId: '',
      schoolItemId: '',
      additionalCertificates: '',
      ethnicityItemId: '',
      maritalStatusItemId: '',
      lastContactDate: '',
      emergencyContact1Name: '',
      emergencyContact1Phone: '',
      emergencyContact2Name: '',
      emergencyContact2Phone: '',
      notes: '',
      legalEntityId: '',
      businessUnitId: '',
      branchId: '',
      permanentAddress: { provinceUnitId: '', wardUnitId: '', detail: '' },
      temporaryAddress: { provinceUnitId: '', wardUnitId: '', detail: '' },
      studyAbroadAspiration: '',
      expectedDepartureMonth: '',
      enrollmentDate: '',
      trainingStatusItemId: '',
      highSchoolAbsentDays: '',
      intakeTermItemId: '',
      targetSchoolItemId: '',
      visaResult: '',
      visaResultDate: '',
      departureDate: '',
      passportNumber: '',
      passportExpiryDate: '',
      processingStaffEmployeeId: '',
      processingStaffUserId: '',
      salesOwnerEmployeeId: '',
      salesOwnerUserId: '',
      internalNotes: '',
      graduationYear: '',
      highSchoolGpaGrade10: '',
      highSchoolGpaGrade11: '',
      highSchoolGpaGrade12: '',
      academicResults: [],
      familyMembers: [],
      familyIncomePeriods: [],
      ...defaultValues,
    },
  });

  const { isDirty } = methods.formState;

  const contextValue = useMemo<StudentProfileFormContextValue>(
    () => ({
      register: methods.register,
      setValue: methods.setValue,
      control: methods.control,
      isDirty,
    }),
    [methods, isDirty]
  );

  return (
    <StudentProfileFormContext.Provider value={contextValue}>
      <form
        id="student-profile-form"
        noValidate
        onSubmit={methods.handleSubmit(onSubmit, onError)}
        className="space-y-3"
      >
        {children}
        {isSubmitting ? <span className="sr-only">Đang lưu dữ liệu...</span> : null}
      </form>
    </StudentProfileFormContext.Provider>
  );
};

export const calculateAge = (dobString?: string): { age: number; formatted: string } | null => {
  if (!dobString) return null;
  const birth = new Date(dobString);
  if (Number.isNaN(birth.getTime())) return null;

  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    age--;
  }
  return {
    age,
    formatted: formatDateOnly(dobString),
  };
};

export interface StudentIdentitySectionProps {
  partyId?: string | null;
  isEditing?: boolean;
  avatarUrl?: string | null;
  studentName?: string | null;
  studentCode?: string | null;
  onAvatarUpdated?: () => void;
  /** Khi tạo mới hồ sơ (chưa có partyId): xem trước ảnh cục bộ và gửi lên ngay sau khi tạo hồ sơ. */
  pendingAvatarUrl?: string | null;
  onPendingAvatarChange?: (file: File | null) => void;
}

/**
 * Tab "Thông tin chung": ảnh đại diện + cá nhân + liên hệ chính + giấy tờ tùy thân.
 */
export const StudentIdentitySection: React.FC<StudentIdentitySectionProps> = ({
  partyId,
  isEditing,
  avatarUrl,
  studentName,
  studentCode,
  onAvatarUpdated,
  pendingAvatarUrl,
  onPendingAvatarChange,
}) => {
  const { register, errors, watch, setValue } = useStudentProfileForm();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isViewerOpen, setIsViewerOpen] = React.useState(false);

  const dob = watch('dateOfBirth');
  const ageInfo = useMemo(() => calculateAge(dob), [dob]);

  const fullNameDisplay =
    studentName ||
    `${watch('lastName') || ''} ${watch('firstName') || ''}`.trim() ||
    'Học viên';
  const effectiveAvatarSrc =
    pendingAvatarUrl || (avatarUrl && partyId ? studentDirectoryService.getAvatarUrl(partyId) : undefined);
  const hasAvatar = Boolean(pendingAvatarUrl || avatarUrl);
  const canPickAvatar = Boolean((isEditing && partyId) || onPendingAvatarChange);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      toast.error('Định dạng ảnh không được hỗ trợ. Vui lòng tải lên file .png, .jpg hoặc .webp.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Dung lượng tệp vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    if (partyId) {
      setIsUploading(true);
      try {
        await studentDirectoryService.uploadAvatar(partyId, file);
        toast.success('Tải lên ảnh đại diện thành công!');
        onAvatarUpdated?.();
      } catch (err: unknown) {
        toast.error((err as { message?: string } | null)?.message || 'Không thể tải lên ảnh đại diện. Vui lòng thử lại.');
      } finally {
        setIsUploading(false);
      }
    } else if (onPendingAvatarChange) {
      onPendingAvatarChange(file);
    }
  };

  const handleDeleteAvatar = async () => {
    if (!partyId) {
      onPendingAvatarChange?.(null);
      return;
    }
    setIsDeleting(true);
    try {
      await studentDirectoryService.deleteAvatar(partyId);
      toast.success('Đã xoá ảnh đại diện.');
      onAvatarUpdated?.();
    } catch (err: unknown) {
      toast.error((err as { message?: string } | null)?.message || 'Không thể xoá ảnh đại diện. Vui lòng thử lại.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Khối Ảnh đại diện học viên */}
      <div className={FORM_SECTION}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsViewerOpen(true)}
              className="group relative shrink-0 cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-blue-500/50 rounded-2xl overflow-hidden"
              title="Nhấp để xem ảnh phóng to"
            >
              <UserAvatar
                name={fullNameDisplay}
                src={effectiveAvatarSrc}
                size="lg"
                className="h-12 w-12 text-base rounded-xl ring-2 ring-slate-200 dark:ring-slate-700 group-hover:ring-blue-500 transition-all shadow-xs"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-2xl text-white">
                <Eye className="w-5 h-5" />
              </div>
            </button>

            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  <span>Ảnh đại diện học viên</span>
                </h4>
                {pendingAvatarUrl ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                    Đã chọn ảnh · tải khi lưu
                  </span>
                ) : avatarUrl ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Đã có ảnh
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Chưa tải ảnh
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ảnh vuông 1:1 (400–800 px) · PNG, JPG, WEBP · tối đa 5 MB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-stretch sm:self-center justify-end">
            <input
              type="file"
              ref={fileInputRef}
              accept=".png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={handleFileChange}
            />

            {canPickAvatar ? (
              <>
                {hasAvatar && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => setIsViewerOpen(true)}
                    icon={<Eye className="w-3.5 h-3.5" />}
                  >
                    Xem ảnh
                  </Button>
                )}
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => fileInputRef.current?.click()}
                  loading={isUploading}
                  icon={<Upload className="w-3.5 h-3.5" />}
                >
                  {hasAvatar ? 'Đổi ảnh' : partyId ? 'Tải ảnh lên' : 'Chọn ảnh'}
                </Button>
                {hasAvatar && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={handleDeleteAvatar}
                    loading={isDeleting}
                    icon={<Trash2 className="w-3.5 h-3.5 text-rose-500" />}
                    className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Xóa ảnh đại diện"
                  >
                    Xóa
                  </Button>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-400 italic">
                Tải ảnh sau khi lưu hồ sơ
              </p>
            )}
          </div>
        </div>
      </div>

      <StudentAvatarViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        studentName={fullNameDisplay}
        studentCode={studentCode || watch('code')}
        avatarUrl={effectiveAvatarSrc}
      />

      {/* Khối Thông tin cá nhân cơ bản */}
      <div className={FORM_SECTION}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <User className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            <span>Thông tin cá nhân cơ bản</span>
          </div>
          <span className="hidden sm:inline text-[11px] text-slate-400">
            Trường có dấu <span className="text-red-500 font-bold">*</span> là bắt buộc
          </span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6')}>
          <Input
            id="student-last-name"
            label="Họ đệm"
            required
            autoFocus
            placeholder="Nguyễn Văn"
            error={errors.lastName?.message}
            {...register('lastName')}
          />
          <Input
            id="student-first-name"
            label="Tên"
            required
            placeholder="An"
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <Input
            id="student-code"
            label="Mã học viên"
            placeholder="Để trống để hệ thống tự sinh"
            helperText="VD: STU-2026-0001 (tự sinh nếu trống)"
            error={errors.code?.message}
            {...register('code')}
          />
          <div>
            <DatePicker
              id="student-date-of-birth"
              label="Ngày sinh"
              value={dob || ''}
              error={errors.dateOfBirth?.message}
              onChange={(val) => setValue('dateOfBirth', val, { shouldDirty: true, shouldValidate: true })}
              maxDate={new Date()}
              isClearable
            />
            {ageInfo && !errors.dateOfBirth?.message && (
              <p className={cn(FIELD_HELP, 'flex items-center gap-1 font-semibold text-blue-700 dark:text-sky-300')}>
                <Sparkles className="w-3 h-3" />
                <span>
                  {ageInfo.age} tuổi (Sinh ngày {ageInfo.formatted})
                </span>
              </p>
            )}
          </div>

          <CustomSelect
            label="Giới tính"
            options={GENDER_OPTIONS}
            value={watch('gender') || null}
            onChange={(value) => setValue('gender', value || '', { shouldDirty: true })}
            placeholder="Chọn giới tính"
            isClearable
            error={errors.gender?.message}
          />

          <Input
            label="Quốc tịch"
            placeholder="Việt Nam"
            error={errors.nationality?.message}
            {...register('nationality')}
          />
        </div>
      </div>

      {/* Liên hệ + Giấy tờ: đặt cạnh nhau trên màn hình rộng để không kéo dài form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      {/* Khối Liên hệ chính */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Thông tin liên hệ trực tiếp</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
          <Input
            label="Số điện thoại"
            type="tel"
            placeholder="0912 345 678"
            error={errors.phoneNumber?.message}
            {...register('phoneNumber')}
          />
          <Input
            label="Địa chỉ Email"
            type="email"
            placeholder="hocvien@gmail.com"
            error={errors.email?.message}
            {...register('email')}
          />
        </div>
      </div>

      {/* Khối Giấy tờ tùy thân */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          <span>Giấy tờ tùy thân & Định danh</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
          <CustomSelect
            label="Loại giấy tờ tùy thân"
            options={IDENTIFICATION_TYPE_OPTIONS}
            value={watch('identificationType') || 'CitizenId'}
            onChange={(value) =>
              setValue('identificationType', value || '', { shouldDirty: true })
            }
            placeholder="Chọn loại giấy tờ"
            error={errors.identificationType?.message}
          />
          <Input
            label="Số giấy tờ tùy thân"
            placeholder="Số CCCD / Hộ chiếu"
            error={errors.identificationNumber?.message}
            {...register('identificationNumber')}
          />
        </div>
      </div>
      </div>
    </div>
  );
};
