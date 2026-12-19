import type { GameMode, UserProgress } from '../types/game';

export type ChallengeModeId = Exclude<GameMode, 'NORMAL'>;

export interface ChallengeConfig {
  mode: ChallengeModeId;
  name: string;
  shortBadge: string;
  description: string;
  staminaCost: number;
  targetDistanceMeters?: number;
  timeLimitSec?: number;
  dailyMaxEntries?: number;
  unlockBestDistanceMeters: number;
  rewardFeathers: number;
  rewardStamina: number;
  rewardExp: number;
  speedIntervalMeters: number;
  obstacleDensityMultiplier: number;
}

export const CHALLENGES: Record<ChallengeModeId, ChallengeConfig> = {
  ENDLESS_HARD: {
    mode: 'ENDLESS_HARD',
    name: '무한의 내리막길',
    shortBadge: 'ENDLESS',
    description: '빠르게 가속되는 고난도 주행! 300m 돌파 시 일일 보너스 곡식 100개를 획득합니다.',
    staminaCost: 5,
    targetDistanceMeters: 300,
    unlockBestDistanceMeters: 0,
    rewardFeathers: 0,
    rewardStamina: 100,
    rewardExp: 60,
    speedIntervalMeters: 35,
    obstacleDensityMultiplier: 1.15,
  },
  BOSS_RAID: {
    mode: 'BOSS_RAID',
    name: '보스 계란의 습격',
    shortBadge: 'BOSS 250m',
    description: '높은 밀도의 장애물을 뚫고 250m를 돌파해 보스를 격파하세요! (일일 3회)',
    staminaCost: 5,
    targetDistanceMeters: 250,
    dailyMaxEntries: 3,
    unlockBestDistanceMeters: 0,
    rewardFeathers: 50,
    rewardStamina: 0,
    rewardExp: 90,
    speedIntervalMeters: 45,
    obstacleDensityMultiplier: 1.35,
  },
  TIME_ATTACK: {
    mode: 'TIME_ATTACK',
    name: '타임어택 챌린지',
    shortBadge: 'TIME 30s',
    description: '30초 안에 250m를 돌파하세요! 일반 모드 최고 기록 200m 달성 시 해금됩니다.',
    staminaCost: 5,
    targetDistanceMeters: 250,
    timeLimitSec: 30,
    unlockBestDistanceMeters: 200,
    rewardFeathers: 80,
    rewardStamina: 0,
    rewardExp: 110,
    speedIntervalMeters: 40,
    obstacleDensityMultiplier: 1.1,
  },
};

export const CHALLENGE_LIST: ChallengeConfig[] = [
  CHALLENGES.ENDLESS_HARD,
  CHALLENGES.BOSS_RAID,
  CHALLENGES.TIME_ATTACK,
];

export function getChallengeConfig(mode: GameMode): ChallengeConfig | null {
  if (mode === 'NORMAL') return null;
  return CHALLENGES[mode];
}

export function isChallengeUnlocked(
  mode: ChallengeModeId,
  progress: UserProgress
): boolean {
  const cfg = CHALLENGES[mode];
  return progress.bestDistanceMeters >= cfg.unlockBestDistanceMeters;
}

export function getRemainingBossEntries(progress: UserProgress): number {
  const max = CHALLENGES.BOSS_RAID.dailyMaxEntries ?? 3;
  return Math.max(0, max - progress.bossEntriesUsed);
}
