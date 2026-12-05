import React from 'react';
import { Award, GraduationCap, Users } from 'lucide-react';
import { type SelectOption, Input } from '@/components/common';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { StudentReferenceSelect } from './StudentReferenceSelect';
import { useStudentProfileForm } from './StudentProfileForm';
import type { StudentAcademicResult } from '../types/studentDirectory';
import { RepeatableSubGrid } from '../../systemForms/components/RepeatableSubGrid';

const EDUCATION_LEVEL_OPTIONS: SelectOption[] = [
  { value: 'Đại học', label: 'Đại học' },
  { value: 'Cao đẳng', label: 'Cao đẳng' },
  { value: 'Trung cấp', label: 'Trung cấp' },
  { value: 'Sau đại học', label: 'Sau đại học' },
];

const GRADING_SCALE_OPTIONS: SelectOption[] = [
  { value: '10', label: 'Thang điểm 10.0' },
  { value: '4', label: 'Thang điểm 4.0' },
];

/**
 * Tab "Học vấn & Nhân thân": trình độ, bằng cấp, trường học, năm tốt nghiệp,
 * GPA THPT (lớp 10, 11, 12), kết quả học tập Đại học/Cao đẳng theo năm, dân tộc, hôn nhân.
 */
export const StudentEducationSection: React.FC = () => {
  const { register, errors, watch, setValue } = useStudentProfileForm();

  const academicResults: StudentAcademicResult[] =
    watch('academicResults') || [];

  return (
    <div className="space-y-3">
      {/* 1. Nhóm Học vấn & Trường lớp */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <GraduationCap className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <span>Trình độ học vấn & Cơ sở đào tạo</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6')}>
          <StudentReferenceSelect
            catalogKey="educationLevel"
            label="Trình độ học vấn"
            value={watch('educationLevelItemId') || null}
            onChange={(value) =>
              setValue('educationLevelItemId', value || '', { shouldDirty: true })
            }
            error={errors.educationLevelItemId?.message}
          />
          <StudentReferenceSelect
            catalogKey="degree"
            label="Bằng cấp cao nhất"
            value={watch('degreeItemId') || null}
            onChange={(value) => setValue('degreeItemId', value || '', { shouldDirty: true })}
            error={errors.degreeItemId?.message}
          />
          <StudentReferenceSelect
            catalogKey="school"
            label="Trường học đã tốt nghiệp"
            value={watch('schoolItemId') || null}
            onChange={(value) => setValue('schoolItemId', value || '', { shouldDirty: true })}
            error={errors.schoolItemId?.message}
            helperText="Từ danh mục MasterData."
          />
          <Input
            label="Năm tốt nghiệp"
            type="number"
            placeholder="VD: 2024"
            error={errors.graduationYear?.message}
            {...register('graduationYear')}
          />
          <div className="sm:col-span-2 lg:col-span-4 2xl:col-span-2">
            <Input
              label="Chứng chỉ ngoại ngữ & Bổ sung"
              placeholder="VD: TOPIK 3, IELTS 6.5, JLPT N3..."
              error={errors.additionalCertificates?.message}
              {...register('additionalCertificates')}
            />
          </div>
        </div>
      </div>

      {/* GPA THPT + Nhân thân: đặt cạnh nhau trên màn hình rộng */}
      <div className="grid grid-cols-1 xl:grid-cols-[3fr_2fr] gap-3 items-start">
      {/* 2. Điểm trung bình (GPA) THPT */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span>Điểm trung bình (GPA) THPT (Thang điểm 10.0)</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-2 sm:grid-cols-4')}>
          <Input
            label="GPA Lớp 10"
            type="number"
            step="0.01"
            min="0"
            max="10"
            placeholder="VD: 8.5"
            error={errors.highSchoolGpaGrade10?.message}
            {...register('highSchoolGpaGrade10')}
          />
          <Input
            label="GPA Lớp 11"
            type="number"
            step="0.01"
            min="0"
            max="10"
            placeholder="VD: 8.8"
            error={errors.highSchoolGpaGrade11?.message}
            {...register('highSchoolGpaGrade11')}
          />
          <Input
            label="GPA Lớp 12"
            type="number"
            step="0.01"
            min="0"
            max="10"
            placeholder="VD: 9.0"
            error={errors.highSchoolGpaGrade12?.message}
            {...register('highSchoolGpaGrade12')}
          />
          <div>
            <Input
              label="Số buổi nghỉ cấp 3"
              type="number"
              min="0"
              max="500"
              placeholder="VD: 3"
              error={errors.highSchoolAbsentDays?.message}
              {...register('highSchoolAbsentDays')}
            />
            {Number(watch('highSchoolAbsentDays')) > 5 && (
              <p className={cn(FIELD_HELP, 'font-medium text-amber-600 dark:text-amber-400')} role="status">
                Vượt ngưỡng an toàn (&gt; 5 buổi). Cần chuẩn bị đơn giải trình lý do nghỉ học có xác nhận của nhà trường.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 4. Nhóm Thông tin nhân thân & Gia đình */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Thông tin nhân thân & Tình trạng cá nhân</span>
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
          <StudentReferenceSelect
            catalogKey="ethnicity"
            label="Dân tộc"
            value={watch('ethnicityItemId') || null}
            onChange={(value) => setValue('ethnicityItemId', value || '', { shouldDirty: true })}
            error={errors.ethnicityItemId?.message}
          />
          <StudentReferenceSelect
            catalogKey="maritalStatus"
            label="Tình trạng hôn nhân"
            value={watch('maritalStatusItemId') || null}
            onChange={(value) =>
              setValue('maritalStatusItemId', value || '', { shouldDirty: true })
            }
            error={errors.maritalStatusItemId?.message}
          />
        </div>
      </div>
      </div>

      {/* 3. GPA Đại học / Cao đẳng theo năm (Repeatable Sub-grid) */}
      <RepeatableSubGrid
        title="Kết quả học tập Đại học / Cao đẳng"
        description="Tên trường, ngành và điểm GPA từng năm học phục vụ xét tuyển hồ sơ và visa."
        items={academicResults}
        onChange={(updated) => setValue('academicResults', updated, { shouldDirty: true, shouldValidate: true })}
        columns={[
          {
            key: 'educationLevel',
            label: 'Bậc học',
            type: 'select',
            width: '180px',
            options: EDUCATION_LEVEL_OPTIONS,
          },
          {
            key: 'schoolName',
            label: 'Tên trường',
            type: 'text',
            width: '220px',
            placeholder: 'VD: CĐ Kỹ thuật Cao Thắng',
          },
          {
            key: 'majorName',
            label: 'Ngành',
            type: 'text',
            width: '180px',
            placeholder: 'VD: Điện tử',
          },
          {
            key: 'academicYear',
            label: 'Năm học',
            type: 'number',
            width: '110px',
            min: 1,
            max: 10,
          },
          {
            key: 'gpa',
            label: 'Điểm GPA',
            type: 'number',
            width: '130px',
            step: 0.01,
            min: 0,
            max: 10,
            placeholder: 'VD: 3.5 hoặc 8.2',
          },
          {
            key: 'gradingScale',
            label: 'Thang điểm',
            type: 'select',
            width: '160px',
            options: GRADING_SCALE_OPTIONS,
          },
        ]}
        onAddNewRow={() => ({
          educationLevel: 'Đại học',
          academicYear: academicResults.length + 1,
          gpa: 0,
          gradingScale: 10,
          schoolName: academicResults[academicResults.length - 1]?.schoolName ?? '',
          majorName: academicResults[academicResults.length - 1]?.majorName ?? '',
        })}
        emptyMessage="Chưa có kết quả học tập bậc Đại học / Cao đẳng nào."
        addButtonLabel="Thêm năm học"
      />

    </div>
  );
};
