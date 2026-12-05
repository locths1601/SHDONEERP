import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileText,
  HandCoins,
  Contact,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Siren,
  User,
  Users,
} from 'lucide-react';
import type { StudentApplicationListItemDto, StudentDetailDto } from '../types';
import { Button, Can, Skeleton } from '@/components/common';
import { cn } from '@/lib/utils';
import {
  formatDateVi,
  formatUtcDateVi,
  getAge,
  getExpiryInfo,
  getGenderLabel,
  ID_TYPE_LABELS,
  RELATIONSHIP_LABELS,
  type DossierQuickAction,
} from '../utils/dossierInsights';
import { CopyButton } from './dossier360/CopyButton';
import { ADMISSION_APPLICATION_PERMS, ApplicationStatusPill } from './StudentApplicationsTab';

export type Dossier360TabId = 'overview' | 'applications' | 'identifications' | 'relationships';

interface StudentOverviewTabProps {
  student: StudentDetailDto;
  applications: StudentApplicationListItemDto[];
  isApplicationsLoading?: boolean;
  onNavigate: (tab: Dossier360TabId) => void;
  onOpenApplication: (applicationId: string) => void;
  onAction: (action: DossierQuickAction) => void;
}

const SectionCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ icon, title, count, action, children, className }) => (
  <section className={cn('flex flex-col rounded-xl border border-border bg-card shadow-xs', className)}>
    <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
      <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
        <span className="text-blue-600 dark:text-sky-400">{icon}</span>
        <span className="truncate">{title}</span>
        {count !== undefined && (
          <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">{count}</span>
        )}
      </h3>
      {action}
    </header>
    <div className="flex-1 p-4">{children}</div>
  </section>
);

const LinkButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-blue-950/40 cursor-pointer"
  >
    {children}
  </button>
);

const InfoItem: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <div className={cn('min-w-0', className)}>
    <dt className="text-[11px] text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-foreground">{children}</dd>
  </div>
);

const Missing: React.FC<{ text?: string }> = ({ text = 'Chưa cập nhật' }) => (
  <span className="italic font-normal text-muted-foreground">{text}</span>
);

export const StudentOverviewTab: React.FC<StudentOverviewTabProps> = ({
  student,
  applications,
  isApplicationsLoading,
  onNavigate,
  onOpenApplication,
  onAction,
}) => {
  const age = getAge(student.dateOfBirth);
  const contacts = [...student.contactMethods].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const keyIds = [...student.identifications]
    .sort((a, b) => (a.idType === 'Passport' ? -1 : b.idType === 'Passport' ? 1 : Number(b.isPrimary) - Number(a.isPrimary)))
    .slice(0, 3);
  const rels = student.relationships.filter((r) => r.isActive !== false);
  const keyRels = [...rels]
    .sort((a, b) => Number(b.isFinancialSponsor) - Number(a.isFinancialSponsor) || Number(b.isEmergencyContact) - Number(a.isEmergencyContact))
    .slice(0, 3);
  const recentApps = [...applications]
    .sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime())
    .slice(0, 3);

  return (
    <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
      {/* Hồ sơ du học gần đây — quan trọng nhất, đặt đầu. Ẩn khi thiếu quyền admission.application.view (Rule 40). */}
      <Can permission={ADMISSION_APPLICATION_PERMS.view}>
      <SectionCard
        icon={<FileText className="h-4 w-4" />}
        title="Hồ sơ du học"
        count={applications.length}
        className="xl:col-span-2"
        action={
          applications.length > 0 ? (
            <LinkButton onClick={() => onNavigate('applications')}>
              Xem tất cả <ArrowRight className="h-3.5 w-3.5" />
            </LinkButton>
          ) : null
        }
      >
        {isApplicationsLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : recentApps.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center sm:flex-row sm:justify-between sm:text-left">
            <p className="text-xs text-muted-foreground">
              Chưa có hồ sơ du học. Mở hồ sơ theo kỳ tuyển sinh để bắt đầu thu thập giấy tờ.
            </p>
            <Can permission={[ADMISSION_APPLICATION_PERMS.view, ADMISSION_APPLICATION_PERMS.create]}>
              <Button
                size="sm"
                className="shrink-0"
                onClick={() => onAction('createApplication')}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Mở hồ sơ du học
              </Button>
            </Can>
          </div>
        ) : (
          <ul className="-mx-2 divide-y divide-border">
            {recentApps.map((app) => {
              const percent =
                app.totalChecklistItems > 0 ? Math.round((app.verifiedChecklistItems / app.totalChecklistItems) * 100) : 0;
              return (
                <li key={app.id}>
                  <button
                    type="button"
                    onClick={() => onOpenApplication(app.id)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2.5 text-left hover:bg-muted/60 sm:grid-cols-[minmax(0,1fr)_140px_auto] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">{app.programName}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        <span className="font-mono">{app.applicationCode}</span> · {app.targetMarket} · {app.intakeTerm}
                      </div>
                    </div>
                    <div className="col-span-2 row-start-2 flex items-center gap-2 sm:col-span-1 sm:row-start-auto">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn('h-full rounded-full', percent === 100 ? 'bg-emerald-500' : percent > 50 ? 'bg-blue-500' : 'bg-amber-500')}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-muted-foreground">{percent}%</span>
                    </div>
                    <ApplicationStatusPill status={app.status} className="col-start-2 row-start-1 justify-self-end sm:col-start-auto sm:row-start-auto" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
      </Can>

      {/* Nhân thân */}
      <SectionCard icon={<User className="h-4 w-4" />} title="Thông tin nhân thân">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <InfoItem label="Họ và tên" className="col-span-2">
            <span className="truncate text-sm font-semibold">{student.fullName || <Missing />}</span>
          </InfoItem>
          <InfoItem label="Ngày sinh">
            {student.dateOfBirth ? (
              <>
                {formatDateVi(student.dateOfBirth)}
                {age !== undefined && <span className="font-normal text-muted-foreground">({age} tuổi)</span>}
              </>
            ) : (
              <Missing />
            )}
          </InfoItem>
          <InfoItem label="Giới tính">{getGenderLabel(student.gender) || <Missing />}</InfoItem>
          <InfoItem label="Quốc tịch">{student.nationality || 'Việt Nam'}</InfoItem>
          <InfoItem label="Mã học viên">
            <span className="font-mono">{student.code}</span>
            <CopyButton value={student.code} label="mã học viên" className="h-5 w-5" />
          </InfoItem>
          <InfoItem label="Ngày tiếp nhận">{formatUtcDateVi(student.createdAtUtc)}</InfoItem>
          <InfoItem label="Cập nhật gần nhất">{formatUtcDateVi(student.updatedAtUtc || student.createdAtUtc)}</InfoItem>
          <InfoItem label="Pháp nhân & vai trò" className="col-span-2">
            <div className="flex flex-wrap gap-1.5">
              {student.roles.length === 0 ? (
                <Missing />
              ) : (
                student.roles.map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px]"
                  >
                    <Building2 className="h-3 w-3 text-muted-foreground" />
                    {r.legalEntityName || 'Toàn hệ sinh thái'}
                    <span className="text-muted-foreground">· {r.roleType}</span>
                    {r.isActive && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
                  </span>
                ))
              )}
            </div>
          </InfoItem>
        </dl>
      </SectionCard>

      {/* Liên hệ */}
      <SectionCard icon={<MessageSquare className="h-4 w-4" />} title="Liên hệ học viên" count={contacts.length}>
        {contacts.length === 0 ? (
          <p className="py-4 text-center text-xs italic text-muted-foreground">Chưa có thông tin liên hệ</p>
        ) : (
          <ul className="space-y-1.5">
            {contacts.map((c) => {
              const isPhone = c.contactType?.toLowerCase().includes('phone');
              const isEmail = c.contactType?.toLowerCase().includes('email');
              const href = isPhone ? `tel:${c.value.replace(/\s+/g, '')}` : isEmail ? `mailto:${c.value}` : undefined;
              return (
                <li key={c.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    {isPhone ? <Phone className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1" title={c.contactType || undefined}>
                    {href ? (
                      <a href={href} className="block truncate text-xs font-semibold text-foreground hover:text-blue-600 hover:underline">
                        {c.value}
                      </a>
                    ) : (
                      <span className="block truncate text-xs font-semibold text-foreground">{c.value}</span>
                    )}
                    {/* Rule 25 §6: loại kênh đã thể hiện bằng icon → chỉ còn ghi chú (nếu có) là dòng phụ. */}
                    <span className="sr-only">{c.contactType}</span>
                    {c.notes && <span className="text-[10px] text-muted-foreground">{c.notes}</span>}
                  </div>
                  {c.isPrimary && (
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-sky-300">
                      Chính
                    </span>
                  )}
                  <CopyButton value={c.value} label={isPhone ? 'số điện thoại' : 'liên hệ'} />
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {/* Giấy tờ */}
      <SectionCard
        icon={<Contact className="h-4 w-4" />}
        title="Giấy tờ định danh"
        count={student.identifications.length}
        action={
          student.identifications.length > 0 ? (
            <LinkButton onClick={() => onNavigate('identifications')}>
              Chi tiết <ArrowRight className="h-3.5 w-3.5" />
            </LinkButton>
          ) : (
            <LinkButton onClick={() => onAction('addIdentification')}>
              <Plus className="h-3.5 w-3.5" /> Thêm
            </LinkButton>
          )
        }
      >
        {keyIds.length === 0 ? (
          <p className="py-4 text-center text-xs italic text-muted-foreground">Chưa có giấy tờ — cần hộ chiếu để nộp visa.</p>
        ) : (
          <ul className="space-y-1.5">
            {keyIds.map((ident) => {
              const info = getExpiryInfo(ident);
              return (
                <li key={ident.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] text-muted-foreground">{ID_TYPE_LABELS[ident.idType] || ident.idType}</div>
                    <div className="font-mono text-xs font-bold tracking-wide text-foreground">{ident.idNumber}</div>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                      info.state === 'expired'
                        ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                        : info.state === 'expiring'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : info.state === 'valid'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {info.label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {/* Thân nhân */}
      <SectionCard
        icon={<Users className="h-4 w-4" />}
        title="Thân nhân & bảo trợ"
        count={rels.length}
        action={
          rels.length > 0 ? (
            <LinkButton onClick={() => onNavigate('relationships')}>
              Chi tiết <ArrowRight className="h-3.5 w-3.5" />
            </LinkButton>
          ) : (
            <LinkButton onClick={() => onAction('addRelationship')}>
              <Plus className="h-3.5 w-3.5" /> Thêm
            </LinkButton>
          )
        }
      >
        {keyRels.length === 0 ? (
          <p className="py-4 text-center text-xs italic text-muted-foreground">
            Chưa có thân nhân — cần người bảo trợ tài chính khi xét visa.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {keyRels.map((rel) => (
              <li key={rel.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-foreground">{rel.relatedPersonName}</span>
                    {rel.isFinancialSponsor && <HandCoins className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Bảo trợ tài chính" />}
                    {rel.isEmergencyContact && <Siren className="h-3.5 w-3.5 shrink-0 text-red-500" aria-label="Liên hệ khẩn cấp" />}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {RELATIONSHIP_LABELS[rel.relationshipType] || rel.relationshipType}
                  </div>
                </div>
                {rel.phoneNumber && (
                  <a
                    href={`tel:${rel.phoneNumber.replace(/\s+/g, '')}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:border-blue-300 hover:text-blue-700"
                    title={`Gọi ${rel.phoneNumber}`}
                  >
                    <Phone className="h-3 w-3" />
                    <span className="hidden sm:inline">{rel.phoneNumber}</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
};
