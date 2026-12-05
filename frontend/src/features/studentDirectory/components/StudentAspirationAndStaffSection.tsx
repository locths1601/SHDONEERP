import React, { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Compass, Plane, ShieldCheck } from 'lucide-react';
import { CustomSelect, DatePicker, type SelectOption, Input, Textarea } from '@/components/common';
import { FIELD_ERROR, FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { useStudentProfileForm } from './StudentProfileForm';
import { StudentReferenceSelect } from './StudentReferenceSelect';

const VISA_RESULT_OPTIONS: SelectOption[] = [
  { value: '', label: 'Chưa nộp / chưa có' },
  { value: 'Pending', label: 'Chờ kết quả' },
  { value: 'Granted', label: 'Có visa' },
  { value: 'Refused', label: 'Bị từ chối' },
  { value: 'Supplement', label: 'Bổ sung hồ sơ' },
];

/**
 * Section "Nguyện vọng & Kế hoạch du học" và "Phụ trách nội bộ" nằm ở Tab 1 (Thông tin chung).
 * Chuẩn hóa chọn Salesman (Tư vấn viên) và Người phụ trách xử lý hồ sơ từ danh sách Nhân sự (Hrm_Employees).
 */
export const StudentAspirationAndStaffSection: React.FC = () => {
  const { register, watch, setValue, errors } = useStudentProfileForm();

  const legalEntityId = watch('legalEntityId');
  const processingStaffEmployeeId = watch('processingStaffEmployeeId');
  const processingStaffUserId = watch('processingStaffUserId');
  const salesOwnerEmployeeId = watch('salesOwnerEmployeeId');
  const salesOwnerUserId = watch('salesOwnerUserId');

  // Tra cứu danh sách nhân sự phụ trách từ Hrm_Employees (lọc theo pháp nhân nếu đã chọn)
  const staffQuery = useQuery({
    queryKey: ['student-directory', 'staff-lookup', legalEntityId || 'all'],
    queryFn: () =>
      studentDirectoryService.lookupStaff({
        legalEntityId: legalEntityId || undefined,
      }),
    staleTime: 1000 * 60 * 5,
  });

  const staffList = staffQuery.data ?? [];
  const staffMap = useMemo(() => new Map(staffList.map((s) => [s.id, s])), [staffList]);

  // Backward compatibility: Tự động map UserId cũ sang EmployeeId mới nếu mở hồ sơ cũ
  useEffect(() => {
    if (!staffList.length) return;

    if (!processingStaffEmployeeId && processingStaffUserId) {
      const match = staffList.find((s) => s.userId === processingStaffUserId);
      if (match) {
        setValue('processingStaffEmployeeId', match.id, { shouldDirty: false });
      }
    }

    if (!salesOwnerEmployeeId && salesOwnerUserId) {
      const match = staffList.find((s) => s.userId === salesOwnerUserId);
      if (match) {
        setValue('salesOwnerEmployeeId', match.id, { shouldDirty: false });
      }
    }
  }, [staffList, processingStaffEmployeeId, processingStaffUserId, salesOwnerEmployeeId, salesOwnerUserId, setValue]);

  // Danh sách Salesman (ưu tiên lọc IsSalesman hoặc role Salesman, nếu trống thì hiển thị toàn bộ)
  const salesOptions: SelectOption[] = useMemo(() => {
    const salesmen = staffList.filter((s) => s.isSalesman || s.employeeRoleType === 'Salesman');
    const source = salesmen.length > 0 ? [...salesmen] : [...staffList];

    // Đảm bảo nhân sự đang chọn luôn có mặt trong danh sách lựa chọn
    if (salesOwnerEmployeeId && !source.some((s) => s.id === salesOwnerEmployeeId)) {
      const selected = staffMap.get(salesOwnerEmployeeId);
      if (selected) source.unshift(selected);
    }

    return source.map((staff) => {
      const details = [
        staff.employeeCode,
        staff.jobTitle,
        staff.department,
        staff.branchName,
      ].filter(Boolean);

      return {
        value: staff.id,
        label: staff.fullName,
        sublabel: details.join(' · ') || staff.email || '',
      };
    });
  }, [staffList, salesOwnerEmployeeId, staffMap]);

  // Danh sách Cán bộ xử lý hồ sơ (Processing Staff)
  const processingOptions: SelectOption[] = useMemo(() => {
    return staffList.map((staff) => {
      const details = [
        staff.employeeCode,
        staff.jobTitle,
        staff.department,
        staff.branchName,
      ].filter(Boolean);

      return {
        value: staff.id,
        label: staff.fullName,
        sublabel: details.join(' · ') || staff.email || '',
      };
    });
  }, [staffList]);

  const passportExpiryDate = watch('passportExpiryDate') || '';
  const passportExpiryWarning = useMemo(() => {
    if (!passportExpiryDate) return null;
    const days = Math.floor((new Date(passportExpiryDate).getTime() - Date.now()) / 86400000);
    if (Number.isNaN(days)) return null;
    if (days < 0) return { tone: 'error' as const, text: 'Hộ chiếu đã hết hạn.' };
    if (days <= 180) return { tone: 'warn' as const, text: `Còn ${days} ngày — cần gia hạn trước khi nộp lãnh sự.` };
    return null;
  }, [passportExpiryDate]);

  return (
    <div className="space-y-3">
      {/* 1. Nguyện vọng & Kế hoạch du học */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span>Nguyện vọng & Kế hoạch du học</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-3 xl:grid-cols-4')}>
          <div className="sm:col-span-2">
            <Textarea
              label="Nguyện vọng du học"
              rows={2}
              maxLength={4000}
              placeholder="VD: Du học Hàn Quốc trường ĐH Konkuk, chuyên ngành Quản trị kinh doanh..."
              error={errors.studyAbroadAspiration?.message}
              {...register('studyAbroadAspiration')}
            />
          </div>

          <DatePicker
            id="student-enrollment-date"
            label="Ngày nhập học"
            helperText="Mốc tính hạn các giai đoạn checklist hồ sơ"
            error={errors.enrollmentDate?.message}
            value={watch('enrollmentDate') || ''}
            onChange={(val) => setValue('enrollmentDate', val, { shouldDirty: true, shouldValidate: true })}
            isClearable
          />

          <StudentReferenceSelect
            catalogKey="trainingStatus"
            label="Trạng thái học viên"
            value={watch('trainingStatusItemId') || null}
            onChange={(val) => setValue('trainingStatusItemId', val || '', { shouldDirty: true })}
            placeholder="Mặc định: Mới nhập học"
          />

          <StudentReferenceSelect
            catalogKey="intakeTerm"
            label="Kỳ nhập học"
            value={watch('intakeTermItemId') || null}
            onChange={(val) => setValue('intakeTermItemId', val || '', { shouldDirty: true })}
            placeholder="Chọn kỳ nhập học"
          />

          <div className="sm:col-span-2">
            <StudentReferenceSelect
              catalogKey="targetSchool"
              label="Trường du học (đã chốt / mục tiêu)"
              value={watch('targetSchoolItemId') || null}
              onChange={(val) => setValue('targetSchoolItemId', val || '', { shouldDirty: true })}
              placeholder="Chọn trường"
            />
          </div>

          <Input
            label="Kỳ bay dự kiến"
            placeholder="MM/yyyy (VD: 09/2026)"
            helperText="Định dạng MM/yyyy (quy ước ngày 01 đầu tháng)"
            error={errors.expectedDepartureMonth?.message}
            {...register('expectedDepartureMonth')}
          />
        </div>
      </div>

      {/* Hộ chiếu, Visa & Xuất cảnh (Excel SHD › Số hộ chiếu, Visa, Bay) */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Plane className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span>Hộ chiếu, Visa & Xuất cảnh</span>
        </div>
        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5')}>
          <Input
            label="Số hộ chiếu"
            placeholder="VD: E05248256"
            error={errors.passportNumber?.message}
            {...register('passportNumber')}
          />
          <div>
            <DatePicker
              id="student-passport-expiry"
              label="Hộ chiếu hết hạn"
              error={errors.passportExpiryDate?.message}
              value={passportExpiryDate}
              onChange={(val) => setValue('passportExpiryDate', val, { shouldDirty: true, shouldValidate: true })}
              isClearable
            />
            {passportExpiryWarning && !errors.passportExpiryDate?.message && (
              <p
                role="status"
                className={
                  passportExpiryWarning.tone === 'error'
                    ? FIELD_ERROR
                    : cn(FIELD_HELP, 'font-medium text-amber-600 dark:text-amber-400')
                }
              >
                {passportExpiryWarning.text}
              </p>
            )}
          </div>
          <CustomSelect
            id="visa-result"
            label="Kết quả visa"
            value={watch('visaResult') || ''}
            onChange={(v) => setValue('visaResult', v || '', { shouldDirty: true })}
            placeholder="Chưa nộp / chưa có"
            options={VISA_RESULT_OPTIONS}
            error={errors.visaResult?.message}
          />
          <DatePicker
            id="student-visa-result-date"
            label="Ngày có kết quả visa"
            error={errors.visaResultDate?.message}
            value={watch('visaResultDate') || ''}
            onChange={(val) => setValue('visaResultDate', val, { shouldDirty: true, shouldValidate: true })}
            isClearable
          />
          <DatePicker
            id="student-departure-date"
            label="Ngày bay (xuất cảnh)"
            error={errors.departureDate?.message}
            value={watch('departureDate') || ''}
            onChange={(val) => setValue('departureDate', val, { shouldDirty: true, shouldValidate: true })}
            isClearable
          />
        </div>
      </div>

      {/* 2. Phụ trách nội bộ */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Phụ trách nội bộ & Phân công</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4')}>
          <CustomSelect
            label="Nhân viên Sales / Tư vấn tuyển sinh"
            options={salesOptions}
            value={salesOwnerEmployeeId || null}
            onChange={(val) => {
              setValue('salesOwnerEmployeeId', val || '', { shouldDirty: true });
              const matched = staffMap.get(val || '');
              if (matched?.userId) {
                setValue('salesOwnerUserId', matched.userId, { shouldDirty: true });
              } else if (!val) {
                setValue('salesOwnerUserId', '', { shouldDirty: true });
              }
            }}
            placeholder={staffQuery.isLoading ? 'Đang tải nhân sự...' : 'Chọn nhân viên Sales / Tư vấn viên'}
            searchable
            isClearable
            error={errors.salesOwnerEmployeeId?.message}
          />

          <CustomSelect
            label="Cán bộ phụ trách xử lý hồ sơ"
            options={processingOptions}
            value={processingStaffEmployeeId || null}
            onChange={(val) => {
              setValue('processingStaffEmployeeId', val || '', { shouldDirty: true });
              const matched = staffMap.get(val || '');
              if (matched?.userId) {
                setValue('processingStaffUserId', matched.userId, { shouldDirty: true });
              } else if (!val) {
                setValue('processingStaffUserId', '', { shouldDirty: true });
              }
            }}
            placeholder={staffQuery.isLoading ? 'Đang tải nhân sự...' : 'Chọn cán bộ xử lý hồ sơ'}
            searchable
            isClearable
            error={errors.processingStaffEmployeeId?.message}
          />

          <div className="sm:col-span-2">
            <Textarea
              label="Ghi chú nội bộ (Chỉ lưu hành nội bộ)"
              rows={2}
              maxLength={4000}
              placeholder="Ghi chú nội bộ giữa bộ phận Tuyển sinh, Sales và Xử lý hồ sơ..."
              error={errors.internalNotes?.message}
              {...register('internalNotes')}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
