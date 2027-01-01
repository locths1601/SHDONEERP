import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BookPlus, Edit2, Plus } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, Input, Modal, StatusBadge, Switch } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID } from '@/lib/controlSize';
import { useEOfficeLegalEntitySettings } from '../../hooks/useEOfficeSettings';
import { BOOK_KIND_LABEL, formatDocumentSymbol } from '../documentUi';
import {
  useCreateDefaultBooks,
  useDocumentTypes,
  useManagedDocumentBooks,
  useSaveDocumentBook,
  useSaveDocumentType,
} from '../hooks/useDocumentSetup';
import type { DocumentBook, DocumentBookKind, DocumentType } from '../types';

const KINDS = Object.keys(BOOK_KIND_LABEL) as DocumentBookKind[];

function SwitchRow({ label, hint, checked, onChange, disabled }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800" title={hint}>
      <span className="text-[13px] text-slate-700 dark:text-slate-200">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />
    </label>
  );
}

// =====================================================================
// Loại văn bản — danh mục dùng chung toàn SHD (EO-02)
// =====================================================================

const typeSchema = z
  .object({
    code: z.string().trim().min(1, 'Nhập mã.').max(20, 'Tối đa 20 ký tự.').regex(/^[A-Za-z0-9_-]+$/, 'Chỉ gồm chữ không dấu, số, "-" hoặc "_".'),
    name: z.string().trim().min(1, 'Nhập tên loại.').max(100, 'Tối đa 100 ký tự.'),
    abbreviation: z.string().trim().max(10, 'Tối đa 10 ký tự.').regex(/^[\p{L}\p{N}]*$/u, 'Chỉ gồm chữ và số (VD: QĐ, TTr).'),
    forIncoming: z.boolean(),
    forOutgoing: z.boolean(),
    sortOrder: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(9999, 'Tối đa 9999.'),
    isActive: z.boolean(),
  })
  .refine((v) => v.forIncoming || v.forOutgoing, { path: ['forOutgoing'], message: 'Chọn ít nhất một: văn bản đến hoặc văn bản đi.' });
type TypeForm = z.infer<typeof typeSchema>;

function DocumentTypeModal({ type, isOpen, onClose, nextSortOrder }: { type: DocumentType | null; isOpen: boolean; onClose: () => void; nextSortOrder: number }) {
  const save = useSaveDocumentType();
  const { control, register, handleSubmit, reset, watch, formState } = useForm<TypeForm>({ resolver: zodResolver(typeSchema) });
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(
      type
        ? { ...type, abbreviation: type.abbreviation ?? '' }
        : { code: '', name: '', abbreviation: '', forIncoming: true, forOutgoing: true, sortOrder: nextSortOrder, isActive: true },
    );
  }, [isOpen, type?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const abbreviation = watch('abbreviation');
  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: type?.id ?? null,
        payload: {
          ...v,
          code: v.code.trim().toUpperCase(),
          name: v.name.trim(),
          abbreviation: v.abbreviation.trim() || null,
          rowVersionBase64: type?.rowVersionBase64 ?? null,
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
      title={type ? `Sửa loại văn bản: ${type.name}` : 'Thêm loại văn bản'}
      description="Đổi chữ viết tắt chỉ áp dụng cho văn bản cấp số sau đó; văn bản đã có số giữ nguyên."
      size="md"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending}>Lưu</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input id="dt-name" label="Tên loại" required maxLength={100} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Input id="dt-code" label="Mã" required maxLength={20} autoComplete="off" disabled={!!type} error={formState.errors.code?.message} {...register('code')} />
          <Input
            id="dt-abbr"
            label="Chữ viết tắt"
            maxLength={10}
            autoComplete="off"
            placeholder="Bỏ trống nếu không có (Công văn)"
            helperText={`Số ký hiệu: ${formatDocumentSymbol(12, abbreviation?.trim() || null, 'SHD')}`}
            error={formState.errors.abbreviation?.message}
            {...register('abbreviation')}
          />
          <Input id="dt-sort" label="Thứ tự" type="number" min={0} max={9999} error={formState.errors.sortOrder?.message} {...register('sortOrder')} />
        </div>
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Controller name="forIncoming" control={control} render={({ field }) => (
            <SwitchRow label="Dùng cho văn bản đến" hint="Hiện trong ô chọn loại khi vào sổ văn bản đến." checked={field.value} onChange={field.onChange} />
          )} />
          <Controller name="forOutgoing" control={control} render={({ field }) => (
            <SwitchRow label="Dùng cho văn bản đi" hint="Hiện trong ô chọn loại khi soạn dự thảo văn bản đi và văn bản nội bộ." checked={field.value} onChange={field.onChange} />
          )} />
          <Controller name="isActive" control={control} render={({ field }) => (
            <SwitchRow label="Đang dùng" hint="Ngừng dùng: không chọn được cho văn bản mới; văn bản cũ vẫn giữ loại." checked={field.value} onChange={field.onChange} />
          )} />
        </div>
        {formState.errors.forOutgoing?.message && <p className="text-xs text-red-600">{formState.errors.forOutgoing.message}</p>}
      </form>
    </Modal>
  );
}

/** Danh mục loại văn bản (EO-02), dùng chung toàn SHD. */
export function DocumentTypesPanel() {
  const { data = [], isLoading, isError, error, refetch } = useDocumentTypes(true);
  const [editing, setEditing] = useState<{ open: boolean; type: DocumentType | null }>({ open: false, type: null });

  const columns: Column<DocumentType>[] = [
    {
      key: 'name',
      header: 'Loại văn bản',
      minWidth: '200px',
      accessorFn: (r) => `${r.name} ${r.code}`,
      render: (r) => <span className="truncate font-medium text-slate-800 dark:text-slate-100" title={`Mã: ${r.code}`}>{r.name}</span>,
    },
    {
      key: 'abbreviation',
      header: 'Chữ viết tắt',
      width: '120px',
      accessorFn: (r) => r.abbreviation ?? '',
      render: (r) =>
        r.abbreviation ? (
          <span className="font-mono text-xs" title={`Số ký hiệu: ${formatDocumentSymbol(12, r.abbreviation, 'SHD')}`}>{r.abbreviation}</span>
        ) : (
          <span className="text-xs text-slate-400" title={`Số ký hiệu: ${formatDocumentSymbol(12, null, 'SHD')}`}>—</span>
        ),
    },
    {
      key: 'usage',
      header: 'Dùng cho',
      minWidth: '160px',
      accessorFn: (r) => [r.forIncoming && 'Đến', r.forOutgoing && 'Đi, nội bộ'].filter(Boolean).join(', '),
      render: (r) => <span className="text-xs">{[r.forIncoming && 'Đến', r.forOutgoing && 'Đi, nội bộ'].filter(Boolean).join(', ')}</span>,
    },
    { key: 'sortOrder', header: 'Thứ tự', width: '80px', align: 'right', accessorFn: (r) => r.sortOrder, render: (r) => <span className="tabular-nums text-xs">{r.sortOrder}</span> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => (r.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.name}`} aria-label={`Sửa ${r.name}`} onClick={() => setEditing({ open: true, type: r })}>
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được loại văn bản"
        emptyTitle="Chưa có loại văn bản"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-document-types"
        onRowClick={(r) => setEditing({ open: true, type: r })}
        toolbarExtraRight={
          <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, type: null })}>
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Thêm loại</span>
          </Button>
        }
      />
      <DocumentTypeModal
        isOpen={editing.open}
        type={editing.type}
        nextSortOrder={data.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 10}
        onClose={() => setEditing({ open: false, type: null })}
      />
    </>
  );
}

// =====================================================================
// Sổ văn bản — theo pháp nhân (EO-02)
// =====================================================================

const bookSchema = z.object({
  legalEntityId: z.string().min(1, 'Chọn pháp nhân.'),
  kind: z.enum(['Incoming', 'Outgoing', 'Internal']),
  code: z.string().trim().min(1, 'Nhập mã sổ.').max(30, 'Tối đa 30 ký tự.').regex(/^[A-Za-z0-9_-]+$/, 'Chỉ gồm chữ không dấu, số, "-" hoặc "_".'),
  name: z.string().trim().min(1, 'Nhập tên sổ.').max(150, 'Tối đa 150 ký tự.'),
  isDefault: z.boolean(),
  sortOrder: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(9999, 'Tối đa 9999.'),
  isActive: z.boolean(),
});
type BookForm = z.infer<typeof bookSchema>;

function DocumentBookModal({ book, isOpen, onClose, legalEntities }: {
  book: DocumentBook | null;
  isOpen: boolean;
  onClose: () => void;
  legalEntities: { id: string; name: string }[];
}) {
  const save = useSaveDocumentBook();
  const { control, register, handleSubmit, reset, watch, setValue, formState } = useForm<BookForm>({ resolver: zodResolver(bookSchema) });
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(
      book
        ? { legalEntityId: book.legalEntityId, kind: book.kind, code: book.code, name: book.name, isDefault: book.isDefault, sortOrder: book.sortOrder, isActive: book.isActive }
        : { legalEntityId: legalEntities.length === 1 ? legalEntities[0].id : '', kind: 'Incoming', code: '', name: '', isDefault: false, sortOrder: 50, isActive: true },
    );
  }, [isOpen, book?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isDefault = watch('isDefault');
  const isActive = watch('isActive');
  const lockedDefault = !!book?.isDefault;
  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: book?.id ?? null,
        payload: { ...v, code: v.code.trim().toUpperCase(), name: v.name.trim(), rowVersionBase64: book?.rowVersionBase64 ?? null },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi.
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={book ? `Sửa sổ: ${book.name}` : 'Thêm sổ văn bản'}
      description="Số văn bản tăng liên tục trong từng sổ và đánh lại từ 1 mỗi năm."
      size="md"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending}>Lưu</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        <Controller name="legalEntityId" control={control} render={({ field }) => (
          <CustomSelect id="book-le" label="Pháp nhân" required searchable value={field.value} onChange={field.onChange} disabled={!!book}
            options={legalEntities.map((l) => ({ value: l.id, label: l.name }))} error={formState.errors.legalEntityId?.message} />
        )} />
        <Controller name="kind" control={control} render={({ field }) => (
          <ChoiceButtons<DocumentBookKind> label="Nhóm sổ" value={field.value} onChange={field.onChange} disabled={!!book}
            options={KINDS.map((k) => ({ value: k, label: BOOK_KIND_LABEL[k] }))} />
        )} />
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <Input id="book-name" label="Tên sổ" required maxLength={150} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Input id="book-code" label="Mã sổ" required maxLength={30} autoComplete="off" disabled={!!book} error={formState.errors.code?.message} {...register('code')} />
          <Input id="book-sort" label="Thứ tự" type="number" min={0} max={9999} error={formState.errors.sortOrder?.message} {...register('sortOrder')} />
        </div>
        <div className={`${FORM_GRID} sm:grid-cols-2`}>
          <SwitchRow
            label="Sổ mặc định của nhóm"
            hint={lockedDefault ? 'Muốn đổi, đặt sổ khác của nhóm này làm mặc định.' : 'Văn bản mới của nhóm này vào sổ mặc định; sổ mặc định cũ sẽ bỏ cờ.'}
            checked={isDefault}
            disabled={lockedDefault || !isActive}
            onChange={(v) => setValue('isDefault', v, { shouldDirty: true })}
          />
          <SwitchRow
            label="Đang dùng"
            hint={lockedDefault ? 'Sổ mặc định không ngừng dùng được.' : 'Ngừng dùng: không chọn được cho văn bản mới; văn bản cũ vẫn giữ sổ.'}
            checked={isActive}
            disabled={lockedDefault}
            onChange={(v) => {
              setValue('isActive', v, { shouldDirty: true });
              if (!v) setValue('isDefault', false, { shouldDirty: true });
            }}
          />
        </div>
      </form>
    </Modal>
  );
}

/** Sổ văn bản của các pháp nhân người dùng được thiết lập (EO-02). */
export function DocumentBooksPanel() {
  const { data = [], isLoading, isError, error, refetch } = useManagedDocumentBooks();
  const settings = useEOfficeLegalEntitySettings();
  const createDefaults = useCreateDefaultBooks();
  const [editing, setEditing] = useState<{ open: boolean; book: DocumentBook | null }>({ open: false, book: null });
  const legalEntities = useMemo(() => (settings.data ?? []).map((l) => ({ id: l.legalEntityId, name: l.legalEntityName })), [settings.data]);
  // Pháp nhân còn thiếu sổ mặc định ở ít nhất một nhóm (pháp nhân tạo sau khi có Văn thư).
  const missing = useMemo(
    () => legalEntities.filter((le) => KINDS.some((k) => !data.some((b) => b.legalEntityId === le.id && b.kind === k && b.isDefault))),
    [legalEntities, data],
  );

  const columns: Column<DocumentBook>[] = [
    {
      key: 'name',
      header: 'Sổ',
      minWidth: '200px',
      accessorFn: (r) => `${r.name} ${r.code}`,
      render: (r) => (
        <span className="inline-flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-slate-800 dark:text-slate-100" title={`Mã sổ: ${r.code}`}>{r.name}</span>
          {r.isDefault && <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" />}
        </span>
      ),
    },
    { key: 'kind', header: 'Nhóm', width: '140px', accessorFn: (r) => BOOK_KIND_LABEL[r.kind], render: (r) => <span className="text-xs">{BOOK_KIND_LABEL[r.kind]}</span> },
    ...(legalEntities.length > 1
      ? [{ key: 'legalEntityName', header: 'Pháp nhân', minWidth: '180px', accessorFn: (r: DocumentBook) => r.legalEntityName,
          render: (r: DocumentBook) => <span className="truncate text-xs">{r.legalEntityName}</span> } satisfies Column<DocumentBook>]
      : []),
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => (r.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.name}`} aria-label={`Sửa ${r.name}`} onClick={() => setEditing({ open: true, book: r })}>
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={data}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được sổ văn bản"
        emptyTitle="Chưa có sổ văn bản"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-document-books"
        onRowClick={(r) => setEditing({ open: true, book: r })}
        toolbarExtraRight={
          <div className="flex shrink-0 items-center gap-2">
            {missing.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                isLoading={createDefaults.isPending}
                title={`Tạo sổ đến, đi, nội bộ còn thiếu cho: ${missing.map((m) => m.name).join(', ')}`}
                aria-label="Tạo sổ mặc định"
                onClick={async () => {
                  for (const le of missing) await createDefaults.mutateAsync(le.id).catch(() => undefined);
                }}
              >
                <BookPlus className="h-3.5 w-3.5 sm:mr-1" />
                <span className="hidden sm:inline">Tạo sổ mặc định</span>
              </Button>
            )}
            <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, book: null })}>
              <Plus className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Thêm sổ</span>
            </Button>
          </div>
        }
      />
      <DocumentBookModal isOpen={editing.open} book={editing.book} legalEntities={legalEntities} onClose={() => setEditing({ open: false, book: null })} />
    </>
  );
}
