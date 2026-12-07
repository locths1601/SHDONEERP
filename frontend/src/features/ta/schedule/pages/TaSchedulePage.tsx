import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarPlus, FileSpreadsheet, Info, PencilLine, Repeat } from 'lucide-react';
import { Button, Can, ConfirmDialog, PageContainer, Tabs } from '@/components/common';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { AssignmentsTab } from '../components/AssignmentsTab';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import { OverridesTab } from '../components/OverridesTab';
import { RosterTab } from '../components/RosterTab';
import { ResolvedScheduleView } from '../components/ResolvedScheduleView';
import { TA_SCHEDULE_EDIT_PERMISSION, TA_SCHEDULE_IMPORT_PERMISSION } from '../constants';
import { gridEntryScopeFromParams } from '../utils/gridEntry';
import { resolveRosterMode } from '../utils/rosterOverlay';
import { readStoredRosterMode } from '../utils/rosterStorage';
import { toIsoDate } from '../../shared';

type ScheduleTab = 'roster' | 'assignments' | 'overrides' | 'calendar';

/** Tham số URL đổi phạm vi của lưới sửa (chế độ, kỳ, bộ lọc, trang): đang còn ô chưa lưu thì hỏi trước khi đổi. */
const EDIT_SCOPE_PARAMS = ['mode', 'view', 'from', 'le', 'ou', 'q', 'page'];

/** Tab mở mặc định của /ta/schedule — HR vào màn này chủ yếu để xem bảng phân ca. */
const DEFAULT_TAB: ScheduleTab = 'roster';

const TAB_ITEMS: { id: ScheduleTab; label: string; shortLabel: string; description: string }[] = [
  {
    id: 'roster',
    label: 'Bảng phân ca',
    shortLabel: 'Phân ca',
    description: 'Ca đã tính của từng nhân viên theo từng ngày (tuần / 2 tuần / tháng) — bấm một ô để xem chi tiết hoặc đổi ca.',
  },
  {
    id: 'assignments',
    label: 'Gán lịch',
    shortLabel: 'Gán lịch',
    description: 'Gán mẫu tuần theo tầng: nhân viên → đơn vị → chi nhánh → pháp nhân → toàn tập đoàn (tầng cụ thể hơn được ưu tiên).',
  },
  {
    id: 'overrides',
    label: 'Đổi ca theo ngày',
    shortLabel: 'Đổi ca',
    description: 'Đổi ca từng ngày cho nhân viên — ghi đè lịch tuần đã gán.',
  },
  {
    id: 'calendar',
    label: 'Lịch nhân viên',
    shortLabel: 'Lịch NV',
    description: 'Lịch từng ngày đã tính của một nhân viên — cùng logic với bộ tính công.',
  },
];

/**
 * Lịch làm việc (TA-1): bảng phân ca (mặc định), gán lịch, đổi ca theo ngày, xem lịch đã resolve của nhân viên;
 * nhập đổi ca (lưới T39 / tệp Excel T10) mở từ header của tab Bảng phân ca / Đổi ca theo ngày.
 * Tab và bộ lọc được giữ trên URL; đổi tab thì xoá bộ lọc của tab cũ.
 */
export const TaSchedulePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const rawTab = searchParams.get('tab');
  const activeTab = (TAB_ITEMS.some((t) => t.id === rawTab) ? rawTab : DEFAULT_TAB) as ScheduleTab;
  const tabDef = TAB_ITEMS.find((t) => t.id === activeTab)!;

  // ---------------------------------------------------------------- Sửa ca trực tiếp trên Bảng phân ca (chế độ Phân ca)
  const [editing, setEditing] = useState(false);
  const [editCount, setEditCount] = useState(0);
  /** Đọc đồng bộ trong cùng sự kiện (lưu xong: lưới báo 0 ô rồi mới thoát). */
  const editCountRef = useRef(0);
  /** Lưới sửa đang lưu: chưa được bỏ / nạp lại lưới (đổi tab, đổi kỳ, rời trang) — các ô có thể đang được ghi. */
  const editSavingRef = useRef(false);
  const [editSaving, setEditSaving] = useState(false);
  /** Việc đang chờ xác nhận bỏ các ô đã sửa: Thoát, đổi kỳ / bộ lọc / chế độ, đổi tab trang. */
  const [pendingLeave, setPendingLeave] = useState<{ run: () => void } | null>(null);
  const rosterMode = resolveRosterMode(searchParams.get('mode'), readStoredRosterMode);
  const editActive = editing && activeTab === 'roster' && rosterMode === 'shifts';

  const setEditDirty = useCallback((_dirty: boolean, changedCount: number) => {
    editCountRef.current = changedCount;
    setEditCount(changedCount);
  }, []);
  const setEditSavingFlag = useCallback((saving: boolean) => {
    editSavingRef.current = saving;
    setEditSaving(saving);
  }, []);
  const stopEditing = useCallback(() => {
    editCountRef.current = 0;
    setEditCount(0);
    setEditSavingFlag(false);
    setEditing(false);
  }, [setEditSavingFlag]);
  /** Đang lưu thì đợi (không bỏ lưới giữa chừng); còn ô chưa lưu thì hỏi trước (ConfirmDialog); không thì làm ngay. */
  const guardEdit = (run: () => void) => {
    if (editing && editSavingRef.current) toast.info('Đang lưu các ô đã sửa — đợi lưu xong rồi chuyển.');
    else if (editing && editCountRef.current > 0) setPendingLeave({ run });
    else run();
  };

  // Rời chế độ Phân ca / tab Bảng phân ca (đã qua xác nhận) → hết chế độ sửa.
  useEffect(() => {
    if (editing && !editActive) stopEditing();
  }, [editing, editActive, stopEditing]);

  // Còn ô chưa lưu (hoặc đang lưu): tải lại / đóng tab → hộp thoại của trình duyệt; bấm menu / breadcrumb trong ứng dụng →
  // cùng câu hỏi "Bỏ các ô đã sửa?" như Thoát (spec mục tiêu 5).
  useUnsavedChangesGuard(editActive && (editCount > 0 || editSaving), (href) => guardEdit(() => navigate(href)));

  /** `onApplied`: chạy sau khi URL thật sự đổi (không chạy nếu người dùng chọn "Tiếp tục sửa"). */
  const updateParams = (patch: Record<string, string | null>, onApplied?: () => void) => {
    const apply = () => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace: true }
      );
      onApplied?.();
    };
    const changesEditScope = Object.entries(patch).some(([k, v]) => EDIT_SCOPE_PARAMS.includes(k) && (searchParams.get(k) || null) !== (v || null));
    if (changesEditScope) guardEdit(apply);
    else apply();
  };
  const changeTab = (tab: string) =>
    guardEdit(() => setSearchParams(new URLSearchParams(tab === DEFAULT_TAB ? {} : { tab }), { replace: true }));

  const changeEditing = (next: boolean) => {
    if (!next) return guardEdit(stopEditing);
    // Ghi rõ `mode=shifts` lên URL: đổi chế độ trong lúc sửa luôn là một thay đổi URL (đi qua xác nhận).
    updateParams({ mode: 'shifts' });
    setEditing(true);
  };

  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Lưới nhập đổi ca nạp sẵn đúng bộ lọc + kỳ của Bảng phân ca đang xem (T39).
  const importScope = useMemo(() => gridEntryScopeFromParams(searchParams, toIsoDate(new Date())), [searchParams]);

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  const primaryAction =
    activeTab === 'assignments' ? (
      <Button onClick={() => setCreateOpen(true)} className="shrink-0" title="Gán lịch" aria-label="Gán lịch">
        <CalendarPlus className="h-4 w-4 sm:mr-1.5" />
        <span className="hidden sm:inline">Gán lịch</span>
      </Button>
    ) : activeTab === 'overrides' || activeTab === 'roster' ? (
      <Button onClick={() => setBulkOpen(true)} className="shrink-0" title="Đổi ca hàng loạt" aria-label="Đổi ca hàng loạt">
        <Repeat className="h-4 w-4 sm:mr-1.5" />
        <span className="hidden sm:inline">Đổi ca hàng loạt</span>
      </Button>
    ) : null;

  return (
    <PageContainer
      compact
      title="Lịch làm việc"
      subtitle="Bảng phân ca, gán lịch tuần, đổi ca theo ngày và tra cứu lịch nhân viên"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Lịch làm việc' }]}
      headerMeta={
        <span className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={tabDef.description}>
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="hidden truncate 2xl:inline">{tabDef.description}</span>
          <span className="sr-only 2xl:hidden">{tabDef.description}</span>
        </span>
      }
      actions={
        <>
          {/* QUY TẮC 2 HÀNG: tab + thao tác chính ở header, toolbar của lưới là hàng 2 */}
          <div className="w-full min-w-0 lg:w-[20rem] xl:w-[30rem]">
            <Tabs
              tabs={TAB_ITEMS.map(({ id, label, shortLabel }) => ({ id, label, shortLabel }))}
              activeTab={activeTab}
              onChange={changeTab}
              showDropdown
              size="sm"
              className="!border-b-0 !bg-transparent"
            />
          </div>
          {/* Nhập Excel là quyền riêng (ta.schedule.import), không đi kèm quyền sửa — Rule 40. */}
          {/* Đang sửa trên lưới: ẩn — lưu từ ngăn khác sẽ nạp lại lịch dưới các ô đang sửa. */}
          {(activeTab === 'roster' || activeTab === 'overrides') && !editActive && (
            <Can permission={TA_SCHEDULE_IMPORT_PERMISSION}>
              <Button variant="outline" onClick={() => setImportOpen(true)} className="shrink-0" title="Nhập đổi ca từ Excel" aria-label="Nhập đổi ca từ Excel">
                <FileSpreadsheet className="h-4 w-4 xl:mr-1.5" />
                <span className="hidden xl:inline">Nhập từ Excel</span>
              </Button>
            </Can>
          )}
          {/* Sửa ca trên lưới là quyền sửa (ta.schedule.edit), độc lập với quyền nhập — Rule 40. */}
          {activeTab === 'roster' && rosterMode === 'shifts' && !editing && (
            <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
              <Button variant="outline" onClick={() => changeEditing(true)} className="shrink-0" title="Sửa ca trực tiếp trên lưới" aria-label="Sửa ca trực tiếp trên lưới">
                <PencilLine className="h-4 w-4 xl:mr-1.5" />
                <span className="hidden xl:inline">Sửa trên lưới</span>
              </Button>
            </Can>
          )}
          {primaryAction && !editActive && <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>{primaryAction}</Can>}
        </>
      }
    >
      {activeTab === 'roster' && (
        <RosterTab
          params={searchParams}
          updateParams={updateParams}
          legalEntities={legalEntities}
          bulkOpen={bulkOpen}
          onBulkClose={() => setBulkOpen(false)}
          editing={editActive}
          onEditingChange={changeEditing}
          onEditDirtyChange={setEditDirty}
          onEditSavingChange={setEditSavingFlag}
          onEditSaved={stopEditing}
        />
      )}
      {activeTab === 'assignments' && (
        <AssignmentsTab
          params={searchParams}
          updateParams={updateParams}
          legalEntities={legalEntities}
          createOpen={createOpen}
          onCreate={() => setCreateOpen(true)}
          onCreateClose={() => setCreateOpen(false)}
        />
      )}
      {activeTab === 'overrides' && (
        <OverridesTab
          params={searchParams}
          updateParams={updateParams}
          legalEntities={legalEntities}
          bulkOpen={bulkOpen}
          onBulkOpen={() => setBulkOpen(true)}
          onBulkClose={() => setBulkOpen(false)}
        />
      )}
      {activeTab === 'calendar' && <ResolvedScheduleView params={searchParams} updateParams={updateParams} />}

      <OverrideImportDrawer isOpen={importOpen} onClose={() => setImportOpen(false)} scope={importScope} />
      <ConfirmDialog
        isOpen={pendingLeave !== null}
        onClose={() => setPendingLeave(null)}
        title="Bỏ các ô đã sửa?"
        message={`Còn ${editCount} ô đã sửa nhưng chưa lưu. Tiếp tục sẽ bỏ các thay đổi này.`}
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        variant="danger"
        onConfirm={() => {
          const action = pendingLeave;
          setPendingLeave(null);
          // Số ô về 0 khi lưới sửa thoát / nạp lại theo kỳ mới (không đặt ở đây để câu hỏi không nháy "0 ô" lúc đóng).
          action?.run();
        }}
      />
    </PageContainer>
  );
};

export default TaSchedulePage;
