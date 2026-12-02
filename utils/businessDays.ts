import { Application, ApplicationStatus } from '../types';

/**
 * Counts working/business days elapsed between `from` and `to`,
 * excluding Friday (5) and Saturday (6).
 */
export function countBusinessDays(from: Date | string, to: Date | string = new Date()): number {
  const start = new Date(from);
  const end = new Date(to);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;

  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  if (endDay <= startDay) return 0;

  let count = 0;
  const cur = new Date(startDay);
  cur.setDate(cur.getDate() + 1);

  while (cur <= endDay) {
    const dayOfWeek = cur.getDay(); // 5 = Friday, 6 = Saturday
    if (dayOfWeek !== 5 && dayOfWeek !== 6) {
      count++;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

const FINALIZED_STATUSES: ApplicationStatus[] = [
  ApplicationStatus.APPROVED,
  ApplicationStatus.AMOUNT_TRANSFERRED,
  ApplicationStatus.REJECTED,
  ApplicationStatus.CANCELLED_BY_CLIENT,
];

export function isApplicationFinalized(status: ApplicationStatus): boolean {
  return FINALIZED_STATUSES.includes(status);
}

/**
 * Returns the most recent activity/update timestamp for an application
 * across lastStageDate, comments, history, and submission date.
 */
export function getLastUpdateTimestamp(app: Application): string {
  const candidates: number[] = [];

  const pushDate = (val?: string) => {
    if (!val) return;
    const t = new Date(val).getTime();
    if (!isNaN(t)) candidates.push(t);
  };

  pushDate(app.lastStageDate);
  pushDate(app.submittedAt);
  pushDate(app.createdAt);

  if (Array.isArray(app.comments)) {
    app.comments.forEach(c => pushDate(c.createdAt));
  }
  if (Array.isArray(app.history)) {
    app.history.forEach(h => pushDate(h.timestamp));
  }

  if (candidates.length === 0) return new Date().toISOString();
  return new Date(Math.max(...candidates)).toISOString();
}

export interface ApplicationSlaStatus {
  isFinalized: boolean;
  businessDaysSinceSubmitted: number;
  businessDaysSinceLastUpdate: number;
  isOver5BusinessDays: boolean;
  isStaleNoDailyUpdate: boolean;
  isRedAlert: boolean;
}

/**
 * Evaluates SLA / aging flags for an application (excluding Fridays & Saturdays):
 * - isOver5BusinessDays: >= 5 business days since submission and still not accepted/rejected.
 * - isStaleNoDailyUpdate: >= 1 business day since last update and still not accepted/rejected.
 */
export function getApplicationSlaStatus(app: Application, now: Date = new Date()): ApplicationSlaStatus {
  const isFinalized = isApplicationFinalized(app.status);
  if (isFinalized) {
    return {
      isFinalized: true,
      businessDaysSinceSubmitted: 0,
      businessDaysSinceLastUpdate: 0,
      isOver5BusinessDays: false,
      isStaleNoDailyUpdate: false,
      isRedAlert: false,
    };
  }

  const submittedRef = app.submittedAt || app.createdAt;
  const lastUpdateRef = getLastUpdateTimestamp(app);

  const businessDaysSinceSubmitted = submittedRef ? countBusinessDays(submittedRef, now) : 0;
  const businessDaysSinceLastUpdate = countBusinessDays(lastUpdateRef, now);

  const isOver5BusinessDays = businessDaysSinceSubmitted >= 5;
  const isStaleNoDailyUpdate = businessDaysSinceLastUpdate >= 1;

  return {
    isFinalized: false,
    businessDaysSinceSubmitted,
    businessDaysSinceLastUpdate,
    isOver5BusinessDays,
    isStaleNoDailyUpdate,
    isRedAlert: isOver5BusinessDays || isStaleNoDailyUpdate,
  };
}

export interface FollowUpShortcut {
  id: string;
  label: string;
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
}

const toLocalYMD = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const toLocalHM = (d: Date): string => {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

/**
 * Generates quick Arabic scheduling shortcuts relative to `now`
 * (e.g. بعد ساعتين، بكرا، بعد بكرا، يوم الخميس، الأحد القادم، بعد أسبوع).
 */
export function getQuickFollowUpShortcuts(now: Date = new Date()): FollowUpShortcut[] {
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const afterTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);

  // Upcoming Thursday (day 4)
  const daysToThu = (4 - now.getDay() + 7) % 7 || 7;
  const nextThursday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToThu);

  // Upcoming Sunday (day 0)
  const daysToSun = (0 - now.getDay() + 7) % 7 || 7;
  const nextSunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSun);

  const nextWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);

  return [
    { id: '2h', label: 'اليوم (+ساعتين)', dateStr: toLocalYMD(inTwoHours), timeStr: toLocalHM(inTwoHours) },
    { id: 'tomorrow', label: 'بكرا', dateStr: toLocalYMD(tomorrow), timeStr: '11:00' },
    { id: 'after_tomorrow', label: 'بعد بكرا', dateStr: toLocalYMD(afterTomorrow), timeStr: '11:00' },
    { id: 'thursday', label: 'يوم الخميس', dateStr: toLocalYMD(nextThursday), timeStr: '12:00' },
    { id: 'sunday', label: 'الأحد القادم', dateStr: toLocalYMD(nextSunday), timeStr: '11:00' },
    { id: 'week', label: 'بعد أسبوع', dateStr: toLocalYMD(nextWeek), timeStr: '11:00' },
  ];
}

export interface ClientTypeBadge {
  label: 'مزارع' | 'تاجر' | 'مؤسسة';
  className: string;
}

/**
 * Maps an application's profession/clientType string to a normalized Arabic client category badge
 * (تاجر / مزارع / مؤسسة) to display alongside the application status.
 */
export function getClientTypeBadge(profession?: string): ClientTypeBadge {
  const raw = (profession || '').trim();
  const upper = raw.toUpperCase();

  if (upper === 'MERCHANT' || upper === 'TRADER' || raw.includes('تاجر')) {
    return {
      label: 'تاجر',
      className: 'bg-blue-50 text-blue-700 border-blue-200'
    };
  }
  if (
    upper === 'COMPANY' ||
    upper === 'INSTITUTION' ||
    upper === 'EQUIPMENT_OWNER' ||
    raw.includes('مؤسسة') ||
    raw.includes('شركة')
  ) {
    return {
      label: 'مؤسسة',
      className: 'bg-purple-50 text-purple-700 border-purple-200'
    };
  }
  // Default / FARMER / FARM_OWNER / agricultural activity
  return {
    label: 'مزارع',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  };
}

