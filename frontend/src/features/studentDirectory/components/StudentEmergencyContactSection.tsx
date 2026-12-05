import React from 'react';
import { AlertCircle, Trash2, UserPlus, Users2 } from 'lucide-react';
import { Input, Button } from '@/components/common';
import { useStudentProfileForm } from './StudentProfileForm';

/**
 * Section "Liên hệ khẩn cấp": quản lý 2 người liên hệ khẩn cấp (thuộc tab Địa chỉ & Liên hệ).
 *
 * BR06: mỗi người phải có đủ tên + số điện thoại, hoặc để trống cả hai.
 */
export const StudentEmergencyContactSection: React.FC = () => {
  const { register, errors, setValue, watch } = useStudentProfileForm();

  const c1Name = watch('emergencyContact1Name') || '';
  const c1Phone = watch('emergencyContact1Phone') || '';
  const c2Name = watch('emergencyContact2Name') || '';
  const c2Phone = watch('emergencyContact2Phone') || '';

  const handleClearContact1 = () => {
    setValue('emergencyContact1Name', '', { shouldDirty: true });
    setValue('emergencyContact1Phone', '', { shouldDirty: true });
  };

  const handleClearContact2 = () => {
    setValue('emergencyContact2Name', '', { shouldDirty: true });
    setValue('emergencyContact2Phone', '', { shouldDirty: true });
  };

  return (
    <div className="space-y-2">
      {/* Thông báo quy định BR06 (một dòng) */}
      <p className="flex items-center gap-2 rounded-lg border border-amber-200/90 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          Người liên hệ khẩn cấp: nhập đủ cả <strong>Họ tên</strong> và <strong>Số điện thoại</strong>, hoặc để trống cả hai.
        </span>
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
      {/* Người liên hệ khẩn cấp 1 */}
      <div className="bg-white dark:bg-slate-850 rounded-lg p-2.5 sm:p-3 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <Users2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            <span>Người liên hệ khẩn cấp 1 (Ưu tiên)</span>
          </div>

          {(c1Name || c1Phone) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              className="h-7 text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              onClick={handleClearContact1}
            >
              Xóa người này
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
          <Input
            label="Họ tên"
            placeholder="Ví dụ: Nguyễn Văn Cha (Bố)"
            error={errors.emergencyContact1Name?.message}
            {...register('emergencyContact1Name')}
          />
          <Input
            label="Số điện thoại"
            type="tel"
            placeholder="0987 654 321"
            error={errors.emergencyContact1Phone?.message}
            {...register('emergencyContact1Phone')}
          />
        </div>
      </div>

      {/* Người liên hệ khẩn cấp 2 */}
      <div className="bg-white dark:bg-slate-850 rounded-lg p-2.5 sm:p-3 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Người liên hệ khẩn cấp 2 (Dự phòng)</span>
          </div>

          {(c2Name || c2Phone) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              className="h-7 text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              onClick={handleClearContact2}
            >
              Xóa người này
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
          <Input
            label="Họ tên"
            placeholder="Ví dụ: Trần Thị Mẹ (Mẹ)"
            error={errors.emergencyContact2Name?.message}
            {...register('emergencyContact2Name')}
          />
          <Input
            label="Số điện thoại"
            type="tel"
            placeholder="0912 888 999"
            error={errors.emergencyContact2Phone?.message}
            {...register('emergencyContact2Phone')}
          />
        </div>
      </div>
      </div>
    </div>
  );
};
