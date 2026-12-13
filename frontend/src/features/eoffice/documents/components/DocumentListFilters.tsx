import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button, CustomSelect, DatePicker } from '@/components/common';
import { FilterChip, InlineFilterChips } from '@/components/common/InlineFilterChips';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD_LABEL } from '@/lib/controlSize';
import { useDocumentTypes } from '../hooks/useDocumentSetup';
import { URGENCY_LABEL, formatDay } from '../documentUi';
import type { DocumentExtraFilters, DocumentUrgency } from '../types';

const URGENCIES = Object.keys(URGENCY_LABEL) as DocumentUrgency[];

/** Đọc bộ lọc nâng cao từ URL (giữ khi điều hướng, rule 25 §2). */
export const readExtraFilters = (params: URLSearchParams): DocumentExtraFilters => ({
  documentTypeId: params.get('type') || undefined,
  urgency: (params.get('urgency') as DocumentUrgency | null) || undefined,
  fromDate: params.get('from') || undefined,
  toDate: params.get('to') || undefined,
});

/** Khoá URL tương ứng từng bộ lọc nâng cao. */
export const EXTRA_FILTER_PARAM: Record<keyof DocumentExtraFilters, string> = {
  documentTypeId: 'type',
  urgency: 'urgency',
  fromDate: 'from',
  toDate: 'to',
};

export const hasExtraFilters = (f: DocumentExtraFilters) => !!(f.documentTypeId || f.urgency || f.fromDate || f.toDate);

interface Props {
  value: DocumentExtraFilters;
  onChange: (patch: Partial<Record<keyof DocumentExtraFilters, string | null>>) => void;
  direction: 'incoming' | 'outgoing';
  /** Nhãn khoảng ngày: "Ngày đến" / "Ngày ban hành hoặc tạo". */
  dateLabel: string;
}

/**
 * Nút "Bộ lọc" (loại văn bản, độ khẩn, khoảng ngày) + chip đang lọc cùng hàng toolbar (EO-07, VT-L01; rule 25 §4: không thêm hàng).
 */
export function DocumentListFilters({ value, onChange, direction, dateLabel }: Props) {
  const [open, setOpen] = useState(false);
  const types = useDocumentTypes();
  const typeOptions = (types.data ?? [])
    .filter((t) => (direction === 'incoming' ? t.forIncoming : t.forOutgoing))
    .map((t) => ({ value: t.id, label: t.name }));
  const typeName = (types.data ?? []).find((t) => t.id === value.documentTypeId)?.name ?? 'Loại đã chọn';
  const active = [value.documentTypeId, value.urgency, value.fromDate || value.toDate].filter(Boolean).length;

  const range =
    value.fromDate && value.toDate
      ? `${formatDay(value.fromDate)} – ${formatDay(value.toDate)}`
      : value.fromDate
        ? `Từ ${formatDay(value.fromDate)}`
        : `Đến ${formatDay(value.toDate)}`;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button size="sm" variant={active ? 'default' : 'outline'} className="shrink-0" aria-label="Bộ lọc" title="Lọc theo loại, độ khẩn, khoảng ngày">
            <SlidersHorizontal className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Bộ lọc{active ? ` (${active})` : ''}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 space-y-3 p-3">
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
        </PopoverContent>
      </Popover>
      {active > 0 && (
        <InlineFilterChips className="min-w-[5.5rem]" onClearAll={() => onChange({ documentTypeId: null, urgency: null, fromDate: null, toDate: null })}>
          {value.documentTypeId && <FilterChip label={typeName} onRemove={() => onChange({ documentTypeId: null })} />}
          {value.urgency && <FilterChip label={URGENCY_LABEL[value.urgency]} onRemove={() => onChange({ urgency: null })} />}
          {(value.fromDate || value.toDate) && (
            <FilterChip label={`${dateLabel}: ${range}`} onRemove={() => onChange({ fromDate: null, toDate: null })} />
          )}
        </InlineFilterChips>
      )}
    </>
  );
}
