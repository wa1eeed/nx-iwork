// Working-hours gate for the scheduler. A schedule marked workingHoursOnly fires
// only inside the company's CompanyHours windows (in the schedule's timezone).
// No hours configured → always open (default behaviour, unchanged).

import { db } from '@/lib/db';

const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export async function isWithinWorkingHours(
  companyId: string,
  now: Date = new Date(),
  timezone = 'Asia/Riyadh',
): Promise<boolean> {
  const hours = await db.companyHours.findMany({
    where: { companyId },
    select: { dayOfWeek: true, startTime: true, endTime: true },
  });
  if (hours.length === 0) return true; // unconfigured = always open

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun';
  let hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  if (hh === '24') hh = '00'; // some runtimes render midnight as 24
  const dow = DOW[wd] ?? 0;
  const hm = `${hh}:${mm}`; // zero-padded "HH:MM" — lexical compare matches time order

  return hours.some((h) => h.dayOfWeek === dow && h.startTime <= hm && hm < h.endTime);
}
