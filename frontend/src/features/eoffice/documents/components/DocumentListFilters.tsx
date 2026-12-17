import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button, CustomSelect, DatePicker, Input } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD_LABEL } from '@/lib/controlSize';
import { useDocumentTypes } from '../hooks/useDocumentSetup';
import { useIncomingHandlers } from '../hooks/useIncomingDocuments';
import { URGENCY_LABEL, formatDay } from '../documentUi';
import type { DocumentExtraFilters, DocumentUrgency } from '../types';

const URGENCIES = Object.keys(URGENCY_LABEL) as DocumentUrgency[];

/** Đọc bộ lọc nâng cao từ URL (giữ khi điều hướng, rule 25 §2). */
export const readExtraFilters = (params: URLSearchParams): DocumentExtraFilters => ({
  documentTypeId: params.get('type') || undefined,
  urgency: (params.get('urgency') as DocumentUrgency | null) || undefined,
  fromDate: params.get('from') || undefined,
  toDate: params.get('to') || undefined,
  handlerUserId: params.get('handler') || undefined,
  issuingAuthority: params.get('authority') || undefined,
});

/** Khoá URL tương ứng từng bộ lọc nâng cao. */
export const EXTRA_FILTER_PARAM: Record<keyof DocumentExtraFilters, string> = {
  documentTypeId: 'type',
  urgency: 'urgency',
  fromDate: 'from',
  toDate: 'to',
  handlerUserId: 'handler',
  issuingAuthority: 'authority',
};

export const hasExtraFilters = (f: DocumentExtraFilters) => !!(f.documentTypeId || f.urgency || f.fromDate || f.toDate || f.handlerUserId || f.issuingAuthority);

interface Props {
  value: DocumentExtraFilters;
  onChange: (patch: Partial<Record<keyof DocumentExtraFilters, string | null>>) => void;
  direction: 'incoming' | 'outgoing';
  /** Nhãn khoảng ngày: "Ngày đến" / "Ngày ban hành hoặc tạo". */
  dateLabel: string;
}

/**
 * Nút "Bộ lọc" (loại văn bản, độ khẩn, khoảng ngày; văn bản đến thêm người xử lý, cơ quan ban hành) cho danh sách văn bản (EO-07, VT-L01).
 * Thanh công cụ không đủ chỗ cho chip (đè lên nút của lưới ở cả 1280 lẫn 1920): số bộ lọc nằm trên nút, nội dung nằm trong tooltip.
 */
export function DocumentListFilters({ value, onChange, direction, dateLabel }: Props) {
  const [open, setOpen] = useState(false);
  const types = useDocumentTypes();
  const typeOptions = (types.data ?? [])
    .filter((t) => (direction === 'incoming' ? t.forIncoming : t.forOutgoing))
    .map((t) => ({ value: t.id, label: t.name }));
  const typeName = (types.data ?? []).find((t) => t.id === value.documentTypeId)?.name ?? 'Loại đã chọn';
  const incoming = direction === 'incoming';
  const handlers = useIncomingHandlers(incoming && (open || !!value.handlerUserId));
  const handlerName = (handlers.data ?? []).find((h) => h.userId === value.handlerUserId)?.fullName ?? 'người đã chọn';
  const [authority, setAuthority] = useState(value.issuingAuthority ?? '');
  useEffect(() => setAuthority(value.issuingAuthority ?? ''), [value.issuingAuthority]);
  const applyAuthority = () => {
    const next = authority.trim();
    if (next !== (value.issuingAuthority ?? '')) onChange({ issuingAuthority: next || null });
  };

  const range =
    value.fromDate && value.toDate
      ? `${formatDay(value.fromDate)} – ${formatDay(value.toDate)}`
      : value.fromDate
        ? `Từ ${formatDay(value.fromDate)}`
        : `Đến ${formatDay(value.toDate)}`;

  const applied: { label: string; clear: Parameters<Props['onChange']>[0] }[] = [];
  if (value.handlerUserId) applied.push({ label: `Xử lý: ${handlerName}`, clear: { handlerUserId: null } });
  if (value.issuingAuthority) applied.push({ label: `Cơ quan: ${value.issuingAuthority}`, clear: { issuingAuthority: null } });
  if (value.documentTypeId) applied.push({ label: typeName, clear: { documentTypeId: null } });
  if (value.urgency) applied.push({ label: URGENCY_LABEL[value.urgency], clear: { urgency: null } });
  if (value.fromDate || value.toDate) applied.push({ label: `${dateLabel}: ${range}`, clear: { fromDate: null, toDate: null } });
  const active = applied.length;
  const clearAll = () => onChange(Object.assign({}, ...applied.map((f) => f.clear)));
  const hint = incoming ? 'Lọc theo người xử lý, cơ quan, loại, độ khẩn, khoảng ngày' : 'Lọc theo loại, độ khẩn, khoảng ngày';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant={active ? 'default' : 'outline'} className="shrink-0" aria-label="Bộ lọc" title={active ? `Đang lọc: ${applied.map((f) => f.label).join('; ')}` : hint}>
          <SlidersHorizontal className="h-3.5 w-3.5 sm:mr-1" />
          <span className="hidden sm:inline">Bộ lọc{active ? ` (${active})` : ''}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        {incoming && (
          <>
            <CustomSelect
              label="Người xử lý"
              title="Chủ trì hoặc phối hợp của văn bản đang xử lý, hoặc đã hoàn thành"
              isClearable
              searchable
              placeholder={handlers.isError ? 'Không tải được danh sách' : 'Mọi người xử lý'}
              value={value.handlerUserId ?? ''}
              onChange={(v) => onChange({ handlerUserId: v || null })}
              options={(handlers.data ?? []).map((h) => ({ value: h.userId, label: h.fullName, sublabel: [h.employeeCode, h.orgUnitName].filter(Boolean).join(' · ') || undefined }))}
            />
            <Input
              label="Cơ quan ban hành"
              placeholder="Gõ rồi nhấn Enter"
              maxLength={200}
              value={authority}
              onChange={(e) => setAuthority(e.target.value)}
              onBlur={applyAuthority}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyAuthority();
              }}
            />
          </>
        )}
        <CustomSelect
          label="Loại văn bản"
          isClearable
          placeholder="Mọi loại"
          value={value.documentTypeId ?? ''}
          onChange={(v) => onChange({ documentTypeId: v || null })}
          options={typeOptions}
        />
        <CustomSelect
          label="Độ khẩn"
          isClearable
          placeholder="Mọi độ khẩn"
          value={value.urgency ?? ''}
          onChange={(v) => onChange({ urgency: v || null })}
          options={URGENCIES.map((u) => ({ value: u, label: URGENCY_LABEL[u] }))}
        />
        <div>
          <span className={FIELD_LABEL}>{dateLabel}</span>
          <div className="grid grid-cols-2 gap-2">
            <DatePicker placeholder="Từ ngày" isClearable value={value.fromDate ?? ''} maxDate={value.toDate}
              onChange={(v) => onChange({ fromDate: v || null })} />
            <DatePicker placeholder="Đến ngày" isClearable value={value.toDate ?? ''} minDate={value.fromDate} align="end"
              onChange={(v) => onChange({ toDate: v || null })} />
          </div>
        </div>
        {active > 0 && (
          <Button size="sm" variant="ghost" className="w-full" onClick={clearAll}>Xoá bộ lọc</Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
