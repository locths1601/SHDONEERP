import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  HandCoins,
  Mail,
  MapPin,
  Phone,
  Plus,
  Shield,
  Siren,
  Users,
  Scale,
} from 'lucide-react';
import type { StudentDetailDto, StudentRelationshipDto } from '../types';
import { useAddRelationship } from '../hooks/useStudents';
import { Button, CustomSelect, EmptyState, Input, Modal, Switch } from '@/components/common';
import { cn } from '@/lib/utils';
import { getInitials, RELATIONSHIP_LABELS } from '../utils/dossierInsights';
import { CopyButton } from './dossier360/CopyButton';

interface StudentRelationshipsTabProps {
  student: StudentDetailDto;
  /** Mở sẵn biểu mẫu thêm thân nhân (từ nút hành động nhanh). */
  autoOpenAdd?: boolean;
  onAutoOpenHandled?: () => void;
}

type RelFilter = 'all' | 'sponsor' | 'emergency' | 'guardian';

const EMPTY_FORM = {
  relationshipType: 'Father',
  relatedPersonName: '',
  phoneNumber: '',
  email: '',
  nationalId: '',
  occupation: '',
  address: '',
  isEmergencyContact: true,
  isLegalGuardian: false,
  isFinancialSponsor: true,
  notes: '',
};

const relationshipOptions = Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => ({ value, label }));

/** Gợi ý vai trò mặc định theo mối quan hệ để giảm thao tác bật/tắt. */
function defaultFlagsFor(type: string) {
  switch (type) {
    case 'Father':
    case 'Mother':
      return { isEmergencyContact: true, isFinancialSponsor: true, isLegalGuardian: false };
    case 'Guardian':
      return { isEmergencyContact: true, isFinancialSponsor: false, isLegalGuardian: true };
    case 'Sponsor':
      return { isEmergencyContact: false, isFinancialSponsor: true, isLegalGuardian: false };
    default:
      return { isEmergencyContact: false, isFinancialSponsor: false, isLegalGuardian: false };
  }
}

const RoleChip: React.FC<{ icon: React.ReactNode; label: string; className: string }> = ({ icon, label, className }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold', className)}>
    {icon}
    {label}
  </span>
);

const RelationshipCard: React.FC<{ rel: StudentRelationshipDto }> = ({ rel }) => (
  <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs transition-shadow hover:shadow-sm">
    <div className="flex items-start gap-3">
      <div
        aria-hidden
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700 dark:bg-blue-950 dark:text-sky-300"
      >
        {getInitials(rel.relatedPersonName, '?')}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-foreground" title={rel.relatedPersonName}>
          {rel.relatedPersonName || '—'}
        </div>
        <div className="text-xs text-muted-foreground">
          {RELATIONSHIP_LABELS[rel.relationshipType] || rel.relationshipType}
          {rel.occupation && (
            <>
              {' · '}
              <Briefcase className="inline h-3 w-3 -mt-0.5" /> {rel.occupation}
            </>
          )}
        </div>
      </div>
    </div>

    {(rel.isFinancialSponsor || rel.isEmergencyContact || rel.isLegalGuardian) && (
      <div className="flex flex-wrap gap-1">
        {rel.isFinancialSponsor && (
          <RoleChip
            icon={<HandCoins className="h-3 w-3" />}
            label="Bảo trợ tài chính"
            className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          />
        )}
        {rel.isEmergencyContact && (
          <RoleChip
            icon={<Siren className="h-3 w-3" />}
            label="Liên hệ khẩn cấp"
            className="bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
          />
        )}
        {rel.isLegalGuardian && (
          <RoleChip
            icon={<Scale className="h-3 w-3" />}
            label="Giám hộ pháp lý"
            className="bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300"
          />
        )}
      </div>
    )}

    <div className="mt-auto space-y-1 border-t border-border pt-2.5 text-xs">
      {rel.phoneNumber ? (
        <div className="flex items-center gap-1.5">
          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
          <a href={`tel:${rel.phoneNumber.replace(/\s+/g, '')}`} className="font-medium text-blue-700 hover:underline dark:text-sky-300">
            {rel.phoneNumber}
          </a>
          <CopyButton value={rel.phoneNumber} label="số điện thoại" className="h-5 w-5" />
        </div>
      ) : (
        <div className="flex items-center gap-1.5 italic text-muted-foreground">
          <Phone className="h-3.5 w-3.5" /> Chưa có SĐT
        </div>
      )}
      {rel.email && (
        <div className="flex min-w-0 items-center gap-1.5">
          <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <a href={`mailto:${rel.email}`} className="truncate text-foreground/80 hover:underline">
            {rel.email}
          </a>
        </div>
      )}
      {rel.nationalId && (
        <div className="flex items-center gap-1.5 text-foreground/80">
          <Shield className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-mono">{rel.nationalId}</span>
          <CopyButton value={rel.nationalId} label="số CCCD" className="h-5 w-5" />
        </div>
      )}
      {rel.address && (
        <div className="flex items-start gap-1.5 text-muted-foreground">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2" title={rel.address}>
            {rel.address}
          </span>
        </div>
      )}
    </div>
  </article>
);

export const StudentRelationshipsTab: React.FC<StudentRelationshipsTabProps> = ({
  student,
  autoOpenAdd,
  onAutoOpenHandled,
}) => {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filter, setFilter] = useState<RelFilter>('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const mutation = useAddRelationship(student.id);

  useEffect(() => {
    if (autoOpenAdd) {
      setIsAddOpen(true);
      onAutoOpenHandled?.();
    }
  }, [autoOpenAdd, onAutoOpenHandled]);

  const rels = useMemo(() => {
    const active = student.relationships.filter((r) => r.isActive !== false);
    // Người bảo trợ & khẩn cấp lên đầu
    const rank = (r: StudentRelationshipDto) =>
      (r.isFinancialSponsor ? 0 : 2) + (r.isEmergencyContact ? 0 : 1);
    return [...active].sort((a, b) => rank(a) - rank(b));
  }, [student.relationships]);

  const counts = {
    all: rels.length,
    sponsor: rels.filter((r) => r.isFinancialSponsor).length,
    emergency: rels.filter((r) => r.isEmergencyContact).length,
    guardian: rels.filter((r) => r.isLegalGuardian).length,
  };

  const visible = rels.filter((r) =>
    filter === 'all'
      ? true
      : filter === 'sponsor'
        ? r.isFinancialSponsor
        : filter === 'emergency'
          ? r.isEmergencyContact
          : r.isLegalGuardian
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.relatedPersonName.trim()) return;
    try {
      await mutation.mutateAsync({
        relationshipType: form.relationshipType,
        relatedPersonName: form.relatedPersonName.trim(),
        phoneNumber: form.phoneNumber.trim() || undefined,
        email: form.email.trim() || undefined,
        nationalId: form.nationalId.trim() || undefined,
        occupation: form.occupation.trim() || undefined,
        address: form.address.trim() || undefined,
        isEmergencyContact: form.isEmergencyContact,
        isLegalGuardian: form.isLegalGuardian,
        isFinancialSponsor: form.isFinancialSponsor,
        notes: form.notes.trim() || undefined,
      });
      setIsAddOpen(false);
      setForm(EMPTY_FORM);
    } catch {
      // toast trong hook
    }
  };

  const filters: { id: RelFilter; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'sponsor', label: 'Bảo trợ tài chính' },
    { id: 'emergency', label: 'Khẩn cấp' },
    { id: 'guardian', label: 'Giám hộ' },
  ];

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer',
                filter === f.id
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              {f.label}
              <span className="tabular-nums opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <Button size="sm" className="h-[26px] shrink-0 gap-1.5" onClick={() => setIsAddOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Thêm thân nhân</span>
        </Button>
      </div>

      {rels.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="Chưa có thân nhân / người bảo trợ"
            description="Bổ sung bố mẹ, người giám hộ hoặc người bảo lãnh tài chính — thông tin bắt buộc khi xét duyệt visa."
            action={{ label: 'Thêm thân nhân', onClick: () => setIsAddOpen(true), icon: <Plus className="h-4 w-4" /> }}
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-10 text-center text-xs text-muted-foreground">
          Không có thân nhân nào thuộc nhóm này.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {visible.map((rel) => (
            <RelationshipCard key={rel.id} rel={rel} />
          ))}
        </div>
      )}

      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Bổ sung thân nhân / người giám hộ"
        description="Thông tin thân nhân và người bảo lãnh tài chính phục vụ hồ sơ du học và xét duyệt visa"
        size="md"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={mutation.isPending}>
              Hủy
            </Button>
            <Button type="submit" form="add-relationship-form" disabled={mutation.isPending || !form.relatedPersonName.trim()}>
              {mutation.isPending ? 'Đang lưu...' : 'Lưu thân nhân'}
            </Button>
          </div>
        }
      >
        <form id="add-relationship-form" onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CustomSelect
              label="Mối quan hệ"
              value={form.relationshipType}
              onChange={(val) => setForm({ ...form, relationshipType: val, ...defaultFlagsFor(val) })}
              options={relationshipOptions}
            />
            <Input
              label="Họ và tên thân nhân *"
              required
              autoFocus
              placeholder="Nguyễn Văn B"
              value={form.relatedPersonName}
              onChange={(e) => setForm({ ...form, relatedPersonName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Số điện thoại"
              type="tel"
              inputMode="tel"
              placeholder="09xx xxx xxx"
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
            />
            <Input
              label="Số CCCD / Hộ chiếu"
              placeholder="0010xxxxxx"
              value={form.nationalId}
              onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Nghề nghiệp"
              placeholder="Kinh doanh / Cán bộ..."
              value={form.occupation}
              onChange={(e) => setForm({ ...form, occupation: e.target.value })}
            />
            <Input
              label="Email"
              type="email"
              placeholder="parent@email.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <Input
            label="Địa chỉ thường trú"
            placeholder="Địa chỉ cư trú"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />

          <fieldset className="space-y-1 border-t border-border pt-2">
            <legend className="sr-only">Vai trò</legend>
            {(
              [
                ['isFinancialSponsor', 'Bảo trợ tài chính (Sponsor)', 'Người chứng minh tài chính cho hồ sơ visa'],
                ['isEmergencyContact', 'Liên hệ khẩn cấp (SOS)', 'Gọi khi học viên gặp sự cố ở nước ngoài'],
                ['isLegalGuardian', 'Giám hộ pháp lý', 'Bắt buộc nếu học viên dưới 18 tuổi'],
              ] as const
            ).map(([key, label, hint]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-1 py-1.5 hover:bg-muted/50">
                <span>
                  <span className="block text-xs font-medium text-foreground">{label}</span>
                  <span className="block text-[11px] text-muted-foreground">{hint}</span>
                </span>
                <Switch checked={form[key]} onCheckedChange={(checked) => setForm({ ...form, [key]: checked })} />
              </label>
            ))}
          </fieldset>
        </form>
      </Modal>
    </div>
  );
};
