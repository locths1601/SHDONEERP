import React from 'react';
import { Coins, HeartHandshake, Plus, Trash2, Users } from 'lucide-react';
import {
  Button,
  Input,
  CustomSelect,
  DatePicker,
  IconButton,
  MoneyInput,
  type SelectOption,
} from '@/components/common';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { StudentReferenceSelect } from './StudentReferenceSelect';
import { useStudentProfileForm } from './StudentProfileForm';
import type { StudentFamilyMember, StudentFamilyIncomePeriod } from '../types/studentDirectory';

const CURRENCY_OPTIONS: SelectOption[] = [
  { value: 'VND', label: 'VND (Việt Nam Đồng)' },
  { value: 'USD', label: 'USD (Đô la Mỹ)' },
  { value: 'JPY', label: 'JPY (Yên Nhật)' },
  { value: 'KRW', label: 'KRW (Won Hàn Quốc)' },
  { value: 'EUR', label: 'EUR (Euro)' },
];

/**
 * Tab "Gia đình & Tài chính": Quản lý danh sách thành viên gia đình và các giai đoạn thu nhập.
 */
export const StudentFamilyFinanceSection: React.FC = () => {
  const { watch, setValue } = useStudentProfileForm();

  const familyMembers: StudentFamilyMember[] = watch('familyMembers') || [];
  const familyIncomePeriods: StudentFamilyIncomePeriod[] = watch('familyIncomePeriods') || [];

  // Handler cho thành viên gia đình
  const handleAddMember = () => {
    const updated: StudentFamilyMember[] = [
      ...familyMembers,
      {
        fullName: '',
        relationshipItemId: '',
        dateOfBirth: null,
        occupation: '',
        notes: '',
      },
    ];
    setValue('familyMembers', updated, { shouldDirty: true, shouldValidate: true });
  };

  const handleUpdateMember = (index: number, patch: Partial<StudentFamilyMember>) => {
    const updated = familyMembers.map((m, idx) => (idx === index ? { ...m, ...patch } : m));
    setValue('familyMembers', updated, { shouldDirty: true, shouldValidate: true });
  };

  const handleRemoveMember = (index: number) => {
    const updated = familyMembers.filter((_, idx) => idx !== index);
    setValue('familyMembers', updated, { shouldDirty: true, shouldValidate: true });
  };

  // Handler cho thu nhập gia đình
  const handleAddIncomePeriod = () => {
    const currentYear = new Date().getFullYear();
    const updated: StudentFamilyIncomePeriod[] = [
      ...familyIncomePeriods,
      {
        incomeYear: currentYear,
        periodFromMonth: `01/${currentYear}`,
        periodToMonth: `12/${currentYear}`,
        totalIncome: 0,
        currencyCode: 'VND',
      },
    ];
    setValue('familyIncomePeriods', updated, { shouldDirty: true, shouldValidate: true });
  };

  const handleUpdateIncomePeriod = (index: number, patch: Partial<StudentFamilyIncomePeriod>) => {
    const updated = familyIncomePeriods.map((p, idx) => (idx === index ? { ...p, ...patch } : p));
    setValue('familyIncomePeriods', updated, { shouldDirty: true, shouldValidate: true });
  };

  const handleRemoveIncomePeriod = (index: number) => {
    const updated = familyIncomePeriods.filter((_, idx) => idx !== index);
    setValue('familyIncomePeriods', updated, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <div className="space-y-3">
      {/* 1. Thành viên gia đình */}
      <div className={FORM_SECTION}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <HeartHandshake className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>Thành viên gia đình ({familyMembers.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={handleAddMember}
            icon={<Plus className="w-4 h-4" />}
          >
            Thêm thành viên
          </Button>
        </div>

        {familyMembers.length === 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 py-2.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-md text-xs text-slate-500 dark:text-slate-400">
            <Users className="w-4 h-4 text-slate-300 dark:text-slate-600" />
            <span>Chưa có thành viên gia đình nào được ghi nhận.</span>
            <button type="button" onClick={handleAddMember} className="font-semibold text-blue-600 dark:text-sky-400 hover:underline">
              Thêm thành viên đầu tiên
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {familyMembers.map((member, idx) => (
              <div
                key={member.id || idx}
                className="flex items-start gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40"
              >
                <span className="mt-[26px] shrink-0 w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center" title={`Thành viên #${idx + 1}`}>
                  {idx + 1}
                </span>
                <div className={cn(FORM_GRID, 'flex-1 min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_1.5fr]')}>
                  <Input
                    label="Họ và tên"
                    required
                    placeholder="VD: Nguyễn Văn Cha"
                    value={member.fullName || ''}
                    onChange={(e) => handleUpdateMember(idx, { fullName: e.target.value })}
                  />

                  <StudentReferenceSelect
                    catalogKey="familyRelationship"
                    label="Mối quan hệ"
                    required
                    value={member.relationshipItemId || null}
                    onChange={(value) =>
                      handleUpdateMember(idx, { relationshipItemId: value || '' })
                    }
                  />

                  <DatePicker
                    id={`family-member-${idx}-dob`}
                    label="Ngày sinh"
                    value={member.dateOfBirth ? member.dateOfBirth.slice(0, 10) : ''}
                    onChange={(val) => handleUpdateMember(idx, { dateOfBirth: val || null })}
                    maxDate={new Date()}
                    isClearable
                  />

                  <Input
                    label="Nghề nghiệp"
                    placeholder="VD: Kinh doanh tự do, Kỹ sư..."
                    value={member.occupation || ''}
                    onChange={(e) => handleUpdateMember(idx, { occupation: e.target.value })}
                  />

                  <Input
                    label="Số điện thoại"
                    placeholder="VD: 0913685874"
                    value={member.phoneNumber || ''}
                    onChange={(e) => handleUpdateMember(idx, { phoneNumber: e.target.value })}
                  />

                  <div className="sm:col-span-2 lg:col-span-1">
                    <Input
                      label="Ghi chú thêm"
                      placeholder="Ghi chú về sức khỏe, nơi công tác, tình trạng cư trú..."
                      value={member.notes || ''}
                      onChange={(e) => handleUpdateMember(idx, { notes: e.target.value })}
                    />
                  </div>
                </div>
                <IconButton
                  icon={<Trash2 className="w-4 h-4" />}
                  label="Xoá thành viên"
                  onClick={() => handleRemoveMember(idx)}
                  className="mt-5 shrink-0 text-slate-400 hover:text-rose-600"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Thu nhập gia đình */}
      <div className={FORM_SECTION}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Thu nhập gia đình theo giai đoạn ({familyIncomePeriods.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={handleAddIncomePeriod}
            icon={<Plus className="w-4 h-4" />}
          >
            Thêm giai đoạn
          </Button>
        </div>

        {familyIncomePeriods.length === 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 py-2.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-md text-xs text-slate-500 dark:text-slate-400">
            <Coins className="w-4 h-4 text-slate-300 dark:text-slate-600" />
            <span>Chưa có dữ liệu thu nhập gia đình theo giai đoạn.</span>
            <button type="button" onClick={handleAddIncomePeriod} className="font-semibold text-blue-600 dark:text-sky-400 hover:underline">
              Thêm giai đoạn đầu tiên
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {familyIncomePeriods.map((period, idx) => (
              <div
                key={period.id || idx}
                className="flex items-start gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40"
              >
                <span className="mt-[26px] shrink-0 w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center" title={`Giai đoạn #${idx + 1}`}>
                  {idx + 1}
                </span>
                <div className={cn(FORM_GRID, 'flex-1 min-w-0 grid-cols-1 sm:grid-cols-2 md:grid-cols-5 items-start')}>
                  <div>
                    <Input
                      label="Năm thu nhập"
                      type="number"
                      placeholder="VD: 2025"
                      value={period.incomeYear || ''}
                      onChange={(e) =>
                        handleUpdateIncomePeriod(idx, {
                          incomeYear: parseInt(e.target.value, 10) || new Date().getFullYear(),
                        })
                      }
                    />
                  </div>

                  <div>
                    <Input
                      label="Từ tháng (MM/yyyy)"
                      placeholder="01/2025"
                      value={period.periodFromMonth || ''}
                      onChange={(e) => handleUpdateIncomePeriod(idx, { periodFromMonth: e.target.value })}
                    />
                  </div>

                  <div>
                    <Input
                      label="Đến tháng (MM/yyyy)"
                      placeholder="12/2025"
                      value={period.periodToMonth || ''}
                      onChange={(e) => handleUpdateIncomePeriod(idx, { periodToMonth: e.target.value })}
                    />
                  </div>

                  <div>
                    {/* MoneyInput chỉ nhận số nguyên → chỉ dùng cho tiền tệ không có đơn vị lẻ (VND, KRW);
                        ngoại tệ khác (USD…) giữ phần thập phân như trước. */}
                    {['VND', 'KRW'].includes((period.currencyCode || 'VND').toUpperCase()) ? (
                      <MoneyInput
                        id={`family-income-${idx}-total`}
                        label="Tổng thu nhập"
                        placeholder="VD: 350.000.000"
                        value={period.totalIncome ?? null}
                        currencySuffix={period.currencyCode || 'VND'}
                        onChange={(val) => handleUpdateIncomePeriod(idx, { totalIncome: val ?? 0 })}
                      />
                    ) : (
                      <Input
                        id={`family-income-${idx}-total`}
                        label={`Tổng thu nhập (${period.currencyCode})`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="VD: 25000.50"
                        value={period.totalIncome ?? ''}
                        onChange={(e) => {
                          const n = parseFloat(e.target.value);
                          handleUpdateIncomePeriod(idx, { totalIncome: Number.isFinite(n) ? n : 0 });
                        }}
                      />
                    )}
                  </div>

                  <div>
                    <CustomSelect
                      label="Tiền tệ"
                      options={CURRENCY_OPTIONS}
                      value={period.currencyCode || 'VND'}
                      onChange={(val) =>
                        handleUpdateIncomePeriod(idx, { currencyCode: val || 'VND' })
                      }
                    />
                  </div>
                </div>
                <IconButton
                  icon={<Trash2 className="w-4 h-4" />}
                  label="Xoá giai đoạn thu nhập"
                  onClick={() => handleRemoveIncomePeriod(idx)}
                  className="mt-5 shrink-0 text-slate-400 hover:text-rose-600"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
