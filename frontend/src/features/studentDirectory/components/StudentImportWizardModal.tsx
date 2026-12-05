import React, { useMemo, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { Checkbox } from '@/components/ui/checkbox';
import {
  StudentBatchResult,
  StudentImportParseResult,
  StudentImportPreviewResult,
  StudentImportPreviewRow,
  StudentOrgFilters,
} from '../types/studentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';
import {
  useCommitImport,
  useParseImportFile,
  usePreviewImport,
} from '../hooks/useStudentDirectory';

interface StudentImportWizardModalProps {
  isOpen: boolean;
  orgFilters?: StudentOrgFilters | null;
  onClose: () => void;
  onImportComplete?: () => void;
}

/**
 * Khoá trường hệ thống — khớp `ImportHeaderAliases` trong StudentDirectoryImportExportService.
 * Cần ít nhất "Họ và tên" HOẶC cặp "Họ đệm" + "Tên".
 */
const SYSTEM_FIELDS = [
  { key: 'code', label: 'Mã học viên (để trống để tự sinh)' },
  { key: 'fullName', label: 'Họ và tên' },
  { key: 'lastName', label: 'Họ đệm' },
  { key: 'firstName', label: 'Tên' },
  { key: 'dateOfBirth', label: 'Ngày sinh (dd/MM/yyyy hoặc yyyy-MM-dd)' },
  { key: 'gender', label: 'Giới tính (Nam / Nữ)' },
  { key: 'phoneNumber', label: 'Số điện thoại' },
  { key: 'email', label: 'Email' },
  { key: 'identificationNumber', label: 'Số CCCD/CMND/Hộ chiếu' },
  { key: 'nationality', label: 'Quốc tịch' },
  { key: 'educationLevel', label: 'Trình độ học vấn' },
  { key: 'degree', label: 'Bằng cấp' },
  { key: 'school', label: 'Trường' },
  { key: 'province', label: 'Tỉnh/Thành phố thường trú' },
  { key: 'ward', label: 'Phường/Xã thường trú' },
  { key: 'addressDetail', label: 'Địa chỉ chi tiết' },
  { key: 'salesOwnerCode', label: 'Mã Sales phụ trách' },
  { key: 'processingStaffCode', label: 'Mã cán bộ xử lý' },
  { key: 'enrollmentDate', label: 'Ngày nhập học' },
  { key: 'trainingStatus', label: 'Trạng thái học viên' },
  { key: 'intakeTerm', label: 'Kỳ nhập học' },
  { key: 'targetSchool', label: 'Trường du học' },
  { key: 'passportNumber', label: 'Số hộ chiếu' },
  { key: 'passportExpiryDate', label: 'Hộ chiếu hết hạn' },
  { key: 'highSchoolAbsentDays', label: 'Số buổi nghỉ cấp 3' },
  { key: 'studyAbroadAspiration', label: 'Nguyện vọng du học' },
  { key: 'lastContactDate', label: 'Ngày liên hệ gần nhất' },
  { key: 'expectedDepartureMonth', label: 'Kỳ bay dự kiến' },
  { key: 'notes', label: 'Ghi chú' },
];

/** UI giữ map field -> header; API dùng header -> field. */
const toApiMappings = (fieldToHeader: Record<string, string>): Record<string, string> => {
  const result: Record<string, string> = {};
  Object.entries(fieldToHeader).forEach(([field, header]) => {
    if (header) result[header] = field;
  });
  return result;
};

const fromApiMappings = (headerToField: Record<string, string>): Record<string, string> => {
  const result: Record<string, string> = {};
  Object.entries(headerToField).forEach(([header, field]) => {
    if (field && !result[field]) result[field] = header;
  });
  return result;
};

type WizardStep = 1 | 2 | 3 | 4 | 5;

const WIZARD_STEPS: { num: WizardStep; label: string }[] = [
  { num: 1, label: 'Tải file' },
  { num: 2, label: 'Khớp cột' },
  { num: 3, label: 'Tổ chức' },
  { num: 4, label: 'Kiểm tra' },
  { num: 5, label: 'Kết quả' },
];

const previewRowStatus = (r: StudentImportPreviewRow) =>
  !r.isValid
    ? { code: 'Invalid', label: 'Lỗi', tone: 'danger' as const, detail: r.errors.map((err) => err.message).join(', ') }
    : r.isDuplicate
      ? { code: 'Duplicate', label: 'Trùng lặp', tone: 'warning' as const, detail: r.duplicateMessage || '' }
      : { code: 'Valid', label: 'Hợp lệ', tone: 'success' as const, detail: '' };

const PREVIEW_COLUMNS: DataGridColumn<StudentImportPreviewRow>[] = [
  {
    id: 'rowIndex',
    header: 'Dòng',
    accessorKey: 'rowIndex',
    width: 70,
    align: 'right',
    cell: ({ row }) => <span className="font-mono tabular-nums">{row.rowIndex}</span>,
  },
  {
    id: 'fullName',
    header: 'Họ và tên',
    width: 200,
    minWidth: 160,
    accessorFn: (r) => [r.lastName, r.firstName].filter(Boolean).join(' ') || '—',
    cellClassName: 'font-medium',
  },
  { id: 'phoneNumber', header: 'SĐT', width: 120, accessorFn: (r) => r.phoneNumber || '—' },
  { id: 'email', header: 'Email', width: 200, accessorFn: (r) => r.email || '—' },
  {
    id: 'status',
    header: 'Trạng thái',
    width: 280,
    minWidth: 200,
    accessorFn: (r) => {
      const st = previewRowStatus(r);
      return st.detail ? `${st.label}: ${st.detail}` : st.label;
    },
    cell: ({ row }) => {
      const st = previewRowStatus(row);
      return (
        <div className="flex min-w-0 items-center gap-1.5" title={st.detail || undefined}>
          <StatusBadge status={st.code} label={st.label} tone={st.tone} size="sm" />
          {st.detail && <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">{st.detail}</span>}
        </div>
      );
    },
  },
];

const hasNameMapping = (m: Record<string, string>) =>
  Boolean(m.fullName) || (Boolean(m.lastName) && Boolean(m.firstName));

export const StudentImportWizardModal: React.FC<StudentImportWizardModalProps> = ({
  isOpen,
  orgFilters,
  onClose,
  onImportComplete,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [parseResult, setParseResult] = useState<StudentImportParseResult | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [selectedLegalEntityId, setSelectedLegalEntityId] = useState('');
  const [selectedBusinessUnitId, setSelectedBusinessUnitId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [previewResult, setPreviewResult] = useState<StudentImportPreviewResult | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [commitResult, setCommitResult] = useState<StudentBatchResult | null>(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);

  const parseMutation = useParseImportFile();
  const previewMutation = usePreviewImport();
  const commitMutation = useCommitImport();

  const legalEntities = orgFilters?.legalEntities || [];
  const businessUnits = selectedLegalEntityId
    ? (orgFilters?.businessUnits || []).filter((bu) => bu.parentId === selectedLegalEntityId)
    : [];
  const branches = selectedLegalEntityId
    ? (orgFilters?.branches || []).filter(
        (b) =>
          b.legalEntityId === selectedLegalEntityId &&
          (!selectedBusinessUnitId || b.businessUnitId === selectedBusinessUnitId)
      )
    : [];

  const handleDownloadTemplate = async () => {
    try {
      setIsDownloadingTemplate(true);
      await studentDirectoryService.downloadImportTemplate();
    } catch {
      // Toast already shown
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    try {
      const res = await parseMutation.mutateAsync(selected);
      setParseResult(res);
      setColumnMapping(fromApiMappings(res.suggestedMappings || {}));
      setStep(2);
    } catch {
      // handled
    }
  };

  const handleProceedToOrg = () => {
    if (!hasNameMapping(columnMapping)) {
      return;
    }
    setStep(3);
  };

  const handleProceedToPreview = async () => {
    if (!selectedLegalEntityId || !parseResult) return;

    try {
      const res = await previewMutation.mutateAsync({
        legalEntityId: selectedLegalEntityId,
        businessUnitId: selectedBusinessUnitId || null,
        branchId: selectedBranchId || null,
        columnMappings: toApiMappings(columnMapping),
        rows: parseResult.rows,
      });
      setPreviewResult(res);
      setStep(4);
    } catch {
      // handled
    }
  };

  const handleCommit = async () => {
    if (!parseResult || !selectedLegalEntityId) return;

    try {
      const res = await commitMutation.mutateAsync({
        idempotencyKey: crypto.randomUUID(),
        legalEntityId: selectedLegalEntityId,
        businessUnitId: selectedBusinessUnitId || null,
        branchId: selectedBranchId || null,
        skipDuplicates,
        columnMappings: toApiMappings(columnMapping),
        rows: parseResult.rows,
      });
      setCommitResult(res);
      setStep(5);
      onImportComplete?.();
    } catch {
      // handled
    }
  };

  const previewRowHighlight = useMemo(
    () => (r: StudentImportPreviewRow) => (r.isValid ? null : { className: 'bg-rose-50/40 dark:bg-rose-950/20' }),
    []
  );

  const resetAll = () => {
    setStep(1);
    setParseResult(null);
    setColumnMapping({});
    setSelectedLegalEntityId('');
    setSelectedBusinessUnitId('');
    setSelectedBranchId('');
    setPreviewResult(null);
    setCommitResult(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        resetAll();
        onClose();
      }}
      isDirty={step > 1 && step < 5 && !commitMutation.isPending}
      dirtyConfirmMessage="Quy trình nhập dữ liệu đang dở dang. Nếu đóng ngay, tệp đã tải và cấu hình khớp cột sẽ bị huỷ."
      title="Quy trình Nhập Dữ liệu Học viên Chuyên nghiệp"
      description="Hướng dẫn 5 bước nhập học viên hàng loạt từ tệp tin Excel/CSV với kiểm tra định dạng và phòng chống trùng lặp."
      size="2xl"
      footer={
        <div className="flex items-center justify-between w-full">
          <div>
            {step > 1 && step < 5 && (
              <Button
                variant="secondary"
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : s))}
                icon={<ArrowLeft className="w-3.5 h-3.5" />}
              >
                Quay lại
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <Button
                variant="secondary"
                onClick={() => {
                  resetAll();
                  onClose();
                }}
              >
                Đóng
              </Button>
            )}

            {step === 2 && (
              <Button
                variant="primary"
                onClick={handleProceedToOrg}
                disabled={!hasNameMapping(columnMapping)}
                icon={<ArrowRight className="w-3.5 h-3.5" />}
              >
                Tiếp tục: Chọn tổ chức
              </Button>
            )}

            {step === 3 && (
              <Button
                variant="primary"
                onClick={handleProceedToPreview}
                disabled={!selectedLegalEntityId || previewMutation.isPending}
                isLoading={previewMutation.isPending}
                icon={<ArrowRight className="w-3.5 h-3.5" />}
              >
                Kiểm tra trước dữ liệu
              </Button>
            )}

            {step === 4 && (
              <Button
                variant="primary"
                onClick={handleCommit}
                disabled={
                  commitMutation.isPending || (previewResult?.validCount || 0) === 0
                }
                isLoading={commitMutation.isPending}
              >
                Xác nhận nhập vào hệ thống
              </Button>
            )}

            {step === 5 && (
              <Button
                variant="primary"
                onClick={() => {
                  resetAll();
                  onClose();
                }}
              >
                Hoàn tất
              </Button>
            )}
          </div>
        </div>
      }
    >
      {/* Wizard Step Indicators */}
      <ol
        aria-label="Các bước nhập dữ liệu"
        className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs short:mb-3 short:pb-2 dark:border-slate-800"
      >
        {WIZARD_STEPS.map((s) => {
          const state = step === s.num ? 'current' : step > s.num ? 'done' : 'todo';
          return (
            <li
              key={s.num}
              aria-current={state === 'current' ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-1.5 ${
                state === 'current'
                  ? 'font-bold text-sky-600 dark:text-sky-400'
                  : state === 'done'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  state === 'current'
                    ? 'bg-sky-600 text-white'
                    : state === 'done'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                }`}
              >
                {state === 'done' ? <CheckCircle2 className="h-3 w-3" /> : s.num}
              </span>
              <span className={`truncate ${state === 'current' ? '' : 'max-sm:hidden'}`}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      {/* STEP 1: UPLOAD FILE & DOWNLOAD TEMPLATE */}
      {step === 1 && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-col gap-2 rounded-lg border border-sky-100 bg-sky-50/50 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-sky-900/40 dark:bg-sky-950/30">
            <div className="flex min-w-0 items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Biểu mẫu nhập học viên chuẩn (.xlsx)
                </div>
                <div className="text-[11px] text-slate-500">
                  Tải biểu mẫu Excel có cấu trúc và chú thích sẵn để nhập liệu chính xác nhất.
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              className="shrink-0"
              onClick={handleDownloadTemplate}
              isLoading={isDownloadingTemplate}
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Tải biểu mẫu
            </Button>
          </div>

          <label className="relative flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/40 p-8 text-center transition-colors focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20 hover:border-sky-500 short:p-5 dark:border-slate-700 dark:bg-slate-900/40">
            <Upload className="mb-2 h-10 w-10 text-slate-400 short:h-8 short:w-8" />
            <span className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
              Chọn tệp tin Excel (.xlsx) hoặc CSV (.csv)
            </span>
            <span className="text-[11px] text-slate-500 mt-1">
              Kéo thả tệp tin vào đây hoặc nhấn để duyệt tệp tin từ máy tính
            </span>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={handleFileChange}
              disabled={parseMutation.isPending}
              className="sr-only"
            />
          </label>

          {parseMutation.isPending && (
            <div role="status" className="text-center text-xs text-slate-500 animate-pulse">
              Đang phân tích cấu trúc cột của tệp tin...
            </div>
          )}
        </div>
      )}

      {/* STEP 2: KHỚP NỐI CỘT */}
      {step === 2 && parseResult && (
        <div className="space-y-4 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400">
            Tệp tin <strong>{parseResult.fileName}</strong> có {parseResult.totalRows} dòng. Vui
            lòng chỉ định cột tương ứng từ tệp tin vào hệ thống. Bắt buộc khớp{' '}
            <strong>Họ và tên</strong> hoặc cặp <strong>Họ đệm + Tên</strong>.
          </div>

          <div className="max-h-[45dvh] space-y-2 overflow-y-auto pr-1">
            {SYSTEM_FIELDS.map((f) => (
              <div
                key={f.key}
                className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0 sm:w-1/2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {f.label}
                  </span>
                </div>

                <CustomSelect
                  size="sm"
                  containerClassName="w-full sm:w-1/2"
                  ariaLabel={f.label}
                  value={columnMapping[f.key] || ''}
                  onChange={(v) =>
                    setColumnMapping((prev) => ({ ...prev, [f.key]: v }))
                  }
                  placeholder="-- Bỏ qua cột này --"
                  options={[
                    { value: '', label: '-- Bỏ qua cột này --' },
                    ...parseResult.headers.map((h) => ({ value: h, label: h })),
                  ]}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEP 3: TỔ CHỨC TIẾP NHẬN */}
      {step === 3 && (
        <div className="grid gap-x-4 gap-y-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400">
            Chọn phạm vi tổ chức tiếp nhận để phân quyền quản trị Direct GBAC cho các học viên này:
          </div>

          <div>
            <CustomSelect
              label="Pháp nhân tiếp nhận"
              required
              searchable
              value={selectedLegalEntityId}
              onChange={(v) => {
                setSelectedLegalEntityId(v);
                setSelectedBusinessUnitId('');
                setSelectedBranchId('');
              }}
              placeholder="-- Chọn pháp nhân --"
              options={legalEntities.map((le) => ({ value: le.id, label: `${le.name} (${le.code})` }))}
            />
          </div>

          {businessUnits.length > 0 && (
            <div>
              <CustomSelect
                label="Đơn vị kinh doanh (Tùy chọn)"
                value={selectedBusinessUnitId}
                onChange={(v) => {
                  setSelectedBusinessUnitId(v);
                  setSelectedBranchId('');
                }}
                placeholder="-- Tất cả đơn vị --"
                options={[
                  { value: '', label: '-- Tất cả đơn vị --' },
                  ...businessUnits.map((bu) => ({ value: bu.id, label: bu.name })),
                ]}
              />
            </div>
          )}

          {branches.length > 0 && (
            <div>
              <CustomSelect
                label="Cơ sở đào tạo (Tùy chọn)"
                value={selectedBranchId}
                onChange={(v) => setSelectedBranchId(v)}
                placeholder="-- Phân bổ sau --"
                options={[
                  { value: '', label: '-- Phân bổ sau --' },
                  ...branches.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            </div>
          )}
        </div>
      )}

      {/* STEP 4: PREVIEW & DUPLICATE CHECK */}
      {step === 4 && previewResult && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2 text-center tabular-nums sm:grid-cols-4">
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <div className="text-[11px] text-slate-500">Tổng số dòng</div>
              <div className="text-lg font-bold text-slate-800 dark:text-slate-200">
                {previewResult.total}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
              <div className="text-[11px]">Hợp lệ</div>
              <div className="text-lg font-bold">{previewResult.validCount}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
              <div className="text-[11px]">Lỗi định dạng</div>
              <div className="text-lg font-bold">{previewResult.errorCount}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">
              <div className="text-[11px]">Nghi vấn trùng</div>
              <div className="text-lg font-bold">{previewResult.duplicateCount}</div>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2 dark:border-amber-900/40 dark:bg-amber-950/20">
            <Checkbox checked={skipDuplicates} onCheckedChange={(v) => setSkipDuplicates(v === true)} />
            <span className="text-slate-800 dark:text-slate-200 font-medium">
              Bỏ qua các dòng bị nghi vấn trùng lặp (khuyên dùng để giữ sạch dữ liệu)
            </span>
          </label>

          <div className="flex h-[40dvh] min-h-[200px] flex-col overflow-hidden rounded-lg border border-slate-200 short:h-[36dvh] dark:border-slate-800">
            <BaseDataGrid<StudentImportPreviewRow>
              compact
              data={previewResult.rows}
              columns={PREVIEW_COLUMNS}
              keyExtractor={(r) => String(r.rowIndex)}
              gridStorageKey="student_import_preview"
              rowHighlight={previewRowHighlight}
              enableToolbar={false}
              enableExcelMode={false}
              enableConditionalFormatting={false}
              enableFooter={false}
              enablePagination={false}
              emptyText="Tệp không có dòng dữ liệu nào để kiểm tra."
            />
          </div>
        </div>
      )}

      {/* STEP 5: COMMIT RESULT */}
      {step === 5 && commitResult && (
        <div className="space-y-4 text-xs text-center py-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Quá trình nhập dữ liệu hoàn tất!
          </h3>
          <p className="text-slate-500">
            Đã nhập thành công <strong>{commitResult.succeeded}</strong> học viên vào hệ thống.
            {commitResult.failed > 0 && (
              <span className="text-rose-600 ml-1">
                ({commitResult.failed} dòng không hợp lệ bị bỏ qua).
              </span>
            )}
          </p>
        </div>
      )}
    </Modal>
  );
};
