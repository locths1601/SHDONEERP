import React, { useState } from 'react';
import { Link2, Plus, Star, Trash2, UserRound } from 'lucide-react';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Button } from '@/components/common/Button';
import { cn } from '@/lib/utils';
import { useRelationTypes } from '../hooks';
import { ROLE_LABELS, type RelationRole, type TaskRelation } from '../types';
import { EntityPicker } from './EntityPicker';

interface RelationEditorProps {
  value: TaskRelation[];
  onChange: (next: TaskRelation[]) => void;
  disabled?: boolean;
}

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as RelationRole[]).map((r) => ({ value: r, label: ROLE_LABELS[r] }));

const roleIcon = (role: RelationRole) =>
  role === 'PrimaryContact' ? (
    <Star className="w-3.5 h-3.5 text-amber-500" aria-hidden />
  ) : role === 'SecondaryContact' ? (
    <UserRound className="w-3.5 h-3.5 text-sky-500" aria-hidden />
  ) : (
    <Link2 className="w-3.5 h-3.5 text-slate-400" aria-hidden />
  );

/**
 * Khai báo đầu mối chính / phụ và liên kết thực thể (tuỳ chọn) cho công việc.
 * Loại thực thể lấy từ danh mục Task_RelationEntityTypes — mở rộng không cần sửa giao diện.
 */
export const RelationEditor: React.FC<RelationEditorProps> = ({ value, onChange, disabled }) => {
  const { data: types = [] } = useRelationTypes();
  const [role, setRole] = useState<RelationRole>(value.some((r) => r.role === 'PrimaryContact') ? 'SecondaryContact' : 'PrimaryContact');
  const [entityType, setEntityType] = useState('STUDENT');
  const [freeName, setFreeName] = useState('');
  const [freeCode, setFreeCode] = useState('');

  const type = types.find((t) => t.code === entityType);
  const availableTypes = types.filter((t) => role === 'Related' || t.canBeContact);
  const hasPrimary = value.some((r) => r.role === 'PrimaryContact');

  const add = (rel: TaskRelation) => {
    if (value.some((r) => r.entityType === rel.entityType && (rel.entityId ? r.entityId === rel.entityId : r.displayName === rel.displayName))) return;
    const next = rel.role === 'PrimaryContact'
      ? [...value.map((r) => (r.role === 'PrimaryContact' ? { ...r, role: 'SecondaryContact' as RelationRole } : r)), rel]
      : [...value, rel];
    onChange(next);
    setFreeName('');
    setFreeCode('');
    if (rel.role === 'PrimaryContact') setRole('SecondaryContact');
  };

  const sorted = [...value].sort((a, b) => ROLE_OPTIONS.findIndex((o) => o.value === a.role) - ROLE_OPTIONS.findIndex((o) => o.value === b.role));

  return (
    <div className="space-y-2.5">
      {sorted.length === 0 ? (
        <p className="text-xs text-slate-500">
          Chưa có đầu mối. Đầu mối có thể là nhân viên, phòng ban, đối tác, học viên, hồ sơ… — giúp biết công việc này làm với ai, về việc gì.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          {sorted.map((r) => (
            <li key={`${r.entityType}-${r.entityId ?? r.displayName}`} className="flex items-center gap-2 px-3 py-2 min-w-0">
              {roleIcon(r.role)}
              <div className="flex-1 min-w-0">
                <div className="text-sm truncate" title={r.displayName}>
                  {r.displayName}
                  {r.referenceCode && <span className="ml-1.5 text-xs text-slate-400">{r.referenceCode}</span>}
                </div>
                <div className="text-[11px] text-slate-500">
                  {ROLE_LABELS[r.role]} · {types.find((t) => t.code === r.entityType)?.name ?? r.entityTypeName ?? r.entityType}
                </div>
              </div>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Bỏ ${r.displayName}`}
                  title="Bỏ đầu mối"
                  className="p-1 text-slate-400 hover:text-red-600"
                  onClick={() => onChange(value.filter((x) => x !== r))}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!disabled && (
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <CustomSelect
              size="sm"
              ariaLabel="Vai trò đầu mối"
              options={ROLE_OPTIONS.map((o) => ({ ...o, label: o.value === 'PrimaryContact' && hasPrimary ? `${o.label} (thay thế)` : o.label }))}
              value={role}
              onChange={(v) => {
                setRole(v as RelationRole);
                if (v !== 'Related' && !types.find((t) => t.code === entityType)?.canBeContact) setEntityType('STUDENT');
              }}
            />
            <CustomSelect
              size="sm"
              ariaLabel="Loại đầu mối"
              searchable
              options={availableTypes.map((t) => ({ value: t.code, label: t.name, sublabel: t.hasLookup ? undefined : 'Nhập tự do' }))}
              value={entityType}
              onChange={(v) => setEntityType(v)}
            />
          </div>
          {type?.hasLookup ? (
            <EntityPicker
              key={entityType}
              entityType={entityType}
              placeholder={`Tìm ${type.name.toLowerCase()}…`}
              onChange={(v) => v && add({ role, entityType, entityId: v.id, displayName: v.name, referenceCode: v.code ?? null })}
            />
          ) : (
            <div className="flex gap-2">
              <input
                className="flex-1 min-w-0 h-[30px] px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]"
                placeholder={entityType === 'PROJECT' ? 'Tên dự án' : 'Tên đầu mối / liên hệ'}
                aria-label="Tên đầu mối"
                value={freeName}
                maxLength={300}
                onChange={(e) => setFreeName(e.target.value)}
              />
              <input
                className="w-28 sm:w-36 h-[30px] px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]"
                placeholder={entityType === 'PROJECT' ? 'Mã dự án' : 'SĐT / mã'}
                aria-label="Mã tham chiếu"
                value={freeCode}
                maxLength={100}
                onChange={(e) => setFreeCode(e.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={Plus}
                disabled={!freeName.trim()}
                onClick={() => add({ role, entityType, entityId: null, displayName: freeName.trim(), referenceCode: freeCode.trim() || null })}
              >
                <span className="hidden sm:inline">Thêm</span>
              </Button>
            </div>
          )}
          <p className={cn('text-[11px] text-slate-500', !type && 'hidden')}>{type?.description}</p>
        </div>
      )}
    </div>
  );
};
