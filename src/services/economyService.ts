import {
  CHALLENGES,
  getRemainingBossEntries,
  isChallengeUnlocked,
} from '../data/challenges';
import { getPeriodKeys } from '../data/missions';
import {
  evaluateSkinUnlockProgress,
  getSkinById,
  SKIN_CATALOG,
  type SkinGrade,
} from '../data/skinCatalog';
import type {
  GachaPullEntry,
  GameMode,
  ShopPackId,
  UserProgress,
  UserSettings,
} from '../types/game';
import {
  addCountersDelta,
  applyAutoSkinUnlocks,
  createMissionBucket,
} from './progressStorageService';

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

export function syncTimedProgress(
  progress: UserProgress,
  now: number = Date.now()
): UserProgress {
  const keys = getPeriodKeys(now);
  let next = progress;

  // 활동력 자동 회복 (3분당 1) — 이미 최대치면 lastStaminaRegenAt을 매초 갱신하지 않음
  if (next.stamina < next.maxStamina) {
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
