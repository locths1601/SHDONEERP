import React from 'react';
import { CalendarClock } from 'lucide-react';
import { Button, DatePicker, Textarea } from '@/components/common';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useStudentProfileForm } from './StudentProfileForm';

/**
 * Section "Chăm sóc & Ghi chú hồ sơ" (thuộc tab Địa chỉ & Liên hệ).
 *
 * BR07: `lastContactDate` là ngày nhập thủ công - không tự cập nhật khi mở/sửa hồ sơ.
 */
export const StudentCareSection: React.FC = () => {
  const { register, errors, watch, setValue } = useStudentProfileForm();

  const notesValue = watch('notes') || '';
  const lastContactVal = watch('lastContactDate') || '';

  const handleSetToday = () => {
    // Lấy ngày theo giờ máy người dùng (toISOString dùng UTC → lệch 1 ngày trước 7h sáng giờ VN).
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setValue('lastContactDate', today, { shouldDirty: true });
  };

  const handleClearDate = () => {
    setValue('lastContactDate', '', { shouldDirty: true });
  };

  return (
    <div className={FORM_SECTION}>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
        <CalendarClock className="w-4 h-4 text-violet-600 dark:text-violet-400" />
        <span>Nhật ký chăm sóc & Ghi chú tư vấn</span>
      </div>

      <div className={cn(FORM_GRID, 'grid-cols-1 lg:grid-cols-[minmax(260px,320px)_1fr] items-start')}>
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex-1 min-w-[200px]">
            <DatePicker
              id="student-last-contact-date"
              label="Ngày liên hệ gần nhất"
              helperText="Nhập thủ công theo tiến độ tư vấn."
              error={errors.lastContactDate?.message}
              value={lastContactVal}
              onChange={(val) => setValue('lastContactDate', val, { shouldDirty: true, shouldValidate: true })}
            />
          </div>
          {/* Nút cùng cỡ md (36px) với ô ngày, căn thẳng hàng ô nhập (bù chiều cao nhãn 20px). */}
          <div className="mt-5 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleSetToday}
              title="Điền ngày hôm nay"
            >
              Hôm nay
            </Button>
            {lastContactVal && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={handleClearDate}
                className="text-slate-500 hover:text-rose-600"
                title="Xóa ngày"
              >
                Xóa
              </Button>
            )}
          </div>
        </div>

        <Textarea
          id="student-notes"
          label="Ghi chú chi tiết hồ sơ"
          rows={3}
          maxLength={4000}
          showCharCount
          value={notesValue}
          placeholder="Ghi chú nguyện vọng du học, tiến độ học tiếng, tư vấn tài chính, tình trạng hồ sơ đặc biệt..."
          error={errors.notes?.message}
          {...register('notes')}
        />
      </div>
    </div>
  );
};
