import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Check,
  Edit3,
  Filter,
  Plus,
  PlusCircle,
  RotateCcw,
  Save,
  Trash2,
  BookOpen,
  ClipboardCopy,
  Columns3,
  Eraser,
  HelpCircle,
  Lightbulb,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import {
  Button,
  EmptyState,
  ConfirmDialog,
  CustomSelect,
  type SelectOption as CustomSelectOption,
  BaseDataGrid,
  type DataGridColumn,
} from '@/components/common';
import type { SelectOption } from '@/components/common/datagrid/index';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { useGeographyUnits } from '../../system-geography/hooks/useGeography';
import { useStudentBatchCreate, useStudentBatchUpdate } from '../hooks/useStudentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { mergeBatchRowWithProfile } from './studentProfileMapping';
import { useFormGridSchema, useFormPublishedSchema } from '../../systemForms/hooks/useSystemForms';
import { QuickEntryCollectionEditorModal } from '../../systemForms/components/QuickEntryCollectionEditorModal';
import { mapRepeatableColumnsToSubGrid } from '../../systemForms/components/DynamicFieldRenderer';
import type { StudentAcademicResult } from '../types/studentDirectory';

import {
  STUDENT_CATALOGS,
  type StudentBatchRowRequest,
  type StudentBatchResult,
} from '../types/studentDirectory';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

/**
 * Một dòng trong lưới nhập nhanh (MODE B).
 * `partyId` rỗng => dòng MỚI (POST /students/batch); có giá trị => dòng CẬP NHẬT (PUT /students/batch).
 */
export interface QuickEntryRow {
  /** Khóa tạm thời phía client. */
  rowKey: string;
  partyId?: string | null;
  rowVersion?: string | null;

  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  phoneNumber: string;
  email: string;

  educationLevelName: string;
  degreeName: string;
  schoolName: string;
  additionalCertificates: string;
  ethnicityName: string;
  maritalStatusName: string;

  permanentProvinceName: string;
  permanentWardName: string;
  permanentAddressDetail: string;
  temporaryProvinceName: string;
  temporaryWardName: string;
  temporaryAddressDetail: string;

  lastContactDate: string;
  emergencyContact1Name: string;
  emergencyContact1Phone: string;
  emergencyContact2Name: string;
  emergencyContact2Phone: string;
  notes: string;
  customFields?: Record<string, unknown>;
  academicResults?: StudentAcademicResult[];
  [key: string]: unknown;
}

/** Một dòng trong collection con (lặp lại) sửa qua QuickEntryCollectionEditorModal. */
type CollectionItem = Record<string, unknown>;

/** Mục danh mục / đơn vị hành chính tối thiểu để dựng option & tra ngược Id. */
interface NamedCodeItem {
  id: string;
  name?: string | null;
  code?: string | null;
}

const emptyRow = (index: number): QuickEntryRow => ({
  rowKey: `new-${index}-${Math.random().toString(36).slice(2, 9)}`,
  partyId: null,
  rowVersion: null,
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  gender: '',
  phoneNumber: '',
  email: '',
  educationLevelName: '',
  degreeName: '',
  schoolName: '',
  additionalCertificates: '',
  ethnicityName: '',
  maritalStatusName: '',
  permanentProvinceName: '',
  permanentWardName: '',
  permanentAddressDetail: '',
  temporaryProvinceName: '',
  temporaryWardName: '',
  temporaryAddressDetail: '',
  lastContactDate: '',
  emergencyContact1Name: '',
  emergencyContact1Phone: '',
  emergencyContact2Name: '',
  emergencyContact2Phone: '',
  notes: '',
  customFields: {},
  academicResults: [],
});

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Nam' },
  { value: 'Female', label: 'Nữ' },
  { value: 'Other', label: 'Khác' },
];

export const normalizeGenderInput = (value: string): string => {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower === 'male' || lower === 'nam' || lower === 'm') return 'Male';
  if (lower === 'female' || lower === 'nữ' || lower === 'nu' || lower === 'f') return 'Female';
  if (lower === 'other' || lower === 'khác' || lower === 'khac' || lower === 'o') return 'Other';
  return raw;
};

/** Chuẩn hóa ngày nhập tay hoặc dán từ Excel: dd/MM/yyyy, yyyy-MM-dd hoặc Excel serial -> yyyy-MM-dd. */
export const normalizeDateInput = (value: string): string | null => {
  const raw = (value ?? '').trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const dmy = raw.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // Excel serial (1900 date system) - số nguyên trong khoảng 1..60000.
  if (/^\d{1,5}$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 0 && serial < 60000) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      if (!Number.isNaN(date.getTime())) {
        return date.toISOString().slice(0, 10);
      }
    }
  }

  return raw; // Trả về raw nếu chưa parse được để hiển thị cho người dùng thấy và sửa
};

/** Giữ số 0 đầu trong số điện thoại (Excel hay tự bỏ leading zero khi paste). */
export const normalizePhone = (value: string): string => {
  let raw = (value ?? '').trim();
  if (!raw) return '';
  if (raw.length > 1 && raw.startsWith("'")) raw = raw.slice(1);
  return raw.replace(/[^\d+]/g, '');
};

const isRowEmpty = (row: QuickEntryRow): boolean => {
  return (
    !row.firstName.trim() &&
    !row.lastName.trim() &&
    !row.phoneNumber.trim() &&
    !row.email.trim() &&
    !row.dateOfBirth.trim() &&
    !row.notes.trim() &&
    !row.emergencyContact1Name.trim() &&
    !row.emergencyContact1Phone.trim() &&
    !row.emergencyContact2Name.trim() &&
    !row.emergencyContact2Phone.trim()
  );
};

export const validateClientRow = (row: QuickEntryRow): string | null => {
  if (isRowEmpty(row)) return null;

  if (!row.firstName.trim() || !row.lastName.trim()) {
    return 'Họ đệm và Tên học viên không được để trống.';
  }

  const hasEC1Name = Boolean(row.emergencyContact1Name?.trim());
  const hasEC1Phone = Boolean(row.emergencyContact1Phone?.trim());
  if (hasEC1Name !== hasEC1Phone) {
    return 'Người liên hệ khẩn cấp 1: Phải nhập cả Họ tên và Số điện thoại, hoặc để trống cả hai.';
  }

  const hasEC2Name = Boolean(row.emergencyContact2Name?.trim());
  const hasEC2Phone = Boolean(row.emergencyContact2Phone?.trim());
  if (hasEC2Name !== hasEC2Phone) {
    return 'Người liên hệ khẩn cấp 2: Phải nhập cả Họ tên và Số điện thoại, hoặc để trống cả hai.';
  }

  if (row.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim())) {
    return `Email "${row.email.trim()}" không đúng định dạng.`;
  }

  const cleanPhone = row.phoneNumber ? normalizePhone(row.phoneNumber) : '';
  if (cleanPhone && cleanPhone.replace(/[^\d]/g, '').length < 9) {
    return `Số điện thoại "${cleanPhone}" phải có ít nhất 9 chữ số.`;
  }

  return null;
};

interface StudentQuickEntryGridProps {
  legalEntityId: string;
  legalEntityOptions?: CustomSelectOption[];
  isLoadingLegalEntities?: boolean;
  onLegalEntityChange?: (value: string | null) => void;
  onSaved: () => void;
}

let rowCounter = 0;

type ColumnGroupKey = 'basic' | 'education' | 'address' | 'emergency' | 'extra';

/**
 * MODE B - Lưới nhập nhanh học viên giống bảng tính Excel (PO yêu cầu cao nhất).
 *
 * - Tái sử dụng `BaseDataGrid` (common/datagrid).
 * - Dán trực tiếp từ Excel bằng Ctrl+V theo thứ tự cột và tự động mở rộng số dòng (`onAutoAddRows`).
 * - Chuẩn hóa tức thì định dạng ngày, giới tính (Nam/Nữ/Khác -> Male/Female/Other) và số điện thoại.
 * - Hỗ trợ xóa dòng, thêm 1 hoặc 5 dòng, lọc riêng dòng lỗi.
 * - Phím tắt Ctrl+S để lưu.
 * - Cập nhật trạng thái từng dòng khi lưu hàng loạt (Batch partial success).
 */
export const StudentQuickEntryGrid: React.FC<StudentQuickEntryGridProps> = ({
  legalEntityId,
  legalEntityOptions = [],
  isLoadingLegalEntities = false,
  onLegalEntityChange,
  onSaved,
}) => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 320 });
  const [rows, setRows] = useState<QuickEntryRow[]>(() => [
    emptyRow(0),
    emptyRow(1),
    emptyRow(2),
    emptyRow(3),
    emptyRow(4),
  ]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [dirtyRowKeys, setDirtyRowKeys] = useState<Set<string>>(new Set());
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [filterErrorsOnly, setFilterErrorsOnly] = useState(false);
  // Màn hẹp (< 640px): không ghim cột Trạng thái, ẩn chữ cái cột để nhường chỗ cho ô nhập.
  const isWideGrid = useMediaQuery('(min-width: 640px)');
  const [errorListOpen, setErrorListOpen] = useState(false);

  const educationLevelLookup = useItemLookup(STUDENT_CATALOGS.educationLevel);
  const degreeLookup = useItemLookup(STUDENT_CATALOGS.degree);
  const schoolLookup = useItemLookup(STUDENT_CATALOGS.school);
  const ethnicityLookup = useItemLookup(STUDENT_CATALOGS.ethnicity);
  const maritalStatusLookup = useItemLookup(STUDENT_CATALOGS.maritalStatus);

  const provincesQuery = useGeographyUnits({
    unitTypeCode: 'PROV',
    isActive: true,
    page: 1,
    pageSize: 200,
    sortBy: 'Name',
    sortOrder: 'ASC',
  });

  const batchCreate = useStudentBatchCreate();
  const batchUpdate = useStudentBatchUpdate();

  const toSelectOptions = (data: readonly NamedCodeItem[] | undefined): SelectOption[] =>
    (data ?? []).map((item) => ({
      value: item.name ?? '',
      label: item.name ?? '',
      sublabel: item.code ?? undefined,
    }));

  const educationOptions = toSelectOptions(educationLevelLookup.data);
  const degreeOptions = toSelectOptions(degreeLookup.data);
  const schoolOptions = toSelectOptions(schoolLookup.data);
  const ethnicityOptions = toSelectOptions(ethnicityLookup.data);
  const maritalStatusOptions = toSelectOptions(maritalStatusLookup.data);
  const provinceOptions = toSelectOptions(provincesQuery.data?.items);
  const [collectionEditorRow, setCollectionEditorRow] = useState<{
    rowKey: string;
    groupCode: string;
    bindingMode: string;
    title: string;
    items: CollectionItem[];
  } | null>(null);

  const gridSchemaQuery = useFormGridSchema('STUDENT_PROFILE', 'STUDENT_QUICK_ENTRY');
  const publishedSchemaQuery = useFormPublishedSchema('STUDENT_PROFILE');
  const leadSourceLookup = useItemLookup('STUDENT_LEAD_SOURCE');
  const leadSourceOptions = useMemo(
    () => toSelectOptions(leadSourceLookup.data),
    [leadSourceLookup.data]
  );

  const handleSaveCollectionItems = (updatedItems: CollectionItem[]) => {
    if (!collectionEditorRow) return;
    setRows((current) =>
      current.map((r) => {
        if (r.rowKey === collectionEditorRow.rowKey) {
          if (
            collectionEditorRow.groupCode === 'ACADEMIC_RESULTS' ||
            collectionEditorRow.bindingMode === 'BUSINESS_COLLECTION'
          ) {
            return {
              ...r,
              academicResults: updatedItems as unknown as StudentAcademicResult[],
            };
          }
          return {
            ...r,
            customFields: {
              ...(r.customFields || {}),
              [collectionEditorRow.groupCode]: updatedItems,
            },
          };
        }
        return r;
      })
    );
    setDirtyRowKeys((prev) => new Set(prev).add(collectionEditorRow.rowKey));
    setCollectionEditorRow(null);
    toast.success(`Đã cập nhật "${collectionEditorRow.title}" cho dòng này.`);
  };

  const dynamicColumns = useMemo<DataGridColumn<QuickEntryRow>[]>(() => {
    if (!gridSchemaQuery.data?.columns) return [];

    return gridSchemaQuery.data.columns
      .filter((col) => col.catalogIsActive !== false)
      .map((col) => {
      let editorType: DataGridColumn<QuickEntryRow>['editorType'] = undefined;
      let editorOptions: SelectOption[] | undefined = undefined;

      if (col.dataType === 'SELECT' || col.catalogCode) {
        editorType = 'select';
        if (col.catalogCode === 'STUDENT_LEAD_SOURCE' || col.fieldCode === 'student_lead_source') {
          editorOptions = leadSourceOptions;
        }
      }

      return {
        id: col.fieldCode,
        header: `${col.label}${col.required ? ' *' : ''}`,
        width: col.width || 140,
        editable: col.editable,
        accessorKey: col.fieldCode,
        editorType,
        editorOptions,
        cell: ({ row }: { row: QuickEntryRow }) => {
          const val = row[col.fieldCode] ?? row.customFields?.[col.fieldCode];
          if (!val) return <span className="text-slate-400 italic text-[11px]">--</span>;
          return <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{String(val)}</span>;
        },
      };
    });
  }, [gridSchemaQuery.data?.columns, leadSourceOptions]);

  const summaryColumns = useMemo<DataGridColumn<QuickEntryRow>[]>(() => {
    if (!gridSchemaQuery.data?.repeatableSummaryColumns) return [];

    return gridSchemaQuery.data.repeatableSummaryColumns.map((summary) => ({
      id: `_summary_${summary.groupCode}`,
      header: summary.label,
      width: 150,
      editable: false,
      align: 'center' as const,
      cell: ({ row }: { row: QuickEntryRow }) => {
        const isBusinessAcademic =
          summary.groupCode === 'ACADEMIC_RESULTS' ||
          summary.bindingMode === 'BUSINESS_COLLECTION';
        const customItems = row.customFields?.[summary.groupCode];
        const items: CollectionItem[] = isBusinessAcademic
          ? ((row.academicResults || []) as unknown as CollectionItem[])
          : Array.isArray(customItems)
            ? (customItems as CollectionItem[])
            : [];
        const count = items.length;

        return (
          <button
            type="button"
            data-testid={`quick-entry-summary-${summary.groupCode}-${row.rowKey}`}
            onClick={(e) => {
              e.stopPropagation();
              setCollectionEditorRow({
                rowKey: row.rowKey,
                groupCode: summary.groupCode,
                bindingMode: summary.bindingMode || 'CUSTOM_COLLECTION',
                title: `${summary.label} - ${row.lastName || ''} ${row.firstName || 'Học viên'}`,
                items,
              });
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900 border border-sky-200 dark:border-sky-800 transition-colors cursor-pointer"
            title={`Nhấp để xem/sửa ${summary.label}`}
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>
              {count > 0
                ? isBusinessAcademic
                  ? `${count} năm học`
                  : `${count} dòng`
                : isBusinessAcademic
                  ? '+ Nhập điểm'
                  : '+ Nhập lịch sử'}
            </span>
          </button>
        );
      },
    }));
  }, [gridSchemaQuery.data?.repeatableSummaryColumns]);

  const normalizeFieldValue = useCallback((field: string, rawValue: unknown): string => {
    const strVal = rawValue === null || rawValue === undefined ? '' : String(rawValue);
    if (field === 'dateOfBirth' || field === 'lastContactDate') {
      return normalizeDateInput(strVal) ?? '';
    }
    if (
      field === 'phoneNumber' ||
      field === 'emergencyContact1Phone' ||
      field === 'emergencyContact2Phone'
    ) {
      return normalizePhone(strVal);
    }
    if (field === 'gender') {
      return normalizeGenderInput(strVal);
    }
    return strVal;
  }, []);

  const handleBatchCellsChange = useCallback(
    (changes: Array<{ rowKey: string; field: string; newValue: unknown }>) => {
      if (changes.length === 0) return;

      const touchedKeys = new Set<string>();
      changes.forEach((c) => touchedKeys.add(c.rowKey));

      setRows((current) => {
        const mapByRowKey = new Map<string, Record<string, string>>();
        changes.forEach((c) => {
          const patch = mapByRowKey.get(c.rowKey) ?? {};
          patch[c.field] = normalizeFieldValue(c.field, c.newValue);
          mapByRowKey.set(c.rowKey, patch);
        });

        const nextRows = current.map((row) => {
          const patch = mapByRowKey.get(row.rowKey);
          if (!patch) return row;
          const updatedCustomFields = { ...(row.customFields || {}) };
          Object.keys(patch).forEach((k) => {
            updatedCustomFields[k] = patch[k];
          });
          return { ...row, ...patch, customFields: updatedCustomFields };
        });

        // Clear resolved errors on edited rows immediately
        setRowErrors((prevErrors) => {
          const nextErrors = { ...prevErrors };
          nextRows.forEach((row) => {
            if (touchedKeys.has(row.rowKey) && nextErrors[row.rowKey]) {
              const validationErr = validateClientRow(row);
              if (!validationErr) {
                delete nextErrors[row.rowKey];
              } else {
                nextErrors[row.rowKey] = validationErr;
              }
            }
          });
          return nextErrors;
        });

        return nextRows;
      });

      setDirtyRowKeys((prev) => {
        const next = new Set(prev);
        touchedKeys.forEach((k) => next.add(k));
        return next;
      });
    },
    [normalizeFieldValue]
  );

  const handleAutoAddRows = useCallback((neededCount: number): QuickEntryRow[] => {
    const added: QuickEntryRow[] = [];
    for (let i = 0; i < neededCount; i++) {
      added.push(emptyRow(Date.now() + i));
    }
    setRows((current) => [...current, ...added]);
    return added;
  }, []);

  const handleAddRows = (count: number) => {
    setRows((current) => {
      const next = [...current];
      for (let i = 0; i < count; i++) {
        next.push(emptyRow(next.length));
      }
      return next;
    });
  };

  const handleDeleteRow = (rowKey: string) => {
    setRows((current) => current.filter((r) => r.rowKey !== rowKey));
    setDirtyRowKeys((prev) => {
      const next = new Set(prev);
      next.delete(rowKey);
      return next;
    });
    setRowErrors((prev) => {
      if (!prev[rowKey]) return prev;
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
  };

  const handleClearEmptyRows = () => {
    const filled = rows.filter((r) => !isRowEmpty(r));
    setRows(filled.length > 0 ? filled : [emptyRow(0)]);
    toast.info('Đã dọn dẹp các dòng trống.');
  };

  // Keyboard shortcut Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        const nonEmpties = rows.filter((r) => !isRowEmpty(r));
        if (nonEmpties.length > 0) {
          setConfirmSaveOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rows]);

  const scrollToRow = (rowKey: string) => {
    const rowEl = document.querySelector(`[data-row-key="${rowKey}"]`) as HTMLElement;
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      rowEl.classList.add('outline', 'outline-2', 'outline-rose-500');
      setTimeout(() => {
        rowEl.classList.remove('outline', 'outline-2', 'outline-rose-500');
      }, 2500);
    }
  };

  const columns = useMemo<DataGridColumn<QuickEntryRow>[]>(
    () => [
      {
        id: '_status',
        header: 'Trạng thái',
        width: 95,
        pinned: isWideGrid ? 'left' : undefined,
        editable: false,
        align: 'center',
        cell: ({ row }) => {
          const errorMsg = rowErrors[row.rowKey];
          const isDirty = dirtyRowKeys.has(row.rowKey);
          const isEmpty = isRowEmpty(row);

          if (errorMsg) {
            return (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                title={errorMsg}
              >
                <AlertCircle className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>Lỗi</span>
              </span>
            );
          }
          if (isDirty) {
            if (row.partyId) {
              return (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                  title="Dòng đã chỉnh sửa (chưa lưu)"
                >
                  <Edit3 className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Đã sửa</span>
                </span>
              );
            }
            return (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                title="Dòng mới thêm (chưa lưu)"
              >
                <PlusCircle className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Mới</span>
              </span>
            );
          }
          if (!isEmpty) {
            return (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                title="Dòng đã lưu / không có thay đổi"
              >
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Đã lưu</span>
              </span>
            );
          }
          return <span className="text-[11px] text-slate-400 italic">Trống</span>;
        },
      },
      {
        id: 'lastName',
        header: 'Họ đệm *',
        width: 130,
        editable: true,
        accessorKey: 'lastName',
      },
      {
        id: 'firstName',
        header: 'Tên *',
        width: 110,
        editable: true,
        accessorKey: 'firstName',
      },
      {
        id: 'dateOfBirth',
        header: 'Ngày sinh',
        width: 125,
        editable: true,
        accessorKey: 'dateOfBirth',
      },
      {
        id: 'gender',
        header: 'Giới tính',
        width: 100,
        editable: true,
        accessorKey: 'gender',
        editorType: 'select',
        editorOptions: GENDER_OPTIONS,
      },
      {
        id: 'phoneNumber',
        header: 'Số điện thoại',
        width: 125,
        editable: true,
        accessorKey: 'phoneNumber',
      },
      {
        id: 'email',
        header: 'Email',
        width: 170,
        editable: true,
        accessorKey: 'email',
      },
      {
        id: 'educationLevelName',
        header: 'Trình độ',
        width: 125,
        editable: true,
        accessorKey: 'educationLevelName',
        editorType: 'select',
        editorOptions: educationOptions,
      },
      {
        id: 'degreeName',
        header: 'Bằng cấp',
        width: 125,
        editable: true,
        accessorKey: 'degreeName',
        editorType: 'select',
        editorOptions: degreeOptions,
      },
      {
        id: 'schoolName',
        header: 'Trường học',
        width: 150,
        editable: true,
        accessorKey: 'schoolName',
        editorType: 'select',
        editorOptions: schoolOptions,
      },
      {
        id: 'additionalCertificates',
        header: 'Chứng chỉ ngoại ngữ',
        width: 155,
        editable: true,
        accessorKey: 'additionalCertificates',
      },
      {
        id: 'ethnicityName',
        header: 'Dân tộc',
        width: 115,
        editable: true,
        accessorKey: 'ethnicityName',
        editorType: 'select',
        editorOptions: ethnicityOptions,
      },
      {
        id: 'maritalStatusName',
        header: 'Hôn nhân',
        width: 115,
        editable: true,
        accessorKey: 'maritalStatusName',
        editorType: 'select',
        editorOptions: maritalStatusOptions,
      },
      {
        id: 'permanentProvinceName',
        header: 'Tỉnh/TP thường trú',
        width: 145,
        editable: true,
        accessorKey: 'permanentProvinceName',
        editorType: 'select',
        editorOptions: provinceOptions,
      },
      {
        id: 'permanentAddressDetail',
        header: 'Địa chỉ thường trú CT',
        width: 175,
        editable: true,
        accessorKey: 'permanentAddressDetail',
      },
      {
        id: 'temporaryProvinceName',
        header: 'Tỉnh/TP tạm trú',
        width: 145,
        editable: true,
        accessorKey: 'temporaryProvinceName',
        editorType: 'select',
        editorOptions: provinceOptions,
      },
      {
        id: 'temporaryAddressDetail',
        header: 'Địa chỉ tạm trú CT',
        width: 175,
        editable: true,
        accessorKey: 'temporaryAddressDetail',
      },
      {
        id: 'emergencyContact1Name',
        header: 'LH khẩn cấp 1 - Tên',
        width: 145,
        editable: true,
        accessorKey: 'emergencyContact1Name',
      },
      {
        id: 'emergencyContact1Phone',
        header: 'LH khẩn cấp 1 - SĐT',
        width: 135,
        editable: true,
        accessorKey: 'emergencyContact1Phone',
      },
      {
        id: 'emergencyContact2Name',
        header: 'LH khẩn cấp 2 - Tên',
        width: 145,
        editable: true,
        accessorKey: 'emergencyContact2Name',
      },
      {
        id: 'emergencyContact2Phone',
        header: 'LH khẩn cấp 2 - SĐT',
        width: 135,
        editable: true,
        accessorKey: 'emergencyContact2Phone',
      },
      {
        id: 'lastContactDate',
        header: 'Ngày LH gần nhất',
        width: 135,
        editable: true,
        accessorKey: 'lastContactDate',
      },
      ...summaryColumns,
      ...dynamicColumns,
      {
        id: 'notes',
        header: 'Ghi chú',
        width: 190,
        editable: true,
        accessorKey: 'notes',
      },
      {
        id: '_actions',
        header: 'Xóa',
        width: 64,
        editable: false,
        align: 'center',
        cell: ({ row }) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteRow(row.rowKey);
            }}
            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            title="Xóa dòng này"
            aria-label="Xóa dòng này"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ),
      },
    ],
    [
      isWideGrid,
      educationOptions,
      degreeOptions,
      schoolOptions,
      ethnicityOptions,
      maritalStatusOptions,
      provinceOptions,
      rowErrors,
      dirtyRowKeys,
      summaryColumns,
      dynamicColumns,
    ]
  );

  /** Nhóm cột để người nhập chỉ tập trung vào một phần thông tin mỗi lần (giảm cuộn ngang). */
  const columnGroups = useMemo(() => {
    const always = ['_status', 'lastName', 'firstName', '_actions'];
    const groups: Array<{ key: ColumnGroupKey; label: string; ids: string[] }> = [
      {
        key: 'basic',
        label: 'Cơ bản',
        ids: ['dateOfBirth', 'gender', 'phoneNumber', 'email'],
      },
      {
        key: 'education',
        label: 'Học vấn',
        ids: [
          'educationLevelName',
          'degreeName',
          'schoolName',
          'additionalCertificates',
          ...summaryColumns.map((c) => c.id),
        ],
      },
      {
        key: 'address',
        label: 'Nhân thân & Địa chỉ',
        ids: [
          'ethnicityName',
          'maritalStatusName',
          'permanentProvinceName',
          'permanentAddressDetail',
          'temporaryProvinceName',
          'temporaryAddressDetail',
        ],
      },
      {
        key: 'emergency',
        label: 'Liên hệ khẩn cấp',
        ids: [
          'emergencyContact1Name',
          'emergencyContact1Phone',
          'emergencyContact2Name',
          'emergencyContact2Phone',
          'lastContactDate',
        ],
      },
      {
        key: 'extra',
        label: 'Bổ sung',
        ids: [...dynamicColumns.map((c) => c.id), 'notes'],
      },
    ];
    return { always, groups };
  }, [summaryColumns, dynamicColumns]);

  const [columnGroup, setColumnGroup] = useState<ColumnGroupKey | 'all'>('all');
  const [customVisibleIds, setCustomVisibleIds] = useState<string[] | null>(null);

  const visibleColumnIds = useMemo(() => {
    if (customVisibleIds) return customVisibleIds;
    if (columnGroup === 'all') return columns.map((c) => c.id);
    const group = columnGroups.groups.find((g) => g.key === columnGroup);
    const allowed = new Set([...columnGroups.always, ...(group?.ids ?? [])]);
    return columns.map((c) => c.id).filter((id) => allowed.has(id));
  }, [columns, columnGroup, columnGroups, customVisibleIds]);

  const handleVisibleColumnIdsChange = useCallback(
    (idsOrUpdater: string[] | ((prev: string[]) => string[])) => {
      const next =
        typeof idsOrUpdater === 'function' ? idsOrUpdater(visibleColumnIds) : idsOrUpdater;
      setCustomVisibleIds(next);
    },
    [visibleColumnIds]
  );

  const selectColumnGroup = (key: ColumnGroupKey | 'all') => {
    setColumnGroup(key);
    setCustomVisibleIds(null);
  };

  /** Sao chép dòng tiêu đề (các cột nhập liệu đang hiển thị) để dán làm mẫu vào Excel. */
  const handleCopyHeaders = async () => {
    const headers = columns
      .filter((c) => visibleColumnIds.includes(c.id) && c.editable !== false)
      .map((c) => String(c.header).replace(/\s*\*$/, ''));
    try {
      await navigator.clipboard.writeText(headers.join('\t'));
      toast.success(`Đã sao chép ${headers.length} tiêu đề cột. Dán vào Excel để làm file mẫu.`);
    } catch {
      toast.error('Trình duyệt không cho phép sao chép tự động.');
    }
  };

  /** Đổi tên danh mục -> ItemId (hỗ trợ so sánh không phân biệt hoa thường và khoảng trắng). */
  const resolveItemId = (
    name: string,
    options: SelectOption[],
    lookup: readonly NamedCodeItem[] | undefined
  ): string | null => {
    const cleanName = (name ?? '').trim().toLowerCase();
    if (!cleanName) return null;
    const option = options.find(
      (opt) =>
        String(opt.value ?? '').trim().toLowerCase() === cleanName ||
        opt.label.trim().toLowerCase() === cleanName ||
        (opt.sublabel ?? '').trim().toLowerCase() === cleanName
    );
    const targetName = option ? String(option.value ?? '').trim().toLowerCase() : cleanName;
    const item = (lookup ?? []).find(
      (entry) =>
        (entry.name ?? '').trim().toLowerCase() === targetName ||
        (entry.code ?? '').trim().toLowerCase() === cleanName
    );
    return item?.id ?? null;
  };

  /** Đổi tên tỉnh -> UnitId (hỗ trợ so sánh không phân biệt hoa thường và khoảng trắng). */
  const resolveProvinceId = (name: string): string | null => {
    const cleanName = (name ?? '').trim().toLowerCase();
    if (!cleanName) return null;
    const unit = (provincesQuery.data?.items ?? []).find(
      (item) =>
        (item.name ?? '').trim().toLowerCase() === cleanName ||
        (item.code ?? '').trim().toLowerCase() === cleanName
    );
    return unit?.id ?? null;
  };

  const buildPayloadRows = (): {
    createRows: StudentBatchRowRequest[];
    updateRows: StudentBatchRowRequest[];
  } => {
    const createRows: StudentBatchRowRequest[] = [];
    const updateRows: StudentBatchRowRequest[] = [];

    const filledRows = rows.filter((r) => !isRowEmpty(r));

    filledRows.forEach((row, index) => {
      const base: StudentBatchRowRequest = {
        rowIndex: index,
        partyId: row.partyId ?? null,
        rowVersion: row.rowVersion ?? null,
        firstName: (row.firstName ?? '').trim(),
        lastName: (row.lastName ?? '').trim(),
        dateOfBirth: normalizeDateInput(row.dateOfBirth),
        gender: normalizeGenderInput(row.gender) || null,
        phoneNumber: normalizePhone(row.phoneNumber) || null,
        email: (row.email ?? '').trim() || null,
        educationLevelItemId: resolveItemId(
          row.educationLevelName,
          educationOptions,
          educationLevelLookup.data
        ),
        degreeItemId: resolveItemId(row.degreeName, degreeOptions, degreeLookup.data),
        schoolItemId: resolveItemId(row.schoolName, schoolOptions, schoolLookup.data),
        additionalCertificates: (row.additionalCertificates ?? '').trim() || null,
        ethnicityItemId: resolveItemId(row.ethnicityName, ethnicityOptions, ethnicityLookup.data),
        maritalStatusItemId: resolveItemId(
          row.maritalStatusName,
          maritalStatusOptions,
          maritalStatusLookup.data
        ),
        lastContactDate: normalizeDateInput(row.lastContactDate),
        emergencyContact1Name: (row.emergencyContact1Name ?? '').trim() || null,
        emergencyContact1Phone: normalizePhone(row.emergencyContact1Phone) || null,
        emergencyContact2Name: (row.emergencyContact2Name ?? '').trim() || null,
        emergencyContact2Phone: normalizePhone(row.emergencyContact2Phone) || null,
        notes: (row.notes ?? '').trim() || null,
        customFields: row.customFields || {},
        academicResults: row.academicResults || [],
        legalEntityId,
        permanentAddress:
          row.permanentProvinceName || row.permanentAddressDetail
            ? {
                provinceUnitId: resolveProvinceId(row.permanentProvinceName),
                wardUnitId: null,
                detail: (row.permanentAddressDetail ?? '').trim() || null,
              }
            : null,
        temporaryAddress:
          row.temporaryProvinceName || row.temporaryAddressDetail
            ? {
                provinceUnitId: resolveProvinceId(row.temporaryProvinceName),
                wardUnitId: null,
                detail: (row.temporaryAddressDetail ?? '').trim() || null,
              }
            : null,
      };

      if (row.partyId) {
        updateRows.push(base);
      } else {
        createRows.push(base);
      }
    });

    return { createRows, updateRows };
  };

  const applyCombinedBatchResults = (
    results: Array<{ batch: StudentBatchResult; targetRows: StudentBatchRowRequest[] }>
  ) => {
    const newErrors: Record<string, string> = {};
    const succeededKeys: string[] = [];

    let totalProcessed = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;

    const filledRows = rows.filter((r) => !isRowEmpty(r));

    results.forEach(({ batch, targetRows }) => {
      totalProcessed += batch.total;
      totalSucceeded += batch.succeeded;
      totalFailed += batch.failed;

      batch.results.forEach((rowResult) => {
        const payloadRow = targetRows[rowResult.rowIndex];
        if (!payloadRow) return;

        const matchedRow =
          filledRows.find(
            (r) =>
              (payloadRow.partyId && r.partyId === payloadRow.partyId) ||
              (!payloadRow.partyId &&
                r.firstName.trim() === payloadRow.firstName &&
                r.lastName.trim() === payloadRow.lastName &&
                (normalizePhone(r.phoneNumber) || null) === payloadRow.phoneNumber)
          ) || filledRows[rowResult.rowIndex];

        if (!matchedRow) return;

        if (rowResult.success) {
          succeededKeys.push(matchedRow.rowKey);
          return;
        }

        const fieldMessage = rowResult.fieldErrors?.map((item) => item.message).join(' ');
        newErrors[matchedRow.rowKey] =
          fieldMessage || rowResult.message || rowResult.errorCode || 'Dòng bị lỗi khi lưu.';
      });
    });

    setRowErrors(newErrors);

    if (succeededKeys.length > 0) {
      setRows((current) => {
        const remaining = current.filter((row) => !succeededKeys.includes(row.rowKey));
        return remaining.length > 0 ? remaining : [emptyRow(0), emptyRow(1), emptyRow(2)];
      });
      setDirtyRowKeys((prev) => {
        const next = new Set(prev);
        succeededKeys.forEach((key) => next.delete(key));
        return next;
      });
    }

    if (totalFailed === 0) {
      toast.success(`Đã lưu thành công toàn bộ ${totalSucceeded} hồ sơ học viên.`);
      onSaved();
    } else {
      toast.error(
        `Đã lưu thành công ${totalSucceeded}/${totalProcessed} dòng. Có ${totalFailed} dòng bị lỗi cần xử lý lại.`
      );
    }
  };

  /**
   * PUT /students/batch GHI ĐÈ toàn bộ hồ sơ, còn lưới chỉ có ~25 trường. Với dòng cập nhật (có partyId),
   * nạp đủ hồ sơ hiện tại rồi chỉ thay các trường lưới quản lý — để không xoá mã HV, CCCD, nguyện vọng,
   * hộ chiếu, phân công… Pháp nhân giữ theo hồ sơ (không chuyển pháp nhân theo bộ chọn của lưới).
   */
  const mergeUpdateRowsWithProfile = async (
    updateRows: StudentBatchRowRequest[]
  ): Promise<StudentBatchRowRequest[]> =>
    Promise.all(
      updateRows.map(async (row) =>
        mergeBatchRowWithProfile(await studentDirectoryService.getById(row.partyId as string), row)
      )
    );

  const handleSave = async () => {
    const nonEmpties = rows.filter((r) => !isRowEmpty(r));
    if (nonEmpties.length === 0) {
      toast.warning('Chưa có dòng dữ liệu nào được điền.');
      return;
    }

    const clientErrors: Record<string, string> = {};
    nonEmpties.forEach((row) => {
      const err = validateClientRow(row);
      if (err) {
        clientErrors[row.rowKey] = err;
      }
    });

    if (Object.keys(clientErrors).length > 0) {
      setRowErrors(clientErrors);
      toast.error('Có một số dòng chưa đủ thông tin hợp lệ. Vui lòng kiểm tra các dòng bị báo đỏ.');
      return;
    }

    const { createRows, updateRows } = buildPayloadRows();
    const batchRuns: Array<{ batch: StudentBatchResult; targetRows: StudentBatchRowRequest[] }> = [];

    try {
      if (createRows.length > 0) {
        const createResult = await batchCreate.mutateAsync({
          idempotencyKey: `student-quick-create-${Date.now()}-${rowCounter++}`,
          rows: createRows,
        });
        batchRuns.push({ batch: createResult, targetRows: createRows });
      }

      if (updateRows.length > 0) {
        let fullUpdateRows: StudentBatchRowRequest[];
        try {
          fullUpdateRows = await mergeUpdateRowsWithProfile(updateRows);
        } catch (err: unknown) {
          const message =
            typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string'
              ? err.message
              : '';
          toast.error(message || 'Không tải được hồ sơ hiện tại để cập nhật. Vui lòng thử lại.');
          if (batchRuns.length > 0) applyCombinedBatchResults(batchRuns);
          return;
        }
        const updateResult = await batchUpdate.mutateAsync({
          idempotencyKey: `student-quick-update-${Date.now()}-${rowCounter++}`,
          rows: fullUpdateRows,
        });
        batchRuns.push({ batch: updateResult, targetRows: fullUpdateRows });
      }

      if (batchRuns.length > 0) {
        applyCombinedBatchResults(batchRuns);
      }
    } catch {
      // Hook đã toast lỗi; dữ liệu lưới giữ nguyên an toàn.
    }
  };

  const isSaving = batchCreate.isPending || batchUpdate.isPending;
  const errorCount = Object.keys(rowErrors).length;
  const filledCount = rows.filter((r) => !isRowEmpty(r)).length;

  const displayRows = useMemo(() => {
    if (filterErrorsOnly) {
      return rows.filter((r) => Boolean(rowErrors[r.rowKey]));
    }
    return rows;
  }, [rows, filterErrorsOnly, rowErrors]);

  /*
   * QUY TẮC 2 HÀNG: header trang (hàng 1) + đúng 1 hàng toolbar của BaseDataGrid (hàng 2).
   * Thanh lệnh (pháp nhân, thống kê, Lưu), nhóm cột và thao tác dòng được gộp vào
   * `toolbarExtraLeft` / `toolbarExtraRight`; hướng dẫn → popover "?"; danh sách lỗi → popover "N lỗi".
   */
  const legalEntityControl = onLegalEntityChange ? (
    <div className="flex items-center gap-1.5 shrink-0" title="Lưu vào pháp nhân">
      <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden />
      <span className="hidden 2xl:inline text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
        Lưu vào pháp nhân
      </span>
      <CustomSelect
        options={legalEntityOptions}
        value={legalEntityId || null}
        onChange={(value) => onLegalEntityChange(value)}
        placeholder={isLoadingLegalEntities ? 'Đang tải...' : 'Chọn pháp nhân'}
        className="w-44 xl:w-56"
        containerClassName="w-44 xl:w-56"
        searchable
        size="sm"
      />
    </div>
  ) : null;

  const hintPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="h-[26px] w-[26px] inline-flex items-center justify-center rounded-md text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 shrink-0 transition-colors"
          title="Hướng dẫn dán từ Excel"
          aria-label="Hướng dẫn dán từ Excel"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3 text-xs text-slate-700 dark:text-slate-200 space-y-2.5">
        <div className="flex items-start gap-2">
          <Lightbulb className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            Sao chép vùng dữ liệu từ Excel, chọn ô <strong>Họ đệm</strong> ở dòng đầu rồi nhấn{' '}
            <kbd className="px-1 rounded border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 font-mono text-[10px]">Ctrl V</kbd>{' '}
            — dữ liệu dán theo thứ tự <strong>các cột đang hiển thị</strong>, lưới tự thêm dòng. Ngày nhận{' '}
            <em>dd/mm/yyyy</em>, giới tính nhận <em>Nam/Nữ</em>. Lưu nhanh bằng{' '}
            <kbd className="px-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">Ctrl S</kbd>.
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyHeaders}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors"
          title="Sao chép tiêu đề các cột đang hiển thị để dán vào Excel làm file mẫu"
        >
          <ClipboardCopy className="w-3.5 h-3.5" />
          Sao chép tiêu đề cột
        </button>
      </PopoverContent>
    </Popover>
  );

  const counters = (
    <>
      <span
        className="inline-flex items-center gap-1 h-7 px-2 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
        title={`Đã nhập ${filledCount} / ${rows.length} dòng`}
      >
        <span className="hidden xl:inline">Đã nhập</span>
        <strong className="text-slate-900 dark:text-white">{filledCount}</strong>
        <span className="text-slate-400">/ {rows.length}</span>
      </span>
      {dirtyRowKeys.size > 0 && (
        <span
          className="inline-flex items-center gap-1 h-[23px] px-2 rounded-md bg-blue-50 dark:bg-blue-950/60 text-xs text-blue-700 dark:text-sky-300 border border-blue-200/60 dark:border-blue-800 whitespace-nowrap shrink-0"
          title={`${dirtyRowKeys.size} dòng chưa lưu`}
        >
          <span className="hidden xl:inline">Chưa lưu</span>
          <strong>{dirtyRowKeys.size}</strong>
        </span>
      )}
      {errorCount > 0 && (
        <Popover open={errorListOpen} onOpenChange={setErrorListOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`inline-flex items-center gap-1 h-[26px] px-2 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                filterErrorsOnly
                  ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
              }`}
              title="Xem danh sách dòng lỗi"
              aria-label={`${errorCount} dòng lỗi`}
            >
              <AlertTriangle className="w-3 h-3" />
              {errorCount} lỗi
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 p-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-rose-200/80 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 text-xs font-bold text-rose-700 dark:text-rose-300">
              <span className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="truncate">Phát hiện {errorCount} dòng có lỗi cần sửa</span>
              </span>
              <button
                type="button"
                onClick={() => setFilterErrorsOnly(!filterErrorsOnly)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 transition-colors ${
                  filterErrorsOnly
                    ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                    : 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                }`}
                title={filterErrorsOnly ? 'Bấm để xem tất cả dòng' : 'Bấm để chỉ xem các dòng lỗi'}
              >
                <Filter className="w-3 h-3" />
                {filterErrorsOnly ? 'Xem tất cả' : 'Chỉ dòng lỗi'}
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
              {Object.entries(rowErrors).map(([rowKey, message]) => {
                const rowIndex = rows.findIndex((r) => r.rowKey === rowKey);
                return (
                  <button
                    type="button"
                    key={rowKey}
                    onClick={() => {
                      setErrorListOpen(false);
                      scrollToRow(rowKey);
                    }}
                    className="w-full text-left text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2 p-1.5 rounded-md hover:bg-rose-100/70 dark:hover:bg-rose-900/40 cursor-pointer transition-colors group"
                    title="Bấm để cuộn đến dòng này trong bảng"
                  >
                    <span className="flex items-start gap-2 min-w-0">
                      <span className="font-bold shrink-0 underline decoration-dotted">Dòng {rowIndex + 1}:</span>
                      <span className="truncate">{message}</span>
                    </span>
                    <span className="text-[11px] text-rose-500 font-semibold group-hover:underline shrink-0">Đi tới ô →</span>
                  </button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </>
  );

  const saveButton = (
    <Button
      type="button"
      size="sm"
      icon={<Save className="w-3.5 h-3.5" />}
      loading={isSaving}
      disabled={filledCount === 0 || isSaving || !legalEntityId}
      onClick={() => setConfirmSaveOpen(true)}
      className="font-semibold shrink-0 whitespace-nowrap"
      title={!legalEntityId ? 'Chọn pháp nhân trước khi lưu' : 'Phím tắt: Ctrl + S'}
      aria-label={filledCount > 0 ? `Lưu ${filledCount} học viên` : 'Lưu'}
    >
      {filledCount > 0 ? (
        <>
          Lưu<span className="hidden xl:inline">&nbsp;{filledCount} học viên</span>
        </>
      ) : (
        'Lưu'
      )}
      <kbd className="hidden 2xl:inline ml-1.5 px-1 py-px rounded bg-white/20 text-[10px] font-medium">Ctrl S</kbd>
    </Button>
  );

  const columnGroupTabs = (
    <div role="tablist" aria-label="Nhóm cột" className="flex items-center gap-0.5 shrink-0">
      <span className="flex items-center text-slate-400 mr-0.5 shrink-0" title="Nhóm cột">
        <Columns3 className="w-3.5 h-3.5" />
      </span>
      {[{ key: 'all' as const, label: 'Tất cả' }, ...columnGroups.groups].map((g) => {
        const active = !customVisibleIds && columnGroup === g.key;
        return (
          <button
            key={g.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => selectColumnGroup(g.key)}
            className={`shrink-0 h-[26px] px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-blue-50 dark:bg-slate-800 text-blue-700 dark:text-sky-300 ring-1 ring-blue-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            {g.label}
          </button>
        );
      })}
      {customVisibleIds && (
        <span className="shrink-0 inline-flex items-center h-8 px-2 rounded-md text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
          Tùy chỉnh
        </span>
      )}
    </div>
  );

  const rowActions = (
    <div className="flex items-center gap-0.5 shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        icon={<Plus className="w-3.5 h-3.5" />}
        onClick={() => handleAddRows(1)}
        className="shrink-0"
        title="Thêm 1 dòng trống"
        aria-label="Thêm dòng"
      >
        <span className="hidden 2xl:inline">Thêm dòng</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => handleAddRows(10)}
        className="shrink-0 px-2"
        title="Thêm 10 dòng trống"
      >
        +10
      </Button>
      <button
        type="button"
        onClick={handleClearEmptyRows}
        disabled={rows.length === 0 || filledCount === rows.length}
        className="h-[26px] w-[26px] shrink-0 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
        title="Dọn các dòng trống"
        aria-label="Dọn các dòng trống"
      >
        <Eraser className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setConfirmClearOpen(true)}
        className="h-[26px] w-[26px] shrink-0 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
        title="Xóa trắng toàn bộ lưới"
        aria-label="Xóa trắng toàn bộ lưới"
      >
        <RotateCcw className="w-4 h-4" />
      </button>
    </div>
  );

  const toolbarDivider = <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" aria-hidden />;

  return (
    <div className="space-y-2.5 sm:space-y-3 short:space-y-2 w-full">
      {/* Bảng nhập nhanh BaseDataGrid (thanh lệnh nằm chung hàng toolbar của lưới) */}
      {rows.length === 0 ? (
        <>
          {/* Lưới trống: không có bảng → 1 hàng lệnh gọn thay cho toolbar */}
          <div className="flex items-center gap-2 min-w-0 overflow-x-auto scrollbar-none">
            {legalEntityControl}
            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              {counters}
              {hintPopover}
              {saveButton}
            </div>
          </div>
          <EmptyState
            icon={<Save className="w-8 h-8 text-slate-400" />}
            title="Lưới nhập nhanh đang trống"
            description="Bấm 'Thêm dòng' để bắt đầu nhập dữ liệu hoặc sao chép và dán trực tiếp từ bảng tính Excel."
            action={{
              label: 'Thêm 5 dòng',
              onClick: () => handleAddRows(5),
            }}
          />
        </>
      ) : (
        <div className="flex flex-col rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs bg-white dark:bg-slate-900 w-full min-w-0 min-h-[320px] short:min-h-[240px]" ref={viewportFit.ref} style={viewportFit.style}>
          <div className="flex-1 min-h-0 flex flex-col">
          <BaseDataGrid
            data={displayRows}
            columns={columns}
            showColumnLetters={isWideGrid}
            visibleColumnIds={visibleColumnIds}
            onVisibleColumnIdsChange={handleVisibleColumnIdsChange}
            keyExtractor={(row) => row.rowKey}
            editable
            enableExcelMode
            allowClipboard
            enablePagination={false}
            showStt
            defaultRowHeight="normal"
            gridStorageKey="student_quick_entry_grid"
            onAutoAddRows={handleAutoAddRows}
            onCellsChange={(changes) => {
              handleBatchCellsChange(
                changes.map((c) => ({
                  rowKey: c.rowKey,
                  field: c.field,
                  newValue: c.newValue,
                }))
              );
            }}
            rowHighlight={(row) => {
              if (rowErrors[row.rowKey]) {
                return {
                  className: 'bg-rose-50 dark:bg-rose-950 text-rose-900 font-medium',
                  isWarning: true,
                };
              }
              if (dirtyRowKeys.has(row.rowKey)) {
                return {
                  className: 'bg-blue-50 dark:bg-blue-950',
                };
              }
              return undefined;
            }}
            emptyText="Không có dòng nào phù hợp với bộ lọc lỗi."
            toolbarExtraLeft={
              <>
                {legalEntityControl}
                {legalEntityControl && toolbarDivider}
                {columnGroupTabs}
                {toolbarDivider}
                {rowActions}
                {toolbarDivider}
              </>
            }
            toolbarExtraRight={
              <>
                {counters}
                {hintPopover}
                {saveButton}
              </>
            }
          />
          </div>
        </div>
      )}

      {/* Dialog Xác nhận Lưu */}
      <ConfirmDialog
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        title="Xác nhận lưu dữ liệu nhập nhanh"
        message={`Hệ thống sẽ lưu ${filledCount} dòng học viên vào pháp nhân đã chọn. Dòng hợp lệ sẽ được ghi nhận ngay; các dòng lỗi (nếu có) sẽ được giữ lại trong lưới kèm thông báo chi tiết để bạn kiểm tra và lưu lại.`}
        confirmLabel="Lưu ngay"
        variant="primary"
        isLoading={isSaving}
        onConfirm={async () => {
          setConfirmSaveOpen(false);
          await handleSave();
        }}
      />

      {/* Dialog Xác nhận Xóa trắng */}
      <ConfirmDialog
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Xác nhận làm mới lưới nhập nhanh"
        message="Toàn bộ các dòng hiện tại trong lưới nhập nhanh sẽ bị xóa bỏ. Bạn có chắc chắn muốn làm mới?"
        confirmLabel="Xóa trắng"
        variant="danger"
        onConfirm={() => {
          setConfirmClearOpen(false);
          setRows([emptyRow(0), emptyRow(1), emptyRow(2), emptyRow(3), emptyRow(4)]);
          setRowErrors({});
          setDirtyRowKeys(new Set());
          setFilterErrorsOnly(false);
          toast.info('Đã làm mới lưới nhập nhanh.');
        }}
      />
      {/* Modal chỉnh sửa Collection con (Repeatable Grid) ngay trên Lưới Nhập Nhanh */}
      {collectionEditorRow && (
        <QuickEntryCollectionEditorModal
          isOpen={Boolean(collectionEditorRow)}
          onClose={() => setCollectionEditorRow(null)}
          title={collectionEditorRow.title}
          subtitle="Chỉnh sửa danh sách nhiều dòng trực tiếp cho học viên mà không cần rời bảng tính"
          columns={
            collectionEditorRow.groupCode === 'ACADEMIC_RESULTS' ||
            collectionEditorRow.bindingMode === 'BUSINESS_COLLECTION'
              ? [
                  {
                    key: 'educationLevel',
                    label: 'Bậc học',
                    type: 'select',
                    width: '180px',
                    options: [
                      { value: 'Đại học', label: 'Đại học' },
                      { value: 'Cao đẳng', label: 'Cao đẳng' },
                      { value: 'Trung cấp', label: 'Trung cấp' },
                      { value: 'Sau đại học', label: 'Sau đại học' },
                    ],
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
                    options: [
                      { value: '10', label: 'Thang điểm 10.0' },
                      { value: '4', label: 'Thang điểm 4.0' },
                    ],
                  },
                ]
              : mapRepeatableColumnsToSubGrid(
                  publishedSchemaQuery.data?.repeatableGroups?.find(
                    (g) => g.groupCode === collectionEditorRow.groupCode
                  )?.columns || []
                )
          }
          items={collectionEditorRow.items}
          onSave={handleSaveCollectionItems}
          maxRows={
            publishedSchemaQuery.data?.repeatableGroups?.find(
              (g) => g.groupCode === collectionEditorRow.groupCode
            )?.maxRows || 20
          }
        />
      )}
    </div>
  );
};