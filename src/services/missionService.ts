import {
  getMissionBucketKey,
  getMissionsByCategory,
  getMissionStatus,
} from '../data/missions';
import type { MissionCategory, UserProgress } from '../types/game';
import { syncTimedProgress } from './economyService';
import {
  applyAutoSkinUnlocks,
  applyExpAndLevelUp,
} from './progressStorageService';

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
