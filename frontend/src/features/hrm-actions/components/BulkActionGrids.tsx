import React, { useMemo } from 'react';
import { ArrowRight, RotateCcw, Trash2 } from 'lucide-react';
import { BaseDataGrid, CustomSelect, Input, MoneyInput, StatusBadge, type DataGridColumn } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { OrgUnitPosition } from '@/features/hrm-setup/orgStructure';
import { cn } from '@/lib/utils';
import { formatMoney, type BulkHrActionPreviewItem, type BulkHrActionRowInput, type HrActionChanges, type OrgRestructureCandidate, type WorkSnapshot } from '../api';
import { ISSUE_CODES, type BulkFieldKey, type BulkSharedValues, type PersonSeed } from './bulk/bulkModel';

/**
 * Các lưới của drawer "Tạo biến động hàng loạt" — tách khỏi BulkActionDrawer để giảm rủi ro khi sửa.
 * Tất cả dùng BaseDataGrid (Rule 20 / erp-datagrid-patterns), tên nhân sự luôn qua EmployeeNameTag.
 */

const money = (v?: number | null) => (v != null ? `${formatMoney(v)} ₫` : '—');
const Dash = () => <span className="text-slate-400">—</span>;

// ===================================================================================== Nhân viên nguồn (bước 2)

export interface BulkCandidateGridProps {
  candidates: OrgRestructureCandidate[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  /** Id đã chọn nằm trong danh sách đang lọc. */
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onRowToggle: (employeeId: string) => void;
  canViewSalary: boolean;
  toolbarLeft?: React.ReactNode;
  toolbarRight?: React.ReactNode;
  emptyText?: string;
}

export const BulkCandidateGrid: React.FC<BulkCandidateGridProps> = ({
  candidates,
  isLoading,
  isError,
  error,
  onRetry,
  selectedIds,
  onSelectionChange,
  onRowToggle,
  canViewSalary,
  toolbarLeft,
  toolbarRight,
  emptyText = 'Không có nhân sự đang hiệu lực khớp bộ lọc.',
}) => {
  const columns = useMemo<DataGridColumn<OrgRestructureCandidate>[]>(() => {
    const cols: DataGridColumn<OrgRestructureCandidate>[] = [
      {
        id: 'employee',
        header: 'Nhân viên',
        width: 230,
        minWidth: 170,
        pinned: 'left',
        hideable: false,
        accessorFn: (c) => `${c.employeeName} ${c.employeeCode}`,
        cell: ({ row }) => (
          <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName} code={row.employeeCode} className="min-w-0 whitespace-nowrap" />
        ),
      },
      { id: 'orgUnit', header: 'Đơn vị', width: 190, groupable: true, accessorFn: (c) => c.orgUnitName ?? '', cell: ({ row }) => <span className="truncate" title={row.orgUnitName ?? ''}>{row.orgUnitName || <Dash />}</span> },
      { id: 'position', header: 'Chức vụ', width: 170, groupable: true, accessorFn: (c) => c.positionName ?? '', cell: ({ row }) => <span className="truncate" title={row.positionName ?? ''}>{row.positionName || <Dash />}</span> },
      { id: 'grade', header: 'Cấp bậc', width: 120, groupable: true, accessorFn: (c) => c.gradeName ?? '', cell: ({ row }) => row.gradeName || <Dash /> },
      { id: 'manager', header: 'Quản lý trực tiếp', width: 170, accessorFn: (c) => c.managerName ?? '', cell: ({ row }) => <span className="truncate">{row.managerName || <Dash />}</span> },
    ];
    if (canViewSalary) {
      cols.push({
        id: 'baseSalary',
        header: 'Lương cơ bản',
        width: 140,
        align: 'right',
        filterType: 'currency',
        accessorFn: (c) => c.baseSalary ?? null,
        cell: ({ row }) => <span className="font-mono tabular-nums">{money(row.baseSalary)}</span>,
      });
    }
    cols.push({
      id: 'pending',
      header: 'Trạng thái QĐ',
      width: 140,
      groupable: true,
      accessorFn: (c) => (c.hasPendingAction ? 'Có QĐ chờ duyệt' : ''),
      cell: ({ row }) => (row.hasPendingAction ? <StatusBadge status="Pending" label="Có QĐ chờ duyệt" tone="warning" size="sm" /> : <Dash />),
    });
    return cols;
  }, [canViewSalary]);

  if (isError) {
    return (
      <div className="flex flex-1 min-h-0 flex-col overflow-auto">
        <QueryErrorState compact error={error} onRetry={onRetry} title="Không tải được danh sách nhân sự" />
      </div>
    );
  }

  return (
    <BaseDataGrid<OrgRestructureCandidate>
      compact
      data={candidates}
      columns={columns}
      keyExtractor={(c) => c.employeeId}
      gridStorageKey="hrm_bulk_action_candidates"
      loading={isLoading && candidates.length === 0}
      emptyText={emptyText}
      selectable
      selectedIds={selectedIds}
      onSelectionChange={onSelectionChange}
      onRowClick={(c) => onRowToggle(c.employeeId)}
      showStt
      enableToolbar
      hideToolbarSearch
      toolbarExtraLeft={toolbarLeft}
      toolbarExtraRight={toolbarRight}
      enableFooter
      enablePagination={candidates.length > 25}
      pageSize={20}
      pageSizeOptions={[20, 50, 100]}
      enableFormulaBarToggle={false}
    />
  );
};

// ===================================================================================== Thiết lập từng người (bước 3)

type Severity = BulkHrActionPreviewItem['severity'];

export const SEVERITY_INFO: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  Ready: { label: 'Sẵn sàng', tone: 'success' },
  Warning: { label: 'Cảnh báo', tone: 'warning' },
  Blocked: { label: 'Bị chặn', tone: 'danger' },
  Excluded: { label: 'Loại trừ', tone: 'neutral' },
};
export const severityInfo = (s?: Severity) => (s && SEVERITY_INFO[s]) || { label: 'Chưa kiểm tra', tone: 'neutral' as const };

type Opt = { value: string; label: string };

export interface BulkSettingsGridProps {
  rows: BulkHrActionRowInput[];
  people: Record<string, PersonSeed>;
  previewByEmpId: Map<string, BulkHrActionPreviewItem>;
  visible: (k: BulkFieldKey) => boolean;
  required: (k: BulkFieldKey) => boolean;
  shared: BulkSharedValues;
  orgUnitOptions: Opt[];
  positionsByUnitId: Map<string, OrgUnitPosition[]>;
  defaultGrades: { id: string; name: string }[];
  managerOptions: Opt[];
  branchOptions: Opt[];
  /** Hiện cột lương (kịch bản có lương + có quyền + đang bật điều chỉnh lương). */
  showSalary: boolean;
  /** Lương mới theo công thức chung khi dòng chưa ghi đè. */
  formulaSalary: (row: BulkHrActionRowInput) => number | null;
  /** Ô số QĐ riêng từng người (chỉ khi đánh số Riêng và loại QĐ cho nhập tay). */
  decisionNumberInput: 'hidden' | 'optional' | 'required';
  onUpdate: (employeeId: string, patch: { decisionNumber?: string; overrides?: Partial<HrActionChanges> }) => void;
  onResetOverride: (employeeId: string, keys: (keyof HrActionChanges)[]) => void;
  onRemove: (employeeId: string) => void;
}

const OverrideCell: React.FC<{
  current?: string | null;
  overridden: boolean;
  onReset: () => void;
  children: React.ReactNode;
}> = ({ current, overridden, onReset, children }) => (
  <div
    className={cn(
      'flex w-full min-w-0 items-center gap-1 rounded-md px-1 py-0.5',
      overridden && 'bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-800'
    )}
    title={overridden ? 'Đã ghi đè riêng cho người này' : undefined}
  >
    <span className="w-[34%] shrink-0 truncate text-xs text-slate-500 dark:text-slate-400" title={current ?? ''}>
      {current || '—'}
    </span>
    <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden />
    <div className="min-w-0 flex-1">{children}</div>
    {overridden && (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onReset();
        }}
        title="Bỏ ghi đè — dùng giá trị chung"
        aria-label="Bỏ ghi đè, dùng giá trị chung"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
      >
        <RotateCcw className="h-3 w-3" />
      </button>
    )}
  </div>
);

/**
 * Lưới từng người: chỉ cột của kịch bản, mỗi ô "Hiện tại → Mới" (mới = ghi đè ?? giá trị chung),
 * ô ghi đè tô nền hổ phách + nút bỏ ghi đè; cột trạng thái kiểm tra từ preview.
 */
export const BulkSettingsGrid: React.FC<BulkSettingsGridProps> = (p) => {
  const columns = useMemo<DataGridColumn<BulkHrActionRowInput>[]>(() => {
    const {
      people, previewByEmpId, visible, required, shared, orgUnitOptions, positionsByUnitId, defaultGrades, managerOptions,
      branchOptions, showSalary, formulaSalary, decisionNumberInput, onUpdate, onResetOverride, onRemove,
    } = p;
    const person = (r: BulkHrActionRowInput) => people[r.employeeId];
    const before = (r: BulkHrActionRowInput) => previewByEmpId.get(r.employeeId)?.before;
    const star = (k: BulkFieldKey) => (required(k) ? ' *' : '');
    /** Chọn đúng bằng giá trị chung → bỏ ghi đè (tránh tô nền giả). */
    const setOv = (r: BulkHrActionRowInput, key: keyof HrActionChanges, v: string, sharedVal: string, extra?: Partial<HrActionChanges>) => {
      if (!v || v === sharedVal) onResetOverride(r.employeeId, [key]);
      else onUpdate(r.employeeId, { overrides: { [key]: v, ...extra } as Partial<HrActionChanges> });
    };
    const effUnit = (r: BulkHrActionRowInput) =>
      r.overrides?.orgUnitId || (visible('orgUnit') ? shared.orgUnitId : '') || person(r)?.orgUnitId || '';

    const cols: DataGridColumn<BulkHrActionRowInput>[] = [
      {
        id: 'remove',
        header: '',
        width: 40,
        minWidth: 40,
        pinned: 'left',
        hideable: false,
        sortable: false,
        filterable: false,
        accessorFn: () => '',
        cell: ({ row }) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(row.employeeId);
            }}
            title="Bỏ người này khỏi đợt"
            aria-label={`Bỏ ${person(row)?.name ?? ''} khỏi đợt`}
            className="inline-flex h-[23px] w-[23px] cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ),
      },
      {
        id: 'employee',
        header: 'Nhân viên',
        width: 210,
        minWidth: 160,
        pinned: 'left',
        hideable: false,
        accessorFn: (r) => `${person(r)?.name ?? ''} ${person(r)?.code ?? ''}`,
        cell: ({ row }) => (
          <EmployeeNameTag employeeId={row.employeeId} name={person(row)?.name || row.employeeId} code={person(row)?.code} className="min-w-0 whitespace-nowrap" />
        ),
      },
    ];

    if (visible('orgUnit')) {
      cols.push({
        id: 'orgUnit',
        header: `Đơn vị: hiện tại → mới${star('orgUnit')}`,
        width: 330,
        sortable: false,
        accessorFn: (r) => orgUnitOptions.find((o) => o.value === (r.overrides?.orgUnitId || shared.orgUnitId))?.label ?? '',
        cell: ({ row }) => (
          <OverrideCell
            current={before(row)?.orgUnitName ?? person(row)?.orgUnitName}
            overridden={Boolean(row.overrides?.orgUnitId)}
            onReset={() => onResetOverride(row.employeeId, ['orgUnitId', 'orgUnitPositionId', 'gradeId'])}
          >
            <CustomSelect
              size="sm"
              searchable
              containerClassName="w-full"
              ariaLabel="Đơn vị mới"
              value={row.overrides?.orgUnitId || shared.orgUnitId}
              onChange={(v) => setOv(row, 'orgUnitId', String(v || ''), shared.orgUnitId, { orgUnitPositionId: null, gradeId: null })}
              placeholder={required('orgUnit') ? 'Chọn đơn vị *' : 'Giữ nguyên'}
              options={orgUnitOptions}
            />
          </OverrideCell>
        ),
      });
    }
    if (visible('position')) {
      cols.push({
        id: 'position',
        header: `Chức vụ: hiện tại → mới${star('position')}`,
        width: 320,
        sortable: false,
        accessorFn: (r) => r.overrides?.orgUnitPositionId || shared.orgUnitPositionId,
        cell: ({ row }) => {
          const unitId = effUnit(row);
          const list = unitId ? positionsByUnitId.get(unitId) ?? [] : [];
          const sharedOk = list.some((x) => x.id === shared.orgUnitPositionId) ? shared.orgUnitPositionId : '';
          return (
            <OverrideCell
              current={before(row)?.positionName ?? person(row)?.positionName}
              overridden={Boolean(row.overrides?.orgUnitPositionId)}
              onReset={() => onResetOverride(row.employeeId, ['orgUnitPositionId'])}
            >
              <CustomSelect
                size="sm"
                searchable
                containerClassName="w-full"
                ariaLabel="Chức vụ mới"
                disabled={!unitId}
                value={row.overrides?.orgUnitPositionId || sharedOk}
                onChange={(v) => setOv(row, 'orgUnitPositionId', String(v || ''), sharedOk)}
                placeholder={unitId ? (required('position') ? 'Chọn chức vụ *' : 'Giữ nguyên') : 'Chọn đơn vị trước'}
                options={list.map((pos) => ({
                  value: pos.id,
                  label: `${pos.name}${pos.headcountQuota != null ? ` (${pos.occupiedCount}/${pos.headcountQuota})` : ''}`,
                }))}
              />
            </OverrideCell>
          );
        },
      });
    }
    if (visible('grade')) {
      cols.push({
        id: 'grade',
        header: `Cấp bậc: hiện tại → mới${star('grade')}`,
        width: 270,
        sortable: false,
        accessorFn: (r) => r.overrides?.gradeId || shared.gradeId,
        cell: ({ row }) => {
          const pv = previewByEmpId.get(row.employeeId);
          const grades = pv?.availableGrades?.length ? pv.availableGrades : defaultGrades;
          return (
            <OverrideCell
              current={before(row)?.gradeName ?? person(row)?.gradeName}
              overridden={Boolean(row.overrides?.gradeId)}
              onReset={() => onResetOverride(row.employeeId, ['gradeId'])}
            >
              <CustomSelect
                size="sm"
                containerClassName="w-full"
                ariaLabel="Cấp bậc mới"
                value={row.overrides?.gradeId || shared.gradeId}
                onChange={(v) => setOv(row, 'gradeId', String(v || ''), shared.gradeId)}
                placeholder={pv?.needsGradeSelection || required('grade') ? 'Chọn bậc *' : 'Giữ nguyên'}
                options={grades.map((g) => ({ value: g.id, label: g.name }))}
              />
            </OverrideCell>
          );
        },
      });
    }
    if (visible('branch')) {
      cols.push({
        id: 'branch',
        header: `Nơi làm việc: hiện tại → mới${star('branch')}`,
        width: 290,
        sortable: false,
        accessorFn: (r) => r.overrides?.branchId || shared.branchId,
        cell: ({ row }) => (
          <OverrideCell
            current={before(row)?.branchName}
            overridden={Boolean(row.overrides?.branchId)}
            onReset={() => onResetOverride(row.employeeId, ['branchId'])}
          >
            <CustomSelect
              size="sm"
              searchable
              containerClassName="w-full"
              ariaLabel="Nơi làm việc mới"
              value={row.overrides?.branchId || shared.branchId}
              onChange={(v) => setOv(row, 'branchId', String(v || ''), shared.branchId)}
              placeholder={required('branch') ? 'Chọn nơi làm việc *' : 'Giữ nguyên'}
              options={branchOptions}
            />
          </OverrideCell>
        ),
      });
    }
    if (visible('manager')) {
      cols.push({
        id: 'manager',
        header: `Quản lý: hiện tại → mới${star('manager')}`,
        width: 320,
        sortable: false,
        accessorFn: (r) => r.overrides?.reportingManagerEmployeeId || shared.managerId,
        cell: ({ row }) => (
          <OverrideCell
            current={before(row)?.managerName ?? person(row)?.managerName}
            overridden={Boolean(row.overrides?.reportingManagerEmployeeId)}
            onReset={() => onResetOverride(row.employeeId, ['reportingManagerEmployeeId'])}
          >
            <CustomSelect
              size="sm"
              searchable
              containerClassName="w-full"
              ariaLabel="Quản lý mới"
              value={row.overrides?.reportingManagerEmployeeId || shared.managerId}
              onChange={(v) => setOv(row, 'reportingManagerEmployeeId', String(v || ''), shared.managerId)}
              placeholder={required('manager') ? 'Chọn quản lý *' : 'Giữ nguyên'}
              options={managerOptions.filter((m) => m.value !== row.employeeId)}
            />
          </OverrideCell>
        ),
      });
    }
    if (showSalary) {
      cols.push({
        id: 'salary',
        header: `Lương cơ bản: hiện tại → mới${star('compensation')}`,
        width: 300,
        sortable: false,
        align: 'right',
        accessorFn: (r) => r.overrides?.compensation?.baseSalary ?? formulaSalary(r),
        cell: ({ row }) => {
          const ov = row.overrides?.compensation?.baseSalary;
          const cur = previewByEmpId.get(row.employeeId)?.currentBaseSalary ?? person(row)?.baseSalary;
          return (
            <OverrideCell current={cur != null ? money(cur) : null} overridden={ov != null} onReset={() => onResetOverride(row.employeeId, ['compensation'])}>
              <MoneyInput
                size="sm"
                ariaLabel="Lương cơ bản mới"
                value={ov ?? formulaSalary(row)}
                onChange={(v) =>
                  v == null
                    ? onResetOverride(row.employeeId, ['compensation'])
                    : onUpdate(row.employeeId, {
                        overrides: { compensation: { ...(row.overrides?.compensation ?? {}), baseSalary: v, allowances: row.overrides?.compensation?.allowances ?? [] } },
                      })
                }
              />
            </OverrideCell>
          );
        },
      });
    }
    if (decisionNumberInput !== 'hidden') {
      cols.push({
        id: 'decisionNumber',
        header: `Số quyết định${decisionNumberInput === 'required' ? ' *' : ''}`,
        width: 170,
        sortable: false,
        accessorFn: (r) => r.decisionNumber ?? '',
        cell: ({ row }) => (
          <Input
            controlSize="sm"
            aria-label="Số quyết định"
            placeholder={decisionNumberInput === 'required' ? 'Bắt buộc…' : 'Trống = tự đánh số'}
            value={row.decisionNumber ?? ''}
            onChange={(e) => onUpdate(row.employeeId, { decisionNumber: e.target.value })}
          />
        ),
      });
    }
    cols.push({
      id: 'validation',
      header: 'Kiểm tra',
      width: 240,
      minWidth: 170,
      groupable: true,
      accessorFn: (r) => severityInfo(previewByEmpId.get(r.employeeId)?.severity).label,
      cell: ({ row }) => {
        const pv = previewByEmpId.get(row.employeeId);
        const sev = severityInfo(pv?.severity);
        const messages = [pv?.blockingMessage, ...(pv?.warnings ?? [])].filter(Boolean) as string[];
        return (
          <div className="flex min-w-0 items-center gap-1.5" title={messages.join('\n') || undefined}>
            <StatusBadge status={pv?.severity ?? 'Draft'} label={sev.label} tone={sev.tone} size="sm" className="shrink-0" />
            {pv?.needsOverQuotaReason ? (
              <Input
                controlSize="sm"
                aria-label="Lý do vượt định biên"
                placeholder="Lý do vượt định biên *"
                value={row.overrides?.overQuotaReason ?? ''}
                onChange={(e) => onUpdate(row.employeeId, { overrides: { overQuotaReason: e.target.value } })}
              />
            ) : messages.length > 0 ? (
              <span className={cn('min-w-0 truncate text-xs', pv?.blockingMessage ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300')}>
                {messages[0]}
                {messages.length > 1 ? ` (+${messages.length - 1})` : ''}
              </span>
            ) : null}
          </div>
        );
      },
    });
    return cols;
  }, [p]);

  return (
    <BaseDataGrid<BulkHrActionRowInput>
      compact
      data={p.rows}
      columns={columns}
      keyExtractor={(r) => r.employeeId}
      gridStorageKey="hrm_bulk_action_settings_rows"
      selectable={false}
      pinnedColumnIds={{ left: ['remove', 'employee'], right: [] }}
      // Cột phụ thuộc kịch bản (thêm/bớt động) — điều khiển hiển thị trực tiếp, không dùng cấu hình ẩn/hiện đã lưu.
      visibleColumnIds={columns.map((c) => c.id)}
      showStt
      enableExcelMode={false}
      enableToolbar={false}
      enableConditionalFormatting={false}
      enableFooter={false}
      enablePagination={p.rows.length > 50}
      pageSize={50}
      emptyText="Chưa chọn ai — quay lại bước Chọn đối tượng."
    />
  );
};

// ===================================================================================== Danh sách kết quả kiểm tra (bước 4)

/** Dựng chuỗi "Hiện tại → Mới" từ WorkSnapshot, chỉ lấy các trường thực sự khác nhau. */
export function buildSnapshotDiff(before?: WorkSnapshot | null, after?: WorkSnapshot | null): string {
  if (!after) return '';
  const parts: string[] = [];
  const pushStr = (b?: string | null, a?: string | null) => {
    const bv = (b ?? '').trim();
    const av = (a ?? '').trim();
    if (av && av !== bv) parts.push(bv ? `${bv} → ${av}` : av);
  };
  pushStr(before?.orgUnitName, after.orgUnitName);
  pushStr(before?.positionName, after.positionName);
  pushStr(before?.jobName, after.jobName);
  pushStr(before?.gradeName, after.gradeName);
  pushStr(before?.branchName, after.branchName);
  pushStr(before?.managerName, after.managerName);
  if (after.baseSalary != null && after.baseSalary !== before?.baseSalary) {
    parts.push(before?.baseSalary != null ? `${money(before.baseSalary)} → ${money(after.baseSalary)}` : money(after.baseSalary));
  }
  pushStr(before?.contractType, after.contractType);
  return parts.join(' · ');
}

function resolveRowChange(row: BulkHrActionPreviewItem, fallbackChange?: string): string {
  const raw =
    (row.summary ?? '').trim() ||
    buildSnapshotDiff(row.before, row.after) ||
    (row.severity === 'Blocked' ? (fallbackChange ?? '').trim() : '');
  if (!raw) return '';
  return row.severity === 'Blocked' ? `Dự kiến: ${raw}` : raw;
}

function formatRowIssue(row: BulkHrActionPreviewItem): { text: string; tooltip: string; isBlocked: boolean } | null {
  const fullMsgs = [row.blockingMessage, ...row.warnings].filter(Boolean) as string[];
  if (row.blockingCode || row.blockingMessage) {
    const shortLabel = (row.blockingCode && ISSUE_CODES[row.blockingCode]?.label) || row.blockingMessage || 'Bị chặn';
    const extra = row.warnings.length > 0 ? ` (+${row.warnings.length})` : '';
    return { text: `${shortLabel}${extra}`, tooltip: fullMsgs.join('\n') || shortLabel, isBlocked: true };
  }
  if (row.warnings.length > 0) {
    const codes = (row as BulkHrActionPreviewItem & { warningCodes?: string[] | null }).warningCodes;
    const firstCode = codes?.[0];
    const firstLabel = (firstCode && firstCode !== 'OTHER' && ISSUE_CODES[firstCode]?.label) || row.warnings[0];
    const extra = row.warnings.length > 1 ? ` (+${row.warnings.length - 1})` : '';
    return { text: `${firstLabel}${extra}`, tooltip: row.warnings.join('\n'), isBlocked: false };
  }
  return null;
}

export const BulkReviewGrid: React.FC<{ items: BulkHrActionPreviewItem[]; showSalary: boolean; fallbackChange?: string }> = ({
  items,
  showSalary,
  fallbackChange,
}) => {
  const columns = useMemo<DataGridColumn<BulkHrActionPreviewItem>[]>(() => {
    const cols: DataGridColumn<BulkHrActionPreviewItem>[] = [
      {
        id: 'employee',
        header: 'Nhân viên',
        width: 210,
        pinned: 'left',
        hideable: false,
        accessorFn: (i) => `${i.employeeName} ${i.employeeCode}`,
        cell: ({ row }) => <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName} code={row.employeeCode} className="min-w-0 whitespace-nowrap" />,
      },
      {
        id: 'severity',
        header: 'Kết quả',
        width: 120,
        groupable: true,
        accessorFn: (i) => severityInfo(i.severity).label,
        cell: ({ row }) => {
          const s = severityInfo(row.severity);
          return <StatusBadge status={row.severity} label={s.label} tone={s.tone} size="sm" />;
        },
      },
      {
        id: 'summary',
        header: 'Thay đổi',
        width: 320,
        minWidth: 200,
        accessorFn: (i) => resolveRowChange(i, fallbackChange),
        cell: ({ row }) => {
          const text = resolveRowChange(row, fallbackChange);
          return text ? (
            <span className={cn('block truncate', row.severity === 'Blocked' && 'text-slate-500 dark:text-slate-400')} title={text}>
              {text}
            </span>
          ) : (
            <Dash />
          );
        },
      },
      {
        id: 'issues',
        header: 'Lỗi / cảnh báo',
        width: 320,
        minWidth: 200,
        accessorFn: (i) => formatRowIssue(i)?.text ?? '',
        cell: ({ row }) => {
          const issue = formatRowIssue(row);
          return issue ? (
            <span
              className={cn('block truncate text-xs', issue.isBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300')}
              title={issue.tooltip}
            >
              {issue.text}
            </span>
          ) : (
            <Dash />
          );
        },
      },
      {
        id: 'decisionNumber',
        header: 'Số QĐ',
        width: 140,
        accessorFn: (i) => i.resolvedDecisionNumber ?? '',
        cell: ({ row }) => <span className="truncate font-mono text-xs">{row.resolvedDecisionNumber || <Dash />}</span>,
      },
    ];
    if (showSalary) {
      cols.push({
        id: 'salaryDelta',
        header: 'Chênh lệch lương',
        width: 150,
        align: 'right',
        filterType: 'currency',
        accessorFn: (i) => i.salaryDelta ?? null,
        cell: ({ row }) =>
          row.salaryDelta != null && row.salaryDelta !== 0 ? (
            <span className={cn('font-mono tabular-nums', row.salaryDelta > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {row.salaryDelta > 0 ? '+' : '−'}
              {formatMoney(Math.abs(row.salaryDelta))} ₫
            </span>
          ) : (
            <Dash />
          ),
      });
    }
    return cols;
  }, [showSalary, fallbackChange]);

  return (
    <BaseDataGrid<BulkHrActionPreviewItem>
      compact
      data={items}
      columns={columns}
      keyExtractor={(i) => i.employeeId}
      gridStorageKey="hrm_bulk_action_review_rows"
      selectable={false}
      visibleColumnIds={columns.map((c) => c.id)}
      showStt
      enableToolbar={false}
      enableConditionalFormatting={false}
      enableFooter={false}
      enablePagination={items.length > 50}
      pageSize={50}
      emptyText="Không có dòng nào khớp bộ lọc."
    />
  );
};
