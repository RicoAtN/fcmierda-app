export type LongTermReasonKey =
  | "injured"
  | "under_thumb"
  | "papa_duties"
  | "abroad";

export interface LongTermStatusOption {
  key: LongTermReasonKey;
  value: `lt:${LongTermReasonKey}`;
  label: string;
  shortLabel: string;
  emoji: string;
}

export const LONG_TERM_STATUS_OPTIONS: LongTermStatusOption[] = [
  {
    key: "injured",
    value: "lt:injured",
    label: "Injured",
    shortLabel: "Injured",
    emoji: "🩹",
  },
  {
    key: "under_thumb",
    value: "lt:under_thumb",
    label: "Under the thumb",
    shortLabel: "Under thumb",
    emoji: "🫡",
  },
  {
    key: "papa_duties",
    value: "lt:papa_duties",
    label: "Papa duties",
    shortLabel: "Papa duties",
    emoji: "🍼",
  },
  {
    key: "abroad",
    value: "lt:abroad",
    label: "Out of country",
    shortLabel: "Abroad",
    emoji: "✈️",
  },
];

const BY_KEY = new Map<string, LongTermStatusOption>(
  LONG_TERM_STATUS_OPTIONS.map((o) => [o.key, o])
);

export function isLongTermStatus(status?: string | null): boolean {
  if (!status) return false;
  const key = status.startsWith("lt:") ? status.slice(3) : "";
  return BY_KEY.has(key);
}

export function getLongTermReasonKey(valOrKey?: string | null): LongTermReasonKey | null {
  if (!valOrKey) return null;
  const raw = valOrKey.startsWith("lt:") ? valOrKey.slice(3) : valOrKey;
  return BY_KEY.has(raw) ? (raw as LongTermReasonKey) : null;
}

export function toLongTermAttendanceValue(key?: string | null): `lt:${LongTermReasonKey}` | null {
  const valid = getLongTermReasonKey(key);
  return valid ? `lt:${valid}` : null;
}

export function getLongTermMeta(valOrKey?: string | null): LongTermStatusOption | null {
  const key = getLongTermReasonKey(valOrKey);
  return key ? BY_KEY.get(key) ?? null : null;
}

export function isAbsentStatus(status?: string | null): boolean {
  return status === "absent" || isLongTermStatus(status);
}

