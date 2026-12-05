import React from 'react';
import {
  Building2,
  Cake,
  Globe2,
  Mail,
  Phone,
  Plus,
  UserRound,
  Link2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Can, StatusBadge } from '@/components/common';
import type { StudentDetailDto } from '../../types';
import {
  formatDateVi,
  getAge,
  getGenderLabel,
  getInitials,
  type DossierInsights,
  type DossierQuickAction,
} from '../../utils/dossierInsights';
import { CopyButton } from './CopyButton';
import { ReadinessRing } from './ReadinessRing';
import { ADMISSION_APPLICATION_PERMS } from '../StudentApplicationsTab';

interface Student360HeaderProps {
  student: StudentDetailDto;
  insights: DossierInsights;
  onAction: (action: DossierQuickAction) => void;
}

const STATUS_MAP: Record<string, { status: string; label: string }> = {
  Active: { status: 'ACTIVE', label: 'Hoạt động' },
  Pending: { status: 'PENDING', label: 'Chờ duyệt' },
  Inactive: { status: 'INACTIVE', label: 'Tạm ngưng' },
};

const Fact: React.FC<{ icon: React.ReactNode; children: React.ReactNode; title?: string }> = ({
  icon,
  children,
  title,
}) => (
  <span className="inline-flex items-center gap-1.5 min-w-0" title={title}>
    <span className="text-muted-foreground shrink-0">{icon}</span>
    <span className="truncate">{children}</span>
  </span>
);

/**
 * Banner đầu trang Hồ sơ 360°: danh tính, thông tin nhanh, liên hệ 1 chạm
 * và vòng tiến độ sẵn sàng hồ sơ.
 */
export const Student360Header: React.FC<Student360HeaderProps> = ({ student, insights, onAction }) => {
  const statusMeta = STATUS_MAP[student.status] || { status: 'INACTIVE', label: student.status };
  const age = getAge(student.dateOfBirth);
  const gender = getGenderLabel(student.gender);
  const legalEntity = student.roles?.find((r) => r.legalEntityName)?.legalEntityName;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split('?')[0]);
      toast.success('Đã sao chép liên kết hồ sơ');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép');
    }
  };

  return (
    <section
      aria-label="Thông tin tổng quan học viên"
      className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      {/* Dải màu nhận diện */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 via-indigo-500 to-sky-400" />

      <div className="flex flex-col gap-3 p-3.5 sm:p-4 short:p-2.5 lg:flex-row lg:items-center">
        {/* Danh tính */}
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-3.5">
          <div
            aria-hidden
            className="flex h-12 w-12 short:h-10 short:w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-base font-bold text-white shadow-sm"
          >
            {getInitials(student.fullName)}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="truncate text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {student.fullName || 'Chưa có họ tên'}
              </h2>
              <span className="inline-flex items-center gap-0.5 rounded-md bg-muted pl-2 pr-0.5 font-mono text-xs font-semibold text-foreground">
                {student.code}
                <CopyButton value={student.code} label="mã học viên" className="h-5 w-5" />
              </span>
              <StatusBadge status={statusMeta.status} label={statusMeta.label} />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground/80">
              <Fact icon={<Cake className="h-3.5 w-3.5" />} title="Ngày sinh">
                {student.dateOfBirth ? (
                  <>
                    {formatDateVi(student.dateOfBirth)}
                    {age !== undefined && <span className="text-muted-foreground"> · {age} tuổi</span>}
                  </>
                ) : (
                  <span className="italic text-muted-foreground">Chưa có ngày sinh</span>
                )}
              </Fact>
              {gender && <Fact icon={<UserRound className="h-3.5 w-3.5" />}>{gender}</Fact>}
              <Fact icon={<Globe2 className="h-3.5 w-3.5" />} title="Quốc tịch">
                {student.nationality || 'Việt Nam'}
              </Fact>
              {legalEntity && (
                <Fact icon={<Building2 className="h-3.5 w-3.5" />} title="Pháp nhân quản lý">
                  {legalEntity}
                </Fact>
              )}
            </div>

            {/* Liên hệ một chạm */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {insights.primaryPhone ? (
                <a
                  href={`tel:${insights.primaryPhone.replace(/\s+/g, '')}`}
                  className="inline-flex h-[23px] items-center gap-1.5 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300"
                  title="Gọi điện"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {insights.primaryPhone}
                </a>
              ) : null}
              {insights.primaryEmail ? (
                <a
                  href={`mailto:${insights.primaryEmail}`}
                  className="inline-flex h-[23px] max-w-[260px] items-center gap-1.5 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300"
                  title="Gửi email"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{insights.primaryEmail}</span>
                </a>
              ) : null}
              {!insights.primaryPhone && !insights.primaryEmail && (
                <span className="text-xs italic text-muted-foreground">Chưa có thông tin liên hệ</span>
              )}
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex h-[23px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                title="Sao chép liên kết để gửi đồng nghiệp"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sao chép liên kết</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sẵn sàng hồ sơ + CTA */}
        <div className="flex items-center gap-3 border-t border-border pt-3 lg:border-t-0 lg:border-l lg:pl-5 lg:pt-0 shrink-0">
          <ReadinessRing score={insights.score} size={56} />
          <div className="min-w-0 space-y-1.5">
            <div className="text-xs leading-tight">
              <div className="font-semibold text-foreground">Mức sẵn sàng hồ sơ</div>
              <div className="text-muted-foreground">
                Đạt {insights.doneCount}/{insights.checks.length} tiêu chí
              </div>
            </div>
            {/* Chỉ hiện CTA khi có đủ quyền xem + tạo hồ sơ du học (Rule 40); backend vẫn kiểm lại. */}
            <Can permission={[ADMISSION_APPLICATION_PERMS.view, ADMISSION_APPLICATION_PERMS.create]}>
              <Button size="sm" className="gap-1.5" onClick={() => onAction('createApplication')}>
                <Plus className="h-3.5 w-3.5" />
                Mở hồ sơ du học
              </Button>
            </Can>
          </div>
        </div>
      </div>
    </section>
  );
};
