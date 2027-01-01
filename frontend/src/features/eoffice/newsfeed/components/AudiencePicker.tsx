import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ChoiceButtons, SearchInput } from '@/components/common';
import { FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import { AUDIENCE_LABEL } from '../newsfeedUi';
import type { NewsfeedAudienceOption, NewsfeedAudienceType } from '../types';

interface Props {
  type: NewsfeedAudienceType;
  targetIds: string[];
  options: NewsfeedAudienceOption[];
  onChange: (type: NewsfeedAudienceType, targetIds: string[]) => void;
  disabled?: boolean;
  error?: string;
  isLoading?: boolean;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Đối tượng xem (BT-F03): toàn SHD, theo pháp nhân, hoặc theo phòng ban (gồm cả phòng con). */
export function AudiencePicker({ type, targetIds, options, onChange, disabled, error, isLoading }: Props) {
  const [search, setSearch] = useState('');
  const kind = type === 'OrgUnit' ? 'OrgUnit' : 'LegalEntity';
  const legalEntityNames = useMemo(
    () => new Map(options.filter((o) => o.kind === 'LegalEntity').map((o) => [o.id, o.name])),
    [options],
  );
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const candidates = useMemo(() => {
    const q = fold(search.trim());
    return options
      .filter((o) => o.kind === kind && !targetIds.includes(o.id))
      .filter((o) => !q || fold(`${o.name} ${o.legalEntityId ? legalEntityNames.get(o.legalEntityId) ?? '' : ''}`).includes(q))
      .slice(0, 50);
  }, [options, kind, targetIds, search, legalEntityNames]);

  const label = (o: NewsfeedAudienceOption) =>
    o.kind === 'OrgUnit' && o.legalEntityId ? `${o.name} · ${legalEntityNames.get(o.legalEntityId) ?? ''}` : o.name;

  return (
    <div className="space-y-2">
      <ChoiceButtons<NewsfeedAudienceType>
        label="Ai được xem"
        required
        value={type}
        disabled={disabled}
        options={(['All', 'LegalEntity', 'OrgUnit'] as const).map((v) => ({ value: v, label: AUDIENCE_LABEL[v] }))}
        onChange={(v) => onChange(v, [])}
      />
      {type !== 'All' && (
        <div>
          <span className={FIELD_LABEL}>{type === 'OrgUnit' ? 'Phòng ban (gồm cả phòng con)' : 'Pháp nhân'}</span>
          {targetIds.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1">
              {targetIds.map((id) => {
                const o = byId.get(id);
                return (
                  <span key={id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                    <span className="truncate">{o ? label(o) : 'Đơn vị không còn hiệu lực'}</span>
                    {!disabled && (
                      <button type="button" aria-label={`Bỏ ${o?.name ?? 'đơn vị'}`} className="shrink-0 hover:text-rose-600"
                        onClick={() => onChange(type, targetIds.filter((x) => x !== id))}>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}
          {!disabled && (
            <>
              <SearchInput size="md" value={search} onChange={setSearch} onClear={() => setSearch('')}
                placeholder={type === 'OrgUnit' ? 'Tìm phòng ban…' : 'Tìm pháp nhân…'} aria-label="Tìm đơn vị nhận bài" />
              <ul className="mt-1 max-h-44 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-800" role="listbox" aria-label="Đơn vị có thể chọn">
                {isLoading && <li className="px-3 py-2 text-xs text-slate-500">Đang tải…</li>}
                {!isLoading && candidates.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">Không có đơn vị phù hợp.</li>}
                {candidates.map((o) => (
                  <li key={o.id}>
                    <button type="button" role="option" aria-selected={false}
                      className="block w-full truncate px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                      onClick={() => onChange(type, [...targetIds, o.id])}>
                      {label(o)}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {error && <p className={FIELD_ERROR}>{error}</p>}
    </div>
  );
}
