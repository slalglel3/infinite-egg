import {
  CHALLENGES,
  getRemainingBossEntries,
  isChallengeUnlocked,
} from '../data/challenges';
import {
  countClaimableMissions,
  createEmptyMissionCounters,
  getMissionBucketKey,
  getMissionsByCategory,
  getMissionStatus,
  getPeriodKeys,
} from '../data/missions';
import {
  DEFAULT_OWNED_SKIN_IDS,
  evaluateSkinUnlockProgress,
  getSkinById,
  getSkinEffects,
  SKIN_CATALOG,
  type SkinGrade,
  type SkinPassiveEffects,
} from '../data/skinCatalog';
import type {
  GachaPullEntry,
  GameMode,
  GameStats,
  MissionBucket,
  MissionCategory,
  MissionPeriodCounters,
  RunRewardSummary,
  ShopPackId,
  UserProgress,
  UserSettings,
} from '../types/game';

export const STORAGE_KEY = 'infinite_egg_save_v2';
export const LEGACY_STORAGE_KEY = 'infinite_egg_wireframe_v1';

export const DEFAULT_MAX_STAMINA = 50;
export const RUN_STAMINA_COST = 5;
export const STAMINA_REGEN_INTERVAL_MS = 3 * 60 * 1000; // 3분당 1 회복

export const GACHA_COST_1 = 100;
export const GACHA_COST_10 = 900;
export const GACHA_PITY_THRESHOLD = 30;

export const GACHA_RATES: Record<SkinGrade, number> = {
  일반: 60,
  희귀: 27,
  영웅: 10,
  전설: 3,
};

export const GACHA_DUPLICATE_REFUND: Record<SkinGrade, number> = {
  일반: 25,
  희귀: 60,
  영웅: 150,
  전설: 350,
};

export interface ShopPackConfig {
  id: ShopPackId;
  name: string;
  currency: 'FEATHERS' | 'KRW';
  price: number;
  priceLabel: string;
  staminaReward: number;
  feathersReward: number;
  description: string;
}

export const SHOP_PACKS: Record<ShopPackId, ShopPackConfig> = {
  grain_10: {
    id: 'grain_10',
    name: '곡식 10개',
    currency: 'FEATHERS',
    price: 50,
    priceLabel: '깃털 50',
    staminaReward: 10,
    feathersReward: 0,
    description: '활동력(곡식) 10개를 즉시 충전합니다.',
  },
  grain_50: {
    id: 'grain_50',
    name: '곡식 50개',
    currency: 'FEATHERS',
    price: 200,
    priceLabel: '깃털 200',
    staminaReward: 50,
    feathersReward: 0,
    description: '활동력(곡식) 50개를 알뜰하게 충전합니다.',
  },
  feather_300: {
    id: 'feather_300',
    name: '깃털 바구니',
    currency: 'KRW',
    price: 1500,
    priceLabel: '₩1,500',
    staminaReward: 0,
    feathersReward: 300,
    description: '황금 깃털 300개를 획득합니다. (오프라인 테스트 결제)',
  },
  golden_pack: {
    id: 'golden_pack',
    name: '황금 상자 팩',
    currency: 'KRW',
    price: 5500,
    priceLabel: '₩5,500',
    staminaReward: 30,
    feathersReward: 1200,
    description: '황금 깃털 1,200개와 곡식 30개를 획득합니다. (오프라인 테스트 결제)',
  },
};

export function getExpRequiredForLevel(level: number): number {
  const safeLv = Math.max(1, Math.floor(level));
  return Math.round(80 + (safeLv - 1) * 40);
}

function createMissionBucket(periodKey: string): MissionBucket {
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

function addCountersDelta(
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

function applyExpAndLevelUp(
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

function applyAutoSkinUnlocks(progress: UserProgress): {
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

export function syncTimedProgress(
  progress: UserProgress,
  now: number = Date.now()
): UserProgress {
  const keys = getPeriodKeys(now);
  let next = progress;

  // 활동력 자동 회복 (3분당 1)
  if (next.stamina >= next.maxStamina) {
    if (next.lastStaminaRegenAt !== now) {
      next = { ...next, lastStaminaRegenAt: now };
    }
  } else {
    const elapsed = Math.max(0, now - next.lastStaminaRegenAt);
    const gained = Math.floor(elapsed / STAMINA_REGEN_INTERVAL_MS);
    if (gained > 0) {
      const nextStamina = Math.min(next.maxStamina, next.stamina + gained);
      const nextLastRegen =
        nextStamina >= next.maxStamina
          ? now
          : next.lastStaminaRegenAt + gained * STAMINA_REGEN_INTERVAL_MS;
      next = {
        ...next,
        stamina: nextStamina,
        lastStaminaRegenAt: nextLastRegen,
      };
    }
  }

  // 주기별 미션 버킷 롤오버
  const nextDaily =
    next.missions.daily.periodKey === keys.daily
      ? next.missions.daily
      : createMissionBucket(keys.daily);
  const nextWeekly =
    next.missions.weekly.periodKey === keys.weekly
      ? next.missions.weekly
      : createMissionBucket(keys.weekly);
  const nextMonthly =
    next.missions.monthly.periodKey === keys.monthly
      ? next.missions.monthly
      : createMissionBucket(keys.monthly);

  if (
    nextDaily !== next.missions.daily ||
    nextWeekly !== next.missions.weekly ||
    nextMonthly !== next.missions.monthly
  ) {
    next = {
      ...next,
      missions: {
        ...next.missions,
        daily: nextDaily,
        weekly: nextWeekly,
        monthly: nextMonthly,
      },
    };
  }

  // 도전 일일 버킷 롤오버
  if (next.challengeDateKey !== keys.daily) {
    next = {
      ...next,
      challengeDateKey: keys.daily,
      bossEntriesUsed: 0,
      endlessBonusClaimed: false,
    };
  }

  return next;
}

export function getNextStaminaRegenMs(
  progress: UserProgress,
  now: number = Date.now()
): number {
  if (progress.stamina >= progress.maxStamina) return 0;
  const elapsed = Math.max(0, now - progress.lastStaminaRegenAt);
  const remainder = elapsed % STAMINA_REGEN_INTERVAL_MS;
  return STAMINA_REGEN_INTERVAL_MS - remainder;
}

export function consumeRunEntry(
  progress: UserProgress,
  mode: GameMode,
  now: number = Date.now()
): {
  ok: boolean;
  progress: UserProgress;
  reason?: 'STAMINA' | 'BOSS_LIMIT' | 'LOCKED';
} {
  const synced = syncTimedProgress(progress, now);

  if (mode !== 'NORMAL') {
    if (!isChallengeUnlocked(mode, synced)) {
      return { ok: false, progress: synced, reason: 'LOCKED' };
    }
    if (mode === 'BOSS_RAID' && getRemainingBossEntries(synced) <= 0) {
      return { ok: false, progress: synced, reason: 'BOSS_LIMIT' };
    }
  }

  const cost = mode === 'NORMAL' ? RUN_STAMINA_COST : CHALLENGES[mode].staminaCost;
  if (synced.stamina < cost) {
    return { ok: false, progress: synced, reason: 'STAMINA' };
  }

  const wasAtOrAboveMax = synced.stamina >= synced.maxStamina;
  const nextStamina = synced.stamina - cost;

  const updated: UserProgress = {
    ...synced,
    stamina: nextStamina,
    lastStaminaRegenAt: wasAtOrAboveMax ? now : synced.lastStaminaRegenAt,
    bossEntriesUsed:
      mode === 'BOSS_RAID' ? synced.bossEntriesUsed + 1 : synced.bossEntriesUsed,
  };

  return { ok: true, progress: updated };
}

export function calculateRunRewards(
  stats: GameStats,
  skinEffects: SkinPassiveEffects,
  progress: UserProgress,
  now: number = Date.now()
): { progress: UserProgress; summary: RunRewardSummary } {
  const synced = syncTimedProgress(progress, now);
  const beforeClaimable = countClaimableMissions(synced);

  const safeDistance = Math.max(0, Math.floor(stats.distanceMeters || 0));
  const safeJumps = Math.max(0, Math.floor(stats.jumpsCount || 0));
  const safeBandages = Math.max(0, Math.floor(stats.itemsCollected || 0));
  const isNewRecord = safeDistance > synced.bestDistanceMeters;

  const featherMult = 1 + (skinEffects.featherBonusPct ?? 0) / 100;
  const expMult = 1 + (skinEffects.expBonusPct ?? 0) / 100;

  let feathersEarned = Math.round(
    (5 + Math.floor(safeDistance / 8) + safeBandages * 3 + (isNewRecord ? 15 : 0)) *
      featherMult
  );
  let expEarned = Math.round(
    (10 + Math.floor(safeDistance / 5) + safeBandages * 5 + safeJumps + (isNewRecord ? 20 : 0)) *
      expMult
  );
  let staminaBonusEarned = 0;
  let challengeCleared = Boolean(stats.challengeCleared);
  let challengeRewardText: string | undefined;
  let endlessBonusClaimed = synced.endlessBonusClaimed;
  let bossClearsDelta = 0;
  let timeAttackClearsDelta = 0;

  if (stats.mode === 'ENDLESS_HARD') {
    const target = CHALLENGES.ENDLESS_HARD.targetDistanceMeters ?? 300;
    if (safeDistance >= target) {
      challengeCleared = true;
      if (!endlessBonusClaimed) {
        staminaBonusEarned += CHALLENGES.ENDLESS_HARD.rewardStamina;
        expEarned += CHALLENGES.ENDLESS_HARD.rewardExp;
        endlessBonusClaimed = true;
        challengeRewardText = `일일 300m 보너스 곡식 +${CHALLENGES.ENDLESS_HARD.rewardStamina}`;
      }
    }
  } else if (stats.mode === 'BOSS_RAID') {
    const target = CHALLENGES.BOSS_RAID.targetDistanceMeters ?? 250;
    if (challengeCleared || safeDistance >= target) {
      challengeCleared = true;
      feathersEarned += CHALLENGES.BOSS_RAID.rewardFeathers;
      expEarned += CHALLENGES.BOSS_RAID.rewardExp;
      bossClearsDelta = 1;
      challengeRewardText = `보스 격파 깃털 +${CHALLENGES.BOSS_RAID.rewardFeathers}`;
    }
  } else if (stats.mode === 'TIME_ATTACK') {
    if (challengeCleared) {
      feathersEarned += CHALLENGES.TIME_ATTACK.rewardFeathers;
      expEarned += CHALLENGES.TIME_ATTACK.rewardExp;
      timeAttackClearsDelta = 1;
      challengeRewardText = `타임어택 클리어 깃털 +${CHALLENGES.TIME_ATTACK.rewardFeathers}`;
    }
  }

  let updated: UserProgress = {
    ...synced,
    feathers: synced.feathers + feathersEarned,
    stamina: synced.stamina + staminaBonusEarned,
    bestDistanceMeters: isNewRecord ? safeDistance : synced.bestDistanceMeters,
    totalDistanceMeters: synced.totalDistanceMeters + safeDistance,
    totalGamesPlayed: synced.totalGamesPlayed + 1,
    totalJumps: synced.totalJumps + safeJumps,
    totalBandages: synced.totalBandages + safeBandages,
    totalFeathersEarned: synced.totalFeathersEarned + feathersEarned,
    bossClears: synced.bossClears + bossClearsDelta,
    timeAttackClears: synced.timeAttackClears + timeAttackClearsDelta,
    endlessBonusClaimed,
  };

  updated = addCountersDelta(updated, {
    gamesPlayed: 1,
    distanceMeters: safeDistance,
    jumps: safeJumps,
    bandages: safeBandages,
    bossClears: bossClearsDelta,
    timeAttackClears: timeAttackClearsDelta,
  });

  const lvRes = applyExpAndLevelUp(updated, expEarned);
  updated = lvRes.progress;

  const unlockRes = applyAutoSkinUnlocks(updated);
  updated = unlockRes.progress;

  const afterClaimable = countClaimableMissions(updated);
  const newlyClaimableMissions = Math.max(0, afterClaimable - beforeClaimable);

  return {
    progress: updated,
    summary: {
      mode: stats.mode,
      distanceMeters: safeDistance,
      isNewRecord,
      challengeCleared,
      feathersEarned,
      staminaBonusEarned,
      expEarned,
      levelsGained: lvRes.levelsGained,
      previousLevel: lvRes.previousLevel,
      newLevel: lvRes.newLevel,
      newlyUnlockedSkinIds: unlockRes.newlyUnlockedSkinIds,
      newlyClaimableMissions,
      challengeRewardText,
    },
  };
}

function rollGachaGrade(rng: () => number, minRare: boolean, forceEpicPlus: boolean): SkinGrade {
  if (forceEpicPlus) {
    return rng() * 100 < 25 ? '전설' : '영웅';
  }
  const roll = rng() * 100;
  if (minRare) {
    // 40% 구간을 희귀/영웅/전설 비율로 재정규화 (27:10:3)
    const r = (roll / 100) * 40;
    if (r < 3) return '전설';
    if (r < 13) return '영웅';
    return '희귀';
  }
  if (roll < GACHA_RATES.전설) return '전설';
  if (roll < GACHA_RATES.전설 + GACHA_RATES.영웅) return '영웅';
  if (roll < GACHA_RATES.전설 + GACHA_RATES.영웅 + GACHA_RATES.희귀) return '희귀';
  return '일반';
}

export function performGachaPull(
  progress: UserProgress,
  count: 1 | 10,
  now: number = Date.now(),
  rng: () => number = Math.random
): {
  ok: boolean;
  progress: UserProgress;
  results: GachaPullEntry[];
  costFeathers: number;
  totalRefundFeathers: number;
  reason?: 'FEATHERS';
} {
  const synced = syncTimedProgress(progress, now);
  const costFeathers = count === 10 ? GACHA_COST_10 : GACHA_COST_1;

  if (synced.feathers < costFeathers) {
    return {
      ok: false,
      progress: synced,
      results: [],
      costFeathers,
      totalRefundFeathers: 0,
      reason: 'FEATHERS',
    };
  }

  const ownedSet = new Set(synced.ownedSkinIds);
  let pityCount = synced.gachaPityCount;
  let totalRefundFeathers = 0;
  let gotRareOrAbove = false;
  const results: GachaPullEntry[] = [];

  for (let i = 0; i < count; i++) {
    const isLastOfTen = count === 10 && i === count - 1;
    const isPity = pityCount + 1 >= GACHA_PITY_THRESHOLD;
    const forceRare = isLastOfTen && !gotRareOrAbove;

    const grade = rollGachaGrade(rng, forceRare, isPity);
    if (grade !== '일반') gotRareOrAbove = true;

    if (grade === '영웅' || grade === '전설') {
      pityCount = 0;
    } else {
      pityCount += 1;
    }

    const pool = SKIN_CATALOG.filter((s) => s.grade === grade);
    const chosen =
      pool[Math.floor(rng() * pool.length)] ?? SKIN_CATALOG[0];
    const isNew = !ownedSet.has(chosen.id);
    const refundFeathers = isNew ? 0 : GACHA_DUPLICATE_REFUND[grade];

    if (isNew) {
      ownedSet.add(chosen.id);
    } else {
      totalRefundFeathers += refundFeathers;
    }

    results.push({
      skinId: chosen.id,
      grade,
      isNew,
      refundFeathers,
      isPity: isPity || undefined,
    });
  }

  let updated: UserProgress = {
    ...synced,
    feathers: synced.feathers - costFeathers + totalRefundFeathers,
    totalFeathersEarned: synced.totalFeathersEarned + totalRefundFeathers,
    ownedSkinIds: Array.from(ownedSet),
    gachaPityCount: pityCount,
    totalGachaPulls: synced.totalGachaPulls + count,
  };

  updated = addCountersDelta(updated, { gachaPulls: count });
  updated = applyAutoSkinUnlocks(updated).progress;

  return {
    ok: true,
    progress: updated,
    results,
    costFeathers,
    totalRefundFeathers,
  };
}

export function purchaseShopPack(
  progress: UserProgress,
  packId: ShopPackId,
  now: number = Date.now()
): {
  ok: boolean;
  progress: UserProgress;
  message: string;
  reason?: 'FEATHERS';
} {
  const synced = syncTimedProgress(progress, now);
  const pack = SHOP_PACKS[packId];

  if (pack.currency === 'FEATHERS' && synced.feathers < pack.price) {
    return {
      ok: false,
      progress: synced,
      message: `황금 깃털이 부족합니다 (${synced.feathers}/${pack.price})`,
      reason: 'FEATHERS',
    };
  }

  const nextFeathers =
    synced.feathers -
    (pack.currency === 'FEATHERS' ? pack.price : 0) +
    pack.feathersReward;
  const nextStamina = synced.stamina + pack.staminaReward;

  let updated: UserProgress = {
    ...synced,
    feathers: nextFeathers,
    stamina: nextStamina,
    totalFeathersEarned: synced.totalFeathersEarned + pack.feathersReward,
    lastStaminaRegenAt: nextStamina >= synced.maxStamina ? now : synced.lastStaminaRegenAt,
  };

  updated = applyAutoSkinUnlocks(updated).progress;

  const rewards: string[] = [];
  if (pack.staminaReward > 0) rewards.push(`곡식 +${pack.staminaReward}`);
  if (pack.feathersReward > 0) rewards.push(`깃털 +${pack.feathersReward.toLocaleString()}`);

  return {
    ok: true,
    progress: updated,
    message: `${pack.name} 구매 완료! (${rewards.join(', ')})`,
  };
}

export function buyOrEquipSkin(
  progress: UserProgress,
  skinId: string,
  now: number = Date.now()
): {
  ok: boolean;
  progress: UserProgress;
  action: 'EQUIPPED' | 'PURCHASED' | 'INSUFFICIENT_FEATHERS' | 'LOCKED' | 'NOT_FOUND';
  message: string;
} {
  const synced = syncTimedProgress(progress, now);
  const exists = SKIN_CATALOG.some((s) => s.id === skinId);
  if (!exists) {
    return {
      ok: false,
      progress: synced,
      action: 'NOT_FOUND',
      message: '존재하지 않는 스킨입니다.',
    };
  }
  const skin = getSkinById(skinId);

  if (synced.ownedSkinIds.includes(skin.id)) {
    return {
      ok: true,
      progress: { ...synced, equippedSkinId: skin.id },
      action: 'EQUIPPED',
      message: `'${skin.name}' 스킨을 장착했습니다.`,
    };
  }

  if (skin.unlockRule.kind === 'BUYABLE') {
    const price = skin.unlockRule.priceFeathers;
    if (synced.feathers < price) {
      return {
        ok: false,
        progress: synced,
        action: 'INSUFFICIENT_FEATHERS',
        message: `깃털이 부족합니다 (${synced.feathers.toLocaleString()}/${price.toLocaleString()})`,
      };
    }
    const updated: UserProgress = {
      ...synced,
      feathers: synced.feathers - price,
      ownedSkinIds: [...synced.ownedSkinIds, skin.id],
      equippedSkinId: skin.id,
    };
    return {
      ok: true,
      progress: updated,
      action: 'PURCHASED',
      message: `'${skin.name}' 해금 및 장착 완료!`,
    };
  }

  const evalRes = evaluateSkinUnlockProgress(skin, synced);
  return {
    ok: false,
    progress: synced,
    action: 'LOCKED',
    message: `잠금 조건: ${evalRes.label}`,
  };
}

export function claimMission(
  progress: UserProgress,
  category: MissionCategory,
  missionId: string,
  now: number = Date.now()
): {
  ok: boolean;
  progress: UserProgress;
  feathersEarned: number;
  expEarned: number;
  levelsGained: number;
  newlyUnlockedSkinIds: string[];
} {
  const synced = syncTimedProgress(progress, now);
  const mission = getMissionsByCategory(category).find((m) => m.id === missionId);
  if (!mission) {
    return {
      ok: false,
      progress: synced,
      feathersEarned: 0,
      expEarned: 0,
      levelsGained: 0,
      newlyUnlockedSkinIds: [],
    };
  }

  const status = getMissionStatus(mission, synced);
  if (status.state !== 'CLAIMABLE') {
    return {
      ok: false,
      progress: synced,
      feathersEarned: 0,
      expEarned: 0,
      levelsGained: 0,
      newlyUnlockedSkinIds: [],
    };
  }

  const bucketKey = getMissionBucketKey(category);
  const prevBucket = synced.missions[bucketKey];
  let updated: UserProgress = {
    ...synced,
    feathers: synced.feathers + mission.rewardFeathers,
    totalFeathersEarned: synced.totalFeathersEarned + mission.rewardFeathers,
    missions: {
      ...synced.missions,
      [bucketKey]: {
        ...prevBucket,
        claimedIds: [...prevBucket.claimedIds, mission.id],
      },
    },
  };

  const lvRes = applyExpAndLevelUp(updated, mission.rewardExp);
  updated = lvRes.progress;

  const unlockRes = applyAutoSkinUnlocks(updated);
  updated = unlockRes.progress;

  return {
    ok: true,
    progress: updated,
    feathersEarned: mission.rewardFeathers,
    expEarned: mission.rewardExp,
    levelsGained: lvRes.levelsGained,
    newlyUnlockedSkinIds: unlockRes.newlyUnlockedSkinIds,
  };
}

export function claimAllMissions(
  progress: UserProgress,
  category: MissionCategory,
  now: number = Date.now()
): {
  ok: boolean;
  progress: UserProgress;
  claimedCount: number;
  feathersEarned: number;
  expEarned: number;
  levelsGained: number;
  newlyUnlockedSkinIds: string[];
} {
  let current = syncTimedProgress(progress, now);
  const missions = getMissionsByCategory(category);
  let claimedCount = 0;
  let feathersEarned = 0;
  let expEarned = 0;
  let levelsGained = 0;
  const newlyUnlockedSkinIds: string[] = [];

  for (const m of missions) {
    const res = claimMission(current, category, m.id, now);
    if (res.ok) {
      current = res.progress;
      claimedCount += 1;
      feathersEarned += res.feathersEarned;
      expEarned += res.expEarned;
      levelsGained += res.levelsGained;
      newlyUnlockedSkinIds.push(...res.newlyUnlockedSkinIds);
    }
  }

  return {
    ok: claimedCount > 0,
    progress: current,
    claimedCount,
    feathersEarned,
    expEarned,
    levelsGained,
    newlyUnlockedSkinIds,
  };
}

export function grantEmergencyStamina(
  progress: UserProgress,
  amount: number = 15,
  now: number = Date.now()
): UserProgress {
  const synced = syncTimedProgress(progress, now);
  const nextStamina = synced.stamina + Math.max(0, Math.floor(amount));
  return {
    ...synced,
    stamina: nextStamina,
    lastStaminaRegenAt: nextStamina >= synced.maxStamina ? now : synced.lastStaminaRegenAt,
  };
}

export function updateSettings(
  progress: UserProgress,
  patch: Partial<UserSettings>
): UserProgress {
  return {
    ...progress,
    settings: {
      ...progress.settings,
      ...patch,
    },
  };
}

export function updateNickname(
  progress: UserProgress,
  nickname: string
): UserProgress {
  const trimmed = nickname.trim().slice(0, 12);
  return {
    ...progress,
    nickname: trimmed.length > 0 ? trimmed : '에그 러너',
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch (e) {
    console.error('Failed to save user progress:', e);
  }
}

export function resetAllProgress(now: number = Date.now()): UserProgress {
  const initial = getInitialProgress(now);
  saveUserProgress(initial);
  return initial;
}

export function addGameResult(stats: GameStats): {
  progress: UserProgress;
  isNewRecord: boolean;
  summary: RunRewardSummary;
} {
  const current = loadUserProgress();
  const effects = getSkinEffects(current.equippedSkinId);
  const { progress, summary } = calculateRunRewards(stats, effects, current);
  saveUserProgress(progress);
  return {
    progress,
    isNewRecord: summary.isNewRecord,
    summary,
  };
}
