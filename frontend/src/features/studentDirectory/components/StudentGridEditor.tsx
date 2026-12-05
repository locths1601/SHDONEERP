import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Keyboard, Loader2, LogOut, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button, ConfirmDialog, StatusBadge } from '@/components/common';
import { BaseDataGrid, type DataGridColumn, type SelectOption } from '@/components/common/datagrid/index';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { isStudentConcurrencyConflict, isStudentForbidden } from '../hooks/useStudentDirectory';
import {
  STUDENT_CATALOGS,
  type StaffLookupItem,
  type StudentDirectoryDetail,
  type UpdateStudentRequest,
} from '../types/studentDirectory';
import { studentProfileSchema, type StudentProfileFormValues } from './StudentProfileForm';
import { detailToFormValues, toPayload } from './studentProfileMapping';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

/**
 * Chế độ "Sửa trên lưới" — sửa nhiều hồ sơ học viên như bảng tính Excel.
 *
 * - Tái sử dụng BaseDataGrid (common/datagrid): chọn vùng, Ctrl+C / Ctrl+V với Excel,
 *   kéo chấm xanh để điền, Ctrl+Z / Ctrl+Y, F2 / Enter / nhấp đúp để sửa, Delete để xoá ô.
 * - PUT /students/{id} GHI ĐÈ toàn bộ hồ sơ, nên mỗi dòng nạp ĐỦ chi tiết hồ sơ, chuyển qua
 *   cùng hàm của form Sửa (detailToFormValues → toPayload) và chỉ thay các ô người dùng đã sửa.
 * - Kiểm tra bằng đúng schema của form Sửa; dòng lỗi / xung đột phiên bản báo riêng, không chặn dòng khác.
 */

type FieldKind = 'text' | 'date' | 'month' | 'number' | 'gender' | 'visa' | 'catalog' | 'staff';
type CatalogKey = keyof typeof STUDENT_CATALOGS;

interface FieldDef {
  key: string;
  label: string;
  group: string;
  kind: FieldKind;
  /** Đường dẫn trong StudentProfileFormValues (vd. 'permanentAddress.detail'). */
  path: string;
  catalog?: CatalogKey;
  /** Với kind = staff: trường userId đi kèm. */
  userPath?: string;
  width?: number;
}

const FIELDS: FieldDef[] = [
  { key: 'lastName', label: 'Họ đệm', group: 'Cơ bản', kind: 'text', path: 'lastName', width: 150 },
  { key: 'firstName', label: 'Tên', group: 'Cơ bản', kind: 'text', path: 'firstName', width: 110 },
  { key: 'dateOfBirth', label: 'Ngày sinh', group: 'Cơ bản', kind: 'date', path: 'dateOfBirth', width: 110 },
  { key: 'gender', label: 'Giới tính', group: 'Cơ bản', kind: 'gender', path: 'gender', width: 90 },
  { key: 'nationality', label: 'Quốc tịch', group: 'Cơ bản', kind: 'text', path: 'nationality', width: 110 },
  { key: 'phoneNumber', label: 'Số điện thoại', group: 'Liên hệ', kind: 'text', path: 'phoneNumber', width: 120 },
  { key: 'email', label: 'Email', group: 'Liên hệ', kind: 'text', path: 'email', width: 190 },
  { key: 'permanentAddressDetail', label: 'Địa chỉ thường trú', group: 'Liên hệ', kind: 'text', path: 'permanentAddress.detail', width: 200 },
  { key: 'temporaryAddressDetail', label: 'Địa chỉ tạm trú', group: 'Liên hệ', kind: 'text', path: 'temporaryAddress.detail', width: 200 },
  { key: 'lastContactDate', label: 'Liên hệ gần nhất', group: 'Liên hệ', kind: 'date', path: 'lastContactDate', width: 120 },
  { key: 'emergencyContact1Name', label: 'Liên hệ KC 1', group: 'Liên hệ khẩn cấp', kind: 'text', path: 'emergencyContact1Name', width: 150 },
  { key: 'emergencyContact1Phone', label: 'SĐT KC 1', group: 'Liên hệ khẩn cấp', kind: 'text', path: 'emergencyContact1Phone', width: 120 },
  { key: 'emergencyContact2Name', label: 'Liên hệ KC 2', group: 'Liên hệ khẩn cấp', kind: 'text', path: 'emergencyContact2Name', width: 150 },
  { key: 'emergencyContact2Phone', label: 'SĐT KC 2', group: 'Liên hệ khẩn cấp', kind: 'text', path: 'emergencyContact2Phone', width: 120 },
  { key: 'educationLevel', label: 'Trình độ', group: 'Học vấn', kind: 'catalog', path: 'educationLevelItemId', catalog: 'educationLevel', width: 130 },
  { key: 'degree', label: 'Bằng cấp', group: 'Học vấn', kind: 'catalog', path: 'degreeItemId', catalog: 'degree', width: 130 },
  { key: 'school', label: 'Trường đã học', group: 'Học vấn', kind: 'catalog', path: 'schoolItemId', catalog: 'school', width: 180 },
  { key: 'graduationYear', label: 'Năm TN', group: 'Học vấn', kind: 'number', path: 'graduationYear', width: 80 },
  { key: 'gpa10', label: 'GPA 10', group: 'Học vấn', kind: 'number', path: 'highSchoolGpaGrade10', width: 75 },
  { key: 'gpa11', label: 'GPA 11', group: 'Học vấn', kind: 'number', path: 'highSchoolGpaGrade11', width: 75 },
  { key: 'gpa12', label: 'GPA 12', group: 'Học vấn', kind: 'number', path: 'highSchoolGpaGrade12', width: 75 },
  { key: 'absentDays', label: 'Số buổi nghỉ C3', group: 'Học vấn', kind: 'number', path: 'highSchoolAbsentDays', width: 110 },
  { key: 'additionalCertificates', label: 'Chứng chỉ', group: 'Học vấn', kind: 'text', path: 'additionalCertificates', width: 160 },
  { key: 'ethnicity', label: 'Dân tộc', group: 'Nhân thân', kind: 'catalog', path: 'ethnicityItemId', catalog: 'ethnicity', width: 100 },
  { key: 'maritalStatus', label: 'Hôn nhân', group: 'Nhân thân', kind: 'catalog', path: 'maritalStatusItemId', catalog: 'maritalStatus', width: 110 },
  { key: 'passportNumber', label: 'Số hộ chiếu', group: 'Nhân thân', kind: 'text', path: 'passportNumber', width: 120 },
  { key: 'passportExpiryDate', label: 'HC hết hạn', group: 'Nhân thân', kind: 'date', path: 'passportExpiryDate', width: 110 },
  { key: 'studyAbroadAspiration', label: 'Nguyện vọng du học', group: 'Kế hoạch du học', kind: 'text', path: 'studyAbroadAspiration', width: 220 },
  { key: 'targetSchool', label: 'Trường du học', group: 'Kế hoạch du học', kind: 'catalog', path: 'targetSchoolItemId', catalog: 'targetSchool', width: 180 },
  { key: 'intakeTerm', label: 'Kỳ nhập học', group: 'Kế hoạch du học', kind: 'catalog', path: 'intakeTermItemId', catalog: 'intakeTerm', width: 110 },
  { key: 'expectedDepartureMonth', label: 'Tháng bay dự kiến', group: 'Kế hoạch du học', kind: 'month', path: 'expectedDepartureMonth', width: 120 },
  { key: 'enrollmentDate', label: 'Ngày nhập học', group: 'Kế hoạch du học', kind: 'date', path: 'enrollmentDate', width: 115 },
  { key: 'trainingStatus', label: 'Trạng thái học viên', group: 'Kế hoạch du học', kind: 'catalog', path: 'trainingStatusItemId', catalog: 'trainingStatus', width: 140 },
  { key: 'visaResult', label: 'Kết quả visa', group: 'Kế hoạch du học', kind: 'visa', path: 'visaResult', width: 110 },
  { key: 'visaResultDate', label: 'Ngày có KQ visa', group: 'Kế hoạch du học', kind: 'date', path: 'visaResultDate', width: 120 },
  { key: 'departureDate', label: 'Ngày bay', group: 'Kế hoạch du học', kind: 'date', path: 'departureDate', width: 110 },
  { key: 'salesOwner', label: 'Sales phụ trách', group: 'Phân công', kind: 'staff', path: 'salesOwnerEmployeeId', userPath: 'salesOwnerUserId', width: 160 },
  { key: 'processingStaff', label: 'Cán bộ xử lý', group: 'Phân công', kind: 'staff', path: 'processingStaffEmployeeId', userPath: 'processingStaffUserId', width: 160 },
  { key: 'notes', label: 'Ghi chú', group: 'Ghi chú', kind: 'text', path: 'notes', width: 220 },
  { key: 'internalNotes', label: 'Ghi chú nội bộ', group: 'Ghi chú', kind: 'text', path: 'internalNotes', width: 220 },
];

const GENDERS: Record<string, string> = { Male: 'Nam', Female: 'Nữ', Other: 'Khác' };
const VISA: Record<string, string> = { Pending: 'Chờ visa', Granted: 'Có visa', Refused: 'Trượt visa', Supplement: 'Bổ sung' };

const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase();

type PlainObject = Record<string, unknown>;

const isPlainObject = (v: unknown): v is PlainObject => typeof v === 'object' && v !== null;

const getPath = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (isPlainObject(o) ? o[k] : undefined), obj);

const setPath = (obj: PlainObject, path: string, value: unknown): void => {
  const keys = path.split('.');
  let cur: PlainObject = obj;
  keys.slice(0, -1).forEach((k) => {
    const prev = cur[k];
    const next: PlainObject = { ...(isPlainObject(prev) ? prev : {}) };
    cur[k] = next;
    cur = next;
  });
  cur[keys[keys.length - 1]] = value;
};

/** Đọc `message` (+ traceId) từ lỗi đã chuẩn hoá `{ code, message, traceId }` (kiểu an toàn). */
const errorMessageOf = (err: unknown): string | undefined => {
  if (!isPlainObject(err)) return undefined;
  const { message, traceId } = err;
  if (typeof message !== 'string' || !message) return undefined;
  return traceId ? `${message} (Mã: ${String(traceId)})` : message;
};

/** ISO (yyyy-mm-dd[Thh…]) → dd/mm/yyyy để hiển thị. */
const isoToVn = (v?: string | null) => {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
};

/** dd/mm/yyyy | d/m/yyyy | yyyy-mm-dd → yyyy-mm-dd; '' → ''; sai → null. */
const vnToIso = (v: string): string | null => {
  const t = v.trim();
  if (!t) return '';
  let d: number, m: number, y: number;
  let r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (r) [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

interface CatalogItem {
  id: string;
  name: string;
  code?: string | null;
}

export interface GridEditRow {
  rowKey: string;
  partyId: string;
  code: string;
  rowVersion?: string | null;
  base: Partial<StudentProfileFormValues>;
  edited: Record<string, true>;
  [field: string]: unknown;
}

type RowState = { status: 'error' | 'conflict' | 'saved'; message?: string };

interface StudentGridEditorProps {
  partyIds: string[];
  onExit: () => void;
  onSaved: () => void;
}

const LOAD_CONCURRENCY = 6;

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const StudentGridEditor: React.FC<StudentGridEditorProps> = ({ partyIds, onExit, onSaved }) => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ mode: 'height', minHeight: 260 });
  const catalogQueries = {
    educationLevel: useItemLookup(STUDENT_CATALOGS.educationLevel),
    degree: useItemLookup(STUDENT_CATALOGS.degree),
    school: useItemLookup(STUDENT_CATALOGS.school),
    ethnicity: useItemLookup(STUDENT_CATALOGS.ethnicity),
    maritalStatus: useItemLookup(STUDENT_CATALOGS.maritalStatus),
    targetSchool: useItemLookup(STUDENT_CATALOGS.targetSchool),
    intakeTerm: useItemLookup(STUDENT_CATALOGS.intakeTerm),
    trainingStatus: useItemLookup(STUDENT_CATALOGS.trainingStatus),
  } as Partial<Record<CatalogKey, { data?: CatalogItem[]; isLoading: boolean }>>;
  const staffQuery = useQuery({
    queryKey: ['student-directory', 'staff-lookup', 'grid-editor'],
    queryFn: () => studentDirectoryService.lookupStaff(),
  });

  const lookupsReady =
    Object.values(catalogQueries).every((q) => q && !q.isLoading) && !staffQuery.isLoading;

  const [details, setDetails] = useState<StudentDirectoryDetail[] | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; forbidden: boolean } | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [rows, setRows] = useState<GridEditRow[]>([]);
  const [rowState, setRowState] = useState<Record<string, RowState>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  // Nạp đủ chi tiết từng hồ sơ (bắt buộc vì cập nhật là ghi đè toàn bộ).
  useEffect(() => {
    let cancelled = false;
    setDetails(null);
    setLoadError(null);
    mapLimit(partyIds, LOAD_CONCURRENCY, (id) => studentDirectoryService.getById(id))
      .then((d) => !cancelled && setDetails(d))
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError({
          message: errorMessageOf(err) ?? 'Không tải được hồ sơ học viên.',
          forbidden: isStudentForbidden(err),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [partyIds, loadAttempt]);

  const catalogName = useCallback(
    (catalog: CatalogKey, id?: string | null) =>
      id ? catalogQueries[catalog]?.data?.find((x) => x.id === id)?.name ?? '' : '',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lookupsReady]
  );
  const staffList: StaffLookupItem[] = staffQuery.data ?? [];

  const toDisplay = useCallback(
    (f: FieldDef, base: Partial<StudentProfileFormValues>): string => {
      const v = getPath(base, f.path);
      const s = v === null || v === undefined ? '' : String(v);
      switch (f.kind) {
        case 'date':
          return isoToVn(s);
        case 'gender':
          return GENDERS[s] ?? s;
        case 'visa':
          return VISA[s] ?? s;
        case 'catalog':
          return catalogName(f.catalog!, s);
        case 'staff':
          return s ? staffList.find((st) => st.id === s)?.fullName ?? '' : '';
        default:
          return s;
      }
    },
    [catalogName, staffList]
  );

  const buildRow = useCallback(
    (d: StudentDirectoryDetail): GridEditRow => {
      const base = detailToFormValues(d);
      const row: GridEditRow = { rowKey: d.partyId, partyId: d.partyId, code: d.code, rowVersion: d.rowVersion, base, edited: {} };
      FIELDS.forEach((f) => {
        row[f.key] = toDisplay(f, base);
      });
      return row;
    },
    [toDisplay]
  );

  // Chỉ dựng lưới khi đã có đủ danh mục, tránh hiển thị ô trống rồi lưu đè thành rỗng.
  useEffect(() => {
    if (details && lookupsReady) setRows(details.map(buildRow));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [details, lookupsReady]);

  const dirtyRows = rows.filter((r) => Object.keys(r.edited).length > 0);

  /** Ghép các ô đã sửa vào giá trị form gốc. Trả lỗi đọc dữ liệu (ngày sai, danh mục không khớp…). */
  const mergeRow = (row: GridEditRow): { values: PlainObject; errors: string[] } => {
    const values = structuredClone(row.base) as PlainObject;
    const errors: string[] = [];
    FIELDS.filter((f) => row.edited[f.key]).forEach((f) => {
      const raw = String(row[f.key] ?? '').trim();
      switch (f.kind) {
        case 'date': {
          const iso = vnToIso(raw);
          if (iso === null) errors.push(`${f.label}: "${raw}" không đúng dd/mm/yyyy`);
          else setPath(values, f.path, iso);
          break;
        }
        case 'month': {
          if (raw && !/^(0?[1-9]|1[0-2])\/\d{4}$/.test(raw)) errors.push(`${f.label}: "${raw}" phải là MM/yyyy`);
          else setPath(values, f.path, raw);
          break;
        }
        case 'number': {
          if (raw && Number.isNaN(Number(raw.replace(',', '.')))) errors.push(`${f.label}: "${raw}" không phải số`);
          else setPath(values, f.path, raw ? raw.replace(',', '.') : '');
          break;
        }
        case 'gender':
        case 'visa': {
          const dict = f.kind === 'gender' ? GENDERS : VISA;
          const hit = Object.entries(dict).find(([k, label]) => norm(k) === norm(raw) || norm(label) === norm(raw));
          if (raw && !hit) errors.push(`${f.label}: "${raw}" không hợp lệ (${Object.values(dict).join(' / ')})`);
          else setPath(values, f.path, hit ? hit[0] : '');
          break;
        }
        case 'catalog': {
          const items = catalogQueries[f.catalog!]?.data ?? [];
          const hit = items.find((x) => norm(x.name) === norm(raw) || (x.code && norm(x.code) === norm(raw)));
          if (raw && !hit) errors.push(`${f.label}: "${raw}" không có trong danh mục`);
          else setPath(values, f.path, hit?.id ?? '');
          break;
        }
        case 'staff': {
          const hit = staffList.find((s) => norm(s.fullName) === norm(raw) || norm(s.employeeCode) === norm(raw));
          if (raw && !hit) errors.push(`${f.label}: không tìm thấy nhân viên "${raw}"`);
          else {
            setPath(values, f.path, hit?.id ?? '');
            if (f.userPath) setPath(values, f.userPath, hit?.userId ?? '');
          }
          break;
        }
        default:
          setPath(values, f.path, raw);
      }
    });
    if (errors.length === 0) {
      const parsed = studentProfileSchema.safeParse(values);
      if (!parsed.success) parsed.error.issues.forEach((i) => errors.push(i.message));
    }
    return { values, errors };
  };

  const handleSave = async () => {
    if (dirtyRows.length === 0 || isSaving) return;
    setIsSaving(true);
    const nextState: Record<string, RowState> = { ...rowState };
    const refreshed: Record<string, StudentDirectoryDetail> = {};
    let ok = 0;
    let failed = 0;

    await mapLimit(dirtyRows, 4, async (row) => {
      const { values, errors } = mergeRow(row);
      if (errors.length) {
        nextState[row.rowKey] = { status: 'error', message: errors.join(' · ') };
        failed++;
        return;
      }
      try {
        // `values` đã qua studentProfileSchema.safeParse trong mergeRow → đúng hình dạng form.
        const payload = toPayload(values as unknown as StudentProfileFormValues, row.rowVersion);
        await studentDirectoryService.update(row.partyId, payload as UpdateStudentRequest);
        refreshed[row.partyId] = await studentDirectoryService.getById(row.partyId);
        nextState[row.rowKey] = { status: 'saved' };
        ok++;
      } catch (err: unknown) {
        nextState[row.rowKey] = isStudentConcurrencyConflict(err)
          ? { status: 'conflict', message: 'Hồ sơ vừa được người khác cập nhật. Bấm "Tải lại dòng lỗi" để lấy bản mới.' }
          : isStudentForbidden(err)
            ? { status: 'error', message: 'Bạn không có quyền cập nhật hồ sơ này.' }
            : { status: 'error', message: errorMessageOf(err) ?? 'Không lưu được hồ sơ.' };
        failed++;
      }
    });

    setRows((prev) => prev.map((r) => (refreshed[r.partyId] ? buildRow(refreshed[r.partyId]) : r)));
    setRowState(nextState);
    setIsSaving(false);
    if (ok) onSaved();
    if (failed === 0) toast.success(`Đã lưu ${ok} hồ sơ.`);
    else toast.error(`Đã lưu ${ok} hồ sơ, ${failed} hồ sơ lỗi — xem cột Trạng thái.`);
  };

  const reloadFailedRows = async () => {
    const ids = Object.entries(rowState)
      .filter(([, s]) => s.status !== 'saved')
      .map(([k]) => k);
    if (!ids.length) return;
    const fresh = await mapLimit(ids, LOAD_CONCURRENCY, (id) => studentDirectoryService.getById(id));
    const byId = Object.fromEntries(fresh.map((d) => [d.partyId, d]));
    setRows((prev) => prev.map((r) => (byId[r.partyId] ? buildRow(byId[r.partyId]) : r)));
    setRowState((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !byId[k])));
  };

  // Ctrl+S lưu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const optionsFor = (f: FieldDef): SelectOption[] | undefined => {
    if (f.kind === 'gender') return Object.values(GENDERS).map((l) => ({ value: l, label: l }));
    if (f.kind === 'visa') return Object.values(VISA).map((l) => ({ value: l, label: l }));
    if (f.kind === 'catalog') return (catalogQueries[f.catalog!]?.data ?? []).map((x) => ({ value: x.name, label: x.name }));
    if (f.kind === 'staff')
      return staffList.map((s) => ({ value: s.fullName, label: s.fullName, description: s.employeeCode }));
    return undefined;
  };

  const columns = useMemo<DataGridColumn<GridEditRow>[]>(() => {
    const statusCol: DataGridColumn<GridEditRow> = {
      id: '__status',
      // Trạng thái SỬA của dòng (không phải trạng thái hồ sơ học viên) → đặt tên rõ để tránh nhầm.
      header: 'Tình trạng sửa',
      width: 116,
      pinned: 'left',
      editable: false,
      readOnly: true,
      sortable: false,
      filterable: false,
      cell: ({ row }) => {
        const st = rowState[row.rowKey];
        const dirty = Object.keys(row.edited).length > 0;
        if (st && st.status !== 'saved' && dirty)
          return (
            <span title={st.message}>
              <StatusBadge status={st.status} label={st.status === 'conflict' ? 'Xung đột' : 'Lỗi'} tone="danger" size="sm" />
            </span>
          );
        if (dirty) return <StatusBadge status="edited" label="Đã sửa" tone="warning" size="sm" />;
        if (st?.status === 'saved') return <StatusBadge status="saved" label="Đã lưu" tone="success" size="sm" />;
        return <span className="text-[11px] text-slate-400">—</span>;
      },
    };
    const codeCol: DataGridColumn<GridEditRow> = {
      id: 'code',
      header: 'Mã HV',
      accessorKey: 'code',
      width: 140,
      pinned: 'left',
      editable: false,
      readOnly: true,
      cell: ({ value }) => <span className="font-mono text-[11px] font-semibold text-sky-700">{value}</span>,
    };
    const fieldCols = FIELDS.map<DataGridColumn<GridEditRow>>((f) => {
      const opts = optionsFor(f);
      return {
        id: f.key,
        header: f.label,
        accessorKey: f.key,
        width: f.width,
        editable: true,
        editorType: opts ? 'select' : 'text',
        editorOptions: opts,
        showDropdownAffordance: Boolean(opts),
        pinned: f.key === 'lastName' || f.key === 'firstName' ? 'left' : false,
        cellClassName: undefined,
      };
    });
    return [statusCol, codeCol, ...fieldCols];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowState, lookupsReady, staffList]);

  const handleCellsChange = (changes: { rowKey: string; field: string; newValue: unknown }[]) => {
    setRows((prev) => {
      const byKey = new Map(prev.map((r) => [r.rowKey, r]));
      changes.forEach((c) => {
        const r = byKey.get(c.rowKey);
        if (!r || !FIELDS.some((f) => f.key === c.field)) return;
        const original = toDisplay(FIELDS.find((f) => f.key === c.field)!, r.base);
        const value = c.newValue ?? '';
        const edited = { ...r.edited };
        if (String(value) === original) delete edited[c.field];
        else edited[c.field] = true;
        byKey.set(c.rowKey, { ...r, [c.field]: value, edited });
      });
      return prev.map((r) => byKey.get(r.rowKey)!);
    });
  };

  const discardAll = () => {
    if (details)
      setRows((prev) =>
        prev.map((r) => {
          const d = details.find((x) => x.partyId === r.partyId);
          return d ? buildRow(d) : r;
        })
      );
    setRowState({});
  };

  const requestExit = () => (dirtyRows.length ? setConfirmExit(true) : onExit());
  const errorCount = Object.entries(rowState).filter(([k, s]) => s.status !== 'saved' && rows.find((r) => r.rowKey === k && Object.keys(r.edited).length)).length;

  // QUY TẮC 2 HÀNG: thông tin + nút của trình sửa nằm chung hàng toolbar của BaseDataGrid.
  const editorInfo = (
    <>
      <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-slate-800 dark:text-slate-100">Sửa trên lưới</span>
      <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-500">{partyIds.length} hồ sơ</span>
      {dirtyRows.length > 0 && (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-px text-[11px] font-semibold text-amber-800" title={`${dirtyRows.length} dòng chưa lưu`}>
          {dirtyRows.length} <span className="hidden xl:inline">chưa lưu</span>
        </span>
      )}
      {errorCount > 0 && (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-rose-100 px-2 py-px text-[11px] font-semibold text-rose-700" title={`${errorCount} dòng lỗi`}>
          {errorCount} lỗi
        </span>
      )}
      <span
        className="inline-flex h-6 w-6 shrink-0 cursor-help items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        title="Phím tắt: F2 / Enter / nhấp đúp: sửa ô · Esc: huỷ · Tab, Enter: di chuyển · Ctrl+C / Ctrl+V: sao chép / dán với Excel · kéo chấm xanh góc ô: điền tự động · Ctrl+Z / Ctrl+Y: hoàn tác / làm lại · Delete: xoá ô · Ctrl+S: lưu"
        aria-label="Phím tắt"
        role="img"
      >
        <Keyboard className="h-3.5 w-3.5" />
      </span>
      <span className="mx-1 h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden />
    </>
  );

  const editorActions = (
    <>
      {errorCount > 0 && (
        <Button variant="outline" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={reloadFailedRows} title="Tải lại dòng lỗi" aria-label="Tải lại dòng lỗi" className="shrink-0">
          <span className="hidden 2xl:inline">Tải lại dòng lỗi</span>
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={discardAll} disabled={!dirtyRows.length || isSaving} className="shrink-0 whitespace-nowrap" title="Huỷ thay đổi">
        Huỷ<span className="hidden xl:inline">&nbsp;thay đổi</span>
      </Button>
      <Button variant="outline" size="sm" icon={<LogOut className="h-3.5 w-3.5" />} onClick={requestExit} title="Thoát" aria-label="Thoát" className="shrink-0">
        <span className="hidden xl:inline">Thoát</span>
      </Button>
      <Button
        size="sm"
        icon={isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        onClick={handleSave}
        disabled={!dirtyRows.length || isSaving}
        className="shrink-0 whitespace-nowrap"
        title="Lưu (Ctrl+S)"
      >
        Lưu {dirtyRows.length ? `(${dirtyRows.length})` : ''}
      </Button>
    </>
  );

  return (
    <div ref={viewportFit.ref} style={viewportFit.style} className="flex min-h-[260px] short:min-h-[240px] w-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      {/* Khi chưa có lưới (đang tải / lỗi): thanh lệnh đứng riêng 1 hàng; khi có lưới: gộp vào toolbar lưới. */}
      {(loadError || !details || !lookupsReady) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/60 overflow-x-auto scrollbar-none">
          <div className="flex min-w-0 items-center gap-2 text-xs">{editorInfo}</div>
          <div className="flex items-center gap-1.5 shrink-0">{editorActions}</div>
        </div>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          {loadError.forbidden ? (
            <ShieldAlert className="h-6 w-6 text-amber-500" aria-hidden />
          ) : (
            <AlertCircle className="h-6 w-6 text-rose-500" aria-hidden />
          )}
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {loadError.forbidden ? 'Bạn không có quyền xem đầy đủ các hồ sơ đã chọn.' : loadError.message}
          </p>
          <div className="flex items-center gap-2">
            {!loadError.forbidden && (
              <Button variant="outline" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setLoadAttempt((n) => n + 1)}>
                Thử lại
              </Button>
            )}
            <Button variant="outline" size="sm" icon={<LogOut className="h-3.5 w-3.5" />} onClick={onExit}>
              Quay lại danh sách
            </Button>
          </div>
        </div>
      ) : !details || !lookupsReady ? (
        <div className="flex flex-1 items-center justify-center gap-2 p-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Đang tải đầy đủ {partyIds.length} hồ sơ…
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <BaseDataGrid
            data={rows}
            columns={columns}
            keyExtractor={(r) => r.rowKey}
            editable
            enableExcelMode
            allowClipboard
            allowDragToFill
            allowHistory
            enableFindReplace
            showStt
            defaultRowHeight="normal"
            gridStorageKey="student_grid_editor"
            enablePagination={false}
            onCellsChange={(changes) =>
              handleCellsChange(changes.map((c) => ({ rowKey: c.rowKey, field: c.field, newValue: c.newValue })))
            }
            rowHighlight={(row) => {
              const st = rowState[row.rowKey];
              if (st && st.status !== 'saved' && Object.keys(row.edited).length)
                return { className: 'bg-rose-50 dark:bg-rose-950', isWarning: true };
              if (Object.keys(row.edited).length) return { className: 'bg-amber-50 dark:bg-amber-950' };
              return undefined;
            }}
            emptyText="Không có hồ sơ nào để sửa."
            toolbarExtraLeft={editorInfo}
            toolbarExtraRight={editorActions}
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmExit}
        onClose={() => setConfirmExit(false)}
        title="Thoát khi còn thay đổi chưa lưu?"
        message={`Còn ${dirtyRows.length} dòng đã sửa nhưng chưa lưu. Thoát sẽ bỏ các thay đổi này.`}
        confirmLabel="Thoát không lưu"
        cancelLabel="Tiếp tục sửa"
        variant="warning"
        onConfirm={() => {
          setConfirmExit(false);
          onExit();
        }}
      />
    </div>
  );
};
