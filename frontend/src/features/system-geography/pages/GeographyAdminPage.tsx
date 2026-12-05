import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FolderTree,
  MapPin,
  Globe,
  Tags,
  Database,
  Upload,
  History,
  Plus,
  Pencil,
  Power,
  PowerOff,
  Layers,
  CircleDot,
} from 'lucide-react';
import { PageContainer } from '../../../components/common/PageContainer';
import { Button } from '../../../components/common/Button';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar, type FilterChipItem } from '../../../components/common/ListToolbar';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { ConfirmDialog } from '../../../components/common/Modal';
import { Can } from '../../../components/common/AuthGuards';
import { useAuthStore } from '../../../stores/authStore';
import { formatUtcDate } from '../../../lib/utils';
import {
  GEOGRAPHY_PERMISSIONS,
  GeographyCountry,
  GeographySource,
  GeographyUnit,
  GeographyUnitTreeNode,
  GeographyUnitType,
} from '../types/geography';
import {
  useActivateGeographyCountry,
  useActivateGeographySource,
  useActivateGeographyUnit,
  useActivateGeographyUnitType,
  useDeactivateGeographyCountry,
  useDeactivateGeographySource,
  useDeactivateGeographyUnit,
  useDeactivateGeographyUnitType,
  useGeographyCountries,
  useGeographySources,
  useGeographyUnitTypes,
  useGeographyUnits,
  isConcurrencyConflict,
} from '../hooks/useGeography';
import { GeographyTreeView } from '../components/GeographyTreeView';
import { GeographyUnitDrawerForm } from '../components/GeographyUnitDrawerForm';
import { GeographyUnitTypeDrawerForm } from '../components/GeographyUnitTypeDrawerForm';
import { GeographySourceDrawerForm } from '../components/GeographySourceDrawerForm';
import { GeographyImportWizard } from '../components/GeographyImportWizard';
import { GeographyConflictModal } from '../components/GeographyConflictModal';
import { GeographyUnitHistoryDrawer } from '../components/GeographyUnitHistoryDrawer';
import { StatusBadge as CommonStatusBadge } from '@/components/common/StatusBadge';
import { QueryErrorState } from '@/components/common/QueryState';

export type GeographyTab = 'tree' | 'units' | 'countries' | 'unit-types' | 'sources' | 'import';

/**
 * Mỗi tab có thể yêu cầu quyền riêng.
 * - `import` yêu cầu `system.geography.import` (ĐỘC LẬP, không nằm trong `system.geography.manage`).
 *   Người chỉ có `system.geography.view` không thấy tab này (PO quyết định vòng này:
 *   giữ `import` là quyền độc lập).
 */
const TABS: Array<{ key: GeographyTab; label: string; icon: React.ReactNode; permission?: string }> = [
  { key: 'tree', label: 'Cây địa lý', icon: <FolderTree className="w-4 h-4" /> },
  { key: 'units', label: 'Đơn vị địa lý', icon: <MapPin className="w-4 h-4" /> },
  { key: 'countries', label: 'Quốc gia', icon: <Globe className="w-4 h-4" /> },
  { key: 'unit-types', label: 'Loại đơn vị', icon: <Tags className="w-4 h-4" /> },
  { key: 'sources', label: 'Nguồn dữ liệu', icon: <Database className="w-4 h-4" /> },
  { key: 'import', label: 'Nhập dữ liệu', icon: <Upload className="w-4 h-4" />, permission: GEOGRAPHY_PERMISSIONS.import },
];

const PAGE_SIZE = 20;

const StatusBadge: React.FC<{ isActive: boolean }> = ({ isActive }) => (
  <CommonStatusBadge
    status={isActive ? 'Active' : 'Inactive'}
    label={isActive ? 'Đang hoạt động' : 'Ngừng sử dụng'}
    size="sm"
  />
);

interface StatusToggleTarget {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  rowVersion: string;
}

/** Hộp thoại xác nhận kích hoạt / ngừng sử dụng — dùng chung cho 4 danh mục. */
const StatusConfirmDialog: React.FC<{
  target: StatusToggleTarget | null;
  onClose: () => void;
  onConfirm: () => void;
  isLoading: boolean;
}> = ({ target, onClose, onConfirm, isLoading }) => {
  const activating = target ? !target.isActive : false;
  return (
    <ConfirmDialog
      isOpen={Boolean(target)}
      onClose={onClose}
      onConfirm={onConfirm}
      isLoading={isLoading}
      title={activating ? 'Kích hoạt lại bản ghi' : 'Ngừng sử dụng bản ghi'}
      message={
        activating
          ? `Bạn sẽ kích hoạt lại bản ghi [${target?.code}] ${target?.name}. Bản ghi sẽ hiển thị trở lại trong danh sách và các màn hình tra cứu.`
          : `Bạn sẽ ngừng sử dụng bản ghi [${target?.code}] ${target?.name}. Bản ghi sẽ không hiển thị trong danh sách chọn nhưng lịch sử vẫn được giữ nguyên.`
      }
      confirmLabel={activating ? 'Kích hoạt' : 'Ngừng sử dụng'}
      variant={activating ? 'primary' : 'danger'}
    />
  );
};

export const GeographyAdminPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasPermission = useAuthStore((state) => state.hasPermission);

  // Tab 'import' chỉ hiển thị khi có quyền `system.geography.import` (quyền độc lập).
  const visibleTabs = useMemo(
    () => TABS.filter((t) => !t.permission || hasPermission(t.permission)),
    [hasPermission]
  );

  const tabParam = searchParams.get('tab') as GeographyTab | null;
  const [activeTab, setActiveTab] = useState<GeographyTab>(
    tabParam && visibleTabs.some((t) => t.key === tabParam) ? tabParam : 'tree'
  );

  const handleTabChange = (tab: GeographyTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  // Bộ lọc chung cho tab Đơn vị
  const [unitSearch, setUnitSearch] = useState('');
  const [unitPage, setUnitPage] = useState(1);
  const [unitCountryId, setUnitCountryId] = useState('');
  const [unitTypeCode, setUnitTypeCode] = useState('');
  const [unitActive, setUnitActive] = useState<boolean | ''>('');

  // Bộ lọc chung cho tab Quốc gia
  const [countrySearch, setCountrySearch] = useState('');
  const [countryPage, setCountryPage] = useState(1);

  // Bộ lọc chung cho tab Loại đơn vị / Nguồn dữ liệu
  const [typeSearch, setTypeSearch] = useState('');
  const [typePage, setTypePage] = useState(1);
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourcePage, setSourcePage] = useState(1);

  // Drawer / modal state
  const [unitDrawerOpen, setUnitDrawerOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<GeographyUnit | null>(null);
  const [defaultCountryId, setDefaultCountryId] = useState<string | undefined>(undefined);
  const [defaultParentUnitId, setDefaultParentUnitId] = useState<string | undefined>(undefined);
  const [unitDrawerMode, setUnitDrawerMode] = useState<'unit' | 'country'>('unit');

  const [typeDrawerOpen, setTypeDrawerOpen] = useState(false);
  const [editingType, setEditingType] = useState<GeographyUnitType | null>(null);

  const [sourceDrawerOpen, setSourceDrawerOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<GeographySource | null>(null);

  const [historyUnitId, setHistoryUnitId] = useState<string | null>(null);
  const [historyUnitCode, setHistoryUnitCode] = useState('');
  const [historyUnitName, setHistoryUnitName] = useState('');

  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | undefined>(undefined);
  const [conflictCode, setConflictCode] = useState<string | undefined>(undefined);
  const [statusTarget, setStatusTarget] = useState<StatusToggleTarget | null>(null);
  const [statusKind, setStatusKind] = useState<'country' | 'unit' | 'unitType' | 'source'>('unit');

  const unitsFilter = useMemo(
    () => ({
      page: unitPage,
      pageSize: PAGE_SIZE,
      searchTerm: unitSearch || undefined,
      countryId: unitCountryId || undefined,
      unitTypeCode: unitTypeCode || undefined,
      isActive: unitActive,
    }),
    [unitPage, unitSearch, unitCountryId, unitTypeCode, unitActive]
  );

  const countriesFilter = useMemo(
    () => ({ page: countryPage, pageSize: PAGE_SIZE, searchTerm: countrySearch || undefined }),
    [countryPage, countrySearch]
  );

  const typesFilter = useMemo(
    () => ({ page: typePage, pageSize: PAGE_SIZE, searchTerm: typeSearch || undefined }),
    [typePage, typeSearch]
  );

  const sourcesFilter = useMemo(
    () => ({ page: sourcePage, pageSize: PAGE_SIZE, searchTerm: sourceSearch || undefined }),
    [sourcePage, sourceSearch]
  );

  const unitsQuery = useGeographyUnits(unitsFilter);
  const countriesQuery = useGeographyCountries(countriesFilter);
  const typesQuery = useGeographyUnitTypes(typesFilter);
  const sourcesQuery = useGeographySources(sourcesFilter);

  // Danh mục phục vụ filter (tải 1 lần, trang đầu)
  const { data: filterCountries } = useGeographyCountries({ page: 1, pageSize: 200 });
  const { data: filterUnitTypes } = useGeographyUnitTypes({ page: 1, pageSize: 200 });
  const { data: filterUnits } = useGeographyUnits({ page: 1, pageSize: 200 });

  // Tra cứu nhanh tên quốc gia theo id (SP danh sách đơn vị không trả CountryCode).
  const countryNameById = useMemo(() => {
    const map = new Map<string, string>();
    (filterCountries?.items ?? []).forEach((c) => map.set(c.id, c.name));
    return map;
  }, [filterCountries]);

  const activateCountry = useActivateGeographyCountry();
  const deactivateCountry = useDeactivateGeographyCountry();
  const activateUnit = useActivateGeographyUnit();
  const deactivateUnit = useDeactivateGeographyUnit();
  const activateUnitType = useActivateGeographyUnitType();
  const deactivateUnitType = useDeactivateGeographyUnitType();
  const activateSource = useActivateGeographySource();
  const deactivateSource = useDeactivateGeographySource();

  /**
   * Chỉ `CONCURRENCY_CONFLICT` mới mở modal xung đột phiên bản (Rule 25 — trạng thái 409).
   * Các lỗi khác (vd. `DUPLICATE_CODE`, `HAS_DEPENDENT_RECORDS`) đã được toast báo lỗi
   * trong hook mutation nên không mở modal.
   */
  const handleConflict = (err: any) => {
    if (!isConcurrencyConflict(err)) return;
    setConflictCode(err?.code);
    setConflictMessage(err?.message);
    setConflictOpen(true);
  };

  const reloadAll = () => {
    setConflictOpen(false);
    unitsQuery.refetch();
    countriesQuery.refetch();
    typesQuery.refetch();
    sourcesQuery.refetch();
  };

  // ------------------------------------------------------------------
  // Drawer handlers
  // ------------------------------------------------------------------
  const openCreateUnit = (countryId?: string, parentUnitId?: string) => {
    setUnitDrawerMode('unit');
    setEditingUnit(null);
    setDefaultCountryId(countryId);
    setDefaultParentUnitId(parentUnitId);
    setUnitDrawerOpen(true);
  };

  const openCreateCountry = () => {
    setUnitDrawerMode('country');
    setEditingUnit(null);
    setDefaultCountryId(undefined);
    setDefaultParentUnitId(undefined);
    setUnitDrawerOpen(true);
  };

  const openEditUnit = (unit: GeographyUnit) => {
    setUnitDrawerMode('unit');
    setEditingUnit(unit);
    setDefaultCountryId(undefined);
    setDefaultParentUnitId(undefined);
    setUnitDrawerOpen(true);
  };

  const openEditCountry = (country: GeographyCountry) => {
    setUnitDrawerMode('country');
    setEditingUnit(country);
    setDefaultCountryId(undefined);
    setDefaultParentUnitId(undefined);
    setUnitDrawerOpen(true);
  };

  const openHistory = (unit: { id: string; code: string; name: string }) => {
    setHistoryUnitId(unit.id);
    setHistoryUnitCode(unit.code);
    setHistoryUnitName(unit.name);
  };

  const handleTreeSelect = (node: GeographyUnitTreeNode) => {
    openHistory({ id: node.id, code: node.code, name: node.name });
  };

  const requestStatusChange = (
    kind: 'country' | 'unit' | 'unitType' | 'source',
    record: { id: string; code: string; name: string; isActive: boolean; rowVersion?: string | null }
  ) => {
    setStatusKind(kind);
    setStatusTarget({
      id: record.id,
      code: record.code,
      name: record.name,
      isActive: record.isActive,
      rowVersion: record.rowVersion || '',
    });
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    const payload = { rowVersion: statusTarget.rowVersion };
    try {
      if (statusKind === 'country') {
        if (statusTarget.isActive) {
          await deactivateCountry.mutateAsync({ id: statusTarget.id, payload });
        } else {
          await activateCountry.mutateAsync({ id: statusTarget.id, payload });
        }
      } else if (statusKind === 'unit') {
        if (statusTarget.isActive) {
          await deactivateUnit.mutateAsync({ id: statusTarget.id, payload });
        } else {
          await activateUnit.mutateAsync({ id: statusTarget.id, payload });
        }
      } else if (statusKind === 'unitType') {
        if (statusTarget.isActive) {
          await deactivateUnitType.mutateAsync({ id: statusTarget.id, payload });
        } else {
          await activateUnitType.mutateAsync({ id: statusTarget.id, payload });
        }
      } else {
        if (statusTarget.isActive) {
          await deactivateSource.mutateAsync({ id: statusTarget.id, payload });
        } else {
          await activateSource.mutateAsync({ id: statusTarget.id, payload });
        }
      }
      setStatusTarget(null);
    } catch (err: any) {
      setStatusTarget(null);
      handleConflict(err);
    }
  };

  const statusLoading =
    activateCountry.isPending ||
    deactivateCountry.isPending ||
    activateUnit.isPending ||
    deactivateUnit.isPending ||
    activateUnitType.isPending ||
    deactivateUnitType.isPending ||
    activateSource.isPending ||
    deactivateSource.isPending;

  // ------------------------------------------------------------------
  // Columns
  // ------------------------------------------------------------------
  const unitColumns: Column<GeographyUnit>[] = [
    {
      key: 'code',
      header: 'Mã',
      width: '140px',
      render: (row) => <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">{row.code}</span>,
    },
    { key: 'name', header: 'Tên', render: (row) => <span className="font-medium text-slate-800 dark:text-slate-100">{row.name}</span> },
    {
      key: 'unitTypeName',
      header: 'Loại đơn vị',
      width: '160px',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{row.unitTypeName || row.unitTypeCode || '—'}</span>
      ),
    },
    {
      key: 'countryCode',
      header: 'Quốc gia',
      width: '160px',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
          {countryNameById.get(row.countryId || '') || row.countryCode || '—'}
        </span>
      ),
    },
    {
      key: 'versionNo',
      header: 'Phiên bản',
      width: '100px',
      align: 'center',
      render: (row) => <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">v{row.versionNo ?? 1}</span>,
    },
    {
      key: 'effectiveFromUtc',
      header: 'Hiệu lực từ',
      width: '150px',
      render: (row) => <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatUtcDate(row.effectiveFromUtc)}</span>,
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '150px',
      render: (row) => <StatusBadge isActive={row.isActive} />,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '180px',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openHistory(row)}
            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Xem lịch sử địa giới"
            aria-label="Xem lịch sử địa giới"
          >
            <History className="w-4 h-4" />
          </button>
          <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
            <button
              type="button"
              onClick={() => openEditUnit(row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa"
              aria-label="Chỉnh sửa đơn vị"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => requestStatusChange('unit', row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
              aria-label={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
            >
              {row.isActive ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const countryColumns: Column<GeographyCountry>[] = [
    {
      key: 'code',
      header: 'Mã',
      width: '140px',
      render: (row) => <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">{row.code}</span>,
    },
    { key: 'name', header: 'Tên quốc gia', render: (row) => <span className="font-medium text-slate-800 dark:text-slate-100">{row.name}</span> },
    {
      key: 'unitTypeName',
      header: 'Loại đơn vị',
      width: '160px',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{row.unitTypeName || row.unitTypeCode || '—'}</span>
      ),
    },
    {
      key: 'effectiveFromUtc',
      header: 'Hiệu lực từ',
      width: '150px',
      render: (row) => <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatUtcDate(row.effectiveFromUtc)}</span>,
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '150px',
      render: (row) => <StatusBadge isActive={row.isActive} />,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '180px',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openHistory(row)}
            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Xem lịch sử địa giới"
            aria-label="Xem lịch sử địa giới"
          >
            <History className="w-4 h-4" />
          </button>
          <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
            <button
              type="button"
              onClick={() => openEditCountry(row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa"
              aria-label="Chỉnh sửa quốc gia"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => requestStatusChange('country', row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
              aria-label={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
            >
              {row.isActive ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const typeColumns: Column<GeographyUnitType>[] = [
    {
      key: 'code',
      header: 'Mã',
      width: '160px',
      render: (row) => <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">{row.code}</span>,
    },
    { key: 'name', header: 'Tên', render: (row) => <span className="font-medium text-slate-800 dark:text-slate-100">{row.name}</span> },
    {
      key: 'parentTypeCode',
      header: 'Loại cha',
      width: '160px',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{row.parentTypeCode || 'Cấp quốc gia'}</span>
      ),
    },
    {
      key: 'sortOrder',
      header: 'Thứ tự',
      width: '100px',
      align: 'center',
      render: (row) => <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{row.sortOrder ?? 0}</span>,
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '150px',
      render: (row) => <StatusBadge isActive={row.isActive} />,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '140px',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
            <button
              type="button"
              onClick={() => {
                setEditingType(row);
                setTypeDrawerOpen(true);
              }}
              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa"
              aria-label="Chỉnh sửa loại đơn vị"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => requestStatusChange('unitType', row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
              aria-label={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
            >
              {row.isActive ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const sourceColumns: Column<GeographySource>[] = [
    {
      key: 'code',
      header: 'Mã',
      width: '140px',
      render: (row) => <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">{row.code}</span>,
    },
    { key: 'name', header: 'Tên nguồn', render: (row) => <span className="font-medium text-slate-800 dark:text-slate-100">{row.name}</span> },
    {
      key: 'sourceUrl',
      header: 'Đường dẫn',
      render: (row) =>
        row.sourceUrl ? (
          <a
            href={row.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-700 dark:text-sky-400 hover:underline truncate inline-block max-w-xs"
          >
            {row.sourceUrl}
          </a>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '150px',
      render: (row) => <StatusBadge isActive={row.isActive} />,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '140px',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
            <button
              type="button"
              onClick={() => {
                setEditingSource(row);
                setSourceDrawerOpen(true);
              }}
              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa"
              aria-label="Chỉnh sửa nguồn dữ liệu"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => requestStatusChange('source', row)}
              className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
              aria-label={row.isActive ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
            >
              {row.isActive ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const renderError = (err: any, onRetry: () => void) => (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <QueryErrorState error={err} onRetry={onRetry} />
    </div>
  );

  const renderForbidden = () => (
    <div role="alert" className="p-6 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-sm text-amber-900 dark:text-amber-200">
      <div className="font-semibold">Không đủ quyền (403)</div>
      <div className="text-xs mt-1 text-amber-800 dark:text-amber-300">
        Tài khoản của bạn không có quyền <span className="font-mono">{GEOGRAPHY_PERMISSIONS.view}</span> để xem dữ liệu địa lý.
      </div>
    </div>
  );

  const isForbidden = (err: any) => err?.status === 403;

  // Chip bộ lọc đang áp dụng cho tab Đơn vị (hiển thị inline trên hàng toolbar)
  const unitFilterChips: FilterChipItem[] = [];
  if (unitCountryId) {
    unitFilterChips.push({
      key: 'countryId',
      label: `Quốc gia: ${countryNameById.get(unitCountryId) || unitCountryId}`,
      onRemove: () => {
        setUnitCountryId('');
        setUnitPage(1);
      },
    });
  }
  if (unitTypeCode) {
    unitFilterChips.push({
      key: 'unitTypeCode',
      label: `Loại: ${filterUnitTypes?.items?.find((t) => t.code === unitTypeCode)?.name || unitTypeCode}`,
      onRemove: () => {
        setUnitTypeCode('');
        setUnitPage(1);
      },
    });
  }
  if (unitActive !== '') {
    unitFilterChips.push({
      key: 'isActive',
      label: `Trạng thái: ${unitActive ? 'Đang hoạt động' : 'Ngừng sử dụng'}`,
      onRemove: () => {
        setUnitActive('');
        setUnitPage(1);
      },
    });
  }

  return (
    <PageContainer
      compact
      title="Địa lý & Lịch sử địa giới"
      subtitle="Quản lý cây địa lý phân cấp, loại đơn vị hành chính, nguồn dữ liệu và lịch sử hiệu lực của từng đơn vị."
      actions={
        <>
        {/* Tabs gộp vào header dạng segmented gọn (QUY TẮC 2 HÀNG) — nhãn tab không chọn ẩn dưới 2xl */}
        <nav
          className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 min-w-0 overflow-x-auto scrollbar-none shrink"
          aria-label="Tabs địa lý"
        >
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={tab.label}
                title={tab.label}
                className={`inline-flex items-center gap-1.5 h-[23px] px-2.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5 ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.icon}
                <span className={isActive ? '' : 'hidden 2xl:inline'}>{tab.label}</span>
              </button>
            );
          })}
        </nav>
        <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              if (activeTab === 'countries') {
                openCreateCountry();
              } else if (activeTab === 'unit-types') {
                setEditingType(null);
                setTypeDrawerOpen(true);
              } else if (activeTab === 'sources') {
                setEditingSource(null);
                setSourceDrawerOpen(true);
              } else {
                openCreateUnit();
              }
            }}
          >
            {activeTab === 'countries'
              ? 'Thêm quốc gia'
              : activeTab === 'unit-types'
              ? 'Thêm loại đơn vị'
              : activeTab === 'sources'
              ? 'Thêm nguồn dữ liệu'
              : 'Thêm đơn vị địa lý'}
          </Button>
        </Can>
        </>
      }
    >
      <div className="space-y-2.5">

        {/* Tab: Cây địa lý */}
        {activeTab === 'tree' && (
          <GeographyTreeView
            countryId={unitCountryId || undefined}
            asOf={undefined}
            onSelectUnit={handleTreeSelect}
            onCreateChild={(node) => openCreateUnit(node.countryId || undefined, node.id)}
            onCreateRoot={() => openCreateUnit()}
          />
        )}

        {/* Tab: Đơn vị địa lý */}
        {activeTab === 'units' && (
          <div className="space-y-2.5">
            <ListToolbar
              searchTerm={unitSearch}
              onSearchChange={(v) => {
                setUnitSearch(v);
                setUnitPage(1);
              }}
              searchPlaceholder="Tìm theo mã hoặc tên đơn vị..."
              onRefresh={() => unitsQuery.refetch()}
              isRefreshing={unitsQuery.isFetching}
              filters={
                <QuickFilterPopover
                  query={{
                    countryId: unitCountryId,
                    unitTypeCode,
                    isActive: unitActive === '' ? '' : String(unitActive),
                  }}
                  storageKey="shd_filters_geography_units"
                  matchCount={unitsQuery.data?.totalItems}
                  onChange={(patch) => {
                    if ('countryId' in patch) setUnitCountryId(patch.countryId ?? '');
                    if ('unitTypeCode' in patch) setUnitTypeCode(patch.unitTypeCode ?? '');
                    if ('isActive' in patch) setUnitActive(patch.isActive ? patch.isActive === 'true' : '');
                    setUnitPage(1);
                  }}
                  fields={[
                    {
                      id: 'countryId',
                      label: 'Quốc gia',
                      icon: Globe,
                      options: (filterCountries?.items ?? []).map((c) => ({ value: c.id, label: `[${c.code}] ${c.name}` })),
                    },
                    {
                      id: 'unitTypeCode',
                      label: 'Loại đơn vị',
                      icon: Layers,
                      options: (filterUnitTypes?.items ?? []).map((t) => ({ value: t.code, label: `[${t.code}] ${t.name}` })),
                    },
                    {
                      id: 'isActive',
                      label: 'Trạng thái',
                      icon: CircleDot,
                      options: [
                        { value: 'true', label: 'Đang hoạt động' },
                        { value: 'false', label: 'Ngừng sử dụng' },
                      ],
                    },
                  ]}
                />
              }
              filterChips={unitFilterChips}
              onResetFilters={() => {
                setUnitCountryId('');
                setUnitTypeCode('');
                setUnitActive('');
                setUnitPage(1);
              }}
            />

            {unitsQuery.isError ? (
              isForbidden(unitsQuery.error) ? (
                renderForbidden()
              ) : (
                renderError(unitsQuery.error, () => unitsQuery.refetch())
              )
            ) : (
              <DataGrid<GeographyUnit>
                columns={unitColumns}
                data={unitsQuery.data?.items || []}
                isLoading={unitsQuery.isLoading}
                totalItems={unitsQuery.data?.totalItems || 0}
                totalPages={unitsQuery.data?.totalPages || 0}
                page={unitsQuery.data?.page ?? 1}
                pageSize={unitsQuery.data?.pageSize || PAGE_SIZE}
                onPageChange={setUnitPage}
                emptyTitle="Chưa có đơn vị địa lý nào"
                emptyDescription="Không có đơn vị nào khớp bộ lọc hiện tại. Hãy thử đổi bộ lọc hoặc thêm đơn vị mới."
                emptyAction={
                  <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
                    <Button variant="primary" size="sm" onClick={() => openCreateUnit()}>
                      Thêm đơn vị địa lý
                    </Button>
                  </Can>
                }
              />
            )}
          </div>
        )}

        {/* Tab: Quốc gia */}
        {activeTab === 'countries' && (
          <div className="space-y-2.5">
            <ListToolbar
              searchTerm={countrySearch}
              onSearchChange={(v) => {
                setCountrySearch(v);
                setCountryPage(1);
              }}
              searchPlaceholder="Tìm theo mã hoặc tên quốc gia..."
              onRefresh={() => countriesQuery.refetch()}
              isRefreshing={countriesQuery.isFetching}
            />

            {countriesQuery.isError ? (
              isForbidden(countriesQuery.error) ? (
                renderForbidden()
              ) : (
                renderError(countriesQuery.error, () => countriesQuery.refetch())
              )
            ) : (
              <DataGrid<GeographyCountry>
                columns={countryColumns}
                data={countriesQuery.data?.items || []}
                isLoading={countriesQuery.isLoading}
                totalItems={countriesQuery.data?.totalItems || 0}
                totalPages={countriesQuery.data?.totalPages || 0}
                page={countriesQuery.data?.page ?? 1}
                pageSize={countriesQuery.data?.pageSize || PAGE_SIZE}
                onPageChange={setCountryPage}
                emptyTitle="Chưa có quốc gia nào"
                emptyDescription="Chưa thiết lập quốc gia. Thêm quốc gia đầu tiên để bắt đầu dựng cây địa lý."
                emptyAction={
                  <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
                    <Button variant="primary" size="sm" onClick={openCreateCountry}>
                      Thêm quốc gia
                    </Button>
                  </Can>
                }
              />
            )}
          </div>
        )}

        {/* Tab: Loại đơn vị */}
        {activeTab === 'unit-types' && (
          <div className="space-y-2.5">
            <ListToolbar
              searchTerm={typeSearch}
              onSearchChange={(v) => {
                setTypeSearch(v);
                setTypePage(1);
              }}
              searchPlaceholder="Tìm theo mã hoặc tên loại đơn vị..."
              onRefresh={() => typesQuery.refetch()}
              isRefreshing={typesQuery.isFetching}
            />

            {typesQuery.isError ? (
              isForbidden(typesQuery.error) ? (
                renderForbidden()
              ) : (
                renderError(typesQuery.error, () => typesQuery.refetch())
              )
            ) : (
              <DataGrid<GeographyUnitType>
                columns={typeColumns}
                data={typesQuery.data?.items || []}
                isLoading={typesQuery.isLoading}
                totalItems={typesQuery.data?.totalItems || 0}
                totalPages={typesQuery.data?.totalPages || 0}
                page={typesQuery.data?.page ?? 1}
                pageSize={typesQuery.data?.pageSize || PAGE_SIZE}
                onPageChange={setTypePage}
                emptyTitle="Chưa có loại đơn vị nào"
                emptyDescription="Cần ít nhất một loại đơn vị cấp quốc gia trước khi tạo quốc gia hoặc đơn vị địa lý."
                emptyAction={
                  <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditingType(null);
                        setTypeDrawerOpen(true);
                      }}
                    >
                      Thêm loại đơn vị
                    </Button>
                  </Can>
                }
              />
            )}
          </div>
        )}

        {/* Tab: Nguồn dữ liệu */}
        {activeTab === 'sources' && (
          <div className="space-y-2.5">
            <ListToolbar
              searchTerm={sourceSearch}
              onSearchChange={(v) => {
                setSourceSearch(v);
                setSourcePage(1);
              }}
              searchPlaceholder="Tìm theo mã hoặc tên nguồn dữ liệu..."
              onRefresh={() => sourcesQuery.refetch()}
              isRefreshing={sourcesQuery.isFetching}
            />

            {sourcesQuery.isError ? (
              isForbidden(sourcesQuery.error) ? (
                renderForbidden()
              ) : (
                renderError(sourcesQuery.error, () => sourcesQuery.refetch())
              )
            ) : (
              <DataGrid<GeographySource>
                columns={sourceColumns}
                data={sourcesQuery.data?.items || []}
                isLoading={sourcesQuery.isLoading}
                totalItems={sourcesQuery.data?.totalItems || 0}
                totalPages={sourcesQuery.data?.totalPages || 0}
                page={sourcesQuery.data?.page ?? 1}
                pageSize={sourcesQuery.data?.pageSize || PAGE_SIZE}
                onPageChange={setSourcePage}
                emptyTitle="Chưa có nguồn dữ liệu nào"
                emptyDescription="Khai báo nguồn dữ liệu địa giới để truy vết phiên bản hiệu lực của từng đơn vị."
                emptyAction={
                  <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditingSource(null);
                        setSourceDrawerOpen(true);
                      }}
                    >
                      Thêm nguồn dữ liệu
                    </Button>
                  </Can>
                }
              />
            )}
          </div>
        )}

        {/* Tab: Nhập dữ liệu */}
        {activeTab === 'import' && (
          <GeographyImportWizard onCompleted={reloadAll} />
        )}
      </div>

      {/* Drawers & modals */}
      <GeographyUnitDrawerForm
        isOpen={unitDrawerOpen}
        onClose={() => setUnitDrawerOpen(false)}
        mode={unitDrawerMode}
        item={editingUnit}
        defaultCountryId={defaultCountryId}
        defaultParentUnitId={defaultParentUnitId}
        parentCandidates={filterUnits?.items}
        onConflict={handleConflict}
      />

      <GeographyUnitTypeDrawerForm
        isOpen={typeDrawerOpen}
        onClose={() => setTypeDrawerOpen(false)}
        item={editingType}
        onConflict={handleConflict}
      />

      <GeographySourceDrawerForm
        isOpen={sourceDrawerOpen}
        onClose={() => setSourceDrawerOpen(false)}
        item={editingSource}
        onConflict={handleConflict}
      />

      <GeographyUnitHistoryDrawer
        isOpen={Boolean(historyUnitId)}
        onClose={() => setHistoryUnitId(null)}
        unitId={historyUnitId}
        unitCode={historyUnitCode}
        unitName={historyUnitName}
      />

      <GeographyConflictModal
        isOpen={conflictOpen}
        onClose={() => setConflictOpen(false)}
        message={conflictMessage}
        code={conflictCode}
        onReload={reloadAll}
        isReloading={
          unitsQuery.isFetching || countriesQuery.isFetching || typesQuery.isFetching || sourcesQuery.isFetching
        }
      />

      <StatusConfirmDialog
        target={statusTarget}
        onClose={() => setStatusTarget(null)}
        onConfirm={confirmStatusChange}
        isLoading={statusLoading}
      />
    </PageContainer>
  );
};
