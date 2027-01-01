import { FileArchive, FileImage, FileSpreadsheet, FileText, FileVideo, File as FileIcon, Presentation } from 'lucide-react';
import type { EOfficeFileKind } from '../types';

/** Biểu tượng theo nhóm tệp và đuôi (Word / Excel / PowerPoint khác nhau). */
export function AttachmentIcon({ kind, extension, className = 'h-5 w-5' }: { kind: EOfficeFileKind; extension: string; className?: string }) {
  const ext = extension.replace('.', '').toLowerCase();
  if (kind === 'Image') return <FileImage className={`${className} text-sky-600`} aria-hidden />;
  if (kind === 'Video') return <FileVideo className={`${className} text-violet-600`} aria-hidden />;
  if (kind === 'Pdf') return <FileText className={`${className} text-red-600`} aria-hidden />;
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return <FileSpreadsheet className={`${className} text-emerald-600`} aria-hidden />;
  if (['ppt', 'pptx', 'odp'].includes(ext)) return <Presentation className={`${className} text-orange-600`} aria-hidden />;
  if (kind === 'Office') return <FileText className={`${className} text-blue-600`} aria-hidden />;
  if (['zip', 'rar', '7z'].includes(ext)) return <FileArchive className={`${className} text-amber-600`} aria-hidden />;
  return <FileIcon className={`${className} text-muted-foreground`} aria-hidden />;
}
