import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/ui/checkbox';
import { FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import {
  StudentDirectoryFilterQuery,
  StudentExportRequest,
} from '../types/studentDirectory';

interface StudentExportModalProps {
  isOpen: boolean;
  selectedCount: number;
  totalFilteredCount: number;
  selectedPartyIds: string[];
  filters: StudentDirectoryFilterQuery;
  isLoading: boolean;
  onClose: () => void;
  onExport: (payload: StudentExportRequest) => Promise<void>;
}

const EXPORTABLE_COLUMNS = [
  { key: 'Code', label: 'Mã học viên', defaultChecked: true },
  { key: 'FullName', label: 'Họ và tên', defaultChecked: true },
  { key: 'DateOfBirth', label: 'Ngày sinh', defaultChecked: true },
  { key: 'Age', label: 'Độ tuổi', defaultChecked: true },
  { key: 'Gender', label: 'Giới tính', defaultChecked: true },
  { key: 'PrimaryPhone', label: 'Số điện thoại', defaultChecked: true },
  { key: 'PrimaryEmail', label: 'Email', defaultChecked: true },
  { key: 'IdentificationNumber', label: 'Số CCCD/CMND', defaultChecked: true },
  { key: 'PermanentProvinceName', label: 'Tỉnh/TP thường trú', defaultChecked: true },
  { key: 'BranchName', label: 'Cơ sở đào tạo', defaultChecked: true },
  { key: 'LegalEntityName', label: 'Pháp nhân', defaultChecked: true },
  { key: 'SalesOwnerFullName', label: 'Sales phụ trách', defaultChecked: true },
  { key: 'ProcessingStaffFullName', label: 'Cán bộ xử lý', defaultChecked: false },
  { key: 'Status', label: 'Trạng thái', defaultChecked: true },
  { key: 'CompletenessScore', label: 'Điểm chất lượng', defaultChecked: true },
  { key: 'enrollmentDate', label: 'Ngày nhập học', defaultChecked: true },
  { key: 'trainingStatusName', label: 'Trạng thái học viên', defaultChecked: true },
  { key: 'dossierMilestoneName', label: 'Mốc tiến độ hồ sơ', defaultChecked: true },
  { key: 'processingStaffCode', label: 'Mã cán bộ xử lý', defaultChecked: false },
  { key: 'dossierProgressPercent', label: '% hoàn tất hồ sơ', defaultChecked: true },
  { key: 'dossierNextDueDate', label: 'Deadline gần nhất', defaultChecked: true },
  { key: 'dossierOverdueItemsCsv', label: 'Hồ sơ quá hạn', defaultChecked: false },
  { key: 'passportNumber', label: 'Số hộ chiếu', defaultChecked: false },
  { key: 'passportExpiryDate', label: 'Hộ chiếu hết hạn', defaultChecked: false },
  { key: 'intakeTermName', label: 'Kỳ nhập học', defaultChecked: true },
  { key: 'targetSchoolName', label: 'Trường du học', defaultChecked: true },
  { key: 'visaResult', label: 'Kết quả visa', defaultChecked: true },
  { key: 'departureDate', label: 'Ngày bay', defaultChecked: true },
  { key: 'highSchoolAbsentDays', label: 'Số buổi nghỉ cấp 3', defaultChecked: false },
];

export const StudentExportModal: React.FC<StudentExportModalProps> = ({
  isOpen,
  selectedCount,
  totalFilteredCount,
  selectedPartyIds,
  filters,
  isLoading,
  onClose,
  onExport,
}) => {
  const [scope, setScope] = useState<'selected' | 'filtered'>(
    selectedCount > 0 ? 'selected' : 'filtered'
  );
  // Modal luôn được mount sẵn -> đặt lại phạm vi mỗi lần mở theo số dòng đang chọn.
  useEffect(() => {
    if (isOpen) setScope(selectedCount > 0 ? 'selected' : 'filtered');
  }, [isOpen, selectedCount]);
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [selectedColumns, setSelectedColumns] = useState<string[]>(
    EXPORTABLE_COLUMNS.filter((c) => c.defaultChecked).map((c) => c.key)
  );

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectAllColumns = () => {
    setSelectedColumns(EXPORTABLE_COLUMNS.map((c) => c.key));
  };

  const handleDeselectAllColumns = () => {
    setSelectedColumns(['Code', 'FullName']);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedColumns.length === 0) return;
    const payload: StudentExportRequest = {
      format,
      columns: selectedColumns,
      selectedPartyIds: scope === 'selected' ? selectedPartyIds : undefined,
      filter: scope === 'filtered' ? filters : undefined,
    };
    await onExport(payload);
    onClose();
  };

  const noColumns = selectedColumns.length === 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Trung tâm Xuất Dữ liệu Học viên"
      description="Tùy biến phạm vi xuất, định dạng tệp tin và các trường dữ liệu cần trích xuất ra ngoài hệ thống."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Hủy
          </Button>
          <Button
            variant="primary"
            onClick={handleSubmit}
            isLoading={isLoading}
            disabled={noColumns}
            icon={<Download className="w-4 h-4" />}
          >
            Bắt đầu xuất dữ liệu
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="grid gap-y-3 text-xs">
        {/* Scope selector */}
        <fieldset>
          <legend className={FIELD_LABEL}>Phạm vi dữ liệu xuất</legend>
          <div role="radiogroup" aria-label="Phạm vi dữ liệu xuất" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ExportOptionCard
              checked={scope === 'selected'}
              disabled={selectedCount === 0}
              onSelect={() => setScope('selected')}
              title="Học viên đã chọn"
              hint={`${selectedCount.toLocaleString('vi-VN')} học viên được tích chọn`}
            />
            <ExportOptionCard
              checked={scope === 'filtered'}
              onSelect={() => setScope('filtered')}
              title="Toàn bộ kết quả lọc"
              hint={`${totalFilteredCount.toLocaleString('vi-VN')} học viên thỏa điều kiện`}
            />
          </div>
        </fieldset>

        {/* Format selector */}
        <fieldset>
          <legend className={FIELD_LABEL}>Định dạng tệp tin</legend>
          <div role="radiogroup" aria-label="Định dạng tệp tin" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ExportOptionCard
              checked={format === 'xlsx'}
              onSelect={() => setFormat('xlsx')}
              icon={<FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
              title="Excel Workbook (.xlsx)"
              hint="Chuẩn OpenXML, giữ định dạng số SĐT"
            />
            <ExportOptionCard
              checked={format === 'csv'}
              onSelect={() => setFormat('csv')}
              icon={<FileText className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />}
              title="CSV UTF-8 (.csv)"
              hint="Kèm BOM, hỗ trợ tiếng Việt có dấu"
            />
          </div>
        </fieldset>

        {/* Columns picker */}
        <div role="group" aria-labelledby="student-export-columns-label">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span id="student-export-columns-label" className={`${FIELD_LABEL} mb-0`}>
              Chọn các trường xuất dữ liệu{' '}
              <span className="tabular-nums normal-case">
                ({selectedColumns.length}/{EXPORTABLE_COLUMNS.length})
              </span>
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="xs" onClick={handleSelectAllColumns}>
                Chọn tất cả
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={handleDeselectAllColumns}>
                Tối thiểu
              </Button>
            </div>
          </div>

          <div className="grid max-h-[35dvh] grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-2 min-[420px]:grid-cols-2 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900/40">
            {EXPORTABLE_COLUMNS.map((col) => (
              <label
                key={col.key}
                className="flex min-w-0 cursor-pointer items-center gap-2 rounded p-1 hover:bg-white dark:hover:bg-slate-800"
              >
                <Checkbox checked={selectedColumns.includes(col.key)} onCheckedChange={() => toggleColumn(col.key)} />
                <span className="truncate text-slate-700 dark:text-slate-300" title={col.label}>
                  {col.label}
                </span>
              </label>
            ))}
          </div>
          {noColumns && (
            <p role="alert" className={FIELD_ERROR}>
              Chọn ít nhất một trường để xuất dữ liệu.
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
};

/** Thẻ lựa chọn dạng radio (phạm vi / định dạng) — có mô tả phụ nên không dùng ChoiceButtons. */
const ExportOptionCard: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  title: string;
  hint: string;
  icon?: React.ReactNode;
}> = ({ checked, disabled, onSelect, title, hint, icon }) => (
  <button
    type="button"
    role="radio"
    aria-checked={checked}
    disabled={disabled}
    onClick={onSelect}
    className={`flex min-w-0 items-center gap-2.5 rounded-md border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-40 ${
      checked
        ? 'border-sky-500 bg-sky-50/60 text-sky-950 ring-1 ring-sky-500 dark:bg-sky-950/40 dark:text-sky-100'
        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
    }`}
  >
    {icon}
    <span className="min-w-0">
      <span className="block truncate font-semibold">{title}</span>
      <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>
    </span>
  </button>
);
