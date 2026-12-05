import type { EmployeeMaster360 } from '@/types/employee';
import type { EmployeeLegal } from '@/features/hrm-legal/api';
import type { EmployeeProfile } from '../api';

export type ProfileTabId = 'overview' | 'background' | 'legal' | 'work' | 'rewards';

export interface ReadinessCheckItem {
  id: string;
  label: string;
  done: boolean;
  hint: string;
  targetTab: ProfileTabId;
  /** Nếu có: mở thẳng drawer "Ghi nhận thay đổi" với systemAction này (khi nhân sự chưa nghỉ việc). */
  action?: string;
}

export interface ProfileReadinessResult {
  score: number;
  completedCount: number;
  totalCount: number;
  tone: 'success' | 'warning' | 'danger';
  items: ReadinessCheckItem[];
}

export interface EmployeeAccountSnapshot {
  workEmail?: string | null;
  workPhone?: string | null;
  username?: string | null;
  userId?: string | null;
  isUserActive?: boolean | null;
}

/**
 * Tính mức độ hoàn thiện hồ sơ 360° từ dữ liệu thật của API.
 * Tôn trọng quyền xem dữ liệu nhạy cảm (canViewPii, canViewIdentifiers): chỉ đánh giá mục người dùng được xem.
 */
export function computeProfileReadiness(params: {
  master: EmployeeMaster360;
  profile?: EmployeeProfile | null;
  legal?: EmployeeLegal | null;
  account?: EmployeeAccountSnapshot | null;
}): ProfileReadinessResult {
  const { master, profile, legal, account } = params;
  const items: ReadinessCheckItem[] = [];

  const dob = profile?.dateOfBirth ?? master.dateOfBirth;
  const gender = profile?.gender ?? master.gender;
  items.push({
    id: 'personal',
    label: 'Ngày sinh & giới tính',
    done: Boolean(dob && gender),
    hint: !dob && !gender ? 'Thiếu ngày sinh và giới tính' : !dob ? 'Thiếu ngày sinh' : 'Thiếu giới tính',
    targetTab: 'background',
  });

  if (!profile || profile.canViewPii) {
    const cccd = profile?.citizenId ?? master.citizenId;
    items.push({
      id: 'citizen-id',
      label: 'Số CCCD / CMND',
      done: Boolean(cccd && cccd.trim().length > 0),
      hint: 'Bổ sung số CCCD và nơi cấp',
      targetTab: 'background',
    });
  }

  const phone = profile?.phoneNumber ?? master.phoneNumber;
  const email = profile?.email ?? master.email;
  items.push({
    id: 'contact',
    label: 'Liên hệ cá nhân (SĐT / Email)',
    done: Boolean(phone && email),
    hint: !phone && !email ? 'Thiếu SĐT và email cá nhân' : !phone ? 'Thiếu số điện thoại' : 'Thiếu email cá nhân',
    targetTab: 'background',
  });

  if (profile) {
    const hasResidence = profile.addresses.some((a) => a.addressType !== 'EmergencyContact');
    const hasEmergency = profile.addresses.some((a) => a.addressType === 'EmergencyContact');
    items.push({
      id: 'address',
      label: 'Địa chỉ & liên hệ khẩn cấp',
      done: hasResidence && hasEmergency,
      hint: !hasResidence && !hasEmergency
        ? 'Chưa có địa chỉ và liên hệ khẩn cấp'
        : !hasEmergency
          ? 'Chưa có người liên hệ khẩn cấp'
          : 'Chưa có địa chỉ cư trú',
      targetTab: 'background',
    });

    items.push({
      id: 'education',
      label: 'Trình độ / bằng cấp',
      done: profile.educations.length > 0,
      hint: 'Chưa cập nhật học vấn hoặc chứng chỉ',
      targetTab: 'background',
    });
  }

  if (legal) {
    const hasContract = Boolean(legal.currentContract) || legal.upcomingContracts.length > 0;
    items.push({
      id: 'contract',
      label: 'Hợp đồng lao động hiệu lực',
      done: hasContract,
      hint: legal.unsignedContracts.length > 0 ? 'Có hợp đồng chưa ký' : 'Chưa ký hợp đồng lao động',
      targetTab: 'legal',
      action: hasContract ? undefined : 'RENEW_CONTRACT',
    });

    if (legal.canViewIdentifiers) {
      const idf = legal.identifiers;
      const hasAllLegalIds = Boolean(idf?.taxCode && idf?.socialInsuranceNumber && idf?.bankAccountNumber);
      const missing: string[] = [];
      if (!idf?.taxCode) missing.push('MST');
      if (!idf?.socialInsuranceNumber) missing.push('BHXH');
      if (!idf?.bankAccountNumber) missing.push('TK ngân hàng');
      items.push({
        id: 'legal-ids',
        label: 'Thuế · BHXH · Ngân hàng',
        done: hasAllLegalIds,
        hint: missing.length > 0 ? `Thiếu ${missing.join(', ')}` : 'Đầy đủ',
        targetTab: 'legal',
      });
    }
  }

  const hasAccount = Boolean(account?.username ?? master.username);
  const hasWorkContact = Boolean(account?.workEmail || account?.workPhone);
  items.push({
    id: 'work-account',
    label: 'Tài khoản & liên hệ công việc',
    done: hasAccount && hasWorkContact,
    hint: !hasAccount ? 'Chưa gắn tài khoản đăng nhập' : 'Chưa có email / SĐT công việc',
    targetTab: 'work',
  });

  const completedCount = items.filter((i) => i.done).length;
  const totalCount = items.length;
  const score = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const tone: ProfileReadinessResult['tone'] = score >= 80 ? 'success' : score >= 50 ? 'warning' : 'danger';

  return { score, completedCount, totalCount, tone, items };
}

/** Tính tuổi từ ngày sinh ISO (yyyy-MM-dd). */
export function calculateAge(dateOfBirth?: string | null, today = new Date()): number | undefined {
  if (!dateOfBirth) return undefined;
  const parsed = new Date(dateOfBirth.slice(0, 10));
  if (Number.isNaN(parsed.getTime())) return undefined;
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : undefined;
}

export function getEmployeeInitials(firstName?: string | null, lastName?: string | null, fullName?: string | null): string {
  const fromParts = `${lastName?.trim()?.[0] ?? ''}${firstName?.trim()?.[0] ?? ''}`.toUpperCase();
  if (fromParts) return fromParts;
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'NV';
}
