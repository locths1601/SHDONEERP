import React, { useState, useEffect } from 'react';
import {
  CircleDot,
  Building2,
  Network,
  MapPin,
  Users,
  Hash,
  UserCheck,
  UserCog,
  GraduationCap,
  ListChecks,
  CalendarDays,
  School,
  Stamp,
  ShieldCheck,
  CalendarPlus,
  CalendarClock,
} from 'lucide-react';
import { QuickFilterPopover, type QuickFilterField } from '@/components/common/datagrid/QuickFilterPopover';
import { FilterChip, InlineFilterChips } from '@/components/common/InlineFilterChips';
import { SearchInput } from '@/components/common/Input';
import {
  StaffLookupItem,
  StudentDirectoryFilterQuery,
  StudentOrgFilters,
} from '../types/studentDirectory';
import { ColumnConfigPopover, ColumnDefinitionItem } from './ColumnConfigPopover';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';

interface StudentFilterBarProps {
  filters: StudentDirectoryFilterQuery;
  orgFilters?: StudentOrgFilters | null;
  salesStaff: StaffLookupItem[];
  processingStaff?: StaffLookupItem[];
  columns: ColumnDefinitionItem[];
  density: 'compact' | 'comfortable';
  pageSize: number;
  onFilterChange: (newFilters: Partial<StudentDirectoryFilterQuery>) => void;
  onResetFilters: () => void;
  onToggleColumn: (key: string) => void;
  onChangeDensity: (density: 'compact' | 'comfortable') => void;
  onChangePageSize: (pageSize: number) => void;
  onResetColumnDefaults: () => void;
  /** Số học viên khớp bộ lọc (hiển thị ở chân bộ lọc). */
  matchCount?: number;
  /** Ẩn nút "Hiển thị" riêng khi đã dùng "Cột hiển thị" của BaseDataGrid trên cùng hàng. */
  hideColumnConfig?: boolean;
}

const DATA_QUALITY_LABELS: Record<string, string> = {
  Complete: 'Đầy đủ 100%',
  NeedsAttention: 'Cần bổ sung',
  Incomplete: 'Thiếu thông tin',
  CriticalIncomplete: 'Thiếu nghiêm trọng (<70đ)',
  MissingContact: 'Thiếu SĐT / Email',
  UnassignedSales: 'Chưa phân công Sales',
  SuspectedDuplicate: 'Nghi vấn trùng lặp',
  InvalidData: 'Dữ liệu bất thường',
  DossierOverdue: 'Hồ sơ quá hạn',
  DossierDueSoon: 'Đến hạn trong 7 ngày tới',
  DossierExpiringSoon: 'Giấy tờ / hộ chiếu sắp hết hạn',
  DossierDocsExpired: 'Giấy tờ đã hết hiệu lực',
  DossierNeedsSupplement: 'Có hồ sơ cần bổ sung',
  DossierInProgress: 'Đang xử lý (chưa hoàn tất)',
  DossierCompleted: 'Đã hoàn tất hồ sơ',
  DossierNoChecklist: 'Chưa áp checklist',
};

const GENDER_LABELS: Record<string, string> = {
  Male: 'Nam',
  Female: 'Nữ',
  Other: 'Khác',
  Unspecified: 'Chưa xác định',
};

const VISA_LABELS: Record<string, string> = {
  None: 'Chưa nộp / chưa có',
  Pending: 'Chờ kết quả',
  Granted: 'Có visa',
  Refused: 'Bị từ chối',
  Supplement: 'Bổ sung hồ sơ',
};

export const StudentFilterBar: React.FC<StudentFilterBarProps> = ({
  filters,
  orgFilters,
  salesStaff,
  processingStaff,
  columns,
  density,
  pageSize,
  onFilterChange,
  onResetFilters,
  onToggleColumn,
  onChangeDensity,
  onChangePageSize,
  onResetColumnDefaults,
  matchCount,
  hideColumnConfig = false,
}) => {
  const [searchInput, setSearchInput] = useState(filters.searchTerm || '');
  const trainingStatusLookup = useItemLookup('STUDENT_TRAINING_STATUS');
  const milestoneLookup = useItemLookup('STUDENT_DOSSIER_MILESTONE');
  const intakeLookup = useItemLookup('STUDENT_INTAKE_TERM');
  const schoolLookup = useItemLookup('STUDENT_TARGET_SCHOOL');

  useEffect(() => {
    setSearchInput(filters.searchTerm || '');
  }, [filters.searchTerm]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if ((filters.searchTerm || '') !== searchInput.trim()) {
        onFilterChange({ searchTerm: searchInput.trim() || undefined, pageNumber: 1 });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // Phím tắt "/" để nhảy vào ô tìm kiếm: đã có sẵn trong SearchInput (components/common/Input.tsx).

  const legalEntities = orgFilters?.legalEntities || [];
  const allBusinessUnits = orgFilters?.businessUnits || [];
  const allBranches = orgFilters?.branches || [];

  const businessUnits = filters.legalEntityId
    ? allBusinessUnits.filter((bu) => bu.parentId === filters.legalEntityId)
    : [];

  const branches = filters.legalEntityId
    ? allBranches.filter(
        (b) =>
          b.legalEntityId === filters.legalEntityId &&
          (!filters.businessUnitId || b.businessUnitId === filters.businessUnitId)
      )
    : [];

  const selectedLegalEntity = legalEntities.find((le) => le.id === filters.legalEntityId);
  const selectedBusinessUnit = allBusinessUnits.find((bu) => bu.id === filters.businessUnitId);
  const selectedBranch = allBranches.find((b) => b.id === filters.branchId);

  const handleLegalEntityChange = (leId: string) => {
    onFilterChange({
      legalEntityId: leId || undefined,
      businessUnitId: undefined,
      branchId: undefined,
      pageNumber: 1,
    });
  };

  const handleBusinessUnitChange = (buId: string) => {
    onFilterChange({
      businessUnitId: buId || undefined,
      branchId: undefined,
      pageNumber: 1,
    });
  };

  const handleBranchChange = (branchId: string) => {
    onFilterChange({
      branchId: branchId || undefined,
      pageNumber: 1,
    });
  };

  const filterQuery = {
    ...filters,
    salesOwner: filters.hasSalesOwner === false ? 'UNASSIGNED' : filters.salesOwnerEmployeeId,
    processingStaff: filters.hasProcessingStaff === false ? 'UNASSIGNED' : filters.processingStaffEmployeeId,
  };
  type FilterQuery = typeof filterQuery;

  const handleQuickFilterChange = (patch: Partial<FilterQuery>) => {
    const { salesOwner, processingStaff: procStaff, ...rest } = patch;
    const next: Partial<StudentDirectoryFilterQuery> = { ...rest, pageNumber: 1 };
    if ('legalEntityId' in patch) {
      next.businessUnitId = undefined;
      next.branchId = undefined;
    } else if ('businessUnitId' in patch) {
      next.branchId = undefined;
    }
    if ('salesOwner' in patch) {
      next.hasSalesOwner = salesOwner === 'UNASSIGNED' ? false : undefined;
      next.salesOwnerEmployeeId = salesOwner && salesOwner !== 'UNASSIGNED' ? salesOwner : undefined;
    }
    if ('processingStaff' in patch) {
      next.hasProcessingStaff = procStaff === 'UNASSIGNED' ? false : undefined;
      next.processingStaffEmployeeId =
        procStaff && procStaff !== 'UNASSIGNED' ? procStaff : undefined;
    }
    onFilterChange(next);
  };

  const rangeEditor =
    (
      label: string,
      fromKey: 'ageMin' | 'createdFrom' | 'updatedFrom',
      toKey: 'ageMax' | 'createdTo' | 'updatedTo',
      kind: 'number' | 'date'
    ): QuickFilterField['renderEditor'] =>
    () => {
      const parse = (v: string) => (v === '' ? undefined : kind === 'number' ? parseInt(v, 10) : v);
      const hasValue = filters[fromKey] !== undefined || filters[toKey] !== undefined;
      const inputs = [
        { key: fromKey, text: kind === 'number' ? 'Từ tuổi' : 'Từ ngày' },
        { key: toKey, text: kind === 'number' ? 'Đến tuổi' : 'Đến ngày' },
      ];
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border/50">
            <span className="text-xs font-semibold text-foreground">{label}</span>
            {hasValue && (
              <button
                type="button"
                onClick={() => onFilterChange({ [fromKey]: undefined, [toKey]: undefined, pageNumber: 1 })}
                className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline"
              >
                Xóa lọc
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {inputs.map(({ key, text }) => (
              <label key={key} className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground block">{text}</span>
                <input
                  type={kind}
                  min={kind === 'number' ? 1 : undefined}
                  max={kind === 'number' ? 100 : undefined}
                  value={(filters[key] as string | number | undefined) ?? ''}
                  onChange={(e) => onFilterChange({ [key]: parse(e.target.value), pageNumber: 1 })}
                  className="w-full h-[26px] px-2.5 text-xs rounded-md border border-border/80 bg-background text-foreground"
                />
              </label>
            ))}
          </div>
        </div>
      );
    };

  const staffOptions = (list: StaffLookupItem[], unassignedLabel: string) => [
    { value: 'UNASSIGNED', label: unassignedLabel },
    ...list.map((st) => ({ value: st.id, label: st.fullName, sublabel: st.employeeCode })),
  ];

  const filterFields: QuickFilterField[] = [
    {
      id: 'status',
      label: 'Trạng thái',
      icon: CircleDot,
      options: [
        { value: 'Active', label: 'Đang hoạt động' },
        { value: 'Inactive', label: 'Ngừng hoạt động' },
      ],
    },
    {
      id: 'legalEntityId',
      label: 'Pháp nhân',
      icon: Building2,
      options: legalEntities.map((le) => ({ value: le.id, label: le.name, sublabel: le.code })),
    },
    {
      id: 'businessUnitId',
      label: 'Đơn vị kinh doanh',
      icon: Network,
      options: businessUnits.map((bu) => ({ value: bu.id, label: bu.name })),
    },
    {
      id: 'branchId',
      label: 'Cơ sở',
      icon: MapPin,
      options: branches.map((b) => ({ value: b.id, label: b.name })),
    },
    {
      id: 'gender',
      label: 'Giới tính',
      icon: Users,
      options: [
        { value: 'Male', label: 'Nam' },
        { value: 'Female', label: 'Nữ' },
        { value: 'Unspecified', label: 'Chưa rõ' },
      ],
    },
    {
      id: 'ageMin',
      label: 'Khoảng tuổi',
      icon: Hash,
      relatedKeys: ['ageMax'],
      renderEditor: rangeEditor('Khoảng tuổi', 'ageMin', 'ageMax', 'number'),
    },
    {
      id: 'salesOwner',
      label: 'Sales phụ trách',
      icon: UserCheck,
      options: staffOptions(salesStaff, 'Chưa phân công Sales'),
    },
    {
      id: 'processingStaff',
      label: 'Cán bộ xử lý',
      icon: UserCog,
      options: staffOptions(processingStaff ?? [], 'Chưa có cán bộ xử lý'),
    },
    {
      id: 'trainingStatusItemId',
      label: 'Trạng thái học viên',
      icon: GraduationCap,
      options: (trainingStatusLookup.data ?? []).map((i) => ({ value: i.id, label: i.name })),
    },
    {
      id: 'dossierMilestoneItemId',
      label: 'Mốc tiến độ hồ sơ',
      icon: ListChecks,
      options: [...(milestoneLookup.data ?? [])]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((i, idx) => ({ value: i.id, label: `${idx + 1}. ${i.name}` })),
    },
    {
      id: 'intakeTermItemId',
      label: 'Kỳ nhập học',
      icon: CalendarDays,
      options: (intakeLookup.data ?? []).map((i) => ({ value: i.id, label: i.name })),
    },
    {
      id: 'targetSchoolItemId',
      label: 'Trường du học',
      icon: School,
      options: (schoolLookup.data ?? []).map((i) => ({ value: i.id, label: i.name })),
    },
    {
      id: 'visaResult',
      label: 'Kết quả visa',
      icon: Stamp,
      options: [
        { value: 'None', label: 'Chưa nộp / chưa có' },
        { value: 'Pending', label: 'Chờ kết quả' },
        { value: 'Granted', label: 'Có visa' },
        { value: 'Refused', label: 'Bị từ chối' },
        { value: 'Supplement', label: 'Bổ sung hồ sơ' },
      ],
    },
    {
      id: 'dataQualityFilter',
      label: 'Hồ sơ & chất lượng dữ liệu',
      icon: ShieldCheck,
      options: [
        { value: 'DossierOverdue', label: 'Hồ sơ quá hạn', sublabel: 'Tiến độ' },
        { value: 'DossierDueSoon', label: 'Đến hạn trong 7 ngày', sublabel: 'Tiến độ' },
        { value: 'DossierExpiringSoon', label: 'Giấy tờ / hộ chiếu sắp hết hạn', sublabel: 'Tiến độ' },
        { value: 'DossierDocsExpired', label: 'Giấy tờ đã hết hiệu lực', sublabel: 'Tiến độ' },
        { value: 'DossierNeedsSupplement', label: 'Có hồ sơ cần bổ sung', sublabel: 'Tiến độ' },
        { value: 'DossierInProgress', label: 'Đang xử lý (chưa hoàn tất)', sublabel: 'Tiến độ' },
        { value: 'DossierCompleted', label: 'Đã hoàn tất hồ sơ', sublabel: 'Tiến độ' },
        { value: 'DossierNoChecklist', label: 'Chưa áp checklist', sublabel: 'Tiến độ' },
        { value: 'Complete', label: 'Hồ sơ đầy đủ (≥80đ)', sublabel: 'Chất lượng' },
        { value: 'Incomplete', label: 'Chưa đầy đủ (<80đ)', sublabel: 'Chất lượng' },
        { value: 'CriticalIncomplete', label: 'Thiếu nghiêm trọng (<50đ)', sublabel: 'Chất lượng' },
        { value: 'MissingContact', label: 'Thiếu SĐT hoặc Email', sublabel: 'Chất lượng' },
        { value: 'SuspectedDuplicate', label: 'Nghi vấn trùng lặp', sublabel: 'Chất lượng' },
        { value: 'InvalidData', label: 'Phát hiện dữ liệu bất thường', sublabel: 'Chất lượng' },
      ],
    },
    {
      id: 'createdFrom',
      label: 'Ngày tạo hồ sơ',
      icon: CalendarPlus,
      relatedKeys: ['createdTo'],
      renderEditor: rangeEditor('Ngày tạo hồ sơ', 'createdFrom', 'createdTo', 'date'),
    },
    {
      id: 'updatedFrom',
      label: 'Ngày cập nhật gần nhất',
      icon: CalendarClock,
      relatedKeys: ['updatedTo'],
      renderEditor: rangeEditor('Ngày cập nhật gần nhất', 'updatedFrom', 'updatedTo', 'date'),
    },
  ];

  const countActiveFilters = (): number => {
    let count = 0;
    if (filters.searchTerm) count++;
    if (filters.legalEntityId) count++;
    if (filters.businessUnitId) count++;
    if (filters.branchId) count++;
    if (filters.gender) count++;
    if (filters.ageMin !== undefined || filters.ageMax !== undefined) count++;
    if (filters.salesOwnerEmployeeId || filters.hasSalesOwner !== undefined) count++;
    if (filters.processingStaffEmployeeId || filters.hasProcessingStaff !== undefined) count++;
    if (filters.trainingStatusItemId) count++;
    if (filters.dossierMilestoneItemId) count++;
    if (filters.intakeTermItemId) count++;
    if (filters.targetSchoolItemId) count++;
    if (filters.visaResult) count++;
    if (filters.status) count++;
    if (filters.dataQualityFilter) count++;
    if (filters.createdFrom || filters.createdTo) count++;
    if (filters.updatedFrom || filters.updatedTo) count++;
    return count;
  };

  const activeCount = countActiveFilters();
  const selectedMilestone = (milestoneLookup.data ?? []).find((m) => m.id === filters.dossierMilestoneItemId);
  const selectedTrainingStatus = (trainingStatusLookup.data ?? []).find((t) => t.id === filters.trainingStatusItemId);
  const selectedIntake = (intakeLookup.data ?? []).find((i) => i.id === filters.intakeTermItemId);
  const selectedSchool = (schoolLookup.data ?? []).find((s) => s.id === filters.targetSchoolItemId);

  return (
    <>
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Ô tìm kiếm chung — SearchInput cỡ sm (32px) đồng bộ nút Bộ lọc; phím tắt "/" và Esc do SearchInput xử lý. */}
        <SearchInput
          size="sm"
          value={searchInput}
          onChange={setSearchInput}
          onClear={() => onFilterChange({ searchTerm: undefined, pageNumber: 1 })}
          placeholder="Tìm mã HV, họ tên, SĐT…"
          title="Tìm theo mã HV, họ tên, SĐT, email, CCCD (phím tắt '/')"
          aria-label="Tìm kiếm học viên"
          className="w-36 sm:w-48 lg:w-56 xl:w-64 shrink-0"
        />

        <QuickFilterPopover
          query={filterQuery}
          fields={filterFields}
          onChange={handleQuickFilterChange}
          onReset={onResetFilters}
          storageKey="shd_filters_students"
          matchCount={matchCount}
          className="rounded-md"
          defaultPinnedFieldIds={[
            'status',
            'legalEntityId',
            'salesOwner',
            'processingStaff',
            'trainingStatusItemId',
            'dossierMilestoneItemId',
            'dataQualityFilter',
          ]}
        />

        {!hideColumnConfig && (
          <div className="hidden sm:contents">
            <ColumnConfigPopover
              columns={columns}
              density={density}
              pageSize={pageSize}
              onToggleColumn={onToggleColumn}
              onChangeDensity={onChangeDensity}
              onChangePageSize={onChangePageSize}
              onResetDefaults={onResetColumnDefaults}
            />
          </div>
        )}
      </div>

      {activeCount > 0 && (
        <InlineFilterChips onClearAll={onResetFilters} label="" className="min-w-[80px] max-w-[32%]">
          {filters.searchTerm && (
            <FilterChip
              label={`"${filters.searchTerm}"`}
              onRemove={() => onFilterChange({ searchTerm: undefined, pageNumber: 1 })}
            />
          )}
          {selectedLegalEntity && (
            <FilterChip
              label={`Pháp nhân: ${selectedLegalEntity.name}`}
              onRemove={() => handleLegalEntityChange('')}
            />
          )}
          {selectedBusinessUnit && (
            <FilterChip
              label={`Đơn vị: ${selectedBusinessUnit.name}`}
              onRemove={() => handleBusinessUnitChange('')}
            />
          )}
          {selectedBranch && (
            <FilterChip
              label={`Cơ sở: ${selectedBranch.name}`}
              onRemove={() => handleBranchChange('')}
            />
          )}
          {filters.gender && (
            <FilterChip
              label={`Giới tính: ${GENDER_LABELS[filters.gender] || filters.gender}`}
              onRemove={() => onFilterChange({ gender: undefined, pageNumber: 1 })}
            />
          )}
          {(filters.ageMin !== undefined || filters.ageMax !== undefined) && (
            <FilterChip
              label={`Tuổi: ${filters.ageMin ?? 0}–${filters.ageMax ?? '∞'}`}
              onRemove={() => onFilterChange({ ageMin: undefined, ageMax: undefined, pageNumber: 1 })}
            />
          )}
          {filters.hasSalesOwner === false && (
            <FilterChip
              label="Chưa phân công Sales"
              onRemove={() => onFilterChange({ hasSalesOwner: undefined, pageNumber: 1 })}
            />
          )}
          {filters.salesOwnerEmployeeId && (
            <FilterChip
              label={`Sales: ${salesStaff.find((s) => s.id === filters.salesOwnerEmployeeId)?.fullName || 'Nhân viên'}`}
              onRemove={() => onFilterChange({ salesOwnerEmployeeId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.hasProcessingStaff === false && (
            <FilterChip
              label="Chưa có cán bộ xử lý"
              onRemove={() => onFilterChange({ hasProcessingStaff: undefined, pageNumber: 1 })}
            />
          )}
          {filters.processingStaffEmployeeId && (
            <FilterChip
              label={`CBXL: ${(processingStaff ?? []).find((s) => s.id === filters.processingStaffEmployeeId)?.fullName || 'Nhân viên'}`}
              onRemove={() => onFilterChange({ processingStaffEmployeeId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.trainingStatusItemId && (
            <FilterChip
              label={`TT học viên: ${selectedTrainingStatus?.name || '...'}`}
              onRemove={() => onFilterChange({ trainingStatusItemId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.dossierMilestoneItemId && (
            <FilterChip
              label={`Mốc: ${selectedMilestone?.name || '...'}`}
              onRemove={() => onFilterChange({ dossierMilestoneItemId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.intakeTermItemId && (
            <FilterChip
              label={`Kỳ: ${selectedIntake?.name || '...'}`}
              onRemove={() => onFilterChange({ intakeTermItemId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.targetSchoolItemId && (
            <FilterChip
              label={`Trường: ${selectedSchool?.name || '...'}`}
              onRemove={() => onFilterChange({ targetSchoolItemId: undefined, pageNumber: 1 })}
            />
          )}
          {filters.visaResult && (
            <FilterChip
              label={`Visa: ${VISA_LABELS[filters.visaResult] || filters.visaResult}`}
              onRemove={() => onFilterChange({ visaResult: undefined, pageNumber: 1 })}
            />
          )}
          {filters.status && (
            <FilterChip
              label={`Trạng thái: ${filters.status === 'Active' ? 'Hoạt động' : 'Ngừng'}`}
              onRemove={() => onFilterChange({ status: undefined, pageNumber: 1 })}
            />
          )}
          {filters.dataQualityFilter && (
            <FilterChip
              label={DATA_QUALITY_LABELS[filters.dataQualityFilter] || filters.dataQualityFilter}
              onRemove={() => onFilterChange({ dataQualityFilter: undefined, pageNumber: 1 })}
            />
          )}
          {(filters.createdFrom || filters.createdTo) && (
            <FilterChip
              label={`Tạo: ${filters.createdFrom || '...'} → ${filters.createdTo || '...'}`}
              onRemove={() => onFilterChange({ createdFrom: undefined, createdTo: undefined, pageNumber: 1 })}
            />
          )}
          {(filters.updatedFrom || filters.updatedTo) && (
            <FilterChip
              label={`Cập nhật: ${filters.updatedFrom || '...'} → ${filters.updatedTo || '...'}`}
              onRemove={() => onFilterChange({ updatedFrom: undefined, updatedTo: undefined, pageNumber: 1 })}
            />
          )}
        </InlineFilterChips>
      )}
    </>
  );
};
