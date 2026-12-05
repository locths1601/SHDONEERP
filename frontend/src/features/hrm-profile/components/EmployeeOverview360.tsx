import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  CircleDashed,
  FileSignature,
  FileText,
  GraduationCap,
  HeartHandshake,
  History,
  Home,
  Landmark,
  PhoneCall,
  Sparkles,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Skeleton, StatusBadge } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import type { EmployeeMaster360 } from '@/types/employee';
import { CONTRACT_STATUS_LABELS, type EmployeeLegal } from '@/features/hrm-legal/api';
import { STATUS_LABELS, type TimelineItem } from '@/features/hrm-actions/api';
import { DecisionIcon } from '@/features/hrm-actions/icons';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { hrmEventTitle } from '@/lib/hrmLabels';
import { formatMoneyVnd } from '@/lib/money';
import { formatDate, genderLabel, type EmployeeProfile } from '../api';
import { EmployeeAccountInfo } from './EmployeeAccountInfo';
import { InfoLine } from './ProfileCard';
import {
  calculateAge,
  type ProfileReadinessResult,
  type ProfileTabId,
} from '../utils/profileReadiness';

interface EmployeeOverview360Props {
  master: EmployeeMaster360;
  profile?: EmployeeProfile | null;
  profileLoading?: boolean;
  legal?: EmployeeLegal | null;
  legalLoading?: boolean;
  timeline?: TimelineItem[];
  timelineLoading?: boolean;
  readiness: ProfileReadinessResult;
  resigned: boolean;
  onSelectTab: (tab: ProfileTabId) => void;
  onRecordChange: (systemAction?: string) => void;
  readinessRef?: React.RefObject<HTMLElement>;
}

const SectionHeader: React.FC<{
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ icon, iconBg, title, badge, action }) => (
  <header className="mb-3 flex items-center justify-between gap-2">
    <div className="flex min-w-0 items-center gap-2">
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
        {icon}
      </span>
      <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {badge}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </header>
);

const FactCell: React.FC<{ label: string; value?: React.ReactNode; mono?: boolean }> = ({ label, value, mono }) => (
  <div className="min-w-0 rounded-lg bg-slate-50/80 px-3 py-2 dark:bg-slate-800/50">
    <div className="text-2xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
    <div className={`mt-0.5 truncate text-sm font-medium text-slate-800 dark:text-slate-100 ${mono ? 'font-mono tabular-nums' : ''}`}>
      {value === undefined || value === null || value === '' ? (
        // Rule 25 §6: không lặp "Chưa cập nhật" ở mọi ô — chỉ hiện "—" mờ, nghĩa để ở tooltip / trình đọc màn hình
        <span className="font-normal text-slate-400 dark:text-slate-500" title="Chưa cập nhật">
          <span aria-hidden="true">—</span>
          <span className="sr-only">Chưa cập nhật</span>
        </span>
      ) : (
        value
      )}
    </div>
  </div>
);

/**
 * Góc nhìn "Tổng quan 360°" mặc định: gom trọn Lý lịch, Pháp lý & Thu nhập, Tổ chức & Tài khoản,
 * Hoàn thiện hồ sơ và Biến động gần nhất trên 1 màn hình Bento duy nhất (giảm tối đa bước chuyển tab).
 */
export const EmployeeOverview360: React.FC<EmployeeOverview360Props> = ({
  master,
  profile,
  profileLoading,
  legal,
  legalLoading,
  timeline = [],
  timelineLoading,
  readiness,
  resigned,
  onSelectTab,
  onRecordChange,
  readinessRef,
}) => {
  const dob = profile?.dateOfBirth ?? master.dateOfBirth;
  const age = calculateAge(dob);
  const gender = profile?.gender ?? master.gender;
  const nationality = profile?.nationality ?? master.nationality;
  const citizenId = profile?.citizenId ?? master.citizenId;
  const phone = profile?.phoneNumber ?? master.phoneNumber;
  const email = profile?.email ?? master.email;
  const primaryAddress = profile?.addresses.find((a) => a.addressType !== 'EmergencyContact' && a.isPrimary)
    ?? profile?.addresses.find((a) => a.addressType !== 'EmergencyContact');
  const emergencyContact = profile?.addresses.find((a) => a.addressType === 'EmergencyContact');
  const highestEdu = profile?.educations.find((e) => e.isHighest) ?? profile?.educations[0];
  const taxDependentCount = profile?.dependents.filter((d) => d.isTaxDependent).length ?? 0;

  const contract = legal?.currentContract;
  const pkg = legal?.currentPackage;
  const recentTimeline = timeline.slice(0, 4);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* ============================================================ CỘT TRÁI (8/12): 360° BENTO CANVAS */}
      <div className="space-y-4 xl:col-span-8">
        {/* 1. Hồ sơ cá nhân, liên hệ & địa chỉ */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <SectionHeader
            icon={<User className="h-4 w-4" />}
            iconBg="bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-400"
            title="Hồ sơ cá nhân & Liên hệ"
            action={
              <Button size="xs" variant="ghost" className="gap-1 text-blue-600 dark:text-sky-400" onClick={() => onSelectTab('background')}>
                Chỉnh sửa lý lịch <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
          />

          {profileLoading && !profile ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => <Skeleton key={idx} className="h-14 rounded-lg" />)}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                <FactCell
                  label="Ngày sinh"
                  value={dob ? (
                    <span className="tabular-nums">
                      {formatDate(dob)}
                      {age !== undefined && <span className="ml-1 font-normal text-slate-500">({age} tuổi)</span>}
                    </span>
                  ) : null}
                />
                <FactCell label="Giới tính" value={gender ? genderLabel(gender) : null} />
                <FactCell label="Quốc tịch" value={nationality} />
                <FactCell label="Tôn giáo" value={profile?.religionName ?? master.religionName} />
                <FactCell label="Tình trạng hôn nhân" value={profile?.maritalStatusName ?? master.maritalStatusName} />
                {(!profile || profile.canViewPii) && (
                  <FactCell
                    label="Số CCCD / CMND"
                    mono
                    value={citizenId}
                  />
                )}
                <FactCell label="SĐT cá nhân" mono value={phone} />
                <FactCell label="Email cá nhân" value={email} />
              </div>

              {/* Địa chỉ cư trú + Liên hệ khẩn cấp */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/30">
                  <Home className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <div className="text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {primaryAddress ? primaryAddress.addressTypeLabel : 'Địa chỉ cư trú'}
                    </div>
                    {primaryAddress ? (
                      <p className="mt-0.5 text-sm text-slate-800 dark:text-slate-100">
                        {[primaryAddress.addressLine, primaryAddress.wardName, primaryAddress.provinceName].filter(Boolean).join(', ')}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectTab('background')}
                        className="mt-0.5 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                      >
                        + Bổ sung địa chỉ cư trú
                      </button>
                    )}
                  </div>
                </div>

                <div className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                  emergencyContact
                    ? 'border-rose-100 bg-rose-50/40 dark:border-rose-950/60 dark:bg-rose-950/20'
                    : 'border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30'
                }`}>
                  <PhoneCall className={`mt-0.5 h-4 w-4 shrink-0 ${emergencyContact ? 'text-rose-500' : 'text-slate-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Liên hệ khẩn cấp
                    </div>
                    {emergencyContact ? (
                      <p className="mt-0.5 text-sm text-slate-800 dark:text-slate-100">
                        <span className="font-semibold">{emergencyContact.contactPersonName}</span>
                        {emergencyContact.relationship && <span className="text-slate-500"> ({emergencyContact.relationship})</span>}
                        {emergencyContact.contactPhoneNumber && (
                          <span className="ml-1.5 font-mono text-xs text-rose-700 dark:text-rose-300">
                            · {emergencyContact.contactPhoneNumber}
                          </span>
                        )}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectTab('background')}
                        className="mt-0.5 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                      >
                        + Thêm người liên hệ khẩn cấp
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Nhận lead tuyển sinh & ghi chú (nếu có) */}
              {(profile?.isSalesman || profile?.notes || master.notes) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2 text-xs dark:border-emerald-950/60 dark:bg-emerald-950/20">
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Lead tuyển sinh: {profile?.isSalesman
                      ? `Đang bật (tối đa ${profile.maxActiveLeads}${profile.isAutoLeadAssigned ? ' · tự động chia' : ''})`
                      : 'Không'}
                  </span>
                  {(profile?.notes || master.notes) && (
                    <span className="min-w-0 truncate text-slate-600 dark:text-slate-300" title={profile?.notes ?? master.notes ?? ''}>
                      Ghi chú: {profile?.notes ?? master.notes}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </article>

        {/* 2. Pháp lý, Hợp đồng & Thu nhập 360° — chỉ khi có hrm.contract.view (API pháp lý trả 403 nếu thiếu) */}
        <Can permission="hrm.contract.view">
        <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <SectionHeader
            icon={<FileText className="h-4 w-4" />}
            iconBg="bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400"
            title="Pháp lý, Hợp đồng & Đãi ngộ"
            action={
              <Button size="xs" variant="ghost" className="gap-1 text-blue-600 dark:text-sky-400" onClick={() => onSelectTab('legal')}>
                Chi tiết pháp lý <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
          />

          {legalLoading && !legal ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Skeleton className="h-32 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          ) : !legal ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Không có dữ liệu pháp lý khả dụng.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Cột Hợp đồng */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Hợp đồng hiện tại
                    </span>
                    {contract && (
                      <StatusBadge
                        status={CONTRACT_STATUS_LABELS[contract.displayStatus].label}
                        label={CONTRACT_STATUS_LABELS[contract.displayStatus].label}
                        tone={CONTRACT_STATUS_LABELS[contract.displayStatus].variant}
                        size="sm"
                      />
                    )}
                  </div>
                  {contract ? (
                    <div className="mt-2 space-y-1.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{contract.contractTypeName}</div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-mono font-medium">{contract.contractNumber}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatDate(contract.effectiveFrom)} → {contract.effectiveTo ? formatDate(contract.effectiveTo) : 'không thời hạn'}
                        </span>
                      </div>
                      {contract.amendments.length > 0 && (
                        <div className="text-xs text-blue-700 dark:text-sky-400">
                          {contract.amendments.length} phụ lục đính kèm
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Chưa có hợp đồng lao động đang hiệu lực.
                      </p>
                      {!resigned && legal.canCreateAction && legal.canManageContract && (
                        <Button size="xs" onClick={() => onRecordChange('RENEW_CONTRACT')} className="gap-1">
                          <FileSignature className="h-3.5 w-3.5" /> Ký HĐ mới
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* MST · BHXH · Ngân hàng tóm tắt */}
                {legal.canViewIdentifiers && (
                  <div className="mt-3 border-t border-slate-200/70 pt-2.5 dark:border-slate-700/70">
                    <div className="mb-1 flex items-center gap-1 text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <Landmark className="h-3 w-3" /> Thuế · BHXH · Ngân hàng
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <div className="truncate">
                        <span className="text-slate-500">MST: </span>
                        <span className="font-mono font-medium text-slate-800 dark:text-slate-100">
                          {legal.identifiers?.taxCode || '—'}
                        </span>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">BHXH: </span>
                        <span className="font-mono font-medium text-slate-800 dark:text-slate-100">
                          {legal.identifiers?.socialInsuranceNumber || '—'}
                        </span>
                      </div>
                      <div className="col-span-2 truncate">
                        <span className="text-slate-500">TK: </span>
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          {legal.identifiers?.bankAccountNumber
                            ? `${legal.identifiers.bankAccountNumber}${legal.identifiers.bankName ? ` · ${legal.identifiers.bankName}` : ''}`
                            : 'Chưa cập nhật'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Cột Lương & Phụ cấp (tôn trọng canViewCompensation) */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <Wallet className="h-3.5 w-3.5" /> Gói thu nhập hiện hành
                  </span>
                  {pkg?.sourceLabel && <Badge variant="info" size="sm">{pkg.sourceLabel}</Badge>}
                </div>
                {!legal.canViewCompensation ? (
                  <p className="mt-3 text-xs italic text-slate-500 dark:text-slate-400">
                    Thông tin lương & phụ cấp được giới hạn theo quyền truy cập.
                  </p>
                ) : pkg ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Tổng thu nhập tháng</span>
                      <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatMoneyVnd(pkg.baseSalary + pkg.monthlyAllowance)} ₫
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/70 text-xs dark:divide-slate-700/60">
                      <div className="flex justify-between py-1">
                        <span className="text-slate-500">Lương cơ bản</span>
                        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatMoneyVnd(pkg.baseSalary)} ₫</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-500">Phụ cấp hằng tháng</span>
                        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatMoneyVnd(pkg.monthlyAllowance)} ₫</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-500">Lương đóng BHXH</span>
                        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                          {pkg.insuranceSalary != null ? `${formatMoneyVnd(pkg.insuranceSalary)} ₫` : '—'}
                        </span>
                      </div>
                    </div>
                    <div className="text-2xs text-slate-500 tabular-nums">
                      Áp dụng từ {formatDate(pkg.effectiveFrom)}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Chưa có mức lương đang áp dụng.</p>
                    {!resigned && legal.canCreateAction && (
                      <Button size="xs" variant="outline" onClick={() => onRecordChange('CHANGE_COMPENSATION')}>
                        Thiết lập lương
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </article>
        </Can>

        {/* 3. Gia đình & Trình độ học vấn */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <SectionHeader
              icon={<Users className="h-4 w-4" />}
              iconBg="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
              title="Gia đình & Người phụ thuộc"
              badge={
                taxDependentCount > 0 ? (
                  <Badge variant="success" size="sm">{taxDependentCount} giảm trừ</Badge>
                ) : undefined
              }
              action={
                <Button size="xs" variant="ghost" className="text-blue-600 dark:text-sky-400" onClick={() => onSelectTab('background')}>
                  Quản lý
                </Button>
              }
            />
            {!profile || profile.dependents.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <HeartHandshake className="h-4 w-4 shrink-0 text-slate-400" />
                <span>Chưa có thông tin người thân / người phụ thuộc thuế TNCN.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {profile.dependents.slice(0, 3).map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-800 dark:text-slate-100">{d.fullName}</span>
                      <span className="ml-1.5 text-xs text-slate-500">· {d.relationshipLabel}</span>
                    </div>
                    {d.isTaxDependent && <Badge variant="success" size="sm">Giảm trừ</Badge>}
                  </li>
                ))}
                {profile.dependents.length > 3 && (
                  <li className="pt-2 text-xs text-blue-600 dark:text-sky-400">
                    +{profile.dependents.length - 3} người thân khác
                  </li>
                )}
              </ul>
            )}
          </article>

          <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <SectionHeader
              icon={<GraduationCap className="h-4 w-4" />}
              iconBg="bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400"
              title="Trình độ & Chứng chỉ"
              badge={
                profile && profile.educations.length > 0 ? (
                  <Badge variant="info" size="sm">{profile.educations.length}</Badge>
                ) : undefined
              }
              action={
                <Button size="xs" variant="ghost" className="text-blue-600 dark:text-sky-400" onClick={() => onSelectTab('background')}>
                  Quản lý
                </Button>
              }
            />
            {!highestEdu ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
                <span>Chưa có thông tin bằng cấp, chuyên ngành hoặc chứng chỉ ngoại ngữ.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {profile!.educations.slice(0, 3).map((edu) => (
                  <li key={edu.id} className="flex items-start justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-100">
                        {edu.levelLabel}{edu.title ? ` · ${edu.title}` : ''}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {[edu.major, edu.school, edu.graduationYear].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </div>
                    {edu.isHighest && <Badge variant="info" size="sm">Cao nhất</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      </div>

      {/* ============================================================ CỘT PHẢI (4/12): OPERATIONAL RAIL */}
      <aside className="space-y-4 xl:col-span-4">
        {/* 1. Tổ chức, Vị trí & Tài khoản đăng nhập (luôn thấy ngay ở 360° mà không cần sang tab Công tác!) */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <SectionHeader
            icon={<Briefcase className="h-4 w-4" />}
            iconBg="bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-400"
            title="Công việc & Tài khoản"
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <InfoLine label="Pháp nhân" value={master.legalEntityName} />
            <InfoLine label="Nơi làm việc" value={master.branchName || 'Trụ sở chính'} />
            <InfoLine label="Đơn vị" value={master.departmentName} />
            <InfoLine label="Vị trí · Bậc" value={[master.positionTitle, master.jobGrade].filter(Boolean).join(' · ')} />
            <InfoLine
              label="Quản lý trực tiếp"
              value={
                master.directManagerFullName && master.reportingManagerEmployeeId ? (
                  <EmployeeNameTag
                    employeeId={master.reportingManagerEmployeeId}
                    name={master.directManagerFullName}
                    to={`/hrm/employees/${master.reportingManagerEmployeeId}`}
                    nameClassName="font-medium"
                  />
                ) : (
                  master.directManagerFullName
                )
              }
            />
            <InfoLine label="Ngày vào làm" value={formatDate(master.hireDate)} />
            <EmployeeAccountInfo employeeId={master.id} fallbackUsername={master.username} />
          </div>
          {!resigned && (
            <Can permission="hrm.action.create">
              <div className="mt-3">
                {/* Rule 25 §6: câu hướng dẫn tĩnh → tooltip của nút */}
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => onRecordChange()}
                  title="Đổi đơn vị, vị trí, quản lý hoặc lương qua Ghi nhận thay đổi để lưu quyết định"
                >
                  Ghi nhận thay đổi
                </Button>
              </div>
            </Can>
          )}
        </article>

        {/* 2. Mức độ hoàn thiện hồ sơ (Actionable Checklist) */}
        <article
          ref={readinessRef}
          className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <SectionHeader
            icon={<CheckCircle2 className="h-4 w-4" />}
            iconBg={
              readiness.tone === 'success'
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                : readiness.tone === 'warning'
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                  : 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
            }
            title="Hoàn thiện hồ sơ 360°"
            badge={
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {readiness.score}%
              </span>
            }
          />
          <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                readiness.tone === 'success'
                  ? 'bg-emerald-500'
                  : readiness.tone === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
              }`}
              style={{ width: `${readiness.score}%` }}
            />
          </div>
          <ul className="space-y-1.5">
            {readiness.items.map((item) => (
              <li key={item.id}>
                {item.done ? (
                  <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-slate-600 dark:text-slate-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate line-through decoration-slate-300 dark:decoration-slate-600">{item.label}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (item.action && !resigned) onRecordChange(item.action);
                      else onSelectTab(item.targetTab);
                    }}
                    className="group flex w-full items-center justify-between gap-2 rounded-lg border border-transparent bg-slate-50/80 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-blue-200 hover:bg-blue-50/60 dark:bg-slate-800/40 dark:hover:border-blue-900 dark:hover:bg-blue-950/40"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      {item.id === 'contract' ? (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                      ) : (
                        <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-100">{item.label}</div>
                        <div className="truncate text-2xs text-slate-500 dark:text-slate-400">{item.hint}</div>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </article>

        {/* 3. Diễn biến công tác gần nhất */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <SectionHeader
            icon={<History className="h-4 w-4" />}
            iconBg="bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400"
            title="Diễn biến gần nhất"
            action={
              <Button size="xs" variant="ghost" className="gap-1 text-blue-600 dark:text-sky-400" onClick={() => onSelectTab('work')}>
                Toàn bộ ({timeline.length}) <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
          />
          {timelineLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-12 rounded-lg" />
            </div>
          ) : recentTimeline.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Chưa có sự kiện biến động công tác nào được ghi nhận.
            </p>
          ) : (
            <ol className="relative space-y-3 border-l-2 border-slate-200 pl-4 dark:border-slate-700">
              {recentTimeline.map((item) => {
                const status = STATUS_LABELS[item.status] ?? STATUS_LABELS.Applied;
                return (
                  <li key={`${item.kind}-${item.id}`} className="relative">
                    <span
                      className={`absolute -left-[25px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900 ${
                        item.status === 'Submitted'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-sky-300'
                      }`}
                    >
                      <DecisionIcon name={item.icon} className="h-3 w-3" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {hrmEventTitle(item.title)}
                        </span>
                        <StatusBadge status={status.label} label={status.label} tone={status.variant} size="sm" />
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{item.summary}</p>
                      <div className="mt-0.5 font-mono text-2xs tabular-nums text-slate-400">
                        Hiệu lực {formatDate(item.effectiveDate)}
                        {item.decisionNumber ? ` · QĐ ${item.decisionNumber}` : ''}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </article>
      </aside>
    </div>
  );
};
