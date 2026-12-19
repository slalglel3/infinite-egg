import {
  CHALLENGES,
  getRemainingBossEntries,
  isChallengeUnlocked,
} from '../data/challenges';
import {
  countClaimableMissions,
  formatResetCountdown,
  getCategoryMissionItems,
} from '../data/missions';
import { getSkinById } from '../data/skinCatalog';
import type {
  GameMode,
  HomeTabType,
  MissionCategory,
  ShopPackId,
  UserProgress,
} from '../types/game';
import type { HomeLayoutElement } from '../types/homeLayout';
import {
  GACHA_COST_1,
  GACHA_COST_10,
  RUN_STAMINA_COST,
} from './storage';

export type UiAction =
  | { type: 'OPEN_PROFILE' }
  | { type: 'OPEN_STAMINA' }
  | { type: 'OPEN_FEATHER_SHOP' }
  | { type: 'OPEN_SETTINGS' }
  | { type: 'SWITCH_TAB'; tab: HomeTabType }
  | { type: 'OPEN_GACHA_RATES' }
  | { type: 'POKE_GACHA_EGG' }
  | { type: 'GACHA_PULL'; count: 1 | 10 }
  | { type: 'BUY_PACK'; packId: ShopPackId }
  | { type: 'OPEN_EQUIPPED_SKIN' }
  | { type: 'POKE_HOME_EGG' }
  | { type: 'START_RUN'; mode: GameMode }
  | { type: 'SELECT_MISSION_CATEGORY'; category: MissionCategory }
  | { type: 'CLAIM_ALL_MISSIONS' }
  | { type: 'MISSION_ROW_ACTION'; rowIndex: 0 | 1 | 2 }
  | { type: 'CHALLENGE_CARD3_ACTION' };

export interface WireframeRuntimeContext {
  progress: UserProgress;
  activeTab: HomeTabType;
  activeMissionCategory: MissionCategory;
  nowTs: number;
  eggBounceToken: number;
  gachaShakeToken: number;
}

export interface ElementRuntimeOverride {
  text?: string;
  subValue?: string;
  progressRatio?: number;
  visible?: boolean;
  disabled?: boolean;
  highlight?: boolean;
  muted?: boolean;
  positionOverrideX?: number;
  badgeCount?: number;
  badgeDot?: boolean;
  showLock?: boolean;
  showEggAvatar?: boolean;
  showBounce?: boolean;
  showShake?: boolean;
}

export const MISSION_TAB_BACK_X: Record<MissionCategory, number> = {
  DAILY: 32,
  WEEKLY: 112,
  MONTHLY: 192,
  CUMULATIVE: 272,
};

const NAV_ID_TO_TAB: Array<[string, HomeTabType]> = [
  ['-nav-tab1-', 'SHOP'],
  ['-nav-tab2-', 'SKINS'],
  ['-nav-tab3-', 'MAIN'],
  ['-nav-tab4-', 'MISSIONS'],
  ['-nav-tab5-', 'CHALLENGE'],
];

export function getNavTargetTab(id: string): HomeTabType | null {
  for (const [token, tab] of NAV_ID_TO_TAB) {
    if (id.includes(token)) return tab;
  }
  return null;
}

export function resolveUiAction(elementId: string): UiAction | null {
  // 공통 하단 네비게이션 (아이콘 + 라벨 모두 매핑)
  const navTab = getNavTargetTab(elementId);
  if (navTab) {
    return { type: 'SWITCH_TAB', tab: navTab };
  }

  // 공통 상단 HUD
  if (
    elementId.includes('-hud-profile-') ||
    elementId.includes('-hud-avatar-') ||
    elementId.includes('-hud-level-') ||
    elementId.includes('-hud-nickname-')
  ) {
    return { type: 'OPEN_PROFILE' };
  }
  if (elementId.includes('-hud-stamina-')) {
    return { type: 'OPEN_STAMINA' };
  }
  if (elementId.includes('-hud-feather-')) {
    return { type: 'OPEN_FEATHER_SHOP' };
  }
  if (elementId.includes('-hud-settings-')) {
    return { type: 'OPEN_SETTINGS' };
  }

  // 탭 1: 상점
  if (elementId === 'shop-gacha-prob-btn') {
    return { type: 'OPEN_GACHA_RATES' };
  }
  if (elementId === 'shop-gacha-egg') {
    return { type: 'POKE_GACHA_EGG' };
  }
  if (elementId.startsWith('shop-hatch1-')) {
    return { type: 'GACHA_PULL', count: 1 };
  }
  if (elementId.startsWith('shop-hatch10-')) {
    return { type: 'GACHA_PULL', count: 10 };
  }
  if (elementId.startsWith('shop-pack1-')) {
    return { type: 'BUY_PACK', packId: 'grain_10' };
  }
  if (elementId.startsWith('shop-pack2-')) {
    return { type: 'BUY_PACK', packId: 'grain_50' };
  }
  if (elementId.startsWith('shop-pack3-')) {
    return { type: 'BUY_PACK', packId: 'feather_300' };
  }
  if (elementId.startsWith('shop-pack4-')) {
    return { type: 'BUY_PACK', packId: 'golden_pack' };
  }

  // 탭 3: 홈
  if (elementId.startsWith('home-egg-name-')) {
    return { type: 'OPEN_EQUIPPED_SKIN' };
  }
  if (elementId === 'home-egg-avatar') {
    return { type: 'POKE_HOME_EGG' };
  }
  if (
    elementId === 'home-start-btn' ||
    elementId === 'home-start-glow-back' ||
    elementId.startsWith('home-stamina-cost-')
  ) {
    return { type: 'START_RUN', mode: 'NORMAL' };
  }
  if (elementId === 'home-best-record-chip') {
    return { type: 'OPEN_PROFILE' };
  }

  // 탭 4: 미션
  if (elementId === 'mission-tab-daily-btn') {
    return { type: 'SELECT_MISSION_CATEGORY', category: 'DAILY' };
  }
  if (elementId === 'mission-tab-weekly-btn') {
    return { type: 'SELECT_MISSION_CATEGORY', category: 'WEEKLY' };
  }
  if (elementId === 'mission-tab-monthly-btn') {
    return { type: 'SELECT_MISSION_CATEGORY', category: 'MONTHLY' };
  }
  if (elementId === 'mission-tab-cumulative-btn') {
    return { type: 'SELECT_MISSION_CATEGORY', category: 'CUMULATIVE' };
  }
  if (elementId === 'mission-claim-all-btn') {
    return { type: 'CLAIM_ALL_MISSIONS' };
  }
  if (elementId === 'mission-row1-claim-btn' || elementId === 'mission-row1-claim-back') {
    return { type: 'MISSION_ROW_ACTION', rowIndex: 0 };
  }
  if (
    elementId === 'mission-row2-go-btn' ||
    elementId === 'mission-row2-claim-btn' ||
    elementId === 'mission-row2-claim-back'
  ) {
    return { type: 'MISSION_ROW_ACTION', rowIndex: 1 };
  }
  if (elementId === 'mission-row3-claim-btn' || elementId === 'mission-row3-claim-back') {
    return { type: 'MISSION_ROW_ACTION', rowIndex: 2 };
  }

  // 탭 5: 도전
  if (elementId === 'challenge-card1-enter-btn' || elementId === 'challenge-card1-enter-back') {
    return { type: 'START_RUN', mode: 'ENDLESS_HARD' };
  }
  if (elementId === 'challenge-card2-enter-btn' || elementId === 'challenge-card2-enter-back') {
    return { type: 'START_RUN', mode: 'BOSS_RAID' };
  }
  if (
    elementId === 'challenge-card3-lock-btn' ||
    elementId === 'challenge-card3-lock-icon' ||
    elementId === 'challenge-card3-reward-mystery'
  ) {
    return { type: 'CHALLENGE_CARD3_ACTION' };
  }

  return null;
}

export function resolveElementRuntime(
  el: HomeLayoutElement,
  ctx: WireframeRuntimeContext
): ElementRuntimeOverride {
  const { progress, activeMissionCategory, nowTs } = ctx;
  const equippedSkin = getSkinById(progress.equippedSkinId);
  const id = el.id;

  // 공통 상단 HUD
  if (id.endsWith('-hud-level-text')) {
    return { text: `LV.${progress.level}` };
  }
  if (id.endsWith('-hud-nickname-text')) {
    return { text: progress.nickname };
  }
  if (id.endsWith('-hud-stamina-value')) {
    return {
      text: `${progress.stamina}/${progress.maxStamina}`,
      muted: progress.stamina < RUN_STAMINA_COST,
    };
  }
  if (id.endsWith('-hud-feather-value')) {
    return { text: progress.feathers.toLocaleString() };
  }
  if (id.endsWith('-hud-avatar-face')) {
    return { showEggAvatar: true };
  }

  // 공통 하단 네비게이션: 미션 수령 가능 배지
  if (id.includes('-nav-tab4-icon')) {
    const claimableTotal = countClaimableMissions(progress);
    return { badgeCount: claimableTotal > 0 ? claimableTotal : undefined };
  }

  // 탭 1: 상점
  if (id === 'shop-gacha-egg') {
    return { showShake: ctx.gachaShakeToken > 0 };
  }
  if (id === 'shop-hatch1-btn' || id === 'shop-hatch1-label') {
    const canAfford = progress.feathers >= GACHA_COST_1;
    return { highlight: canAfford, muted: !canAfford };
  }
  if (id === 'shop-hatch1-cost-val') {
    return { text: `${GACHA_COST_1}`, muted: progress.feathers < GACHA_COST_1 };
  }
  if (id === 'shop-hatch10-btn' || id === 'shop-hatch10-label') {
    const canAfford = progress.feathers >= GACHA_COST_10;
    return { highlight: canAfford, muted: !canAfford };
  }
  if (id === 'shop-hatch10-cost-val') {
    return { text: `${GACHA_COST_10}`, muted: progress.feathers < GACHA_COST_10 };
  }
  if (id === 'shop-pack1-price-btn') {
    return { muted: progress.feathers < 50 };
  }
  if (id === 'shop-pack2-price-btn') {
    return { muted: progress.feathers < 200 };
  }

  // 탭 3: 홈
  if (id === 'home-egg-name-text') {
    return { text: equippedSkin.name };
  }
  if (id === 'home-egg-avatar') {
    return { showBounce: ctx.eggBounceToken > 0 };
  }
  if (id === 'home-stamina-cost-text') {
    return {
      text: `활동력 ${RUN_STAMINA_COST}`,
      muted: progress.stamina < RUN_STAMINA_COST,
    };
  }
  if (id === 'home-start-btn') {
    return {
      highlight: progress.stamina >= RUN_STAMINA_COST,
      muted: progress.stamina < RUN_STAMINA_COST,
    };
  }
  if (id === 'home-best-record-chip') {
    return { text: `BEST ${progress.bestDistanceMeters.toLocaleString()}m` };
  }

  // 탭 4: 미션
  if (id === 'mission-tab-active-back') {
    return { positionOverrideX: MISSION_TAB_BACK_X[activeMissionCategory] };
  }
  if (id === 'mission-tab-daily-btn') {
    return {
      highlight: activeMissionCategory === 'DAILY',
      badgeDot: countClaimableMissions(progress, 'DAILY') > 0,
    };
  }
  if (id === 'mission-tab-weekly-btn') {
    return {
      highlight: activeMissionCategory === 'WEEKLY',
      badgeDot: countClaimableMissions(progress, 'WEEKLY') > 0,
    };
  }
  if (id === 'mission-tab-monthly-btn') {
    return {
      highlight: activeMissionCategory === 'MONTHLY',
      badgeDot: countClaimableMissions(progress, 'MONTHLY') > 0,
    };
  }
  if (id === 'mission-tab-cumulative-btn') {
    return {
      highlight: activeMissionCategory === 'CUMULATIVE',
      badgeDot: countClaimableMissions(progress, 'CUMULATIVE') > 0,
    };
  }
  if (id === 'mission-reset-timer') {
    return { text: formatResetCountdown(activeMissionCategory, nowTs, progress) };
  }
  if (id === 'mission-claim-all-btn') {
    const claimableCount = countClaimableMissions(progress, activeMissionCategory);
    return {
      text: claimableCount > 0 ? `모두 받기 (${claimableCount})` : '모두 받기',
      highlight: claimableCount > 0,
      disabled: claimableCount === 0,
    };
  }

  const rowMatch = id.match(/^mission-row([123])-(title|progress|reward-val|claim-btn|claim-back|go-btn)$/);
  if (rowMatch) {
    const rowIdx = Number(rowMatch[1]) - 1;
    const part = rowMatch[2];
    const items = getCategoryMissionItems(activeMissionCategory, progress);
    const item = items[rowIdx];
    if (item) {
      if (part === 'title') {
        return { text: item.mission.title };
      }
      if (part === 'progress') {
        return {
          text: `${item.current.toLocaleString()}/${item.target.toLocaleString()}`,
          subValue: `${item.current.toLocaleString()}/${item.target.toLocaleString()}`,
          progressRatio: item.ratio,
        };
      }
      if (part === 'reward-val') {
        return { text: `${item.mission.rewardFeathers}` };
      }
      if (part === 'claim-back') {
        return { visible: item.state === 'CLAIMABLE' };
      }
      if (part === 'claim-btn' || part === 'go-btn') {
        if (item.state === 'CLAIMABLE') {
          return { text: '받기', highlight: true, disabled: false };
        }
        if (item.state === 'CLAIMED') {
          return { text: '완료', highlight: false, disabled: true, muted: true };
        }
        return { text: '도전', highlight: false, disabled: false };
      }
    }
  }

  // 탭 5: 도전
  if (id === 'challenge-card1-reward-val') {
    return { text: `${CHALLENGES.ENDLESS_HARD.rewardStamina}` };
  }
  if (id === 'challenge-card1-enter-btn') {
    return {
      text: progress.endlessBonusClaimed ? '재도전' : '입장',
      highlight: !progress.endlessBonusClaimed,
    };
  }
  if (id === 'challenge-card2-reward-val') {
    return { text: `${CHALLENGES.BOSS_RAID.rewardFeathers}` };
  }
  if (id === 'challenge-card2-enter-btn') {
    const remain = getRemainingBossEntries(progress);
    const max = CHALLENGES.BOSS_RAID.dailyMaxEntries ?? 3;
    return {
      text: `입장 (${remain}/${max})`,
      highlight: remain > 0,
      disabled: remain <= 0,
      muted: remain <= 0,
    };
  }
  if (id === 'challenge-card2-enter-back') {
    return { visible: getRemainingBossEntries(progress) > 0 };
  }
  if (id === 'challenge-card3-reward-mystery') {
    const unlocked = isChallengeUnlocked('TIME_ATTACK', progress);
    return unlocked
      ? { text: `깃털 ${CHALLENGES.TIME_ATTACK.rewardFeathers}`, highlight: true }
      : { text: '?' };
  }
  if (id === 'challenge-card3-lock-btn') {
    const unlocked = isChallengeUnlocked('TIME_ATTACK', progress);
    return unlocked
      ? { text: '입장', highlight: true, showLock: false }
      : { text: '잠금', highlight: false, muted: true, showLock: true };
  }
  if (id === 'challenge-card3-lock-icon') {
    const unlocked = isChallengeUnlocked('TIME_ATTACK', progress);
    return { visible: !unlocked };
  }

  return {};
}
