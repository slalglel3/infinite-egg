import {
  createEmptyMissionCounters,
  getPeriodKeys,
} from '../data/missions';
import {
  DEFAULT_OWNED_SKIN_IDS,
  evaluateSkinUnlockProgress,
  SKIN_CATALOG,
} from '../data/skinCatalog';
import type {
  MissionBucket,
  MissionPeriodCounters,
  UserProgress,
  UserSettings,
} from '../types/game';
import { syncTimedProgress } from './economyService';

export const STORAGE_KEY = 'infinite_egg_save_v2';
export const LEGACY_STORAGE_KEY = 'infinite_egg_wireframe_v1';
export const DEFAULT_MAX_STAMINA = 50;

let lastSavedSnapshot: string | null = null;

export function resetSavedSnapshotCache(): void {
  lastSavedSnapshot = null;
}

export function getExpRequiredForLevel(level: number): number {
  const safeLv = Math.max(1, Math.floor(level));
  return Math.round(80 + (safeLv - 1) * 40);
}

export function createMissionBucket(periodKey: string): MissionBucket {
  return {
    periodKey,
    counters: createEmptyMissionCounters(),
    claimedIds: [],
  };
}

function normalizeCounters(raw: unknown): MissionPeriodCounters {
  const base = createEmptyMissionCounters();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<Record<keyof MissionPeriodCounters, unknown>>;
  (Object.keys(base) as Array<keyof MissionPeriodCounters>).forEach((k) => {
    const val = src[k];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      base[k] = Math.floor(val);
    }
  });
  return base;
}

function normalizeBucket(raw: unknown, fallbackPeriodKey: string): MissionBucket {
  if (!raw || typeof raw !== 'object') return createMissionBucket(fallbackPeriodKey);
  const src = raw as Partial<MissionBucket>;
  return {
    periodKey: typeof src.periodKey === 'string' ? src.periodKey : fallbackPeriodKey,
    counters: normalizeCounters(src.counters),
    claimedIds: Array.isArray(src.claimedIds)
      ? src.claimedIds.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

function normalizeSettings(raw: unknown): UserSettings {
  if (!raw || typeof raw !== 'object') {
    return { soundMuted: false, hapticsEnabled: true };
  }
  const src = raw as Partial<UserSettings>;
  return {
    soundMuted: Boolean(src.soundMuted),
    hapticsEnabled: typeof src.hapticsEnabled === 'boolean' ? src.hapticsEnabled : true,
  };
}

export function addCountersDelta(
  progress: UserProgress,
  delta: Partial<MissionPeriodCounters>
): UserProgress {
  const addTo = (bucket: MissionBucket): MissionBucket => {
    const next = { ...bucket.counters };
    (Object.keys(delta) as Array<keyof MissionPeriodCounters>).forEach((k) => {
      const amount = delta[k];
      if (amount && amount > 0) {
        next[k] = (next[k] ?? 0) + amount;
      }
    });
    return { ...bucket, counters: next };
  };

  return {
    ...progress,
    missions: {
      daily: addTo(progress.missions.daily),
      weekly: addTo(progress.missions.weekly),
      monthly: addTo(progress.missions.monthly),
      cumulative: addTo(progress.missions.cumulative),
    },
  };
}

export function applyExpAndLevelUp(
  progress: UserProgress,
  expGain: number
): { progress: UserProgress; levelsGained: number; previousLevel: number; newLevel: number } {
  const previousLevel = progress.level;
  let level = progress.level;
  let exp = progress.exp + Math.max(0, Math.floor(expGain));
  let levelsGained = 0;

  while (exp >= getExpRequiredForLevel(level)) {
    exp -= getExpRequiredForLevel(level);
    level += 1;
    levelsGained += 1;
  }

  return {
    progress: { ...progress, level, exp },
    levelsGained,
    previousLevel,
    newLevel: level,
  };
}

export function applyAutoSkinUnlocks(progress: UserProgress): {
  progress: UserProgress;
  newlyUnlockedSkinIds: string[];
} {
  const ownedSet = new Set(progress.ownedSkinIds);
  const newlyUnlockedSkinIds: string[] = [];

  for (const skin of SKIN_CATALOG) {
    if (ownedSet.has(skin.id)) continue;
    const rule = skin.unlockRule;
    if (rule.kind === 'BUYABLE' || rule.kind === 'GACHA') continue;
    const evalRes = evaluateSkinUnlockProgress(skin, progress);
    if (rule.kind === 'DEFAULT' || evalRes.isReadyToUnlock) {
      ownedSet.add(skin.id);
      newlyUnlockedSkinIds.push(skin.id);
    }
  }

  if (newlyUnlockedSkinIds.length === 0) {
    return { progress, newlyUnlockedSkinIds };
  }

  return {
    progress: {
      ...progress,
      ownedSkinIds: Array.from(ownedSet),
    },
    newlyUnlockedSkinIds,
  };
}

export function getInitialProgress(now: number = Date.now()): UserProgress {
  const keys = getPeriodKeys(now);
  return {
    version: 2,
    nickname: '에그 러너',
    level: 1,
    exp: 0,
    stamina: DEFAULT_MAX_STAMINA,
    maxStamina: DEFAULT_MAX_STAMINA,
    lastStaminaRegenAt: now,
    feathers: 200,
    ownedSkinIds: [...DEFAULT_OWNED_SKIN_IDS],
    equippedSkinId: DEFAULT_OWNED_SKIN_IDS[0],
    gachaPityCount: 0,
    totalGachaPulls: 0,
    bestDistanceMeters: 0,
    totalDistanceMeters: 0,
    totalGamesPlayed: 0,
    totalJumps: 0,
    totalBandages: 0,
    totalFeathersEarned: 0,
    bossClears: 0,
    timeAttackClears: 0,
    missions: {
      daily: createMissionBucket(keys.daily),
      weekly: createMissionBucket(keys.weekly),
      monthly: createMissionBucket(keys.monthly),
      cumulative: createMissionBucket(keys.cumulative),
    },
    challengeDateKey: keys.daily,
    bossEntriesUsed: 0,
    endlessBonusClaimed: false,
    settings: {
      soundMuted: false,
      hapticsEnabled: true,
    },
  };
}

function hydrateV2Progress(data: Record<string, unknown>, now: number): UserProgress {
  const base = getInitialProgress(now);
  const keys = getPeriodKeys(now);
  const rawMissions =
    data.missions && typeof data.missions === 'object'
      ? (data.missions as Record<string, unknown>)
      : {};

  const ownedSkinIds = Array.isArray(data.ownedSkinIds)
    ? data.ownedSkinIds.filter(
        (id): id is string =>
          typeof id === 'string' && SKIN_CATALOG.some((s) => s.id === id)
      )
    : [...DEFAULT_OWNED_SKIN_IDS];
  if (!ownedSkinIds.includes('little-egg')) {
    ownedSkinIds.unshift('little-egg');
  }

  const equippedSkinId =
    typeof data.equippedSkinId === 'string' && ownedSkinIds.includes(data.equippedSkinId)
      ? data.equippedSkinId
      : ownedSkinIds[0];

  const hydrated: UserProgress = {
    version: 2,
    nickname:
      typeof data.nickname === 'string' && data.nickname.trim().length > 0
        ? data.nickname.trim().slice(0, 12)
        : base.nickname,
    level:
      typeof data.level === 'number' && Number.isFinite(data.level) && data.level >= 1
        ? Math.floor(data.level)
        : 1,
    exp:
      typeof data.exp === 'number' && Number.isFinite(data.exp) && data.exp >= 0
        ? Math.floor(data.exp)
        : 0,
    stamina:
      typeof data.stamina === 'number' && Number.isFinite(data.stamina) && data.stamina >= 0
        ? Math.floor(data.stamina)
        : base.stamina,
    maxStamina:
      typeof data.maxStamina === 'number' && Number.isFinite(data.maxStamina) && data.maxStamina >= 10
        ? Math.floor(data.maxStamina)
        : DEFAULT_MAX_STAMINA,
    lastStaminaRegenAt:
      typeof data.lastStaminaRegenAt === 'number' && Number.isFinite(data.lastStaminaRegenAt)
        ? data.lastStaminaRegenAt
        : now,
    feathers:
      typeof data.feathers === 'number' && Number.isFinite(data.feathers) && data.feathers >= 0
        ? Math.floor(data.feathers)
        : base.feathers,
    ownedSkinIds: Array.from(new Set(ownedSkinIds)),
    equippedSkinId,
    gachaPityCount:
      typeof data.gachaPityCount === 'number' && Number.isFinite(data.gachaPityCount) && data.gachaPityCount >= 0
        ? Math.floor(data.gachaPityCount)
        : 0,
    totalGachaPulls:
      typeof data.totalGachaPulls === 'number' && Number.isFinite(data.totalGachaPulls) && data.totalGachaPulls >= 0
        ? Math.floor(data.totalGachaPulls)
        : 0,
    bestDistanceMeters:
      typeof data.bestDistanceMeters === 'number' && Number.isFinite(data.bestDistanceMeters) && data.bestDistanceMeters >= 0
        ? Math.floor(data.bestDistanceMeters)
        : 0,
    totalDistanceMeters:
      typeof data.totalDistanceMeters === 'number' && Number.isFinite(data.totalDistanceMeters) && data.totalDistanceMeters >= 0
        ? Math.floor(data.totalDistanceMeters)
        : 0,
    totalGamesPlayed:
      typeof data.totalGamesPlayed === 'number' && Number.isFinite(data.totalGamesPlayed) && data.totalGamesPlayed >= 0
        ? Math.floor(data.totalGamesPlayed)
        : 0,
    totalJumps:
      typeof data.totalJumps === 'number' && Number.isFinite(data.totalJumps) && data.totalJumps >= 0
        ? Math.floor(data.totalJumps)
        : 0,
    totalBandages:
      typeof data.totalBandages === 'number' && Number.isFinite(data.totalBandages) && data.totalBandages >= 0
        ? Math.floor(data.totalBandages)
        : 0,
    totalFeathersEarned:
      typeof data.totalFeathersEarned === 'number' && Number.isFinite(data.totalFeathersEarned) && data.totalFeathersEarned >= 0
        ? Math.floor(data.totalFeathersEarned)
        : 0,
    bossClears:
      typeof data.bossClears === 'number' && Number.isFinite(data.bossClears) && data.bossClears >= 0
        ? Math.floor(data.bossClears)
        : 0,
    timeAttackClears:
      typeof data.timeAttackClears === 'number' && Number.isFinite(data.timeAttackClears) && data.timeAttackClears >= 0
        ? Math.floor(data.timeAttackClears)
        : 0,
    missions: {
      daily: normalizeBucket(rawMissions.daily, keys.daily),
      weekly: normalizeBucket(rawMissions.weekly, keys.weekly),
      monthly: normalizeBucket(rawMissions.monthly, keys.monthly),
      cumulative: normalizeBucket(rawMissions.cumulative, keys.cumulative),
    },
    challengeDateKey:
      typeof data.challengeDateKey === 'string' ? data.challengeDateKey : keys.daily,
    bossEntriesUsed:
      typeof data.bossEntriesUsed === 'number' && Number.isFinite(data.bossEntriesUsed) && data.bossEntriesUsed >= 0
        ? Math.floor(data.bossEntriesUsed)
        : 0,
    endlessBonusClaimed: Boolean(data.endlessBonusClaimed),
    settings: normalizeSettings(data.settings),
  };

  return syncTimedProgress(hydrated, now);
}

export function loadUserProgress(now: number = Date.now()): UserProgress {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object') {
        lastSavedSnapshot = rawV2;
        const hydrated = hydrateV2Progress(parsed as Record<string, unknown>, now);
        return applyAutoSkinUnlocks(hydrated).progress;
      }
    }

    // 기존 v1 세이브 자동 마이그레이션
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as {
        bestDistanceMeters?: number;
        totalGamesPlayed?: number;
      };
      const base = getInitialProgress(now);
      const best =
        typeof parsed.bestDistanceMeters === 'number' && parsed.bestDistanceMeters > 0
          ? Math.floor(parsed.bestDistanceMeters)
          : 0;
      const games =
        typeof parsed.totalGamesPlayed === 'number' && parsed.totalGamesPlayed > 0
          ? Math.floor(parsed.totalGamesPlayed)
          : 0;
      const migrated: UserProgress = {
        ...base,
        bestDistanceMeters: best,
        totalDistanceMeters: best,
        totalGamesPlayed: games,
        missions: {
          ...base.missions,
          cumulative: {
            ...base.missions.cumulative,
            counters: {
              ...base.missions.cumulative.counters,
              distanceMeters: best,
              gamesPlayed: games,
            },
          },
        },
      };
      const unlocked = applyAutoSkinUnlocks(migrated).progress;
      saveUserProgress(unlocked);
      return unlocked;
    }
  } catch (e) {
    console.error('Failed to load user progress:', e);
  }
  return getInitialProgress(now);
}

export function saveUserProgress(progress: UserProgress): void {
  try {
    const serialized = JSON.stringify(progress);
    if (serialized === lastSavedSnapshot) {
      return;
    }
    localStorage.setItem(STORAGE_KEY, serialized);
    lastSavedSnapshot = serialized;
  } catch (e) {
    console.error('Failed to save user progress:', e);
  }
}

export function resetAllProgress(now: number = Date.now()): UserProgress {
  const initial = getInitialProgress(now);
  lastSavedSnapshot = null;
  saveUserProgress(initial);
  return initial;
}
