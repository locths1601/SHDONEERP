import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BadgeCheck, CalendarClock, Contact, Plus, Shield, Star } from 'lucide-react';
import type { StudentDetailDto, StudentIdentificationDto } from '../types';
import { useAddIdentification } from '../hooks/useStudents';
import { Modal, Button, Input, CustomSelect, DatePicker, Switch, EmptyState } from '@/components/common';
import { cn } from '@/lib/utils';
import { formatDateVi, getExpiryInfo, ID_TYPE_LABELS, type ExpiryInfo } from '../utils/dossierInsights';
import { CopyButton } from './dossier360/CopyButton';

interface StudentIdentificationsTabProps {
  student: StudentDetailDto;
  autoOpenAdd?: boolean;
  onAutoOpenHandled?: () => void;
}

const DEFAULT_ISSUE_PLACE: Record<string, string> = {
  CitizenId: 'Cục Cảnh sát QLHC về TTXH',
  Passport: 'Cục Quản lý xuất nhập cảnh',
  BirthCertificate: 'UBND xã/phường',
  StudentId: '',
};

const idTypeOptions = Object.entries(ID_TYPE_LABELS).map(([value, label]) => ({ value, label }));

/** Thứ tự hiển thị: hộ chiếu (quan trọng nhất cho du học) → CCCD → khác. */
const TYPE_ORDER: Record<string, number> = { Passport: 0, CitizenId: 1, BirthCertificate: 2, StudentId: 3 };

const ExpiryBadge: React.FC<{ info: ExpiryInfo }> = ({ info }) => {
  const styles: Record<ExpiryInfo['state'], string> = {
    none: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    valid: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    expiring: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    expired: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  };
  const Icon = info.state === 'valid' ? BadgeCheck : info.state === 'none' ? CalendarClock : AlertTriangle;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold', styles[info.state])}>
      <Icon className="h-3 w-3" />
      {info.label}
    </span>
  );
};

const IdentificationCard: React.FC<{ ident: StudentIdentificationDto }> = ({ ident }) => {
  const info = getExpiryInfo(ident);
  const isPassport = ident.idType === 'Passport';
  return (
    <article
      className={cn(
        'flex flex-col rounded-xl border bg-card p-4 shadow-2xs transition-shadow hover:shadow-sm',
        info.state === 'expired'
          ? 'border-red-300 dark:border-red-900'
          : info.state === 'expiring'
            ? 'border-amber-300 dark:border-amber-900'
            : ident.isPrimary
              ? 'border-blue-300 dark:border-blue-800'
              : 'border-border'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-foreground">
          {isPassport ? (
            <Contact className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          ) : (
            <Shield className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
          )}
          <span className="truncate">{ID_TYPE_LABELS[ident.idType] || ident.idType}</span>
        </span>
        {ident.isPrimary && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            <Star className="h-2.5 w-2.5 fill-current" /> Chính
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1">
        <span className="font-mono text-lg font-bold tracking-wider text-foreground">{ident.idNumber}</span>
        <CopyButton value={ident.idNumber} label="số giấy tờ" />
      </div>

      <div className="mt-1">
        <ExpiryBadge info={info} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-border pt-2.5 text-xs">
        <div>
          <dt className="text-muted-foreground">Ngày cấp</dt>
          <dd className="font-medium text-foreground">{formatDateVi(ident.issueDate)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Hết hạn</dt>
          <dd className="font-medium text-foreground">{ident.expiryDate ? formatDateVi(ident.expiryDate) : 'Không thời hạn'}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted-foreground">Nơi cấp</dt>
          <dd className="truncate font-medium text-foreground" title={ident.issuePlace}>
            {ident.issuePlace || '—'}
          </dd>
        </div>
      </dl>
    </article>
  );
};

export const StudentIdentificationsTab: React.FC<StudentIdentificationsTabProps> = ({
  student,
  autoOpenAdd,
  onAutoOpenHandled,
}) => {
  const hasPassport = student.identifications.some((i) => i.idType === 'Passport');
  const initialType = hasPassport ? 'CitizenId' : 'Passport';
  const makeEmpty = (idType: string) => ({
    idType,
    idNumber: '',
    issueDate: '',
    expiryDate: '',
    issuePlace: DEFAULT_ISSUE_PLACE[idType] ?? '',
    isPrimary: false,
  });

  const [isOpen, setIsOpen] = useState(false);
  const [formData, setFormData] = useState(() => makeEmpty(initialType));
  const addIdentMutation = useAddIdentification(student.id);

  const openForm = () => {
    setFormData(makeEmpty(student.identifications.some((i) => i.idType === 'Passport') ? 'CitizenId' : 'Passport'));
    setIsOpen(true);
  };

  useEffect(() => {
    if (autoOpenAdd) {
      openForm();
      onAutoOpenHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenAdd]);

  const sorted = useMemo(
    () =>
      [...student.identifications].sort(
        (a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) || (TYPE_ORDER[a.idType] ?? 9) - (TYPE_ORDER[b.idType] ?? 9)
      ),
    [student.identifications]
  );

  const dateError =
    formData.issueDate && formData.expiryDate && new Date(formData.expiryDate) <= new Date(formData.issueDate)
      ? 'Ngày hết hạn phải sau ngày cấp'
      : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.idNumber.trim() || dateError) return;
    try {
      await addIdentMutation.mutateAsync({
        idType: formData.idType,
        idNumber: formData.idNumber.trim().toUpperCase(),
        issueDate: formData.issueDate ? new Date(formData.issueDate).toISOString() : undefined,
        expiryDate: formData.expiryDate ? new Date(formData.expiryDate).toISOString() : undefined,
        issuePlace: formData.issuePlace.trim() || undefined,
        isPrimary: formData.isPrimary,
      });
      setIsOpen(false);
    } catch {
      // toast trong hook
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        {/* Rule 25 §6: quy tắc tĩnh chuyển vào sr-only + tooltip nút; cảnh báo hạn hộ chiếu vẫn hiện theo từng giấy tờ. */}
        <p className="sr-only">Hộ chiếu cần còn hạn tối thiểu 6 tháng tại thời điểm nộp visa.</p>
        <Button
          size="sm"
          className="ml-auto h-6 shrink-0 gap-1.5"
          onClick={openForm}
          title="Bổ sung giấy tờ — hộ chiếu cần còn hạn tối thiểu 6 tháng tại thời điểm nộp visa"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Bổ sung giấy tờ</span>
        </Button>
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={<Shield className="h-6 w-6" />}
            title="Chưa có giấy tờ định danh"
            description="Bổ sung hộ chiếu và CCCD để đối soát nhân thân và chuẩn bị hồ sơ visa."
            action={{ label: 'Bổ sung giấy tờ', onClick: openForm, icon: <Plus className="h-4 w-4" /> }}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((ident) => (
            <IdentificationCard key={ident.id} ident={ident} />
          ))}
        </div>
      )}

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Thêm giấy tờ định danh"
        description="Thông tin CCCD, Hộ chiếu đối soát và phục vụ nộp hồ sơ xin visa"
        size="md"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)} disabled={addIdentMutation.isPending}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="add-ident-form"
              disabled={addIdentMutation.isPending || !formData.idNumber.trim() || !!dateError}
            >
              {addIdentMutation.isPending ? 'Đang lưu...' : 'Lưu giấy tờ'}
            </Button>
          </div>
        }
      >
        <form id="add-ident-form" onSubmit={handleSubmit} className="space-y-3">
          <CustomSelect
            label="Loại giấy tờ"
            value={formData.idType}
            onChange={(val) =>
              setFormData((prev) => ({
                ...prev,
                idType: val,
                // Chỉ đổi nơi cấp nếu người dùng chưa tự sửa
                issuePlace:
                  prev.issuePlace === (DEFAULT_ISSUE_PLACE[prev.idType] ?? '') ? DEFAULT_ISSUE_PLACE[val] ?? '' : prev.issuePlace,
              }))
            }
            options={idTypeOptions}
          />

          <Input
            label="Số giấy tờ *"
            required
            autoFocus
            placeholder={formData.idType === 'Passport' ? 'VD: C1234567' : 'VD: 001099012345'}
            value={formData.idNumber}
            onChange={(e) => setFormData({ ...formData, idNumber: e.target.value })}
            className="font-mono uppercase"
          />

          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
            <DatePicker
              label="Ngày cấp"
              value={formData.issueDate}
              onChange={(val) => setFormData({ ...formData, issueDate: val || '' })}
            />
            <DatePicker
              label="Ngày hết hạn"
              value={formData.expiryDate}
              onChange={(val) => setFormData({ ...formData, expiryDate: val || '' })}
            />
          </div>
          {dateError && (
            <p role="alert" className="-mt-1 text-xs text-red-600 dark:text-red-400">
              {dateError}
            </p>
          )}
          {formData.idType === 'Passport' && !formData.expiryDate && (
            <p className="-mt-1 text-[11px] text-muted-foreground">
              Nhập ngày hết hạn để hệ thống tự cảnh báo khi hộ chiếu còn dưới 6 tháng.
            </p>
          )}

          <Input
            label="Nơi cấp"
            placeholder="Cục Cảnh sát QLHC về TTXH / Cục QLXNC"
            value={formData.issuePlace}
            onChange={(e) => setFormData({ ...formData, issuePlace: e.target.value })}
          />

          <label className="flex cursor-pointer items-center justify-between border-t border-border pt-2">
            <span className="text-xs font-medium text-foreground">Đặt làm giấy tờ định danh chính</span>
            <Switch checked={formData.isPrimary} onCheckedChange={(checked) => setFormData({ ...formData, isPrimary: checked })} />
          </label>
        </form>
      </Modal>
    </div>
  );
};
