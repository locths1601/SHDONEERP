import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, FileUp, Plus } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import {
  Button,
  ChoiceButtons,
  CustomSelect,
  DatePicker,
  Input,
  Modal,
  MoneyInput,
  SearchInput,
  ServerPagination,
  SideDrawer,
  StatusBadge,
  Switch,
} from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { hrmDate, hrmMoney, todayIso } from '@/lib/hrmFormat';
import { FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import {
  useAdjustStationery,
  useReceiveStationery,
  useSaveStationeryItem,
  useStationeryGroups,
  useStationeryItems,
  useStationeryMovements,
} from '../hooks/useStationery';
import { MOVEMENT_LABEL, STATIONERY_PERMISSIONS, qty } from '../stationeryUi';
import { ImportItemsDrawer } from './ImportItemsDrawer';
import type { StationeryItem, StationeryItemQuery, StationeryLegalEntityOption } from '../types';

// =====================================================================
// Thêm / sửa mặt hàng (HC-V01)
// =====================================================================

const itemSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã hàng.').max(30, 'Tối đa 30 ký tự.').regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Chữ không dấu, số, ".", "-" hoặc "_".'),
  name: z.string().trim().min(1, 'Nhập tên hàng.').max(200, 'Tối đa 200 ký tự.'),
  groupName: z.string().trim().max(100, 'Tối đa 100 ký tự.'),
  unit: z.string().trim().min(1, 'Nhập đơn vị tính.').max(30, 'Tối đa 30 ký tự.'),
  unitPrice: z.number().min(0, 'Không âm.').max(1_000_000_000, 'Quá lớn.').nullable(),
  minStock: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(1_000_000, 'Quá lớn.'),
  isActive: z.boolean(),
});
type ItemForm = z.infer<typeof itemSchema>;

function ItemModal({ legalEntityId, item, isOpen, onClose }: { legalEntityId: string; item: StationeryItem | null; isOpen: boolean; onClose: () => void }) {
  const save = useSaveStationeryItem();
  const groups = useStationeryGroups(isOpen ? legalEntityId : null);
  const { control, register, handleSubmit, reset, formState } = useForm<ItemForm>({ resolver: zodResolver(itemSchema) });

  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(
      item
        ? { code: item.code, name: item.name, groupName: item.groupName ?? '', unit: item.unit, unitPrice: item.unitPrice, minStock: item.minStock, isActive: item.isActive }
        : { code: '', name: '', groupName: '', unit: '', unitPrice: null, minStock: 0, isActive: true },
    );
  }, [isOpen, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: item?.id ?? null,
        payload: {
          legalEntityId,
          code: item ? null : v.code.trim().toUpperCase(),
          name: v.name.trim(),
          groupName: v.groupName.trim() || null,
          unit: v.unit.trim(),
          unitPrice: v.unitPrice ?? 0,
          minStock: v.minStock,
          isActive: v.isActive,
          rowVersionBase64: item?.rowVersionBase64 ?? null,
        },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi (409 có nút tải lại).
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={item ? `Sửa mặt hàng: ${item.name}` : 'Thêm mặt hàng'}
      description="Tồn kho không sửa ở đây: dùng Nhập kho hoặc Kiểm kê để có phiếu và lịch sử."
      size="lg"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending}>Lưu</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        <datalist id="vpp-groups">{(groups.data ?? []).map((g) => <option key={g.name} value={g.name} />)}</datalist>
        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
          <Input id="vpp-code" label="Mã hàng" required maxLength={30} autoComplete="off" disabled={!!item}
            title={item ? 'Mã không đổi sau khi tạo' : undefined} error={formState.errors.code?.message} {...register('code')} />
          <Input id="vpp-name" label="Tên hàng" required maxLength={200} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Input id="vpp-group" label="Nhóm hàng" maxLength={100} list="vpp-groups" autoComplete="off" error={formState.errors.groupName?.message} {...register('groupName')} />
          <Input id="vpp-unit" label="Đơn vị tính" required maxLength={30} placeholder="cái, hộp, ram…" error={formState.errors.unit?.message} {...register('unit')} />
          <Controller name="unitPrice" control={control} render={({ field }) => (
            <MoneyInput id="vpp-price" label="Đơn giá (VND)" value={field.value ?? null} onChange={field.onChange} error={formState.errors.unitPrice?.message} />
          )} />
          <Input id="vpp-min" label="Tồn tối thiểu" type="number" min={0} inputMode="numeric"
            title="Tồn dưới mức này thì mặt hàng được đánh dấu cần nhập thêm; 0 = không theo dõi" error={formState.errors.minStock?.message} {...register('minStock')} />
        </div>
        <Controller name="isActive" control={control} render={({ field }) => (
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800"
            title="Ngừng dùng: không chọn được khi lập đề nghị; đề nghị và lịch sử cũ vẫn giữ.">
            <span className="text-[13px] text-slate-700 dark:text-slate-200">Đang dùng</span>
            <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Đang dùng" />
          </label>
        )} />
      </form>
    </Modal>
  );
}

// =====================================================================
// Nhập kho / kiểm kê và lịch sử của một mặt hàng (HC-V02)
// =====================================================================

type StockMode = 'receipt' | 'adjustment';

function StockDrawer({ item, onClose, onEdit }: { item: StationeryItem | null; onClose: () => void; onEdit: () => void }) {
  const receive = useReceiveStationery();
  const adjust = useAdjustStationery();
  const history = useStationeryMovements(item?.id ?? null);
  const [mode, setMode] = useState<StockMode>('receipt');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    receive.reset();
    adjust.reset();
    setQuantity('');
    setPrice(item?.unitPrice ?? null);
    setDate(todayIso());
    setNote('');
    setTouched(false);
  }, [item?.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!item) return <SideDrawer isOpen={false} onClose={onClose} title="">{null}</SideDrawer>;

  const n = Number(quantity);
  const quantityError =
    quantity.trim() === '' || !Number.isInteger(n)
      ? 'Nhập số nguyên.'
      : mode === 'receipt'
        ? n < 1 ? 'Ít nhất 1.' : n > 100_000 ? 'Tối đa 100.000.' : null
        : n < 0 ? 'Không âm.' : n === item.onHand ? 'Bằng tồn hiện có, không cần điều chỉnh.' : null;
  const noteError = mode === 'adjustment' && !note.trim() ? 'Ghi lý do chênh lệch.' : null;
  const pending = receive.isPending || adjust.isPending;
  const error = receive.error ?? adjust.error;

  const submit = async () => {
    setTouched(true);
    if (quantityError || noteError) return;
    try {
      if (mode === 'receipt')
        await receive.mutateAsync({ id: item.id, payload: { quantity: n, unitPrice: price, occurredOn: date || null, note: note.trim() || null, rowVersionBase64: item.rowVersionBase64 } });
      else
        await adjust.mutateAsync({ id: item.id, payload: { countedQuantity: n, occurredOn: date || null, reason: note.trim(), rowVersionBase64: item.rowVersionBase64 } });
      setQuantity('');
      setNote('');
      setTouched(false);
    } catch {
      // MutationErrorBanner hiện lỗi; 409: tồn vừa đổi — tải lại để đếm theo số mới.
    }
  };

  return (
    <SideDrawer
      isOpen
      onClose={onClose}
      title={item.name}
      headerActions={<Button size="sm" variant="outline" onClick={onEdit}>Sửa mặt hàng</Button>}
    >
      <div className="space-y-3">
        <section className={FORM_SECTION}>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <div>
              <span className={FIELD_LABEL}>Tồn hiện có</span>
              <span className={`text-2xl font-semibold tabular-nums ${item.isLowStock ? 'text-amber-700 dark:text-amber-400' : ''}`}>{qty(item.onHand)}</span>
              <span className="ml-1 text-sm text-muted-foreground">{item.unit}</span>
            </div>
            {item.isLowStock && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Dưới tồn tối thiểu {qty(item.minStock)}
              </span>
            )}
            {item.pendingQuantity > 0 && <span className="text-xs text-muted-foreground">Đang chờ cấp: {qty(item.pendingQuantity)}</span>}
          </div>
        </section>

        <section className={FORM_SECTION}>
          <ChoiceButtons<StockMode>
            label="Thao tác kho"
            value={mode}
            onChange={setMode}
            options={[{ value: 'receipt', label: 'Nhập kho' }, { value: 'adjustment', label: 'Kiểm kê' }]}
          />
          <MutationErrorBanner error={error} onReloadLatest={() => { receive.reset(); adjust.reset(); void history.refetch(); }} />
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3 [&>*]:min-w-0`}>
            <Input
              id="vpp-stock-qty"
              label={mode === 'receipt' ? `Số lượng nhập (${item.unit})` : `Số đếm thực tế (${item.unit})`}
              required
              type="number"
              inputMode="numeric"
              min={mode === 'receipt' ? 1 : 0}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              error={touched ? quantityError ?? undefined : undefined}
            />
            {mode === 'receipt' && <MoneyInput id="vpp-stock-price" label="Đơn giá nhập" value={price} onChange={setPrice} />}
            <DatePicker label="Ngày phiếu" value={date} onChange={(v) => setDate(v)} maxDate={todayIso()} />
          </div>
          <Input
            id="vpp-stock-note"
            label={mode === 'receipt' ? 'Ghi chú' : 'Lý do chênh lệch'}
            required={mode === 'adjustment'}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            error={touched ? noteError ?? undefined : undefined}
          />
          {mode === 'adjustment' && quantity.trim() !== '' && Number.isInteger(n) && n !== item.onHand && (
            <p className="text-xs text-muted-foreground">Điều chỉnh {n - item.onHand > 0 ? '+' : ''}{qty(n - item.onHand)} {item.unit}.</p>
          )}
          <div className="flex justify-end">
            <Button onClick={() => void submit()} isLoading={pending}>{mode === 'receipt' ? 'Nhập kho' : 'Lưu kiểm kê'}</Button>
          </div>
        </section>

        <section className={FORM_SECTION}>
          <span className={FIELD_LABEL}>Lịch sử kho</span>
          {history.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
          {history.isSuccess && history.data.items.length === 0 && <p className="text-sm text-muted-foreground">Chưa có phiếu kho nào.</p>}
          {history.isSuccess && history.data.items.length > 0 && (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-muted-foreground dark:border-slate-800">
                    <th className="px-1 py-1.5 font-medium">Ngày</th>
                    <th className="px-1 py-1.5 font-medium">Phiếu</th>
                    <th className="px-1 py-1.5 text-right font-medium">SL</th>
                    <th className="px-1 py-1.5 text-right font-medium">Tồn sau</th>
                    <th className="px-1 py-1.5 font-medium">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data.items.map((m) => (
                    <tr key={m.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800/60">
                      <td className="px-1 py-1.5 tabular-nums" title={`${m.createdByName ?? ''} · ${formatUtcDate(m.createdAtUtc)}`}>{hrmDate(m.occurredOn)}</td>
                      <td className="px-1 py-1.5">{MOVEMENT_LABEL[m.kind]}</td>
                      <td className={`px-1 py-1.5 text-right tabular-nums ${m.quantity < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {m.quantity > 0 ? '+' : ''}{qty(m.quantity)}
                      </td>
                      <td className="px-1 py-1.5 text-right tabular-nums">{qty(m.balanceAfter)}</td>
                      <td className="max-w-[16rem] truncate px-1 py-1.5 text-muted-foreground" title={m.note ?? undefined}>
                        {m.kind === 'Issue' ? `Cấp cho ${m.requesterName ?? '—'}` : m.note ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </SideDrawer>
  );
}

// =====================================================================
// Danh mục và tồn kho (EO-13)
// =====================================================================

/** Danh mục VPP và tồn kho của một đơn vị (quyền eoffice.stationery.manage). Một kho mỗi pháp nhân (PO 13/12/2026). */
export function StockPanel({ legalEntities, initialLowStockOnly = false }: { legalEntities: StationeryLegalEntityOption[]; initialLowStockOnly?: boolean }) {
  const manageable = legalEntities.filter((l) => l.canManage);
  const [legalEntityId, setLegalEntityId] = useState(() => (manageable.find((l) => l.isHome) ?? manageable[0])?.id ?? '');
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState<StationeryItemQuery>({ pageNumber: 1, pageSize: 50, status: 'Active', lowStockOnly: initialLowStockOnly || undefined });
  const [editing, setEditing] = useState<{ open: boolean; item: StationeryItem | null }>({ open: false, item: null });
  const [stockItemId, setStockItemId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const canImport = useAuthStore((st) => st.hasPermission(STATIONERY_PERMISSIONS.import));

  useEffect(() => {
    if (!legalEntityId && manageable[0]) setLegalEntityId((manageable.find((l) => l.isHome) ?? manageable[0]).id);
  }, [manageable, legalEntityId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((query.searchTerm ?? '') !== searchText.trim()) setQuery((q) => ({ ...q, searchTerm: searchText.trim() || undefined, pageNumber: 1 }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query.searchTerm]);

  const items = useStationeryItems(legalEntityId ? { ...query, legalEntityId } : null);
  const groups = useStationeryGroups(legalEntityId);
  const rows = items.data?.items ?? [];
  const stockItem = stockItemId ? rows.find((r) => r.id === stockItemId) ?? null : null;

  const columns = useMemo<DataGridColumn<StationeryItem>[]>(
    () => [
      { id: 'code', header: 'Mã', accessorKey: 'code', width: 120, pinned: 'left', cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.code}</span> },
      {
        id: 'name',
        header: 'Tên hàng',
        accessorKey: 'name',
        minWidth: 220,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{row.name}</span>
            {!row.isActive && <StatusBadge status="Inactive" label="Ngừng dùng" size="sm" />}
          </div>
        ),
      },
      { id: 'groupName', header: 'Nhóm', accessorFn: (r) => r.groupName ?? '', minWidth: 140, cell: ({ row }) => <span className="truncate text-xs">{row.groupName ?? '—'}</span> },
      { id: 'unit', header: 'ĐVT', accessorKey: 'unit', width: 80, cell: ({ row }) => <span className="text-xs">{row.unit}</span> },
      {
        id: 'onHand',
        header: 'Tồn',
        accessorKey: 'onHand',
        width: 110,
        align: 'right',
        cell: ({ row }) => (
          <span className={`inline-flex items-center gap-1 tabular-nums ${row.isLowStock ? 'font-semibold text-amber-700 dark:text-amber-400' : row.onHand === 0 ? 'text-slate-400' : ''}`}
            title={row.isLowStock ? `Dưới tồn tối thiểu ${row.minStock}` : undefined}>
            {row.isLowStock && <AlertTriangle className="h-3 w-3" aria-label="Dưới tồn tối thiểu" />}
            {qty(row.onHand)}
          </span>
        ),
      },
      {
        id: 'pendingQuantity',
        header: 'Chờ cấp',
        accessorKey: 'pendingQuantity',
        width: 95,
        align: 'right',
        cell: ({ row }) => (
          <span className={`tabular-nums text-xs ${row.pendingQuantity === 0 ? 'text-slate-400' : row.pendingQuantity > row.onHand ? 'font-medium text-amber-700 dark:text-amber-400' : ''}`}>
            {row.pendingQuantity === 0 ? '—' : qty(row.pendingQuantity)}
          </span>
        ),
      },
      { id: 'minStock', header: 'Tối thiểu', accessorKey: 'minStock', width: 95, align: 'right', cell: ({ row }) => <span className={`tabular-nums text-xs ${row.minStock === 0 ? 'text-slate-400' : ''}`}>{row.minStock === 0 ? '—' : qty(row.minStock)}</span> },
      { id: 'unitPrice', header: 'Đơn giá', accessorKey: 'unitPrice', width: 120, align: 'right', cell: ({ row }) => <span className="tabular-nums text-xs">{hrmMoney(row.unitPrice, false)}</span> },
    ],
    [],
  );

  if (manageable.length === 0) return null;

  return (
    <>
      <BaseDataGrid<StationeryItem>
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        gridStorageKey="eoffice_stationery_items"
        defaultRowHeight="normal"
        enablePagination={false}
        hideToolbarSearch
        loading={items.isLoading}
        isError={items.isError}
        errorMessage={(items.error as { message?: string } | null)?.message ?? 'Không tải được danh mục.'}
        onRetry={() => void items.refetch()}
        emptyText={query.searchTerm || query.groupName || query.lowStockOnly ? 'Không có mặt hàng nào khớp bộ lọc.' : 'Danh mục trống. Bấm "Thêm mặt hàng" để bắt đầu.'}
        onRefresh={() => void items.refetch()}
        onRowClick={(row) => setStockItemId(row.id)}
        fitViewport
        className="min-h-[360px] short:min-h-[240px]"
        toolbarExtraLeft={
          <div className="flex min-w-0 items-center gap-2">
            {manageable.length > 1 && (
              <CustomSelect size="sm" ariaLabel="Đơn vị" containerClassName="w-28 shrink-0 sm:w-40 xl:w-56" value={legalEntityId}
                onChange={(v) => { setLegalEntityId(v); setQuery((q) => ({ ...q, groupName: undefined, pageNumber: 1 })); }}
                options={manageable.map((l) => ({ value: l.id, label: l.name }))} />
            )}
            <SearchInput value={searchText} onChange={setSearchText} placeholder="Tìm mã, tên hàng…" className="w-32 sm:w-56" aria-label="Tìm mặt hàng" />
            <CustomSelect size="sm" isClearable ariaLabel="Nhóm hàng" placeholder="Mọi nhóm" containerClassName="hidden w-36 shrink-0 md:block"
              value={query.groupName ?? ''} onChange={(v) => setQuery((q) => ({ ...q, groupName: v || undefined, pageNumber: 1 }))}
              options={(groups.data ?? []).map((g) => ({ value: g.name, label: g.name }))} />
            <CustomSelect size="sm" ariaLabel="Trạng thái" containerClassName="hidden w-32 shrink-0 lg:block" value={query.status ?? 'Active'}
              onChange={(v) => setQuery((q) => ({ ...q, status: (v || 'Active') as StationeryItemQuery['status'], pageNumber: 1 }))}
              options={[{ value: 'Active', label: 'Đang dùng' }, { value: 'Inactive', label: 'Ngừng dùng' }, { value: 'All', label: 'Tất cả' }]} />
            <Button size="sm" variant={query.lowStockOnly ? 'primary' : 'outline'} className="shrink-0" title="Mặt hàng dưới tồn tối thiểu"
              onClick={() => setQuery((q) => ({ ...q, lowStockOnly: !q.lowStockOnly, pageNumber: 1 }))}>
              <AlertTriangle className="h-3.5 w-3.5 xl:mr-1" aria-hidden />
              <span className="hidden xl:inline">Cần nhập</span>
            </Button>
          </div>
        }
        toolbarExtraRight={
          <div className="flex shrink-0 items-center gap-2">
          {canImport && (
            <Button size="sm" variant="outline" className="shrink-0" onClick={() => setImporting(true)} disabled={!legalEntityId} aria-label="Nhập danh mục từ Excel" title="Nhập danh mục từ Excel">
              <FileUp className="h-3.5 w-3.5 lg:mr-1" />
              <span className="hidden lg:inline">Nhập Excel</span>
            </Button>
          )}
          <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, item: null })} disabled={!legalEntityId} aria-label="Thêm mặt hàng" title="Thêm mặt hàng">
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Thêm mặt hàng</span>
          </Button>
          </div>
        }
        footerSummary={() => (
          <ServerPagination
            page={query.pageNumber}
            pageSize={query.pageSize}
            totalItems={items.data?.totalItems ?? 0}
            isFetching={items.isFetching}
            itemLabel="mặt hàng"
            onPageChange={(pageNumber) => setQuery((q) => ({ ...q, pageNumber }))}
            onPageSizeChange={(pageSize) => setQuery((q) => ({ ...q, pageSize, pageNumber: 1 }))}
          />
        )}
      />
      <ItemModal legalEntityId={legalEntityId} item={editing.item} isOpen={editing.open} onClose={() => setEditing({ open: false, item: null })} />
      {canImport && legalEntityId && (
        <ImportItemsDrawer isOpen={importing} onClose={() => setImporting(false)} legalEntityId={legalEntityId}
          legalEntityName={manageable.find((l) => l.id === legalEntityId)?.name ?? ''} />
      )}
      <StockDrawer item={stockItem} onClose={() => setStockItemId(null)} onEdit={() => stockItem && setEditing({ open: true, item: stockItem })} />
    </>
  );
}
