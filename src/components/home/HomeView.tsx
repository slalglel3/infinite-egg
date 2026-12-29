import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardPaste,
  Copy,
  FileCode2,
  Grid,
  Layers,
  Pencil,
  Play,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GachaPullEntry,
  GameMode,
  HomeTabType,
  MissionCategory,
  ShopPackId,
  UserProgress,
} from '../../types/game';
import { HOME_TAB_META, MOBILE_STAGE_WIDTH } from '../../data/defaultHomeLayouts';
import { CHALLENGES, getRemainingBossEntries, isChallengeUnlocked } from '../../data/challenges';
import { getCategoryMissionItems } from '../../data/missions';
import { getSkinById, SKIN_CATALOG } from '../../data/skinCatalog';
import {
  type UiAction,
  type WireframeRuntimeContext,
} from '../../utils/homeActions';
import {
  buyOrEquipSkin,
  claimAllMissions,
  claimMission,
  grantEmergencyStamina,
  performGachaPull,
  purchaseShopPack,
  RUN_STAMINA_COST,
  SHOP_PACKS,
  updateNickname,
  updateSettings,
} from '../../utils/storage';
import barnBgUrl from '../../assets/backgrounds/barn_bg.webp';
import { sound, triggerHaptic } from '../../audio/sound';
import { WireframeElementBox } from './WireframeElementBox';
import {
  LeftLayerPanel,
  MobileInspectorSheet,
  MobileLayerSheet,
  RightInspectorPanel,
} from './HomeLayoutPanels';
import { LayoutSyncModal } from './LayoutSyncModal';
import { SkinDetailModal } from './SkinDetailModal';
import { useEditorMode } from '../../hooks/useEditorMode';
import { useLayoutEditor } from '../../hooks/useLayoutEditor';
import {
  GachaRatesModal,
  GachaResultModal,
  ProfileModal,
  SettingsModal,
  ShopPurchaseModal,
  StaminaModal,
} from './HomeInteractiveModals';

export interface HomeViewProps {
  progress: UserProgress;
  onUpdateProgress: (updater: (prev: UserProgress) => UserProgress) => void;
  onStartRun: (mode: GameMode) => boolean;
  onToggleMute: () => void;
  onResetAllProgress: () => void;
}

type HomeModalState =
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

const TAB_ORDER: HomeTabType[] = ['SHOP', 'SKINS', 'MAIN', 'MISSIONS', 'CHALLENGE'];

export const HomeView: React.FC<HomeViewProps> = ({
  progress,
  onUpdateProgress,
  onStartRun,
  onToggleMute,
  onResetAllProgress,
}) => {
  const isMuted = progress.settings.soundMuted;
  const hapticsEnabled = progress.settings.hapticsEnabled;

  const [activeTab, setActiveTab] = useState<HomeTabType>('MAIN');
  const [activeMissionCategory, setActiveMissionCategory] = useState<MissionCategory>('DAILY');
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [eggBounceToken, setEggBounceToken] = useState(0);
  const [gachaShakeToken, setGachaShakeToken] = useState(0);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const [activeModal, setActiveModal] = useState<HomeModalState>({ type: 'NONE' });
  const cheerIndexRef = useRef(0);

  const isEditorEnabled = useEditorMode();
  const isDesktopViewport = viewportWidth >= 840;
  const mobileFrameWidth = isDesktopViewport ? MOBILE_STAGE_WIDTH : Math.min(viewportWidth, 430);
  const stageScale = isDesktopViewport ? 1 : mobileFrameWidth / MOBILE_STAGE_WIDTH;

  const showClipboardNotice = useCallback((msg: string) => {
    setClipboardNotice(msg);
    setTimeout(() => {
      setClipboardNotice((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  const {
    layouts,
    currentElements,
    sortedForRender,
    stageHeightPx,
    selectedId,
    setSelectedId,
    selectedElement,
    copiedElement,
    diffSummary,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    isPreviewMode,
    setIsPreviewMode,
    isMobileEditMode,
    setIsMobileEditMode,
    snapGrid,
    setSnapGrid,
    mobileLayerOpen,
    setMobileLayerOpen,
    mobileInspectorOpen,
    setMobileInspectorOpen,
    stageEditable,
    selectTopElementForTab,
    handleUndo,
    handleRedo,
    handleCopyElement,
    handlePasteElement,
    handleUpdateElement,
    handleLayerAction,
    handleCreateElement,
    handleDeleteElement,
    handleResetTab,
    handleResetAll,
    handleImportLayouts,
    handleSelectMouseDown,
    handleResizeHandleDown,
  } = useLayoutEditor({
    activeTab,
    isEditorEnabled,
    isDesktopViewport,
    stageScale,
    isModalOpen: activeModal.type !== 'NONE',
    showNotice: showClipboardNotice,
  });

  // 1초 타이머: 활동력 회복 카운트다운 및 미션 초기화 타이머 UI 표시 갱신
  // (진행도 syncTimedProgress 갱신은 App.tsx 단일 타이머가 담당)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleTabChange = useCallback(
    (nextTab: HomeTabType) => {
      setActiveTab(nextTab);
      selectTopElementForTab(nextTab);
    },
    [selectTopElementForTab]
  );

  const handleNavPreviewTabChange = useCallback(
    (nextTab: HomeTabType) => {
      sound.playTurn();
      handleTabChange(nextTab);
    },
    [handleTabChange]
  );

  const handleStartRunWithFeedback = useCallback(
    (mode: GameMode) => {
      if (mode !== 'NORMAL' && !isChallengeUnlocked(mode, progress)) {
        const cfg = CHALLENGES[mode];
        sound.playError();
        triggerHaptic(20, hapticsEnabled);
        showClipboardNotice(
          `해금 필요: 일반 모드 ${progress.bestDistanceMeters}/${cfg.unlockBestDistanceMeters}m`
        );
        return;
      }
      if (mode === 'BOSS_RAID' && getRemainingBossEntries(progress) <= 0) {
        sound.playError();
        triggerHaptic(20, hapticsEnabled);
        showClipboardNotice('오늘의 보스 도전 입장 횟수(3/3)를 모두 사용했습니다.');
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
    [progress, hapticsEnabled, onStartRun, showClipboardNotice]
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
            showClipboardNotice(`보유 황금 깃털: ${progress.feathers.toLocaleString()}개 (주행·미션·도전에서 획득)`);
          } else {
            handleTabChange('SHOP');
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
          showClipboardNotice('부화 버튼을 눌러 새로운 계란 스킨을 만나보세요!');
          return;
        case 'GACHA_PULL': {
          const res = performGachaPull(progress, action.count, Date.now());
          if (!res.ok) {
            sound.playError();
            triggerHaptic(20, hapticsEnabled);
            showClipboardNotice(`황금 깃털이 부족합니다 (${progress.feathers.toLocaleString()}/${res.costFeathers.toLocaleString()})`);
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
            showClipboardNotice(res.message);
            return;
          }
          sound.playReward();
          triggerHaptic(15, hapticsEnabled);
          onUpdateProgress((prev) => {
            const applied = purchaseShopPack(prev, action.packId, Date.now());
            return applied.ok ? applied.progress : prev;
          });
          showClipboardNotice(res.message);
          return;
        }
        case 'OPEN_EQUIPPED_SKIN': {
          sound.playClick();
          const idx = Math.max(
            0,
            SKIN_CATALOG.findIndex((s) => s.id === progress.equippedSkinId)
          );
          handleTabChange('SKINS');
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
          showClipboardNotice(msg);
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
            showClipboardNotice('수령할 완료 미션이 없습니다.');
            return;
          }
          sound.playReward();
          triggerHaptic(20, hapticsEnabled);
          onUpdateProgress((prev) => {
            const applied = claimAllMissions(prev, activeMissionCategory, Date.now());
            return applied.ok ? applied.progress : prev;
          });
          showClipboardNotice(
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
                const applied = claimMission(prev, activeMissionCategory, item.mission.id, Date.now());
                return applied.ok ? applied.progress : prev;
              });
              showClipboardNotice(
                `보상 수령! (+${res.feathersEarned} 깃털, +${res.expEarned} EXP)`
              );
            }
          } else if (item.state === 'IN_PROGRESS') {
            sound.playClick();
            handleTabChange(item.mission.goTab);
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
      handleTabChange,
      handleNavPreviewTabChange,
      handleStartRunWithFeedback,
      showClipboardNotice,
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

  const tabMeta = HOME_TAB_META[activeTab];

  return (
    <div className="absolute inset-0 bg-slate-100 flex items-center justify-center select-none z-20 overflow-hidden">
      {/* 1. 좌측 여백: UI 레이어/요소 목록 & 복사·붙여넣기 & Undo/Redo 패널 (에디터 모드 & 데스크톱 >= 840px) */}
      {isEditorEnabled && isDesktopViewport && (
        <div className="flex-1 h-full flex justify-end overflow-hidden">
          <LeftLayerPanel
            activeTab={activeTab}
            onTabChange={handleTabChange}
            elements={currentElements}
            selectedId={selectedId}
            copiedElementName={copiedElement?.name ?? null}
            onSelect={setSelectedId}
            onCreateElement={handleCreateElement}
            onDeleteElement={handleDeleteElement}
            onCopyElement={handleCopyElement}
            onPasteElement={handlePasteElement}
            onLayerAction={handleLayerAction}
            onResetTab={handleResetTab}
            isPreviewMode={isPreviewMode}
            onTogglePreview={() => setIsPreviewMode((v) => !v)}
            snapGrid={snapGrid}
            onToggleSnap={() => setSnapGrid((v) => !v)}
            onStartGame={() => handleStartRunWithFeedback('NORMAL')}
            canUndo={canUndo}
            canRedo={canRedo}
            undoCount={undoCount}
            redoCount={redoCount}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
        </div>
      )}

      {/* 2. 중앙: 실제 모바일 화면 프레임 (PC 390px 고정 / 모바일 가용 폭 반응형) */}
      <div
        style={!isDesktopViewport ? { width: `${mobileFrameWidth}px` } : undefined}
        className={`relative bg-white flex flex-col justify-between overflow-hidden shrink-0 ${
          isDesktopViewport
            ? 'w-[390px] h-full max-h-[860px] border-x-2 border-slate-300 shadow-xl'
            : 'h-full'
        }`}
      >
        {/* 2.1 상단 공통 와이어프레임 헤더 */}
        <header className="w-full flex items-center justify-between px-3.5 py-2 pt-safe border-b border-slate-300 z-30 shrink-0 bg-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-base font-black tracking-tight text-slate-900 shrink-0">
              무한의 계란
            </span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border border-slate-400 text-slate-500 truncate">
              TAB {tabMeta.num}/5 · {tabMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg border border-slate-400 text-slate-700">
              BEST {progress.bestDistanceMeters.toLocaleString()}m
            </span>

            <button
              type="button"
              onClick={onToggleMute}
              className="w-8 h-8 rounded-lg border border-slate-900 bg-transparent text-slate-900 flex items-center justify-center active:bg-slate-900/10"
              aria-label="음소거 토글"
            >
              {isMuted ? <VolumeX size={15} className="text-rose-600" /> : <Volume2 size={15} />}
            </button>
          </div>
        </header>

        {/* 2.1b 모바일 전용 컴팩트 에디터 / Undo·Redo / 반영 툴바 (?editor=1 & < 840px) */}
        {isEditorEnabled && !isDesktopViewport && (
          <div
            role="toolbar"
            aria-label="모바일 UI 편집 툴바"
            className="w-full px-2 py-1.5 border-b border-slate-200 bg-slate-50/90 flex flex-col gap-1 shrink-0 z-30"
          >
            {!isMobileEditMode ? (
              <div className="w-full flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileEditMode(true);
                    if (!selectedId) {
                      const topEl = [...currentElements].sort((a, b) => b.zIndex - a.zIndex)[0];
                      setSelectedId(topEl?.id ?? null);
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg border border-blue-600 bg-blue-50 text-blue-700 text-[11px] font-black flex items-center gap-1 active:bg-blue-100"
                >
                  <Pencil size={12} />
                  <span>UI 편집</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveModal({ type: 'LAYOUT_SYNC', mode: 'EXPORT' })}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
                      diffSummary.totalChanges > 0
                        ? 'border-blue-600 bg-white text-blue-700'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <FileCode2 size={12} />
                    <span>
                      {diffSummary.totalChanges > 0
                        ? `AGY 반영 (${diffSummary.totalChanges})`
                        : '내보내기/불러오기'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStartRunWithFeedback('NORMAL')}
                    className="h-8 px-2.5 rounded-lg border-2 border-slate-900 bg-white text-slate-900 text-[11px] font-black flex items-center gap-1 active:bg-slate-900/10"
                  >
                    <Play size={11} className="stroke-[2.5]" />
                    <span>플레이</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="w-full flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setIsMobileEditMode(false)}
                    className="h-8 px-2 rounded-lg border-2 border-slate-900 bg-slate-900 text-white text-[11px] font-black flex items-center gap-0.5 shrink-0"
                  >
                    <Check size={12} />
                    <span>완료</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canUndo}
                      onClick={handleUndo}
                      aria-label="실행 취소"
                      title="실행 취소"
                      className="w-7 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 disabled:opacity-30 flex items-center justify-center active:bg-slate-100"
                    >
                      <Undo2 size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={!canRedo}
                      onClick={handleRedo}
                      aria-label="다시 실행"
                      title="다시 실행"
                      className="w-7 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 disabled:opacity-30 flex items-center justify-center active:bg-slate-100"
                    >
                      <Redo2 size={13} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMobileLayerOpen(true)}
                    className="h-8 px-1.5 rounded-lg border border-slate-400 bg-white text-slate-800 text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Layers size={12} />
                    <span>레이어+</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSnapGrid((v) => !v)}
                    className={`h-8 px-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-0.5 shrink-0 ${
                      snapGrid
                        ? 'border-slate-800 bg-slate-200/70 text-slate-900'
                        : 'border-slate-300 bg-white text-slate-500'
                    }`}
                  >
                    <Grid size={12} />
                    <span>{snapGrid ? '스냅' : '자유'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveModal({ type: 'LAYOUT_SYNC', mode: 'EXPORT' })}
                    className="h-8 px-1.5 rounded-lg border border-blue-600 bg-blue-50 text-blue-700 text-[11px] font-black flex items-center gap-0.5 shrink-0"
                  >
                    <FileCode2 size={12} />
                    <span>
                      반영{diffSummary.totalChanges > 0 ? `(${diffSummary.totalChanges})` : ''}
                    </span>
                  </button>
                </div>

                {/* 모바일 편집 중 상단 5탭 빠른 전환 스트립 (하단 탭 에셋을 자유롭게 편집하면서도 1탭 전환 가능) */}
                <div className="w-full grid grid-cols-5 gap-1">
                  {TAB_ORDER.map((t) => {
                    const meta = HOME_TAB_META[t];
                    const isActive = activeTab === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleTabChange(t)}
                        className={`h-6 rounded-md border text-[10px] font-bold truncate ${
                          isActive
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        {meta.num}.{meta.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* 복사/붙여넣기 알림 토스트 */}
        {clipboardNotice && (
          <div className="mx-3 mt-1 px-2.5 py-1 rounded-lg border border-emerald-600 bg-emerald-50 text-emerald-800 text-[10px] font-bold text-center shrink-0 z-30">
            {clipboardNotice}
          </div>
        )}

        {/* 2.2 중앙 탭 캔버스 (상단 HUD + 탭 본문 + 하단 5대 탭 에셋 전체) */}
        <main
          onPointerDown={() => {
            if (stageEditable) setSelectedId(null);
          }}
          style={
            !stageEditable
              ? {
                  backgroundImage: `url(${barnBgUrl})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center top',
                  backgroundRepeat: 'no-repeat',
                }
              : undefined
          }
          className="flex-1 w-full overflow-y-auto overflow-x-hidden relative isolate bg-white"
        >
          <div
            style={{
              width: `${MOBILE_STAGE_WIDTH * stageScale}px`,
              height: `${stageHeightPx * stageScale}px`,
            }}
            className="relative mx-auto"
          >
            <div
              style={{
                width: `${MOBILE_STAGE_WIDTH}px`,
                minHeight: `${stageHeightPx}px`,
                transform: stageScale === 1 ? undefined : `scale(${stageScale})`,
                transformOrigin: 'top left',
              }}
              className={`relative isolate ${
                stageEditable
                  ? 'bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px]'
                  : 'bg-transparent'
              }`}
            >
              {sortedForRender.map((el) => (
                <WireframeElementBox
                  key={`${activeTab}-${el.id}`}
                  element={el}
                  activeTab={activeTab}
                  isSelected={stageEditable && el.id === selectedId}
                  editable={stageEditable}
                  equippedSkinId={progress.equippedSkinId}
                  runtimeCtx={runtimeCtx}
                  onUiAction={handleUiAction}
                  onSelectMouseDown={handleSelectMouseDown}
                  onResizeHandleDown={handleResizeHandleDown}
                  onTriggerPlay={() => handleStartRunWithFeedback('NORMAL')}
                  onTriggerTabChange={handleNavPreviewTabChange}
                  onOpenSkinDetail={(idx) => setActiveModal({ type: 'SKIN_DETAIL', initialIndex: idx })}
                />
              ))}
            </div>
          </div>
        </main>

        {/* 2.2b 모바일 편집 모드: 붙여넣기 바 (복사된 요소가 있을 때 모든 탭에서 즉시 1탭 붙여넣기) */}
        {isEditorEnabled && !isDesktopViewport && isMobileEditMode && copiedElement && (
          <div className="w-full px-2.5 py-1 border-t border-emerald-200 bg-emerald-50/95 flex items-center justify-between gap-2 shrink-0 z-30">
            <span className="text-[10px] font-bold text-emerald-900 truncate">
              클립보드: {copiedElement.name}
            </span>
            <button
              type="button"
              onClick={handlePasteElement}
              className="h-7 px-2.5 rounded-lg border border-emerald-700 bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1 shrink-0 active:bg-emerald-700"
            >
              <ClipboardPaste size={12} />
              <span>여기에 붙여넣기</span>
            </button>
          </div>
        )}

        {/* 2.2c 모바일 편집 모드: 선택 요소 플로팅 퀵 액션 바 */}
        {isEditorEnabled && !isDesktopViewport && isMobileEditMode && selectedElement && (
          <div className="w-full px-2.5 py-1.5 border-t border-blue-200 bg-blue-50/95 flex items-center justify-between gap-1.5 shrink-0 z-30">
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              className="flex-1 min-w-0 flex items-center gap-1.5 text-left px-2 py-1 rounded-lg bg-white border border-blue-400 active:bg-blue-100/50"
            >
              <span className="px-1 py-0.5 rounded bg-blue-600 text-white text-[9px] font-mono font-bold shrink-0">
                z{selectedElement.zIndex}
              </span>
              <span className="text-[11px] font-black text-slate-900 truncate">
                {selectedElement.name}
              </span>
              <span className="ml-auto inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-700 shrink-0">
                <SlidersHorizontal size={11} />
                <span>속성</span>
              </span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleLayerAction(selectedElement.id, 'UP')}
                className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 flex items-center justify-center active:bg-slate-100"
                aria-label="선택 요소 앞으로"
                title="앞으로"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleLayerAction(selectedElement.id, 'DOWN')}
                className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 flex items-center justify-center active:bg-slate-100"
                aria-label="선택 요소 뒤로"
                title="뒤로"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleCopyElement(selectedElement.id)}
                className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-700 flex items-center justify-center active:bg-slate-100"
                aria-label="선택 요소 복사"
                title="복사 (다른 탭에 붙여넣기)"
              >
                <Copy size={12} />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteElement(selectedElement.id)}
                className="w-8 h-8 rounded-lg border border-rose-300 bg-white text-rose-600 flex items-center justify-center active:bg-rose-50"
                aria-label="선택 요소 삭제"
                title="삭제"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. 우측 여백: 선택 요소 이름/설명/크기/순서/내보내기 인스펙터 (에디터 모드 & 데스크톱 >= 840px) */}
      {isEditorEnabled && isDesktopViewport && (
        <div className="flex-1 h-full flex justify-start overflow-hidden">
          <RightInspectorPanel
            activeTab={activeTab}
            selectedElement={selectedElement}
            copiedElementName={copiedElement?.name ?? null}
            allLayouts={layouts}
            onUpdateElement={handleUpdateElement}
            onLayerAction={handleLayerAction}
            onCopyElement={handleCopyElement}
            onPasteElement={handlePasteElement}
            onDeleteElement={handleDeleteElement}
            onResetAll={handleResetAll}
            onOpenSyncModal={(mode) => setActiveModal({ type: 'LAYOUT_SYNC', mode })}
          />
        </div>
      )}

      {/* 4. 모바일 레이어 & 요소 추가 시트 */}
      {isEditorEnabled && !isDesktopViewport && mobileLayerOpen && (
        <MobileLayerSheet
          activeTab={activeTab}
          elements={currentElements}
          selectedId={selectedId}
          copiedElementName={copiedElement?.name ?? null}
          onSelect={setSelectedId}
          onCreateElement={handleCreateElement}
          onDeleteElement={handleDeleteElement}
          onCopyElement={handleCopyElement}
          onPasteElement={handlePasteElement}
          onLayerAction={handleLayerAction}
          onResetTab={handleResetTab}
          onClose={() => setMobileLayerOpen(false)}
        />
      )}

      {/* 5. 모바일 요소 속성 편집 시트 */}
      {isEditorEnabled && !isDesktopViewport && mobileInspectorOpen && selectedElement && (
        <MobileInspectorSheet
          activeTab={activeTab}
          selectedElement={selectedElement}
          copiedElementName={copiedElement?.name ?? null}
          onUpdateElement={handleUpdateElement}
          onLayerAction={handleLayerAction}
          onCopyElement={handleCopyElement}
          onPasteElement={handlePasteElement}
          onDeleteElement={handleDeleteElement}
          onClose={() => setMobileInspectorOpen(false)}
        />
      )}

      {/* 6. 단일 모달 스택 가드 (동시에 1개만 노출) */}
      {isEditorEnabled && activeModal.type === 'LAYOUT_SYNC' && (
        <LayoutSyncModal
          allLayouts={layouts}
          initialMode={activeModal.mode}
          onImportLayouts={handleImportLayouts}
          onResetAll={handleResetAll}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'SKIN_DETAIL' && (
        <SkinDetailModal
          skins={SKIN_CATALOG}
          initialIndex={activeModal.initialIndex}
          progress={progress}
          ownedSkinIds={progress.ownedSkinIds}
          equippedSkinId={progress.equippedSkinId}
          feathers={progress.feathers}
          onEquipOrBuySkin={(skinId) => {
            const res = buyOrEquipSkin(progress, skinId, Date.now());
            if (res.ok) {
              if (res.action === 'PURCHASED') {
                sound.playReward();
                triggerHaptic(18, hapticsEnabled);
              } else {
                sound.playClick();
                triggerHaptic(10, hapticsEnabled);
              }
              onUpdateProgress((prev) => {
                const applied = buyOrEquipSkin(prev, skinId, Date.now());
                return applied.ok ? applied.progress : prev;
              });
              showClipboardNotice(res.message);
            } else {
              sound.playError();
              triggerHaptic(20, hapticsEnabled);
              showClipboardNotice(res.message);
            }
          }}
          onGoShop={() => {
            sound.playClick();
            setActiveModal({ type: 'NONE' });
            handleTabChange('SHOP');
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'PROFILE' && (
        <ProfileModal
          progress={progress}
          onSaveNickname={(nick) => {
            sound.playReward();
            triggerHaptic(10, hapticsEnabled);
            onUpdateProgress((prev) => updateNickname(prev, nick));
            showClipboardNotice('닉네임이 변경되었습니다.');
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'SETTINGS' && (
        <SettingsModal
          progress={progress}
          onToggleMute={onToggleMute}
          onToggleHaptics={() => {
            sound.playClick();
            onUpdateProgress((prev) =>
              updateSettings(prev, { hapticsEnabled: !prev.settings.hapticsEnabled })
            );
          }}
          onOpenProfile={() => {
            sound.playClick();
            setActiveModal({ type: 'PROFILE' });
          }}
          onResetAllProgress={() => {
            sound.playError();
            setActiveModal({ type: 'NONE' });
            onResetAllProgress();
            showClipboardNotice('진행 데이터가 초기화되었습니다.');
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'STAMINA' && (
        <StaminaModal
          progress={progress}
          nowTs={nowTs}
          onGoShop={() => {
            sound.playClick();
            setActiveModal({ type: 'NONE' });
            handleTabChange('SHOP');
          }}
          onClaimEmergencyStamina={() => {
            sound.playReward();
            triggerHaptic(15, hapticsEnabled);
            onUpdateProgress((prev) => grantEmergencyStamina(prev, 15, Date.now()));
            showClipboardNotice('긴급 응원 곡식 +15개를 보급받았습니다!');
            setActiveModal({ type: 'NONE' });
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'GACHA_RATES' && (
        <GachaRatesModal
          pityCount={progress.gachaPityCount}
          totalPulls={progress.totalGachaPulls}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'GACHA_RESULT' && (
        <GachaResultModal
          results={activeModal.results}
          totalRefundFeathers={activeModal.totalRefundFeathers}
          equippedSkinId={progress.equippedSkinId}
          onEquipSkin={(skinId) => {
            const skin = getSkinById(skinId);
            sound.playClick();
            triggerHaptic(10, hapticsEnabled);
            onUpdateProgress((prev) => {
              const applied = buyOrEquipSkin(prev, skinId, Date.now());
              return applied.ok ? applied.progress : prev;
            });
            showClipboardNotice(`'${skin.name}' 스킨을 장착했습니다.`);
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}

      {activeModal.type === 'SHOP_PURCHASE' && (
        <ShopPurchaseModal
          packId={activeModal.packId}
          onConfirm={(packId) => {
            const res = purchaseShopPack(progress, packId, Date.now());
            sound.playReward();
            triggerHaptic(18, hapticsEnabled);
            onUpdateProgress((prev) => {
              const applied = purchaseShopPack(prev, packId, Date.now());
              return applied.ok ? applied.progress : prev;
            });
            showClipboardNotice(res.message);
            setActiveModal({ type: 'NONE' });
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}
    </div>
  );
};
