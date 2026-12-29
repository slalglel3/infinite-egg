import { CHALLENGES } from '../data/challenges';
import { countClaimableMissions } from '../data/missions';
import { getSkinEffects, type SkinPassiveEffects } from '../data/skinCatalog';
import type { GameStats, RunRewardSummary, UserProgress } from '../types/game';
import { syncTimedProgress } from './economyService';
import {
  addCountersDelta,
  applyAutoSkinUnlocks,
  applyExpAndLevelUp,
  loadUserProgress,
  saveUserProgress,
} from './progressStorageService';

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
