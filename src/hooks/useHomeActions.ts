import { useCallback, useMemo, useRef, useState } from 'react';
import {
  GachaPullEntry,
  GameMode,
  HomeTabType,
  MissionCategory,
  ShopPackId,
  UserProgress,
} from '../types/game';
import { CHALLENGES, getRemainingBossEntries, isChallengeUnlocked } from '../data/challenges';
import { getCategoryMissionItems } from '../data/missions';
import { SKIN_CATALOG } from '../data/skinCatalog';
import { type UiAction, type WireframeRuntimeContext } from '../utils/homeActions';
import {
  claimAllMissions,
  claimMission,
  performGachaPull,
  purchaseShopPack,
  RUN_STAMINA_COST,
  SHOP_PACKS,
} from '../utils/storage';
import { sound, triggerHaptic } from '../audio/sound';

export type HomeModalState =
  | { type: 'NONE' }
  | { type: 'SKIN_DETAIL'; initialIndex: number }
  | { type: 'SETTINGS' }
  | { type: 'PROFILE' }
  | { type: 'STAMINA' }
  | { type: 'GACHA_RATES' }
  | { type: 'GACHA_RESULT'; results: GachaPullEntry[]; totalRefundFeathers: number }
  | { type: 'SHOP_PURCHASE'; packId: ShopPackId }
  | { type: 'LAYOUT_SYNC'; mode: 'EXPORT' | 'IMPORT' };

const EGG_CHEER_MESSAGES = [
  '오늘도 안전하게 굴러가 볼까요?',
  '점프 타이밍이 승리의 열쇠예요!',
  '반창고를 챙기면 오래 버틸 수 있어요!',
  '도전 모드에서 특별한 보상을 노려보세요!',
];

export interface UseHomeActionsOptions {
  progress: UserProgress;
  activeTab: HomeTabType;
  nowTs: number;
  onUpdateProgress: (updater: (prev: UserProgress) => UserProgress) => void;
  onStartRun: (mode: GameMode) => boolean;
  onTabChange: (tab: HomeTabType) => void;
  onNotice: (msg: string) => void;
}

export function useHomeActions({
  progress,
  activeTab,
  nowTs,
  onUpdateProgress,
  onStartRun,
  onTabChange,
  onNotice,
}: UseHomeActionsOptions) {
  const hapticsEnabled = progress.settings.hapticsEnabled;
  const [activeMissionCategory, setActiveMissionCategory] = useState<MissionCategory>('DAILY');
  const [eggBounceToken, setEggBounceToken] = useState(0);
  const [gachaShakeToken, setGachaShakeToken] = useState(0);
  const [activeModal, setActiveModal] = useState<HomeModalState>({ type: 'NONE' });
  const cheerIndexRef = useRef(0);

  const handleNavPreviewTabChange = useCallback(
    (nextTab: HomeTabType) => {
      sound.playTurn();
      onTabChange(nextTab);
    },
    [onTabChange]
  );

  const handleStartRunWithFeedback = useCallback(
    (mode: GameMode) => {
      if (mode !== 'NORMAL' && !isChallengeUnlocked(mode, progress)) {
        const cfg = CHALLENGES[mode];
        sound.playError();
        triggerHaptic(20, hapticsEnabled);
        onNotice(
          `해금 필요: 일반 모드 ${progress.bestDistanceMeters}/${cfg.unlockBestDistanceMeters}m`
        );
        return;
      }
      if (mode === 'BOSS_RAID' && getRemainingBossEntries(progress) <= 0) {
        sound.playError();
        triggerHaptic(20, hapticsEnabled);
        onNotice('오늘의 보스 도전 입장 횟수(3/3)를 모두 사용했습니다.');
        return;
      }
      const cost = mode === 'NORMAL' ? RUN_STAMINA_COST : CHALLENGES[mode].staminaCost;
      if (progress.stamina < cost) {
        sound.playError();
        triggerHaptic(20, hapticsEnabled);
        setActiveModal({ type: 'STAMINA' });
        return;
      }
      const started = onStartRun(mode);
      if (!started) {
        sound.playError();
        setActiveModal({ type: 'STAMINA' });
      } else {
        sound.playClick();
        triggerHaptic(12, hapticsEnabled);
      }
    },
    [progress, hapticsEnabled, onStartRun, onNotice]
  );

  const handleUiAction = useCallback(
    (action: UiAction) => {
      switch (action.type) {
        case 'OPEN_PROFILE':
          sound.playClick();
          triggerHaptic(8, hapticsEnabled);
          setActiveModal({ type: 'PROFILE' });
          return;
        case 'OPEN_STAMINA':
          sound.playClick();
          triggerHaptic(8, hapticsEnabled);
          setActiveModal({ type: 'STAMINA' });
          return;
        case 'OPEN_FEATHER_SHOP':
          sound.playClick();
          if (activeTab === 'SHOP') {
            onNotice(`보유 황금 깃털: ${progress.feathers.toLocaleString()}개 (주행·미션·도전에서 획득)`);
          } else {
            onTabChange('SHOP');
          }
          return;
        case 'OPEN_SETTINGS':
          sound.playClick();
          triggerHaptic(8, hapticsEnabled);
          setActiveModal({ type: 'SETTINGS' });
          return;
        case 'SWITCH_TAB':
          handleNavPreviewTabChange(action.tab);
          return;
        case 'OPEN_GACHA_RATES':
          sound.playClick();
          setActiveModal({ type: 'GACHA_RATES' });
          return;
        case 'POKE_GACHA_EGG':
          sound.playClick();
          triggerHaptic(10, hapticsEnabled);
          setGachaShakeToken((v) => v + 1);
          setTimeout(() => setGachaShakeToken(0), 500);
          onNotice('부화 버튼을 눌러 새로운 계란 스킨을 만나보세요!');
          return;
        case 'GACHA_PULL': {
          const res = performGachaPull(progress, action.count, Date.now());
          if (!res.ok) {
            sound.playError();
            triggerHaptic(20, hapticsEnabled);
            onNotice(
              `황금 깃털이 부족합니다 (${progress.feathers.toLocaleString()}/${res.costFeathers.toLocaleString()})`
            );
            return;
          }
          sound.playGacha();
          triggerHaptic(24, hapticsEnabled);
          onUpdateProgress((prev) => {
            const applied = performGachaPull(prev, action.count, Date.now());
            return applied.ok ? applied.progress : prev;
          });
          setActiveModal({
            type: 'GACHA_RESULT',
            results: res.results,
            totalRefundFeathers: res.totalRefundFeathers,
          });
          return;
        }
        case 'BUY_PACK': {
          const pack = SHOP_PACKS[action.packId];
          if (pack.currency === 'KRW') {
            sound.playClick();
            setActiveModal({ type: 'SHOP_PURCHASE', packId: action.packId });
            return;
          }
          const res = purchaseShopPack(progress, action.packId, Date.now());
          if (!res.ok) {
            sound.playError();
            triggerHaptic(20, hapticsEnabled);
            onNotice(res.message);
            return;
          }
          sound.playReward();
          triggerHaptic(15, hapticsEnabled);
          onUpdateProgress((prev) => {
            const applied = purchaseShopPack(prev, action.packId, Date.now());
            return applied.ok ? applied.progress : prev;
          });
          onNotice(res.message);
          return;
        }
        case 'OPEN_EQUIPPED_SKIN': {
          sound.playClick();
          const idx = Math.max(
            0,
            SKIN_CATALOG.findIndex((s) => s.id === progress.equippedSkinId)
          );
          onTabChange('SKINS');
          setActiveModal({ type: 'SKIN_DETAIL', initialIndex: idx });
          return;
        }
        case 'POKE_HOME_EGG': {
          sound.playClick();
          triggerHaptic(10, hapticsEnabled);
          setEggBounceToken((v) => v + 1);
          setTimeout(() => setEggBounceToken(0), 650);
          const msg = EGG_CHEER_MESSAGES[cheerIndexRef.current % EGG_CHEER_MESSAGES.length];
          cheerIndexRef.current += 1;
          onNotice(msg);
          return;
        }
        case 'START_RUN':
          handleStartRunWithFeedback(action.mode);
          return;
        case 'SELECT_MISSION_CATEGORY':
          sound.playClick();
          triggerHaptic(8, hapticsEnabled);
          setActiveMissionCategory(action.category);
          return;
        case 'CLAIM_ALL_MISSIONS': {
          const res = claimAllMissions(progress, activeMissionCategory, Date.now());
          if (!res.ok) {
            sound.playError();
            onNotice('수령할 완료 미션이 없습니다.');
            return;
          }
          sound.playReward();
          triggerHaptic(20, hapticsEnabled);
          onUpdateProgress((prev) => {
            const applied = claimAllMissions(prev, activeMissionCategory, Date.now());
            return applied.ok ? applied.progress : prev;
          });
          onNotice(
            `미션 ${res.claimedCount}건 수령! (+${res.feathersEarned} 깃털, +${res.expEarned} EXP)`
          );
          return;
        }
        case 'MISSION_ROW_ACTION': {
          const items = getCategoryMissionItems(activeMissionCategory, progress);
          const item = items[action.rowIndex];
          if (!item) return;
          if (item.state === 'CLAIMABLE') {
            const res = claimMission(progress, activeMissionCategory, item.mission.id, Date.now());
            if (res.ok) {
              sound.playReward();
              triggerHaptic(18, hapticsEnabled);
              onUpdateProgress((prev) => {
                const applied = claimMission(
                  prev,
                  activeMissionCategory,
                  item.mission.id,
                  Date.now()
                );
                return applied.ok ? applied.progress : prev;
              });
              onNotice(`보상 수령! (+${res.feathersEarned} 깃털, +${res.expEarned} EXP)`);
            }
          } else if (item.state === 'IN_PROGRESS') {
            sound.playClick();
            onTabChange(item.mission.goTab);
          }
          return;
        }
        case 'CHALLENGE_CARD3_ACTION':
          handleStartRunWithFeedback('TIME_ATTACK');
          return;
      }
    },
    [
      activeTab,
      activeMissionCategory,
      hapticsEnabled,
      progress,
      onUpdateProgress,
      onTabChange,
      handleNavPreviewTabChange,
      handleStartRunWithFeedback,
      onNotice,
    ]
  );

  const runtimeCtx = useMemo<WireframeRuntimeContext>(
    () => ({
      progress,
      activeTab,
      activeMissionCategory,
      nowTs,
      eggBounceToken,
      gachaShakeToken,
    }),
    [progress, activeTab, activeMissionCategory, nowTs, eggBounceToken, gachaShakeToken]
  );

  return {
    activeModal,
    setActiveModal,
    runtimeCtx,
    handleNavPreviewTabChange,
    handleStartRunWithFeedback,
    handleUiAction,
  };
}
