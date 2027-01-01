import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit2, Plus } from 'lucide-react';
import { Button, CustomSelect, Input, Modal, StatusBadge, Switch } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID } from '@/lib/controlSize';
import { CATEGORY_COLORS, toTone } from '../newsfeedUi';
import { useNewsfeedCategories, useSaveNewsfeedCategory } from '../hooks/useNewsfeed';
import type { NewsfeedCategory } from '../types';

const schema = z.object({
  code: z.string().trim().min(1, 'Nhập mã.').max(50, 'Tối đa 50 ký tự.').regex(/^[A-Za-z0-9_-]+$/, 'Chỉ gồm chữ không dấu, số, "-" hoặc "_".'),
  name: z.string().trim().min(1, 'Nhập tên danh mục.').max(100, 'Tối đa 100 ký tự.'),
  color: z.string().min(1),
  sortOrder: z.coerce.number().int('Nhập số nguyên.').min(0, 'Không âm.').max(9999, 'Tối đa 9999.'),
  isActive: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

function CategoryModal({ category, isOpen, onClose, nextSortOrder }: { category: NewsfeedCategory | null; isOpen: boolean; onClose: () => void; nextSortOrder: number }) {
  const save = useSaveNewsfeedCategory();
  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    reset(category
      ? { code: category.code, name: category.name, color: category.color, sortOrder: category.sortOrder, isActive: category.isActive }
      : { code: '', name: '', color: 'info', sortOrder: nextSortOrder, isActive: true });
  }, [isOpen, category?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        id: category?.id ?? null,
        payload: { ...v, code: v.code.trim().toUpperCase(), name: v.name.trim(), rowVersionBase64: category?.rowVersionBase64 ?? null },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiển thị lỗi (409 có nút tải lại).
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={category ? `Sửa danh mục: ${category.name}` : 'Thêm danh mục Bảng tin'}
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
          <Input id="nf-cat-code" label="Mã" required maxLength={50} autoComplete="off" disabled={!!category} error={formState.errors.code?.message} {...register('code')} />
          <Input id="nf-cat-name" label="Tên danh mục" required maxLength={100} autoComplete="off" error={formState.errors.name?.message} {...register('name')} />
          <Controller
            name="color"
            control={control}
            render={({ field }) => (
              <CustomSelect id="nf-cat-color" label="Màu" value={field.value} onChange={field.onChange}
                options={CATEGORY_COLORS.map((c) => ({ value: c.value, label: c.label }))} />
            )}
          />
          <Input id="nf-cat-sort" label="Thứ tự" type="number" min={0} max={9999} error={formState.errors.sortOrder?.message} {...register('sortOrder')} />
        </div>
        <Controller
          name="isActive"
          control={control}
          render={({ field }) => (
            <label className="flex cursor-pointer items-center justify-between gap-3" title="Ngừng dùng: không chọn được khi soạn bài; bài cũ vẫn giữ danh mục.">
              <span className="text-[13px] text-slate-700 dark:text-slate-200">Đang dùng</span>
              <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Đang dùng" />
            </label>
          )}
        />
      </form>
    </Modal>
  );
}

/** Danh mục Bảng tin (EO-19): dùng chung toàn SHD. */
export function NewsfeedCategoriesPanel() {
  const { data = [], isLoading, isError, error, refetch } = useNewsfeedCategories(true);
  const [editing, setEditing] = useState<{ open: boolean; category: NewsfeedCategory | null }>({ open: false, category: null });

  const columns: Column<NewsfeedCategory>[] = [
    {
      key: 'name',
      header: 'Danh mục',
      minWidth: '220px',
      accessorFn: (r) => r.name,
      render: (r) => (
        <div className="min-w-0">
          <StatusBadge status={r.name} label={r.name} tone={toTone(r.color)} size="sm" />
          <div className="mt-0.5 font-mono text-2xs text-slate-500">{r.code}</div>
        </div>
      ),
    },
    { key: 'sortOrder', header: 'Thứ tự', width: '90px', align: 'right', accessorFn: (r) => r.sortOrder, render: (r) => <span className="tabular-nums text-xs">{r.sortOrder}</span> },
    {
      key: 'postCount',
      header: 'Số bài',
      width: '90px',
      align: 'right',
      accessorFn: (r) => r.postCount,
      render: (r) => <span className={`tabular-nums text-xs ${r.postCount === 0 ? 'text-slate-400' : ''}`}>{r.postCount}</span>,
    },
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
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.name}`} aria-label={`Sửa ${r.name}`} onClick={() => setEditing({ open: true, category: r })}>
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
        errorTitle="Không tải được danh mục Bảng tin"
        emptyTitle="Chưa có danh mục"
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-newsfeed-categories"
        onRowClick={(r) => setEditing({ open: true, category: r })}
        toolbarExtraRight={
          <Button size="sm" className="shrink-0" onClick={() => setEditing({ open: true, category: null })}>
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Thêm danh mục</span>
          </Button>
        }
      />
      <CategoryModal
        isOpen={editing.open}
        category={editing.category}
        nextSortOrder={(data.reduce((m, c) => Math.max(m, c.sortOrder), 0) || 0) + 10}
        onClose={() => setEditing({ open: false, category: null })}
      />
    </>
  );
}
