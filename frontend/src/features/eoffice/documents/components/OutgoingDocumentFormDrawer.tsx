import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Paperclip, X } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, Input, SideDrawer, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FIELD_ERROR, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { AttachmentIcon, AttachmentUploader, useAttachmentUpload } from '../../files';
import { useDocumentBooks, useDocumentTypes } from '../hooks/useDocumentSetup';
import { OUTGOING_KEYS, useOutgoingOrgUnitOptions, useSaveOutgoingDocument } from '../hooks/useOutgoingDocuments';
import { OrgUnitMultiPicker } from './OrgUnitMultiPicker';
import { OUTGOING_BASE, outgoingDocumentService } from '../outgoingDocumentService';
import { BOOK_KIND_LABEL, CONFIDENTIALITY_LABEL, URGENCY_LABEL } from '../documentUi';
import { PersonPicker, type PickedPerson } from './PersonPicker';
import type { DocumentConfidentiality, DocumentType, DocumentUrgency, OutgoingDocument, OutgoingPeopleRole } from '../types';

const MAX_ATTACHMENTS = 20;
const MAX_RECIPIENTS = 200;
const MAX_RECIPIENT_UNITS = 50;
const URGENCIES = Object.keys(URGENCY_LABEL) as DocumentUrgency[];
const CONFIDENTIALITIES = Object.keys(CONFIDENTIALITY_LABEL) as DocumentConfidentiality[];

const schema = z.object({
  bookId: z.string().min(1, 'Chọn sổ.'),
  documentTypeId: z.string().min(1, 'Chọn loại văn bản.'),
  summary: z.string().trim().min(1, 'Nhập trích yếu.').max(1000, 'Tối đa 1.000 ký tự.'),
  content: z.string().max(4000, 'Tối đa 4.000 ký tự.'),
  externalRecipients: z.string().max(1000, 'Tối đa 1.000 ký tự.'),
  urgency: z.enum(['Normal', 'Urgent', 'VeryUrgent', 'Flash']),
  confidentiality: z.enum(['Normal', 'Confidential', 'Secret', 'TopSecret']),
});
type FormValues = z.infer<typeof schema>;

const toPicked = (p: { userId: string; fullName: string | null; employeeCode: string | null }): PickedPerson => ({
  userId: p.userId,
  fullName: p.fullName ?? '—',
  employeeCode: p.employeeCode,
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null: soạn mới; có giá trị: sửa dự thảo (Dự thảo / Bị trả lại). */
  existing: OutgoingDocument | null;
  onSaved: (id: string) => void;
}

/**
 * Soạn / sửa dự thảo văn bản đi hoặc nội bộ (EO-05, VT-O01). Lưu chưa gửi ai; gửi duyệt ở ngăn kéo chi tiết.
 * Sổ đi cần nơi nhận ngoài, sổ nội bộ cần người nhận trong hệ thống — máy chủ kiểm khi gửi.
 */
export function OutgoingDocumentFormDrawer({ isOpen, onClose, existing, onSaved }: Props) {
  const save = useSaveOutgoingDocument();
  const books = useDocumentBooks(null, isOpen);
  const types = useDocumentTypes();
  const draftBooks = useMemo(() => (books.data ?? []).filter((b) => b.kind !== 'Incoming'), [books.data]);
  const multiEntity = new Set(draftBooks.map((b) => b.legalEntityId)).size > 1;
  const defaultBook = draftBooks.find((b) => b.isDefault && b.kind === 'Outgoing') ?? draftBooks[0];

  const empty = (): FormValues => ({
    bookId: defaultBook?.id ?? '',
    documentTypeId: '',
    summary: '',
    content: '',
    externalRecipients: '',
    urgency: 'Normal',
    confidentiality: 'Normal',
  });
  const fromDocument = (d: OutgoingDocument): FormValues => ({
    bookId: d.bookId,
    documentTypeId: d.documentTypeId,
    summary: d.summary,
    content: d.content ?? '',
    externalRecipients: d.externalRecipients ?? '',
    urgency: d.urgency,
    confidentiality: d.confidentiality,
  });

  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: empty() });
  const values = useWatch({ control }) as FormValues;
  const book = existing
    ? { id: existing.bookId, legalEntityId: existing.legalEntityId, kind: existing.bookKind }
    : draftBooks.find((b) => b.id === values.bookId);
  const legalEntityId = book?.legalEntityId ?? null;
  const uploads = useAttachmentUpload(OUTGOING_BASE, legalEntityId);
  const [keptAttachmentIds, setKeptAttachmentIds] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [signer, setSigner] = useState<PickedPerson[]>([]);
  const [recipients, setRecipients] = useState<PickedPerson[]>([]);
  const [recipientUnits, setRecipientUnits] = useState<string[]>([]);
  const orgUnits = useOutgoingOrgUnitOptions(legalEntityId);
  const [peopleTouched, setPeopleTouched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    uploads.reset();
    setUploadErrors([]);
    setPeopleTouched(false);
    setKeptAttachmentIds(existing?.attachments.map((a) => a.id) ?? []);
    setSigner(existing ? [toPicked({ userId: existing.signerUserId, fullName: existing.signerName, employeeCode: null })] : []);
    setRecipients(existing?.recipients.filter((r) => !r.sourceOrgUnitId).map(toPicked) ?? []);
    setRecipientUnits(existing?.recipientUnits.map((u) => u.orgUnitId) ?? []);
    reset(existing ? fromDocument(existing) : empty());
  }, [isOpen, existing?.id, defaultBook?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Đổi sang pháp nhân khác: người đã chọn không còn hợp lệ.
  useEffect(() => {
    if (existing) return;
    setSigner([]);
    setRecipients([]);
    setRecipientUnits([]);
  }, [legalEntityId, existing]);

  const typeOptions = useMemo(() => {
    const list: Pick<DocumentType, 'id' | 'name'>[] = (types.data ?? []).filter((t) => t.forOutgoing);
    if (existing && !list.some((t) => t.id === existing.documentTypeId)) list.push({ id: existing.documentTypeId, name: existing.documentTypeName });
    return list.map((t) => ({ value: t.id, label: t.name }));
  }, [types.data, existing]);

  const people = (role: OutgoingPeopleRole) => ({
    queryKey: OUTGOING_KEYS.people(legalEntityId ?? '', role),
    fetcher: (search: string) => outgoingDocumentService.searchPeople(legalEntityId!, role, search),
  });

  const existingFiles = (existing?.attachments ?? []).filter((a) => keptAttachmentIds.includes(a.id));
  const attachmentCount = existingFiles.length + uploads.items.length;
  const blocked = save.isPending || uploads.isUploading || uploads.hasPending;
  const isDirty = formState.isDirty || peopleTouched || uploads.items.length > 0 || keptAttachmentIds.length !== (existing?.attachments.length ?? 0);
  const signerMissing = formState.isSubmitted && signer.length === 0;
  const isInternal = book?.kind === 'Internal';

  const onSubmit = handleSubmit(async (v) => {
    if (signer.length === 0) return;
    try {
      const saved = await save.mutateAsync({
        id: existing?.id ?? null,
        payload: {
          bookId: v.bookId,
          documentTypeId: v.documentTypeId,
          summary: v.summary.trim(),
          content: v.content.trim() || null,
          externalRecipients: v.externalRecipients.trim() || null,
          recipientUserIds: recipients.map((r) => r.userId),
          recipientOrgUnitIds: recipientUnits,
          signerUserId: signer[0].userId,
          urgency: v.urgency,
          confidentiality: v.confidentiality,
          attachmentIds: [...keptAttachmentIds, ...uploads.attachments.map((a) => a.id)],
          rowVersionBase64: existing?.rowVersionBase64 ?? null,
        },
      });
      onSaved(saved.id);
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi (kể cả 409).
    }
  });

  const err = formState.errors;
  const noBook = !existing && books.isSuccess && draftBooks.length === 0;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={existing ? 'Sửa dự thảo' : 'Soạn văn bản'}
      subtitle="Lưu dự thảo chưa gửi ai. Gửi duyệt ở màn chi tiết sau khi lưu."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={() => void onSubmit()} isLoading={save.isPending} disabled={blocked || noBook}>Lưu dự thảo</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} className="space-y-3" noValidate>
        <MutationErrorBanner error={save.error} onReloadLatest={() => { save.reset(); onClose(); }} />
        {noBook && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            Chưa có sổ văn bản đi hoặc nội bộ đang dùng. Nhờ người quản trị tạo sổ ở Thiết lập Văn phòng số → Sổ văn bản.
          </p>
        )}

        <section className={FORM_SECTION} aria-label="Thông tin văn bản">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
            {existing ? (
              <Input id="vbdi-book" label="Sổ" value={`${existing.bookName} · ${BOOK_KIND_LABEL[existing.bookKind]}`} disabled readOnly />
            ) : (
              <Controller name="bookId" control={control} render={({ field }) => (
                <CustomSelect
                  id="vbdi-book"
                  label="Sổ"
                  required
                  value={field.value}
                  onChange={field.onChange}
                  options={draftBooks.map((b) => ({
                    value: b.id,
                    label: [b.name, b.name.toLowerCase().includes(BOOK_KIND_LABEL[b.kind].toLowerCase()) ? null : BOOK_KIND_LABEL[b.kind],
                      multiEntity ? b.legalEntityName : null].filter(Boolean).join(' · '),
                  }))}
                  error={err.bookId?.message}
                />
              )} />
            )}
            <Controller name="documentTypeId" control={control} render={({ field }) => (
              <CustomSelect
                id="vbdi-type"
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
          </div>
          <Textarea id="vbdi-summary" label="Trích yếu" required rows={2} maxLength={1000} error={err.summary?.message} {...register('summary')} />
          <Textarea id="vbdi-content" label="Nội dung" rows={6} maxLength={4000} error={err.content?.message}
            placeholder="Nội dung văn bản, hoặc đính kèm tệp dự thảo bên dưới." {...register('content')} />
        </section>

        <section className={FORM_SECTION} aria-label="Người ký và nơi nhận">
          <PersonPicker
            {...people('Signer')}
            label="Người ký"
            required
            single
            value={signer}
            onChange={(p) => { setSigner(p); setPeopleTouched(true); }}
            disabled={!legalEntityId}
            error={signerMissing ? 'Chọn người ký.' : null}
          />
          {!isInternal && (
            <Textarea id="vbdi-external" label="Nơi nhận ngoài" rows={2} maxLength={1000} error={err.externalRecipients?.message}
              placeholder="VD: Sở Giáo dục và Đào tạo TP.HCM; Công ty ABC" {...register('externalRecipients')} />
          )}
          <PersonPicker
            {...people('Recipient')}
            label={isInternal ? 'Người nhận' : 'Người nhận trong hệ thống'}
            required={isInternal}
            value={recipients}
            onChange={(p) => { setRecipients(p); setPeopleTouched(true); }}
            max={MAX_RECIPIENTS}
            disabled={!legalEntityId}
          />
          {legalEntityId && (
            <OrgUnitMultiPicker
              label={isInternal ? 'Phòng ban nhận' : 'Phòng ban nhận trong hệ thống'}
              options={orgUnits.data ?? []}
              isLoading={orgUnits.isLoading}
              value={recipientUnits}
              knownNames={Object.fromEntries((existing?.recipientUnits ?? []).map((u) => [u.orgUnitId, u.name ?? '']))}
              onChange={(ids) => { setRecipientUnits(ids); setPeopleTouched(true); }}
              max={MAX_RECIPIENT_UNITS}
            />
          )}
        </section>

        <section className={FORM_SECTION} aria-label="Độ khẩn và độ mật">
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
            <Controller name="urgency" control={control} render={({ field }) => (
              <ChoiceButtons<DocumentUrgency>
                label="Độ khẩn"
                value={field.value}
                onChange={field.onChange}
                options={URGENCIES.map((u) => ({ value: u, label: URGENCY_LABEL[u] }))}
              />
            )} />
            <Controller name="confidentiality" control={control} render={({ field }) => (
              <CustomSelect
                id="vbdi-confidentiality"
                label="Độ mật"
                value={field.value}
                onChange={(v) => field.onChange(v || 'Normal')}
                options={CONFIDENTIALITIES.map((c) => ({ value: c, label: CONFIDENTIALITY_LABEL[c] }))}
              />
            )} />
          </div>
        </section>

        <section className={FORM_SECTION} aria-label="Tệp dự thảo">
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
          {uploadErrors.map((e) => <p key={e} className={FIELD_ERROR}><Paperclip className="mr-1 inline h-3 w-3" />{e}</p>)}
        </section>
      </form>
    </SideDrawer>
  );
}
