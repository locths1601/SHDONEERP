import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, ExternalLink, Paperclip, X } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, Input, SideDrawer, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { todayIso } from '@/lib/hrmFormat';
import { AttachmentIcon, AttachmentUploader, useAttachmentUpload } from '../../files';
import { useDocumentBooks, useDocumentTypes } from '../hooks/useDocumentSetup';
import { useIncomingDuplicates, useSaveIncomingDocument } from '../hooks/useIncomingDocuments';
import { INCOMING_BASE } from '../incomingDocumentService';
import { CONFIDENTIALITY_LABEL, dayKey, formatDay, INCOMING_STATUS_LABEL, URGENCY_LABEL } from '../documentUi';
import type { DocumentConfidentiality, DocumentType, DocumentUrgency, IncomingDocument } from '../types';

const MAX_ATTACHMENTS = 20;
const URGENCIES = Object.keys(URGENCY_LABEL) as DocumentUrgency[];
const CONFIDENTIALITIES = Object.keys(CONFIDENTIALITY_LABEL) as DocumentConfidentiality[];

const schema = z
  .object({
    bookId: z.string().min(1, 'Chọn sổ văn bản đến.'),
    receivedDate: z.string().min(1, 'Chọn ngày đến.'),
    documentTypeId: z.string().min(1, 'Chọn loại văn bản.'),
    symbol: z.string().trim().min(1, 'Nhập số ký hiệu.').max(50, 'Tối đa 50 ký tự.'),
    issuingAuthority: z.string().trim().min(1, 'Nhập cơ quan ban hành.').max(250, 'Tối đa 250 ký tự.'),
    signerName: z.string().max(100, 'Tối đa 100 ký tự.'),
    signedDate: z.string().min(1, 'Chọn ngày ký.'),
    dueDate: z.string(),
    urgency: z.enum(['Normal', 'Urgent', 'VeryUrgent', 'Flash']),
    confidentiality: z.enum(['Normal', 'Confidential', 'Secret', 'TopSecret']),
    summary: z.string().trim().min(1, 'Nhập trích yếu.').max(1000, 'Tối đa 1.000 ký tự.'),
  })
  .superRefine((v, ctx) => {
    if (v.signedDate && v.receivedDate && v.signedDate > v.receivedDate)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['signedDate'], message: 'Ngày ký không được sau ngày đến.' });
    if (v.dueDate && v.receivedDate && v.dueDate < v.receivedDate)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueDate'], message: 'Hạn xử lý không được trước ngày đến.' });
  });
type FormValues = z.infer<typeof schema>;

const fromDocument = (d: IncomingDocument): FormValues => ({
  bookId: d.bookId,
  receivedDate: dayKey(d.receivedDate),
  documentTypeId: d.documentTypeId,
  symbol: d.symbol,
  issuingAuthority: d.issuingAuthority,
  signerName: d.signerName ?? '',
  signedDate: dayKey(d.signedDate),
  dueDate: dayKey(d.dueDate),
  urgency: d.urgency,
  confidentiality: d.confidentiality,
  summary: d.summary,
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null: vào sổ mới; có giá trị: sửa thông tin sổ (VT-I06). */
  existing: IncomingDocument | null;
  onSaved: (id: string) => void;
}

/**
 * Vào sổ văn bản đến (VT-I01) và sửa thông tin sổ (VT-I06). Số đến do máy chủ cấp khi lưu.
 * Trùng số ký hiệu + cơ quan ban hành trong năm (VT-I02): hiện danh sách văn bản trùng, phải xác nhận mới lưu được.
 */
export function IncomingDocumentFormDrawer({ isOpen, onClose, existing, onSaved }: Props) {
  const save = useSaveIncomingDocument();
  const books = useDocumentBooks(null, isOpen);
  const types = useDocumentTypes();
  const incomingBooks = useMemo(() => (books.data ?? []).filter((b) => b.kind === 'Incoming'), [books.data]);
  const multiEntity = new Set(incomingBooks.map((b) => b.legalEntityId)).size > 1;
  const defaultBook = incomingBooks.find((b) => b.isDefault) ?? incomingBooks[0];

  const empty = (): FormValues => ({
    bookId: defaultBook?.id ?? '',
    receivedDate: todayIso(),
    documentTypeId: '',
    symbol: '',
    issuingAuthority: '',
    signerName: '',
    signedDate: '',
    dueDate: '',
    urgency: 'Normal',
    confidentiality: 'Normal',
    summary: '',
  });

  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: empty() });
  const values = useWatch({ control }) as FormValues;
  const book = existing
    ? { id: existing.bookId, legalEntityId: existing.legalEntityId, name: existing.bookName, legalEntityName: existing.legalEntityName }
    : incomingBooks.find((b) => b.id === values.bookId);
  const legalEntityId = book?.legalEntityId ?? null;
  const uploads = useAttachmentUpload(INCOMING_BASE, legalEntityId);
  const [keptAttachmentIds, setKeptAttachmentIds] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    uploads.reset();
    setUploadErrors([]);
    setConfirmDuplicate(false);
    setKeptAttachmentIds(existing?.attachments.map((a) => a.id) ?? []);
    reset(existing ? fromDocument(existing) : empty());
  }, [isOpen, existing?.id, defaultBook?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kiểm trùng sau khi gõ xong 400ms.
  const [dupKey, setDupKey] = useState<{ legalEntityId: string; receivedDate: string; symbol: string; issuingAuthority: string; excludeId?: string } | null>(null);
  useEffect(() => {
    const symbol = (values.symbol ?? '').trim();
    const authority = (values.issuingAuthority ?? '').trim();
    const t = window.setTimeout(() => {
      setDupKey(
        isOpen && legalEntityId && symbol && authority && values.receivedDate
          ? { legalEntityId, receivedDate: values.receivedDate, symbol, issuingAuthority: authority, excludeId: existing?.id }
          : null,
      );
    }, 400);
    return () => window.clearTimeout(t);
  }, [isOpen, legalEntityId, values.symbol, values.issuingAuthority, values.receivedDate, existing?.id]);
  const duplicates = useIncomingDuplicates(dupKey);
  const duplicateList = duplicates.data ?? [];
  useEffect(() => setConfirmDuplicate(false), [dupKey?.symbol, dupKey?.issuingAuthority, dupKey?.legalEntityId]);

  // Loại đã ngừng dùng vẫn hiện khi sửa văn bản cũ thuộc loại đó.
  const typeOptions = useMemo(() => {
    const list: Pick<DocumentType, 'id' | 'name'>[] = (types.data ?? []).filter((t) => t.forIncoming);
    if (existing && !list.some((t) => t.id === existing.documentTypeId)) list.push({ id: existing.documentTypeId, name: existing.documentTypeName });
    return list.map((t) => ({ value: t.id, label: t.name }));
  }, [types.data, existing]);

  const existingFiles = (existing?.attachments ?? []).filter((a) => keptAttachmentIds.includes(a.id));
  const attachmentCount = existingFiles.length + uploads.items.length;
  const fileMissing = formState.isSubmitted && attachmentCount === 0;
  const needsConfirm = duplicateList.length > 0 && !confirmDuplicate;
  const blocked = save.isPending || uploads.isUploading || uploads.hasPending;
  const isDirty = formState.isDirty || uploads.items.length > 0 || keptAttachmentIds.length !== (existing?.attachments.length ?? 0);
  const year = existing?.year;

  const onSubmit = handleSubmit(async (v) => {
    if (attachmentCount === 0 || needsConfirm) return;
    try {
      const saved = await save.mutateAsync({
        id: existing?.id ?? null,
        payload: {
          bookId: v.bookId,
          receivedDate: v.receivedDate,
          documentTypeId: v.documentTypeId,
          symbol: v.symbol.trim(),
          summary: v.summary.trim(),
          issuingAuthority: v.issuingAuthority.trim(),
          signerName: v.signerName.trim() || null,
          signedDate: v.signedDate,
          dueDate: v.dueDate || null,
          urgency: v.urgency,
          confidentiality: v.confidentiality,
          attachmentIds: [...keptAttachmentIds, ...uploads.attachments.map((a) => a.id)],
          confirmDuplicate: duplicateList.length > 0 && confirmDuplicate,
          rowVersionBase64: existing?.rowVersionBase64 ?? null,
        },
      });
      onSaved(saved.id);
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi; trùng (DOCUMENT_DUPLICATE) thì danh sách trùng đã hiện bên dưới.
      void duplicates.refetch();
    }
  });

  const err = formState.errors;
  const noBook = !existing && books.isSuccess && incomingBooks.length === 0;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={existing ? `Sửa sổ: số đến ${existing.incomingNumber}/${existing.year}` : 'Vào sổ văn bản đến'}
      subtitle={existing ? 'Số đến và sổ không đổi. Mọi thay đổi được ghi lịch sử.' : 'Số đến tự cấp theo sổ khi lưu, đánh lại từ 1 mỗi năm.'}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending} disabled={blocked || noBook || needsConfirm}
            title={needsConfirm ? 'Xác nhận văn bản trùng trước khi lưu' : undefined}>
            {existing ? 'Lưu' : 'Vào sổ'}
          </Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        {noBook && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            Chưa có sổ văn bản đến đang dùng. Nhờ người quản trị tạo sổ ở Thiết lập Văn phòng số → Sổ văn bản.
          </p>
        )}

        <section className={FORM_SECTION} aria-label="Sổ">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
            {existing ? (
              <Input id="vbd-book" label="Sổ văn bản" value={multiEntity ? `${existing.bookName} · ${existing.legalEntityName}` : existing.bookName} disabled readOnly />
            ) : (
              <Controller name="bookId" control={control} render={({ field }) => (
                <CustomSelect
                  id="vbd-book"
                  label="Sổ văn bản"
                  required
                  value={field.value}
                  onChange={field.onChange}
                  options={incomingBooks.map((b) => ({ value: b.id, label: multiEntity ? `${b.name} · ${b.legalEntityName}` : b.name }))}
                  error={err.bookId?.message}
                />
              )} />
            )}
            <Controller name="receivedDate" control={control} render={({ field }) => (
              <DatePicker
                label="Ngày đến"
                required
                value={field.value}
                onChange={field.onChange}
                maxDate={year ? `${year}-12-31` : todayIso()}
                minDate={year ? `${year}-01-01` : undefined}
                error={err.receivedDate?.message}
              />
            )} />
          </div>
        </section>

        <section className={FORM_SECTION} aria-label="Thông tin văn bản">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
            <Controller name="documentTypeId" control={control} render={({ field }) => (
              <CustomSelect
                id="vbd-type"
                label="Loại văn bản"
                required
                searchable
                placeholder={types.isLoading ? 'Đang tải…' : 'Chọn loại'}
                value={field.value}
                onChange={field.onChange}
                options={typeOptions}
                error={err.documentTypeId?.message}
              />
            )} />
            <Input id="vbd-symbol" label="Số ký hiệu" required maxLength={50} autoComplete="off" placeholder="VD: 125/QĐ-UBND"
              error={err.symbol?.message} {...register('symbol')} />
            <div className="sm:col-span-2">
              <Input id="vbd-authority" label="Cơ quan ban hành" required maxLength={250} autoComplete="off"
                error={err.issuingAuthority?.message} {...register('issuingAuthority')} />
            </div>
            <Input id="vbd-signer" label="Người ký" maxLength={100} autoComplete="off" error={err.signerName?.message} {...register('signerName')} />
            <Controller name="signedDate" control={control} render={({ field }) => (
              <DatePicker label="Ngày ký" required value={field.value} onChange={field.onChange} maxDate={values.receivedDate || todayIso()}
                error={err.signedDate?.message} />
            )} />
          </div>

          <DuplicatePanel
            items={duplicateList}
            confirmed={confirmDuplicate}
            onConfirmChange={setConfirmDuplicate}
          />

          <Textarea id="vbd-summary" label="Trích yếu" required rows={3} maxLength={1000} error={err.summary?.message} {...register('summary')} />
        </section>

        <section className={FORM_SECTION} aria-label="Xử lý">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
            <Controller name="dueDate" control={control} render={({ field }) => (
              <DatePicker label="Hạn xử lý" isClearable value={field.value} onChange={field.onChange} minDate={values.receivedDate || undefined}
                error={err.dueDate?.message} />
            )} />
            <Controller name="confidentiality" control={control} render={({ field }) => (
              <CustomSelect
                id="vbd-confidentiality"
                label="Độ mật"
                value={field.value}
                onChange={(v) => field.onChange(v || 'Normal')}
                options={CONFIDENTIALITIES.map((c) => ({ value: c, label: CONFIDENTIALITY_LABEL[c] }))}
              />
            )} />
          </div>
          <Controller name="urgency" control={control} render={({ field }) => (
            <ChoiceButtons<DocumentUrgency>
              label="Độ khẩn"
              value={field.value}
              onChange={field.onChange}
              options={URGENCIES.map((u) => ({ value: u, label: URGENCY_LABEL[u] }))}
            />
          )} />
          {values.confidentiality && values.confidentiality !== 'Normal' && (
            <p className="text-xs text-muted-foreground">Văn bản mật: chỉ người có quyền xem văn bản mật mới mở được tệp; người khác chỉ thấy thông tin sổ.</p>
          )}
        </section>

        <section className={FORM_SECTION} aria-label="Tệp văn bản">
          {existingFiles.length > 0 && (
            <ul className="space-y-1" aria-label="Tệp đã đính kèm">
              {existingFiles.map((a) => (
                <li key={a.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 text-xs dark:border-slate-700">
                  <AttachmentIcon kind={a.kind} extension={a.extension} />
                  <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
                  <button type="button" className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Gỡ ${a.fileName}`}
                    onClick={() => setKeptAttachmentIds((ids) => ids.filter((id) => id !== a.id))}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AttachmentUploader
            items={uploads.items}
            addFiles={(files) => {
              const room = MAX_ATTACHMENTS - attachmentCount;
              const list = Array.from(files);
              const rejected = uploads.addFiles(list.slice(0, Math.max(0, room)));
              if (list.length > room) rejected.push(`Mỗi văn bản tối đa ${MAX_ATTACHMENTS} tệp.`);
              setUploadErrors(rejected);
              return rejected;
            }}
            retry={uploads.retry}
            remove={uploads.remove}
            disabled={!legalEntityId || attachmentCount >= MAX_ATTACHMENTS}
          />
          {fileMissing && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">Đính kèm ít nhất một tệp văn bản (bản scan hoặc tệp điện tử).</p>}
          {uploadErrors.map((e) => <p key={e} className="text-xs font-medium text-rose-600 dark:text-rose-400"><Paperclip className="mr-1 inline h-3 w-3" />{e}</p>)}
        </section>
      </form>
    </SideDrawer>
  );
}

/** Cảnh báo trùng (VT-I02): văn bản đã vào sổ, mở được ở tab mới; tích xác nhận mới lưu được. */
function DuplicatePanel({ items, confirmed, onConfirmChange }: {
  items: import('../types').IncomingDocumentDuplicate[];
  confirmed: boolean;
  onConfirmChange: (v: boolean) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div role="alert" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-[13px] dark:border-amber-800 dark:bg-amber-950/40">
      <p className="flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
        Đã có {items.length} văn bản cùng số ký hiệu và cơ quan ban hành trong năm
      </p>
      <ul className="space-y-1">
        {items.map((d) => (
          <li key={d.id} className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 tabular-nums font-medium">Số {d.incomingNumber}/{d.year}</span>
            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300" title={d.summary}>
              {formatDay(d.receivedDate)} · {d.bookName} · {INCOMING_STATUS_LABEL[d.status]}
            </span>
            <a href={`/eoffice/incoming?doc=${d.id}`} target="_blank" rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-0.5 text-sky-700 hover:underline dark:text-sky-400">
              Mở <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-center gap-2 text-slate-800 dark:text-slate-200">
        <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300" checked={confirmed} onChange={(e) => onConfirmChange(e.target.checked)} />
        Đã kiểm tra, đây là văn bản khác — vẫn vào sổ
      </label>
    </div>
  );
}
