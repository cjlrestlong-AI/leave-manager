import { readJSON, writeJSON, removeKey } from '@/lib/storage';

const K_QUOTAS = 'quotas';
const K_QUOTA_DEFAULTS = 'quota-defaults';

export interface QuotaDefaults {
  annual: number;
}

export const DEFAULT_QUOTA_DEFAULTS: QuotaDefaults = {
  annual: 14,
};

/** key 格式：`${employeeId}:${year}` -> 年假天數配額 */
export type QuotaMap = Record<string, number>;

export function quotaKey(employeeId: string, year: number): string {
  return `${employeeId}:${year}`;
}

export function loadQuotaMap(): QuotaMap {
  return readJSON<QuotaMap>(K_QUOTAS, {});
}

export function saveQuotaMap(map: QuotaMap): void {
  writeJSON(K_QUOTAS, map);
}

export function loadQuotaDefaults(): QuotaDefaults {
  return { ...DEFAULT_QUOTA_DEFAULTS, ...readJSON<Partial<QuotaDefaults>>(K_QUOTA_DEFAULTS, {}) };
}

export function saveQuotaDefaults(d: QuotaDefaults): void {
  writeJSON(K_QUOTA_DEFAULTS, d);
}

export function getEmployeeAnnualQuota(
  map: QuotaMap,
  defaults: QuotaDefaults,
  employeeId: string,
  year: number,
): number {
  const custom = map[quotaKey(employeeId, year)];
  return typeof custom === 'number' && Number.isFinite(custom) && custom >= 0 ? custom : defaults.annual;
}

export function clearQuotas(): void {
  removeKey(K_QUOTAS);
  removeKey(K_QUOTA_DEFAULTS);
}
