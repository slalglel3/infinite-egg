import type {
  HomeTabType,
  MissionBucket,
  MissionCategory,
  MissionMetric,
  MissionPeriodCounters,
  UserProgress,
} from '../types/game';

export interface MissionDefinition {
  id: string;
  category: MissionCategory;
  title: string;
  metric: MissionMetric;
  target: number;
  rewardFeathers: number;
  rewardExp: number;
  goTab: HomeTabType;
}

export type MissionClaimState = 'IN_PROGRESS' | 'CLAIMABLE' | 'CLAIMED';

export interface MissionRuntimeItem {
  mission: MissionDefinition;
  current: number;
  target: number;
  ratio: number;
  state: MissionClaimState;
}

export const MISSION_CATEGORIES: MissionCategory[] = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'CUMULATIVE',
];

export const MISSIONS: MissionDefinition[] = [
  // DAILY (3)
  {
    id: 'daily-play-3',
    category: 'DAILY',
    title: '오늘 3회 출발하기',
    metric: 'gamesPlayed',
    target: 3,
    rewardFeathers: 25,
    rewardExp: 30,
    goTab: 'MAIN',
  },
  {
    id: 'daily-dist-300',
    category: 'DAILY',
    title: '오늘 누적 300m 굴러가기',
    metric: 'distanceMeters',
    target: 300,
    rewardFeathers: 35,
    rewardExp: 40,
    goTab: 'MAIN',
  },
  {
    id: 'daily-jump-20',
    category: 'DAILY',
    title: '오늘 점프 20회 하기',
    metric: 'jumps',
    target: 20,
    rewardFeathers: 20,
    rewardExp: 25,
    goTab: 'MAIN',
  },
  // WEEKLY (3)
  {
    id: 'weekly-play-15',
    category: 'WEEKLY',
    title: '주간 15회 플레이하기',
    metric: 'gamesPlayed',
    target: 15,
    rewardFeathers: 90,
    rewardExp: 120,
    goTab: 'MAIN',
  },
  {
    id: 'weekly-bandage-10',
    category: 'WEEKLY',
    title: '반창고 10개 수집하기',
    metric: 'bandages',
    target: 10,
    rewardFeathers: 100,
    rewardExp: 120,
    goTab: 'MAIN',
  },
  {
    id: 'weekly-gacha-3',
    category: 'WEEKLY',
    title: '행운의 둥지 3회 부화하기',
    metric: 'gachaPulls',
    target: 3,
    rewardFeathers: 110,
    rewardExp: 130,
    goTab: 'SHOP',
  },
  // MONTHLY (3)
  {
    id: 'monthly-dist-5000',
    category: 'MONTHLY',
    title: '월간 누적 5,000m 돌파',
    metric: 'distanceMeters',
    target: 5000,
    rewardFeathers: 260,
    rewardExp: 350,
    goTab: 'MAIN',
  },
  {
    id: 'monthly-boss-5',
    category: 'MONTHLY',
    title: '보스 계란 5회 격파하기',
    metric: 'bossClears',
    target: 5,
    rewardFeathers: 300,
    rewardExp: 400,
    goTab: 'CHALLENGE',
  },
  {
    id: 'monthly-gacha-15',
    category: 'MONTHLY',
    title: '행운의 둥지 15회 부화하기',
    metric: 'gachaPulls',
    target: 15,
    rewardFeathers: 280,
    rewardExp: 350,
    goTab: 'SHOP',
  },
  // CUMULATIVE (3)
  {
    id: 'cum-dist-3000',
    category: 'CUMULATIVE',
    title: '누적 거리 3,000m 달성',
    metric: 'distanceMeters',
    target: 3000,
    rewardFeathers: 150,
    rewardExp: 200,
    goTab: 'MAIN',
  },
  {
    id: 'cum-jumps-300',
    category: 'CUMULATIVE',
    title: '누적 점프 300회 달성',
    metric: 'jumps',
    target: 300,
    rewardFeathers: 120,
    rewardExp: 180,
    goTab: 'MAIN',
  },
  {
    id: 'cum-timeattack-3',
    category: 'CUMULATIVE',
    title: '타임어택 3회 클리어',
    metric: 'timeAttackClears',
    target: 3,
    rewardFeathers: 200,
    rewardExp: 250,
    goTab: 'CHALLENGE',
  },
];

export function createEmptyMissionCounters(): MissionPeriodCounters {
  return {
    gamesPlayed: 0,
    distanceMeters: 0,
    jumps: 0,
    bandages: 0,
    gachaPulls: 0,
    bossClears: 0,
    timeAttackClears: 0,
  };
}

export function getMissionBucketKey(
  category: MissionCategory
): 'daily' | 'weekly' | 'monthly' | 'cumulative' {
  switch (category) {
    case 'DAILY':
      return 'daily';
    case 'WEEKLY':
      return 'weekly';
    case 'MONTHLY':
      return 'monthly';
    case 'CUMULATIVE':
      return 'cumulative';
  }
}

export function getMissionsByCategory(category: MissionCategory): MissionDefinition[] {
  return MISSIONS.filter((m) => m.category === category);
}

export function getPeriodKeys(now: number = Date.now()): {
  daily: string;
  weekly: string;
  monthly: string;
  cumulative: 'ALL_TIME';
} {
  const d = new Date(now);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const daily = `${year}-${month}-${day}`;
  const monthly = `${year}-${month}`;

  // 월요일 기준 주간 키
  const weekStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const weekday = weekStart.getDay(); // 0=Sun, 1=Mon
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
  weekStart.setDate(weekStart.getDate() + diffToMonday);
  const wYear = weekStart.getFullYear();
  const wMonth = String(weekStart.getMonth() + 1).padStart(2, '0');
  const wDay = String(weekStart.getDate()).padStart(2, '0');
  const weekly = `${wYear}-${wMonth}-${wDay}`;

  return { daily, weekly, monthly, cumulative: 'ALL_TIME' };
}

export function formatResetCountdown(
  category: MissionCategory,
  now: number = Date.now(),
  progress?: UserProgress
): string {
  if (category === 'CUMULATIVE') {
    const claimed = progress ? progress.missions.cumulative.claimedIds.length : 0;
    return `누적 달성 ${claimed}/3`;
  }

  const d = new Date(now);
  if (category === 'DAILY') {
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const diffSec = Math.max(0, Math.floor((nextMidnight - now) / 1000));
    const hh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const ss = String(diffSec % 60).padStart(2, '0');
    return `일일 초기화 ${hh}:${mm}:${ss}`;
  }

  if (category === 'WEEKLY') {
    const weekday = d.getDay(); // 0=Sun..6=Sat
    const daysUntilMonday = weekday === 0 ? 1 : 8 - weekday;
    return `주간 초기화 ${daysUntilMonday}일`;
  }

  // MONTHLY
  const nextMonthStart = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  const daysLeft = Math.max(1, Math.ceil((nextMonthStart - now) / (24 * 60 * 60 * 1000)));
  return `월간 초기화 ${daysLeft}일`;
}

export function getMissionBucket(
  category: MissionCategory,
  progress: UserProgress
): MissionBucket {
  return progress.missions[getMissionBucketKey(category)];
}

export function getMissionStatus(
  mission: MissionDefinition,
  progress: UserProgress
): MissionRuntimeItem {
  const bucket = getMissionBucket(mission.category, progress);
  const rawCurrent = bucket.counters[mission.metric] ?? 0;
  const current = Math.min(rawCurrent, mission.target);
  const ratio = Math.min(1, current / Math.max(1, mission.target));
  const claimed = bucket.claimedIds.includes(mission.id);
  const state: MissionClaimState = claimed
    ? 'CLAIMED'
    : current >= mission.target
      ? 'CLAIMABLE'
      : 'IN_PROGRESS';

  return { mission, current, target: mission.target, ratio, state };
}

export function getCategoryMissionItems(
  category: MissionCategory,
  progress: UserProgress
): MissionRuntimeItem[] {
  return getMissionsByCategory(category).map((m) => getMissionStatus(m, progress));
}

export function countClaimableMissions(
  progress: UserProgress,
  category?: MissionCategory
): number {
  const targets = category ? getMissionsByCategory(category) : MISSIONS;
  return targets.reduce((sum, m) => {
    return sum + (getMissionStatus(m, progress).state === 'CLAIMABLE' ? 1 : 0);
  }, 0);
}
