import { useEffect, useMemo } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { Button, CustomSelect, IconButton, Input, SideDrawer, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { useCreateStationeryRequest, useStationeryItems } from '../hooks/useStationery';
import { qty } from '../stationeryUi';
import type { StationeryLegalEntityOption } from '../types';

const MAX_LINES = 50;
const MAX_QUANTITY = 100_000;

const schema = z
  .object({
    legalEntityId: z.string().min(1, 'Chọn đơn vị.'),
    note: z.string().max(500, 'Tối đa 500 ký tự.'),
    lines: z
      .array(
        z.object({
          itemId: z.string().min(1, 'Chọn mặt hàng.'),
          quantity: z.coerce.number().int('Nhập số nguyên.').min(1, 'Ít nhất 1.').max(MAX_QUANTITY, `Tối đa ${MAX_QUANTITY.toLocaleString('vi-VN')}.`),
          note: z.string().max(200, 'Tối đa 200 ký tự.'),
        }),
      )
      .min(1, 'Chọn ít nhất một mặt hàng.')
      .max(MAX_LINES, `Tối đa ${MAX_LINES} mặt hàng.`),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.lines.forEach((l, i) => {
      if (l.itemId && seen.has(l.itemId))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines', i, 'itemId'], message: 'Mặt hàng đã có ở dòng trên; gộp số lượng vào một dòng.' });
      seen.add(l.itemId);
    });
  });
type FormValues = z.infer<typeof schema>;

const EMPTY_LINE = { itemId: '', quantity: 1, note: '' };

interface Props {
  isOpen: boolean;
  onClose: () => void;
  legalEntities: StationeryLegalEntityOption[];
  onCreated: (id: string) => void;
}

/**
 * Lập đề nghị VPP (HC-V03): chỉ chọn mặt hàng trong danh mục đang dùng của đơn vị, hiện tồn hiện có;
 * xin nhiều hơn tồn chỉ cảnh báo, vẫn gửi được.
 */
export function RequestFormDrawer({ isOpen, onClose, legalEntities, onCreated }: Props) {
  const create = useCreateStationeryRequest();
  const requestable = legalEntities.filter((l) => l.canRequest);
  const home = requestable.find((l) => l.isHome) ?? requestable[0];
  const { control, register, handleSubmit, reset, formState, setValue } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { legalEntityId: home?.id ?? '', note: '', lines: [EMPTY_LINE] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const legalEntityId = useWatch({ control, name: 'legalEntityId' });
  const lines = useWatch({ control, name: 'lines' });

  useEffect(() => {
    if (!isOpen) return;
    create.reset();
    reset({ legalEntityId: home?.id ?? '', note: '', lines: [EMPTY_LINE] });
  }, [isOpen, home?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Danh mục VPP mỗi pháp nhân nhỏ (vài trăm mặt hàng): nạp một trang 200 dòng cho ô chọn có tìm kiếm.
  const items = useStationeryItems(legalEntityId ? { legalEntityId, status: 'Active', pageNumber: 1, pageSize: 200 } : null);
  const byId = useMemo(() => new Map((items.data?.items ?? []).map((i) => [i.id, i])), [items.data]);
  const options = useMemo(
    () => (items.data?.items ?? []).map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })),
    [items.data],
  );

  const onSubmit = handleSubmit(async (v) => {
    try {
      const result = await create.mutateAsync({
        legalEntityId: v.legalEntityId,
        note: v.note.trim() || null,
        lines: v.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, note: l.note.trim() || null })),
      });
      onCreated(result.id);
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi.
    }
  });

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title="Lập đề nghị văn phòng phẩm"
      subtitle="Chọn mặt hàng trong danh mục. Xin nhiều hơn tồn vẫn gửi được; Hành chính có thể cấp ít hơn."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={create.isPending}>Gửi đề nghị</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={create.error} onReloadLatest={() => { create.reset(); void items.refetch(); }} />
        {requestable.length > 1 && (
          <div className={FORM_SECTION}>
            <Controller name="legalEntityId" control={control} render={({ field }) => (
              <CustomSelect
                id="vpp-le"
                label="Đơn vị"
                required
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  // Danh mục theo đơn vị: đổi đơn vị thì chọn lại mặt hàng.
                  setValue('lines', [EMPTY_LINE], { shouldDirty: true });
                }}
                options={requestable.map((l) => ({ value: l.id, label: l.name }))}
                error={formState.errors.legalEntityId?.message}
              />
            )} />
          </div>
        )}

        <div className={FORM_SECTION}>
          <div className="flex items-center justify-between gap-2">
            <span className={FIELD_LABEL}>Mặt hàng ({fields.length})</span>
            <Button type="button" size="sm" variant="outline" disabled={fields.length >= MAX_LINES} onClick={() => append(EMPTY_LINE)}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Thêm dòng
            </Button>
          </div>
          {items.isSuccess && options.length === 0 && (
            <p className="text-[13px] text-amber-700 dark:text-amber-400">Đơn vị chưa có mặt hàng nào trong danh mục. Liên hệ Hành chính.</p>
          )}
          <ul className="space-y-3">
            {fields.map((f, index) => {
              const item = byId.get(lines?.[index]?.itemId ?? '');
              const requested = Number(lines?.[index]?.quantity) || 0;
              const short = item && requested > item.onHand;
              const errors = formState.errors.lines?.[index];
              return (
                <li key={f.id} className="rounded-md border border-slate-100 p-3 dark:border-slate-800">
                  <div className={`${FORM_GRID} grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_7rem_auto] [&>*]:min-w-0`}>
                    <Controller name={`lines.${index}.itemId`} control={control} render={({ field }) => (
                      <CustomSelect
                        id={`vpp-item-${index}`}
                        label={`Mặt hàng ${index + 1}`}
                        required
                        searchable
                        placeholder={items.isLoading ? 'Đang tải danh mục…' : 'Chọn mặt hàng'}
                        value={field.value}
                        onChange={field.onChange}
                        options={options}
                        error={errors?.itemId?.message}
                        containerClassName="col-span-2 sm:col-span-1"
                      />
                    )} />
                    <Input
                      id={`vpp-qty-${index}`}
                      label={item ? `Số lượng (${item.unit})` : 'Số lượng'}
                      required
                      type="number"
                      min={1}
                      max={MAX_QUANTITY}
                      inputMode="numeric"
                      error={errors?.quantity?.message}
                      {...register(`lines.${index}.quantity`)}
                    />
                    <div className="flex items-end pb-px">
                      <IconButton
                        type="button"
                        variant="ghost"
                        label={`Bỏ dòng ${index + 1}`}
                        disabled={fields.length === 1}
                        onClick={() => remove(index)}
                        icon={Trash2}
                      />
                    </div>
                  </div>
                  {item && (
                    <p className={`mt-1 text-xs ${short ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>
                      {short && <AlertTriangle className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden />}
                      Tồn: {qty(item.onHand)} {item.unit}
                      {short && ` — xin vượt ${qty(requested - item.onHand)}`}
                    </p>
                  )}
                  <Input
                    id={`vpp-line-note-${index}`}
                    aria-label={`Ghi chú dòng ${index + 1}`}
                    placeholder="Ghi chú (màu, loại…)"
                    maxLength={200}
                    className="mt-2"
                    error={errors?.note?.message}
                    {...register(`lines.${index}.note`)}
                  />
                </li>
              );
            })}
          </ul>
          {typeof formState.errors.lines?.message === 'string' && (
            <p className="text-xs text-red-600">{formState.errors.lines.message}</p>
          )}
        </div>

        <div className={FORM_SECTION}>
          <Textarea id="vpp-note" label="Ghi chú cho Hành chính" rows={2} maxLength={500} error={formState.errors.note?.message} {...register('note')} />
        </div>
      </form>
    </SideDrawer>
  );
}
