import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { studentChecklistService } from '../service';
import { STUDENT_DIRECTORY_QUERY_KEY } from '../../studentDirectory/hooks/useStudentDirectory';

export interface FunnelFilterPatch {
  dataQualityFilter?: string;
  hasProcessingStaff?: boolean;
  dossierMilestoneItemId?: string;
  trainingStatusItemId?: string;
  visaResult?: string;
}

interface Props {
  legalEntityId?: string;
  businessUnitId?: string;
  branchId?: string;
  activeMilestoneId?: string;
  onApplyFilter: (patch: FunnelFilterPatch) => void;
  /** Điều khiển từ trang: thu gọn = chỉ một dòng chip cảnh báo (màn hình thấp). */
  expanded?: boolean;
  onToggleExpanded?: () => void;
}

/** Số liệu phễu dùng chung (cùng query key => không gọi API hai lần khi trang và panel cùng dùng). */
export const useDossierFunnel = (legalEntityId?: string, businessUnitId?: string, branchId?: string) =>
  useQuery({
    // Thuộc nhóm key danh bạ => tự làm mới sau khi lưu hồ sơ, chuyển mốc, áp checklist.
    queryKey: [...STUDENT_DIRECTORY_QUERY_KEY, 'dossier-funnel', legalEntityId ?? null, businessUnitId ?? null, branchId ?? null],
    queryFn: () => studentChecklistService.getFunnel({ legalEntityId, businessUnitId, branchId }),
    staleTime: 60 * 1000,
  });

/** Phễu hồ sơ theo 13 mốc + chỉ số cảnh báo (thay sheet Dashboard trên Excel SHD). */
export const DossierFunnelPanel: React.FC<Props> = ({ legalEntityId, businessUnitId, branchId, activeMilestoneId, onApplyFilter, expanded, onToggleExpanded }) => {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const collapsed = expanded === undefined ? localCollapsed : !expanded;
  const toggle = () => (onToggleExpanded ? onToggleExpanded() : setLocalCollapsed((c) => !c));
  const { data, isLoading, isError } = useDossierFunnel(legalEntityId, businessUnitId, branchId);

  if (isError) return null;

  const s = data?.summary;
  const milestones = data?.milestones ?? [];
  const maxCount = Math.max(1, ...milestones.map((m) => m.studentCount));

  // Cảnh báo (quá hạn, đến hạn, giấy tờ hết hạn, chưa checklist, chưa cán bộ) nằm ở các chip chế độ xem;
  // visa / xuất cảnh nằm ở thẻ KPI — khung này chỉ còn phễu 13 mốc trên MỘT dải gọn (không lặp số liệu).
  return (
    <section className="mb-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60" aria-label="Phễu tiến độ hồ sơ">
      <div className="flex items-center gap-2 px-2.5 py-1.5 min-w-0">
        <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Tiến độ hồ sơ{s ? ` · ${s.totalStudents}` : ''}
        </span>
        {!collapsed && (
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto scrollbar-none [scrollbar-width:none]" role="list" aria-label="Số học viên theo mốc">
            {isLoading
              ? Array.from({ length: 14 }).map((_, i) => <span key={i} className="h-8 min-w-[64px] flex-1 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />)
              : milestones.map((m) => {
                  const active = m.itemId && m.itemId === activeMilestoneId;
                  const empty = m.studentCount === 0;
                  return (
                    <button key={m.code} type="button" role="listitem" disabled={!m.itemId}
                      onClick={() => m.itemId && onApplyFilter({ dossierMilestoneItemId: active ? undefined : m.itemId })}
                      title={`${m.displayOrder > 0 ? `${m.displayOrder}. ` : ''}${m.name}: ${m.studentCount} học viên${m.itemId ? ' — nhấn để lọc' : ''}`}
                      className={`relative flex min-w-[64px] flex-1 flex-col justify-center overflow-hidden rounded-md border px-1.5 py-0.5 text-left ${
                        active ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40' : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      } ${empty && !active ? 'opacity-60' : ''}`}>
                      <span className="truncate text-[10px] leading-3 text-slate-500 dark:text-slate-400">
                        {m.displayOrder > 0 ? `${m.displayOrder}. ` : ''}{m.name}
                      </span>
                      <span className="text-xs font-bold leading-4 tabular-nums text-slate-900 dark:text-slate-100">{m.studentCount}</span>
                      <span aria-hidden="true" className={`absolute bottom-0 left-0 h-0.5 ${m.itemId ? 'bg-sky-500' : 'bg-slate-400'}`}
                        style={{ width: `${(m.studentCount / maxCount) * 100}%` }} />
                    </button>
                  );
                })}
          </div>
        )}
        {collapsed && <span className="flex-1" />}
        <button type="button" onClick={toggle} aria-expanded={!collapsed}
          className="shrink-0 inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
          title={collapsed ? 'Mở phễu 13 mốc' : 'Thu gọn Tổng quan'}>
          {collapsed ? <>13 mốc <ChevronDown className="w-3.5 h-3.5" /></> : <ChevronUp className="w-3.5 h-3.5" />}
          <span className="sr-only">{collapsed ? 'Mở' : 'Thu gọn'}</span>
        </button>
      </div>
    </section>
  );
};
