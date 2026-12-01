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
