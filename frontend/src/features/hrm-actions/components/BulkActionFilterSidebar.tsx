import React from 'react';
import { ChevronLeft, ChevronRight, Filter, RotateCcw, Search } from 'lucide-react';
import { Button, CustomSelect, Input, OrgUnitTreeSelect } from '@/components/common';

export interface BulkFilterState {
  legalEntityId: string;
  orgUnitId: string;
  positionSearch: string;
  employeeSearch: string;
  excludePendingOnly: boolean;
}

interface Props {
  collapsed: boolean;
  onToggleCollapse: () => void;
  filters: BulkFilterState;
  onChange: (patch: Partial<BulkFilterState>) => void;
  onSearch: () => void;
  onReset: () => void;
  legalEntities: { id: string; name: string }[];
  isLoading?: boolean;
}

/**
 * Thanh bộ lọc bên trái theo bố cục Workbench (BỘ LỌC thu gọn được).
 */
export const BulkActionFilterSidebar: React.FC<Props> = ({
  collapsed,
  onToggleCollapse,
  filters,
  onChange,
  onSearch,
  onReset,
  legalEntities,
  isLoading = false,
}) => {
  if (collapsed) {
    return (
      <div className="hidden lg:flex w-10 shrink-0 flex-col items-center border-r border-slate-200 bg-white py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Mở rộng bộ lọc"
          aria-label="Mở rộng bộ lọc"
          className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <span
          className="mt-4 text-[10px] font-bold uppercase tracking-widest text-slate-400 [writing-mode:vertical-rl]"
          style={{ transform: 'rotate(180deg)' }}
        >
          Bộ lọc
        </span>
      </div>
    );
  }

  return (
    <aside
      aria-label="Bộ lọc nhân sự nguồn"
      className="flex w-full lg:w-64 shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Filter className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
          Bộ lọc
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Thu gọn bộ lọc"
          aria-label="Thu gọn bộ lọc"
          className="hidden lg:inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="grid flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-3 lg:grid-cols-1">
        <div>
          <CustomSelect
            id="bulk-filter-legal-entity"
            label="Pháp nhân"
            size="sm"
            value={filters.legalEntityId}
            onChange={(v) => onChange({ legalEntityId: String(v || ''), orgUnitId: '' })}
            options={[
              { value: '', label: 'Tất cả pháp nhân' },
              ...legalEntities.map((le) => ({ value: le.id, label: le.name })),
            ]}
          />
        </div>

        <div>
          <OrgUnitTreeSelect
            label="Đơn vị / Phòng ban"
            size="sm"
            value={filters.orgUnitId}
            legalEntityId={filters.legalEntityId || undefined}
            onChange={(id) => onChange({ orgUnitId: id || '' })}
            placeholder="Tất cả đơn vị"
          />
        </div>

        <div>
          <Input
            id="bulk-filter-employee"
            label="Nhân viên (Mã / Họ tên)"
            controlSize="sm"
            placeholder="Nhập mã NV hoặc tên..."
            value={filters.employeeSearch}
            onChange={(e) => onChange({ employeeSearch: e.target.value })}
          />
        </div>

        <div>
          <Input
            id="bulk-filter-position"
            label="Chức vụ / Cấp bậc"
            controlSize="sm"
            placeholder="VD: Trưởng phòng, Chuyên viên..."
            value={filters.positionSearch}
            onChange={(e) => onChange({ positionSearch: e.target.value })}
          />
        </div>

        <label className="col-span-2 lg:col-span-1 flex items-center gap-2 pt-0.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={filters.excludePendingOnly}
            onChange={(e) => onChange({ excludePendingOnly: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 cursor-pointer"
          />
          <span>Ẩn người đang có QĐ chờ duyệt</span>
        </label>
      </div>

      <div className="flex items-center gap-2 border-t border-slate-100 p-2.5 dark:border-slate-800">
        <Button size="sm" className="flex-1" isLoading={isLoading} onClick={onSearch}>
          <Search className="mr-1 h-3.5 w-3.5" /> Tìm kiếm
        </Button>
        <Button size="sm" variant="outline" onClick={onReset}>
          <RotateCcw className="mr-1 h-3.5 w-3.5" /> Đặt lại
        </Button>
      </div>
    </aside>
  );
};
