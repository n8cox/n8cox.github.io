export type PulseStatus = 'green' | 'amber' | 'red';

/** Pulse Board's card, plus the fields a production log needs. */
export interface PulseCard {
  id: string;
  title: string;
  status: PulseStatus;
  note: string;
  updatedAt: string;
  version?: string;
  /** Who it hit. Bugs and show-stoppers only. */
  reach?: string;
  /** When somebody reported it. With updatedAt (fix live), gives time to fix. */
  reportedAt?: string;
  /** False when the fix is live but nobody has confirmed it on the device that broke. */
  confirmed?: boolean;
  /** Set when the live game was down for everyone: the worst-case window. */
  downFrom?: string;
  downTo?: string;
}

export interface Release {
  sha: string;
  at: string;
  version: string | null;
  gate: boolean | null;
  subject: string;
}

export const STATUS_LABELS: Record<PulseStatus, string> = {
  green: 'UPDATE',
  amber: 'BUG',
  red: 'SHOW-STOPPER',
};
