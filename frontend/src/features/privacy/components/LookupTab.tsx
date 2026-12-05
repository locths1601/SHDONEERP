import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, History, Lock, Search, SearchX, UserRound } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { EmptyState } from '@/components/common/EmptyState';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { useHasPermission } from '@/hooks/usePermission';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import {
  captureMethodLabel,
  channelLabel,
  detectContactType,
  evidenceNote,
  getConsentActionMeta,
  normalizeLookupValue,
  sortEventsNewestFirst,
  subjectsFromEvents,
  subjectTypeLabel,
} from '../helpers';
import { useConsentLookup, useExportConsentEvidence } from '../hooks';
import { PRIVACY_PERMISSIONS, type ConsentEventDto, type ContactPointType } from '../types';
import { ConsentActionBadge, ConsentStatusBadge, MiniTable, Panel, Td, Th } from './PrivacyUi';

const TYPE_OPTIONS: { value: ContactPointType; label: string }[] = [
  { value: 'Phone', label: 'Điện thoại' },
  { value: 'Email', label: 'Email' },
];

/** Tab "Tra cứu" — trạng thái đồng ý hiện hành + lịch sử sự kiện theo SĐT / email (privacy.consent.admin). */
export const LookupTab: React.FC = () => {
  const canExport = useHasPermission(PRIVACY_PERMISSIONS.export);
  const [params, setParams] = useSearchParams();
  const urlType = (params.get('lt') as ContactPointType | null) ?? null;
  const urlValue = params.get('lv') ?? '';
  const [type, setType] = useState<ContactPointType>(urlType ?? 'Phone');
  const [text, setText] = useState(urlValue);
  const [inputError, setInputError] = useState<string | null>(null);
  const q = useConsentLookup(urlType, urlValue);
  const exportM = useExportConsentEvidence();
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    setText(urlValue);
    if (urlType) setType(urlType);
  }, [urlType, urlValue]);

  const search = () => {
    const raw = text.trim();
    if (!raw) return setInputError('Nhập số điện thoại hoặc email.');
    const detected = detectContactType(raw);
    const t = detected ?? type;
    if (t === 'Email' && detected !== 'Email') return setInputError('Email chưa đúng định dạng.');
    if (t === 'Phone' && detected !== 'Phone') return setInputError('Số điện thoại chưa đúng định dạng.');
    setInputError(null);
    setType(t);
    const next = new URLSearchParams(params);
    next.set('lt', t);
    next.set('lv', normalizeLookupValue(t, raw));
    setParams(next, { replace: true });
    if (urlType === t && urlValue === normalizeLookupValue(t, raw)) void q.refetch();
  };

  const data = q.data;
  const events = useMemo(() => sortEventsNewestFirst(data?.events ?? []), [data]);
  const subjects = useMemo(() => subjectsFromEvents(events), [events]);
  const states = useMemo(
    () => [...(data?.states ?? [])].sort((a, b) => a.purposeCode.localeCompare(b.purposeCode) || (a.channel ?? '').localeCompare(b.channel ?? '') || (a.brandCode ?? '').localeCompare(b.brandCode ?? '')),
    [data]
  );

  const doExport = async (subjectType: string, subjectId: string, label: string) => {
    setExporting(subjectId);
    try {
      await exportM.mutateAsync({ subjectType, subjectId, label });
    } catch {
      /* toast trong hook */
    } finally {
      setExporting(null);
    }
  };

  const eventColumns: Column<ConsentEventDto>[] = [
    {
      key: 'at',
      header: 'Thời điểm',
      width: '140px',
      stickyLeft: true,
      filterType: 'datetime',
      accessorFn: (e) => e.occurredAtUtc,
      render: (e) => <span className="tabular-nums text-[13px]">{formatDateTimeVi(e.occurredAtUtc)}</span>,
    },
    {
      key: 'subject',
      header: 'Chủ thể',
      minWidth: '160px',
      groupable: true,
      accessorFn: (e) => e.subjectName ?? '',
      render: (e) => (
        <div className="leading-tight min-w-0">
          <div className="text-[13px] truncate">{e.subjectName || '—'}</div>
          <div className="text-[11px] text-slate-500">{subjectTypeLabel(e.subjectType)}</div>
        </div>
      ),
    },
    {
      key: 'purpose',
      header: 'Mục đích',
      minWidth: '160px',
      groupable: true,
      accessorFn: (e) => e.purposeName ?? e.purposeCode,
      render: (e) => (
        <div className="leading-tight min-w-0">
          <div className="text-[13px] truncate">{e.purposeName ?? e.purposeCode}</div>
          <div className="text-[11px] text-slate-500 font-mono">{e.purposeCode}</div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Hành động',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => getConsentActionMeta(e.action).label,
      render: (e) => <ConsentActionBadge action={e.action} />,
    },
    {
      key: 'channel',
      header: 'Kênh',
      width: '100px',
      accessorFn: (e) => channelLabel(e.channel),
      render: (e) => <span className="text-[13px]">{channelLabel(e.channel)}</span>,
    },
    {
      key: 'brand',
      header: 'Thương hiệu',
      width: '100px',
      accessorFn: (e) => e.brandCode ?? '',
      render: (e) => (e.brandCode ? <span className="font-mono text-xs">{e.brandCode}</span> : <span className="text-[13px] text-slate-400">—</span>),
    },
    {
      key: 'method',
      header: 'Cách thu thập',
      width: '140px',
      groupable: true,
      accessorFn: (e) => captureMethodLabel(e.captureMethod),
      render: (e) => (
        <div className="leading-tight min-w-0">
          <div className="text-[13px] truncate">{captureMethodLabel(e.captureMethod)}</div>
          {e.evidenceStrength === 'Low' && <div className="text-[11px] text-amber-700 dark:text-amber-300">Bằng chứng yếu</div>}
        </div>
      ),
    },
    {
      key: 'notice',
      header: 'Thông báo',
      width: '130px',
      accessorFn: (e) => (e.privacyNoticeCode ? `${e.privacyNoticeCode} v${e.privacyNoticeVersion ?? ''}` : ''),
      render: (e) =>
        e.privacyNoticeCode ? (
          <span className="font-mono text-xs">
            {e.privacyNoticeCode} v{e.privacyNoticeVersion}
          </span>
        ) : (
          <span className="text-[13px] text-slate-400">—</span>
        ),
    },
    {
      key: 'guardian',
      header: 'Người giám hộ',
      width: '140px',
      accessorFn: (e) => e.guardianName ?? '',
      render: (e) => <span className="text-[13px] truncate block">{e.guardianName || '—'}</span>,
    },
    {
      key: 'evidence',
      header: 'Bằng chứng',
      minWidth: '180px',
      accessorFn: (e) => evidenceNote(e.evidenceJson) ?? (e.evidenceDocumentId ? 'Có tệp đính kèm' : ''),
      render: (e) => {
        const note = evidenceNote(e.evidenceJson);
        return (
          <span className="text-[13px] truncate block" title={note ?? undefined}>
            {note ?? (e.evidenceDocumentId ? 'Có tệp đính kèm' : <span className="text-slate-400">—</span>)}
          </span>
        );
      },
    },
    {
      key: 'by',
      header: 'Người ghi nhận',
      width: '150px',
      accessorFn: (e) => e.capturedByName ?? '',
      render: (e) => <span className="text-[13px] truncate block">{e.capturedByName || 'Hệ thống'}</span>,
    },
  ];

  const toolbar = (
    <div className="flex items-center gap-2 flex-nowrap min-w-0 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 short:py-1">
      <ChoiceButtons<ContactPointType> ariaLabel="Loại điểm liên lạc" size="sm" value={type} options={TYPE_OPTIONS} onChange={setType} className="shrink-0" />
      <form
        className="flex items-center gap-2 flex-1 min-w-0"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <div className="flex-1 min-w-0 max-w-md">
          <Input
            aria-label={type === 'Email' ? 'Email cần tra cứu' : 'Số điện thoại cần tra cứu'}
            controlSize="sm"
            value={text}
            onChange={(e) => {
              setInputError(null);
              setText(e.target.value);
            }}
            placeholder={type === 'Email' ? 'ten@example.com' : '0912 345 678'}
            inputMode={type === 'Email' ? 'email' : 'tel'}
            title={inputError ?? undefined}
            className={inputError ? 'border-rose-400 dark:border-rose-700' : undefined}
          />
        </div>
        <Button type="submit" size="sm" icon={Search} loading={q.isFetching && Boolean(urlValue)} className="shrink-0" aria-label="Tra cứu">
          <span className="hidden sm:inline">Tra cứu</span>
        </Button>
      </form>
      {inputError && <span className="hidden md:inline text-xs text-rose-600 dark:text-rose-400 truncate shrink min-w-0">{inputError}</span>}
      <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-slate-500 shrink-0 ml-auto" title="Sổ đồng ý chỉ ghi thêm — sự kiện không sửa / xóa được">
        <Lock className="w-3 h-3" /> Sự kiện đồng ý không sửa/xóa được
      </span>
    </div>
  );

  let body: React.ReactNode;
  if (!urlValue) {
    body = (
      <EmptyState
        icon={<Search className="w-6 h-6" />}
        title="Tra cứu đồng ý theo số điện thoại hoặc email"
        description="Xem trạng thái đồng ý hiện hành theo từng mục đích / kênh và toàn bộ lịch sử sự kiện của điểm liên lạc."
      />
    );
  } else if (q.isLoading) {
    body = <BlockSkeleton blocks={3} />;
  } else if (q.isError) {
    body = (
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <QueryErrorState error={q.error} onRetry={() => q.refetch()} title="Không tra cứu được" />
      </div>
    );
  } else if (!data || (!data.contactPointId && events.length === 0 && states.length === 0)) {
    body = (
      <EmptyState
        icon={<SearchX className="w-6 h-6" />}
        title="Chưa có dữ liệu đồng ý"
        description={`Không có sự kiện đồng ý nào cho ${urlType === 'Email' ? 'email' : 'số điện thoại'} ${urlValue}. Trạng thái được coi là "Chưa rõ" — không phải đồng ý.`}
      />
    );
  } else {
    body = (
      <div className="space-y-3 min-w-0">
        <p className="xl:hidden flex items-center gap-1.5 text-[11px] text-slate-500" title="Sổ đồng ý chỉ ghi thêm — sự kiện không sửa / xóa được">
          <Lock className="w-3 h-3 shrink-0" /> <span className="truncate">Sự kiện đồng ý không sửa/xóa được (chỉ ghi thêm).</span>
        </p>
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 min-w-0">
          <Panel title="Trạng thái hiện hành" meta={`${states.length} dòng`}>
            {states.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-500">Chưa có trạng thái — mọi mục đích đang "Chưa rõ".</p>
            ) : (
              <MiniTable className="max-h-[320px] short:max-h-[240px] overflow-y-auto">
                <thead>
                  <tr>
                    <Th>Mục đích</Th>
                    <Th>Kênh</Th>
                    <Th>Thương hiệu</Th>
                    <Th>Trạng thái</Th>
                    <Th align="right">Cập nhật</Th>
                  </tr>
                </thead>
                <tbody>
                  {states.map((s) => (
                    <tr key={`${s.purposeCode}|${s.channel ?? ''}|${s.brandCode ?? ''}`}>
                      <Td>
                        <div className="leading-tight min-w-0">
                          <div className="truncate">{s.purposeName ?? s.purposeCode}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{s.purposeCode}</div>
                        </div>
                      </Td>
                      <Td>{channelLabel(s.channel)}</Td>
                      <Td>{s.brandCode ? <span className="font-mono text-xs">{s.brandCode}</span> : <span className="text-slate-400">—</span>}</Td>
                      <Td>
                        <ConsentStatusBadge status={s.status} />
                      </Td>
                      <Td align="right" className="whitespace-nowrap">
                        {formatDateTimeVi(s.lastEventAtUtc)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </MiniTable>
            )}
          </Panel>
          <Panel title="Chủ thể liên quan" meta={`${subjects.length}`}>
            {subjects.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-500">Chưa có chủ thể nào.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[320px] short:max-h-[240px] overflow-y-auto">
                {subjects.map((s) => {
                  const label = s.subjectName || subjectTypeLabel(s.subjectType);
                  return (
                    <li key={`${s.subjectType}|${s.subjectId}`} className="flex items-center gap-2 px-3 py-2 short:py-1.5 min-w-0">
                      <UserRound className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="text-[13px] font-medium truncate">{s.subjectName || '—'}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {subjectTypeLabel(s.subjectType)} · <span className="tabular-nums">{s.eventCount}</span> sự kiện · {formatDateTimeVi(s.lastEventAtUtc)}
                        </div>
                      </div>
                      {canExport ? (
                        <Button
                          size="xs"
                          variant="outline"
                          icon={Download}
                          loading={exporting === s.subjectId}
                          disabled={exporting !== null && exporting !== s.subjectId}
                          onClick={() => void doExport(s.subjectType, s.subjectId, label)}
                          title={`Xuất bằng chứng đồng ý của ${label} (JSON)`}
                          aria-label={`Xuất bằng chứng đồng ý của ${label}`}
                          className="shrink-0"
                        >
                          <span className="hidden sm:inline">Xuất bằng chứng</span>
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0" title="Cần quyền privacy.consent.export">
                          Không có quyền xuất
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-1.5 min-w-0">
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-100">
            <History className="w-4 h-4 text-slate-400" /> Lịch sử sự kiện <span className="font-normal text-xs text-slate-500 tabular-nums">({events.length})</span>
          </h3>
          <DataGrid<ConsentEventDto>
            gridStorageKey="privacy_consent_events"
            columns={eventColumns}
            data={events}
            rowKey={(e) => e.id}
            enableToolbar={false}
            pageSize={50}
            emptyIcon={<History className="w-6 h-6" />}
            emptyTitle="Chưa có sự kiện"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 min-w-0">
      {toolbar}
      {body}
    </div>
  );
};
