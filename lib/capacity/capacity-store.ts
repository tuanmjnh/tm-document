'use client';

import { getKvValue, setKvValue } from '@/lib/cache/offline-db';
import {
  CapacityProfileSchema,
  createDemoCapacityProfile,
  type CapacityProfile,
} from '@/shared/capacity/schema';

export const CAPACITY_KV_KEY = 'tm_capacity_profile_v1';

export async function loadCapacityProfile(): Promise<CapacityProfile> {
  const stored = await getKvValue<unknown>(CAPACITY_KV_KEY, null);
  if (stored && typeof stored === 'object') {
    const parsed = CapacityProfileSchema.safeParse(stored);
    if (parsed.success) {
      return parsed.data;
    }
  }
  const demo = createDemoCapacityProfile();
  await setKvValue(CAPACITY_KV_KEY, demo);
  return demo;
}

export async function saveCapacityProfile(
  profile: CapacityProfile
): Promise<CapacityProfile> {
  const normalized: CapacityProfile = {
    ...profile,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  await setKvValue(CAPACITY_KV_KEY, normalized);
  return normalized;
}

export async function resetDemoCapacityProfile(): Promise<CapacityProfile> {
  const demo = createDemoCapacityProfile();
  await setKvValue(CAPACITY_KV_KEY, demo);
  return demo;
}

export async function restoreCapacityProfileSnapshot(
  incoming: unknown
): Promise<boolean> {
  const parsed = CapacityProfileSchema.safeParse(incoming);
  if (!parsed.success) return false;
  await setKvValue(CAPACITY_KV_KEY, parsed.data);
  return true;
}
