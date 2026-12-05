import type { EmployeeLegal, LegalContract, LegalPackage } from './api';

/**
 * Chọn văn bản làm căn cứ cho một mức lương (mục 6.3) — cùng quy tắc với backend
 * (HrmLegalService.LinkPackageSourceAsync): HĐ cùng quan hệ lao động, chưa hủy, có hiệu lực trong khoảng áp dụng mức lương.
 */
export interface SourceOption {
  key: string;
  contractId: string;
  amendmentId: string | null;
  contractNumber: string;
  amendmentNumber: string | null;
  /** Ngày văn bản bắt đầu có hiệu lực (phụ lục: ngày hiệu lực phụ lục). */
  from: string;
  to: string | null;
  title: string;
  disabled: boolean;
}

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);

/** Mọi HĐ của nhân sự trên tab Pháp lý (đang hiệu lực, kế tiếp, chưa ký, trước đây). */
export const allContracts = (legal: EmployeeLegal): LegalContract[] => [
  ...(legal.currentContract ? [legal.currentContract] : []),
  ...legal.upcomingContracts,
  ...legal.unsignedContracts,
  ...legal.previousContracts,
];

/** Hai khoảng ngày [aFrom, aTo] và [bFrom, bTo] có chung ít nhất một ngày (null = không thời hạn). */
export const overlaps = (aFrom: string, aTo: string | null, bFrom: string, bTo: string | null) =>
  !(aFrom > (bTo ?? '9999-12-31') || (aTo ?? '9999-12-31') < bFrom);

export function sourceOptions(legal: EmployeeLegal, pkg: LegalPackage): SourceOption[] {
  const pkgFrom = day(pkg.effectiveFrom)!;
  const pkgTo = day(pkg.effectiveTo);
  const options: SourceOption[] = [];
  for (const c of allContracts(legal)
    .filter((c) => c.employmentId === pkg.employmentId && c.status !== 'Cancelled' && c.displayStatus !== 'Cancelled')
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))) {
    const cFrom = day(c.effectiveFrom)!;
    const cTo = day(c.effectiveTo);
    options.push({
      key: c.id, contractId: c.id, amendmentId: null, contractNumber: c.contractNumber, amendmentNumber: null,
      from: cFrom, to: cTo, title: c.contractTypeName, disabled: !overlaps(cFrom, cTo, pkgFrom, pkgTo),
    });
    for (const a of c.amendments.filter((a) => a.status !== 'Cancelled')) {
      const aFrom = day(a.effectiveFrom)!;
      options.push({
        key: `${c.id}:${a.id}`, contractId: c.id, amendmentId: a.id, contractNumber: c.contractNumber, amendmentNumber: a.amendmentNumber,
        from: aFrom, to: cTo, title: a.amendmentTypeName ?? a.contentSummary, disabled: !overlaps(aFrom, cTo, pkgFrom, pkgTo),
      });
    }
  }
  return options;
}

/** Gợi ý: phụ lục có hiệu lực đúng ngày bắt đầu mức lương, nếu không thì HĐ đang hiệu lực vào ngày đó. */
export function suggestSource(options: SourceOption[], pkg: LegalPackage): string | null {
  const from = day(pkg.effectiveFrom)!;
  const usable = options.filter((o) => !o.disabled);
  return (
    usable.find((o) => o.amendmentId && o.from === from)?.key
    ?? usable.find((o) => !o.amendmentId && o.from <= from && (o.to ?? '9999-12-31') >= from)?.key
    ?? null
  );
}

export const currentSourceKey = (pkg: LegalPackage) =>
  pkg.sourceContractId ? (pkg.sourceAmendmentId ? `${pkg.sourceContractId}:${pkg.sourceAmendmentId}` : pkg.sourceContractId) : null;
