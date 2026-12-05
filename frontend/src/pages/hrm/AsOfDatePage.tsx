import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ColumnPicker, HrmDataTable, useGridColumns } from './components/columns';
import { ASOF_COLUMNS as COLS, ASOF_FIRST, ASOF_STATUS } from './components/hrmGridColumns';
import {
  Calendar,
  Eye,
  History,
  Users,
  Info,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { PageContainer, Button, Input, CustomSelect, DatePicker, EmptyState, SearchInput } from '../../components/common';
import { employeeService } from '../../services/employeeService';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { hrmDate, todayIso } from '@/lib/hrmFormat';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlState } from '@/hooks/useUrlState';

const normalizeVi = (s?: string | null) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export const AsOfDatePage: React.FC = () => {
  const navigate = useNavigate();
  const today = todayIso();
  const [asOfDate, setAsOfDate] = useUrlState('asOf', today);
  const [legalEntityId, setLegalEntityId] = useUrlState('le');
  const [departmentName, setDepartmentName] = useUrlState('dept');
  const [searchTerm, setSearchTerm] = useUrlState('q');

  // Load Legal Entities for Filter
  const { data: legalEntities = [] } = useLegalEntityLookup();

  const legalEntityOptions = [
    { value: '', label: 'Tất cả pháp nhân' },
    ...legalEntities.map((le) => ({ value: le.id, label: le.name })),
  ];

  // Query As-Of-Date Snapshot
  const { data: snapshot = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['hrm-as-of-date', asOfDate, legalEntityId, departmentName],
    queryFn: () =>
      employeeService.getAsOfDate({
        asOfDate,
        legalEntityId: legalEntityId || undefined,
        departmentName: departmentName || undefined,
      }),
  });

  const filteredSnapshot = useMemo(() => {
    const q = normalizeVi(searchTerm.trim());
    if (!q) return snapshot;
    return snapshot.filter((r) =>
      normalizeVi(`${r.fullName} ${r.employeeCode} ${r.departmentName ?? ''} ${r.positionTitle ?? ''}`).includes(q)
    );
  }, [snapshot, searchTerm]);

  const hasFilters = Boolean(searchTerm || legalEntityId || departmentName || asOfDate !== today);
  const resetFilters = () => {
    setAsOfDate(today);
    setLegalEntityId('');
    setDepartmentName('');
    setSearchTerm('');
  };

  const formatDate = (dateStr?: string | null) => hrmDate(dateStr);

  const grid = useGridColumns('shd.hrm.asof.columns.v2', COLS);
  const showGrid = !isLoading && !isError && filteredSnapshot.length > 0;

  const toolbarLeft = (
    <>
      <div className="w-36 shrink-0" title="Mốc ngày cần xem">
        <DatePicker
          size="sm"
          placeholder="Chọn ngày"
          value={asOfDate}
          onChange={(val) => setAsOfDate(val || today)}
          isClearable={false}
        />
      </div>

      <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <div className="w-44 shrink-0 sm:w-52 xl:w-60">
        <SearchInput
          placeholder="Họ tên, mã NV, vị trí…"
          value={searchTerm}
          onChange={setSearchTerm}
          onClear={() => setSearchTerm('')}
          className="bg-slate-50/70 dark:bg-slate-800/50"
        />
      </div>

      <div className="w-40 shrink-0 xl:w-52">
        <CustomSelect
          size="sm"
          ariaLabel="Pháp nhân"
          value={legalEntityId}
          onChange={(val) => setLegalEntityId(val)}
          options={legalEntityOptions}
        />
      </div>

      <div className="w-40 shrink-0 xl:w-48">
        <Input
          controlSize="sm"
          aria-label="Đơn vị công tác"
          placeholder="Lọc tên đơn vị…"
          value={departmentName}
          onChange={(e) => setDepartmentName(e.target.value)}
        />
      </div>
    </>
  );

  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2 dark:border-slate-800">
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={resetFilters}
          title="Đặt lại về ngày hôm nay"
          aria-label="Đặt lại về ngày hôm nay"
          className="shrink-0 gap-1 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Về hôm nay</span>
        </Button>
      )}
      <ColumnPicker columns={COLS} state={grid} />
      <Button
        variant="ghost"
        size="icon"
        onClick={() => refetch()}
        disabled={isFetching}
        className="h-[26px] w-[26px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        title="Làm mới dữ liệu"
        aria-label="Làm mới dữ liệu"
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  return (
    <PageContainer
      compact
      title="Tra cứu theo ngày"
      subtitle="Xem chính xác danh sách nhân sự, đơn vị, vị trí và quản lý trực tiếp tại bất kỳ ngày nào trong quá khứ hoặc tương lai."
      headerMeta={
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">
          <Calendar className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-blue-600 dark:text-sky-400" />
          Tại <strong className="font-mono text-slate-800 dark:text-slate-100">{formatDate(asOfDate)}</strong>: {filteredSnapshot.length.toLocaleString('vi-VN')} nhân sự
        </span>
      }
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Nhân sự (HRM)', href: '/hrm' },
        { label: 'Tra cứu theo ngày' },
      ]}
      actions={
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="shrink-0 gap-1.5" title="Hướng dẫn tra cứu theo mốc thời gian" aria-label="Hướng dẫn tra cứu theo mốc thời gian">
              <Info className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Cách tính theo ngày</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className="z-50 w-96 max-w-[calc(100vw-2rem)] p-3.5">
            <div className="flex items-start gap-3 text-xs text-blue-800 dark:text-sky-200">
              <History className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
              <p>
                <span className="font-bold">Dữ liệu theo thời điểm:</span> Hệ thống phục dựng chính xác đơn vị, vị trí, quản lý trực tiếp và hợp đồng đang hiệu lực vào đúng ngày bạn chọn, phục vụ đối soát nhân sự và kiểm toán nội bộ.
              </p>
            </div>
          </PopoverContent>
        </Popover>
      }
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Thanh công cụ phẳng gắn liền đầu bảng (Phương án A — Quy tắc 2 Hàng) */}
        {/* Quy tắc 2 hàng: khi có lưới, bộ lọc nằm trong toolbar của lưới (toolbarExtraLeft/Right) để không sinh hàng icon thứ 3;
            đang tải / lỗi / trống thì hiện thanh riêng. */}
        {!showGrid && (
          <div
            role="toolbar"
            aria-label="Bộ lọc tra cứu theo ngày"
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        {/* Snapshot Table */}
        <div>
          {isLoading ? (
            <TableSkeleton />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : filteredSnapshot.length === 0 ? (
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title={hasFilters ? 'Không tìm thấy nhân sự phù hợp' : 'Không có dữ liệu nhân sự'}
              description={`Không có nhân sự nào khớp điều kiện đang chọn tại ngày ${formatDate(asOfDate)}.`}
              action={hasFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>Về ngày hôm nay</Button> : undefined}
            />
          ) : (
            <HrmDataTable fit
              toolbarExtraLeft={toolbarLeft}
              toolbarExtraRight={toolbarRight}
              rows={filteredSnapshot} rowKey={(r) => r.employeeId} first={ASOF_FIRST} columns={grid.visible}
              onRowClick={(r) => navigate(`${employeeProfilePath(r.employeeId)}?tab=work`)}
              last={[ASOF_STATUS, { label: 'Thao tác', align: 'right', render: (r) => (
                <span onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="xs" className="gap-1 text-blue-700 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-slate-800"
                    onClick={() => navigate(`${employeeProfilePath(r.employeeId)}?tab=work`)}>
                    <Eye className="h-3.5 w-3.5" /><span>Hồ sơ</span>
                  </Button>
                </span>
              ) }]} />
          )}
        </div>
      </div>
    </PageContainer>
  );
};
