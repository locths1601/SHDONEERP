import { useState } from 'react';
import { toast } from 'sonner';
import { Button, CustomSelect, DatePicker, Modal } from '@/components/common';
import { todayIso } from '@/lib/hrmFormat';
import { FIELD_ERROR } from '@/lib/controlSize';
import type { DocumentBook } from '../types';

const MAX_DAYS = 366;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Sổ được chọn để xuất (đã lọc theo loại). */
  books: DocumentBook[];
  title: string;
  /** "Ngày đến" (văn bản đến) / "Ngày ban hành" (văn bản đi). */
  dateLabel: string;
  onExport: (q: { bookId: string; fromDate: string; toDate: string }) => Promise<unknown>;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/**
 * Xuất sổ văn bản ra Excel theo khoảng ngày (EO-07, VT-L04). Mặc định từ 01/01 năm nay tới hôm nay; tối đa 366 ngày.
 * Máy chủ kiểm quyền .export tại pháp nhân của sổ và chỉ đưa văn bản người dùng được thấy.
 */
export function ExportRegisterDialog({ isOpen, onClose, books, title, dateLabel, onExport }: Props) {
  const today = todayIso();
  const [bookId, setBookId] = useState('');
  const [fromDate, setFromDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [toDate, setToDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const multiEntity = new Set(books.map((b) => b.legalEntityId)).size > 1;
  const selected = bookId || (books.length === 1 ? books[0].id : '');

  const rangeError = !fromDate || !toDate
    ? 'Chọn đủ từ ngày và đến ngày.'
    : fromDate > toDate
      ? 'Từ ngày phải trước hoặc bằng đến ngày.'
      : days(fromDate, toDate) > MAX_DAYS
        ? `Mỗi lần xuất tối đa ${MAX_DAYS} ngày.`
        : null;

  const submit = async () => {
    setTried(true);
    if (!selected || rangeError) return;
    setBusy(true);
    try {
      await onExport({ bookId: selected, fromDate, toDate });
      toast.success('Đã tải sổ văn bản.');
      onClose();
    } catch (e) {
      toast.error((e as { message?: string })?.message ?? 'Không xuất được sổ văn bản.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md" title={title}
      description="Tệp Excel gồm các văn bản bạn được xem trong sổ, theo thứ tự số."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button onClick={() => void submit()} isLoading={busy} disabled={books.length === 0}>Tải Excel</Button>
        </div>
      }>
      <div className="space-y-3">
        {books.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Chưa có sổ nào để xuất.</p>
        ) : (
          <CustomSelect
            label="Sổ văn bản"
            required
            placeholder="Chọn sổ"
            value={selected}
            onChange={(v) => setBookId(v)}
            options={books.map((b) => ({ value: b.id, label: multiEntity ? `${b.name} · ${b.legalEntityName}` : b.name }))}
            error={tried && !selected ? 'Chọn sổ văn bản.' : undefined}
          />
        )}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <DatePicker label={`${dateLabel} từ`} required value={fromDate} maxDate={today} onChange={(v) => setFromDate(v ?? '')} />
          <DatePicker label="đến" required value={toDate} maxDate={today} align="end" onChange={(v) => setToDate(v ?? '')} />
        </div>
        {tried && rangeError && <p className={FIELD_ERROR}>{rangeError}</p>}
      </div>
    </Modal>
  );
}
