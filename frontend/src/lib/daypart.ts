/** Buổi trong ngày — nguồn duy nhất cho cả lời chào trang chủ và ánh sáng nền kính mờ. */
export type Daypart = 'morning' | 'midday' | 'afternoon' | 'evening';

export function resolveDaypart(d: Date): Daypart {
  const h = d.getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 14) return 'midday';
  if (h >= 14 && h < 18) return 'afternoon';
  return 'evening';
}

const GREETING: Record<Daypart, string> = {
  morning: 'Chào buổi sáng',
  midday: 'Chào buổi trưa',
  afternoon: 'Chào buổi chiều',
  evening: 'Chào buổi tối',
};

export const greetingFor = (d: Date): string => GREETING[resolveDaypart(d)];
