import React, { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { GameMode, HomeTabType, UserProgress } from '../../types/game';
import { HOME_TAB_META, MOBILE_STAGE_WIDTH } from '../../data/defaultHomeLayouts';
import { getSkinById, SKIN_CATALOG } from '../../data/skinCatalog';
import {
  buyOrEquipSkin,
  grantEmergencyStamina,
  purchaseShopPack,
  updateNickname,
  updateSettings,
} from '../../utils/storage';
import barnBgUrl from '../../assets/backgrounds/barn_bg.webp';
import titleLogoUrl from '../../assets/ui/title_logo.webp';
import { sound, triggerHaptic } from '../../audio/sound';
import { WireframeElementBox } from './WireframeElementBox';
import {
  LeftLayerPanel,
  MobileInspectorSheet,
  MobileLayerSheet,
  RightInspectorPanel,
} from './HomeLayoutPanels';
import {
  MobileEditorToolbar,
  MobilePasteBar,
  MobileSelectionQuickBar,
} from './HomeEditorChrome';
import { LayoutSyncModal } from './LayoutSyncModal';
import { SkinDetailModal } from './SkinDetailModal';
import { useEditorMode } from '../../hooks/useEditorMode';
import { useHomeLayoutEditor } from '../../hooks/useHomeLayoutEditor';
import { useHomeActions } from '../../hooks/useHomeActions';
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
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );

  const isEditorEnabled = useEditorMode();
  const isDesktopViewport = viewportWidth >= 840;
  const mobileFrameWidth = isDesktopViewport ? MOBILE_STAGE_WIDTH : Math.min(viewportWidth, 430);
  const stageScale = isDesktopViewport ? 1 : mobileFrameWidth / MOBILE_STAGE_WIDTH;

  const showNotice = useCallback((msg: string) => {
    setClipboardNotice(msg);
    setTimeout(() => {
      setClipboardNotice((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  // 1초 타이머: 활동력 회복 카운트다운 및 미션 초기화 타이머 UI 표시 갱신
  // (진행도 syncTimedProgress 갱신은 App.tsx 단일 타이머가 담당)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [hasActiveModal, setHasActiveModal] = useState(false);

  const editor = useHomeLayoutEditor({
    activeTab,
    setActiveTab,
    isEditorEnabled,
    isDesktopViewport,
    stageScale,
    hasActiveModal,
    onNotice: showNotice,
  });

  const actions = useHomeActions({
    progress,
    activeTab,
    nowTs,
    onUpdateProgress,
    onStartRun,
    onTabChange: editor.handleTabChange,
    onNotice: showNotice,
  });

  const { activeModal, setActiveModal } = actions;

  useEffect(() => {
    setHasActiveModal(activeModal.type !== 'NONE');
  }, [activeModal.type]);

  const tabMeta = HOME_TAB_META[activeTab];

  return (
    <div className="absolute inset-0 bg-slate-100 flex items-center justify-center select-none z-20 overflow-hidden">
      {/* 1. 좌측 여백: UI 레이어/요소 목록 & Undo/Redo 패널 (에디터 모드 & 데스크톱 >= 840px) */}
      {isEditorEnabled && isDesktopViewport && (
        <div className="flex-1 h-full flex justify-end overflow-hidden">
          <LeftLayerPanel
            activeTab={activeTab}
            onTabChange={editor.handleTabChange}
            elements={editor.currentElements}
            selectedId={editor.selectedId}
            copiedElementName={editor.copiedElement?.name ?? null}
            onSelect={editor.setSelectedId}
            onCreateElement={editor.handleCreateElement}
            onDeleteElement={editor.handleDeleteElement}
            onCopyElement={editor.handleCopyElement}
            onPasteElement={editor.handlePasteElement}
            onLayerAction={editor.handleLayerAction}
            onResetTab={editor.handleResetTab}
            isPreviewMode={editor.isPreviewMode}
            onTogglePreview={() => editor.setIsPreviewMode((v) => !v)}
            snapGrid={editor.snapGrid}
            onToggleSnap={() => editor.setSnapGrid((v) => !v)}
            onStartGame={() => actions.handleStartRunWithFeedback('NORMAL')}
            canUndo={editor.canUndo}
            canRedo={editor.canRedo}
            undoCount={editor.undoCount}
            redoCount={editor.redoCount}
            onUndo={editor.handleUndo}
            onRedo={editor.handleRedo}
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
          <MobileEditorToolbar
            activeTab={activeTab}
            isMobileEditMode={editor.isMobileEditMode}
            totalChanges={editor.diffSummary.totalChanges}
            canUndo={editor.canUndo}
            canRedo={editor.canRedo}
            snapGrid={editor.snapGrid}
            onEnterEditMode={() => {
              editor.setIsMobileEditMode(true);
              if (!editor.selectedId) {
                const topEl = [...editor.currentElements].sort((a, b) => b.zIndex - a.zIndex)[0];
                editor.setSelectedId(topEl?.id ?? null);
              }
            }}
            onExitEditMode={() => editor.setIsMobileEditMode(false)}
            onUndo={editor.handleUndo}
            onRedo={editor.handleRedo}
            onOpenLayerSheet={() => editor.setMobileLayerOpen(true)}
            onToggleSnap={() => editor.setSnapGrid((v) => !v)}
            onOpenExportModal={() => setActiveModal({ type: 'LAYOUT_SYNC', mode: 'EXPORT' })}
            onTabChange={editor.handleTabChange}
            onStartNormalRun={() => actions.handleStartRunWithFeedback('NORMAL')}
          />
        )}

        {/* 복사/붙여넣기 및 액션 알림 토스트 */}
        {clipboardNotice && (
          <div className="mx-3 mt-1 px-2.5 py-1 rounded-lg border border-emerald-600 bg-emerald-50 text-emerald-800 text-[10px] font-bold text-center shrink-0 z-30">
            {clipboardNotice}
          </div>
        )}

        {/* 2.2 중앙 탭 캔버스 (상단 HUD + 탭 본문 + 하단 5대 탭 에셋 전체) */}
        <main
          onPointerDown={() => {
            if (editor.stageEditable) editor.setSelectedId(null);
          }}
          style={
            !editor.stageEditable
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
              height: `${editor.stageHeightPx * stageScale}px`,
            }}
            className="relative mx-auto"
          >
            <div
              style={{
                width: `${MOBILE_STAGE_WIDTH}px`,
                minHeight: `${editor.stageHeightPx}px`,
                transform: stageScale === 1 ? undefined : `scale(${stageScale})`,
                transformOrigin: 'top left',
              }}
              className={`relative isolate ${
                editor.stageEditable
                  ? 'bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px]'
                  : 'bg-transparent'
              }`}
            >
              {!editor.stageEditable && activeTab === 'MAIN' && (
                <div
                  className="pointer-events-none select-none absolute left-1/2 -translate-x-1/2 z-[6] flex justify-center"
                  style={{ top: 52, width: 228 }}
                >
                  <img
                    src={titleLogoUrl}
                    alt="Rolling Egg"
                    draggable={false}
                    className="w-full h-auto drop-shadow-[0_4px_6px_rgba(62,35,15,0.42)]"
                  />
                </div>
              )}

              {editor.sortedForRender.map((el) => (
                <WireframeElementBox
                  key={`${activeTab}-${el.id}`}
                  element={el}
                  activeTab={activeTab}
                  isSelected={editor.stageEditable && el.id === editor.selectedId}
                  editable={editor.stageEditable}
                  equippedSkinId={progress.equippedSkinId}
                  runtimeCtx={actions.runtimeCtx}
                  onUiAction={actions.handleUiAction}
                  onSelectMouseDown={editor.handleSelectMouseDown}
                  onResizeHandleDown={editor.handleResizeHandleDown}
                  onTriggerPlay={() => actions.handleStartRunWithFeedback('NORMAL')}
                  onTriggerTabChange={actions.handleNavPreviewTabChange}
                  onOpenSkinDetail={(idx) =>
                    setActiveModal({ type: 'SKIN_DETAIL', initialIndex: idx })
                  }
                />
              ))}
            </div>
          </div>
        </main>

        {/* 2.2b 모바일 편집 모드: 붙여넣기 바 */}
        {isEditorEnabled &&
          !isDesktopViewport &&
          editor.isMobileEditMode &&
          editor.copiedElement && (
            <MobilePasteBar
              copiedElementName={editor.copiedElement.name}
              onPaste={editor.handlePasteElement}
            />
          )}

        {/* 2.2c 모바일 편집 모드: 선택 요소 플로팅 퀵 액션 바 */}
        {isEditorEnabled &&
          !isDesktopViewport &&
          editor.isMobileEditMode &&
          editor.selectedElement && (
            <MobileSelectionQuickBar
              selectedElement={editor.selectedElement}
              onOpenInspector={() => editor.setMobileInspectorOpen(true)}
              onLayerAction={editor.handleLayerAction}
              onCopy={editor.handleCopyElement}
              onDelete={editor.handleDeleteElement}
            />
          )}
      </div>

      {/* 3. 우측 여백: 선택 요소 인스펙터 (에디터 모드 & 데스크톱 >= 840px) */}
      {isEditorEnabled && isDesktopViewport && (
        <div className="flex-1 h-full flex justify-start overflow-hidden">
          <RightInspectorPanel
            activeTab={activeTab}
            selectedElement={editor.selectedElement}
            copiedElementName={editor.copiedElement?.name ?? null}
            allLayouts={editor.layouts}
            onUpdateElement={editor.handleUpdateElement}
            onLayerAction={editor.handleLayerAction}
            onCopyElement={editor.handleCopyElement}
            onPasteElement={editor.handlePasteElement}
            onDeleteElement={editor.handleDeleteElement}
            onResetAll={editor.handleResetAll}
            onOpenSyncModal={(mode) => setActiveModal({ type: 'LAYOUT_SYNC', mode })}
          />
        </div>
      )}

      {/* 4. 모바일 레이어 & 요소 추가 시트 */}
      {isEditorEnabled && !isDesktopViewport && editor.mobileLayerOpen && (
        <MobileLayerSheet
          activeTab={activeTab}
          elements={editor.currentElements}
          selectedId={editor.selectedId}
          copiedElementName={editor.copiedElement?.name ?? null}
          onSelect={editor.setSelectedId}
          onCreateElement={editor.handleCreateElement}
          onDeleteElement={editor.handleDeleteElement}
          onCopyElement={editor.handleCopyElement}
          onPasteElement={editor.handlePasteElement}
          onLayerAction={editor.handleLayerAction}
          onResetTab={editor.handleResetTab}
          onClose={() => editor.setMobileLayerOpen(false)}
        />
      )}

      {/* 5. 모바일 요소 속성 편집 시트 */}
      {isEditorEnabled &&
        !isDesktopViewport &&
        editor.mobileInspectorOpen &&
        editor.selectedElement && (
          <MobileInspectorSheet
            activeTab={activeTab}
            selectedElement={editor.selectedElement}
            copiedElementName={editor.copiedElement?.name ?? null}
            onUpdateElement={editor.handleUpdateElement}
            onLayerAction={editor.handleLayerAction}
            onCopyElement={editor.handleCopyElement}
            onPasteElement={editor.handlePasteElement}
            onDeleteElement={editor.handleDeleteElement}
            onClose={() => editor.setMobileInspectorOpen(false)}
          />
        )}

      {/* 6. 단일 모달 스택 가드 (동시에 1개만 노출) */}
      {isEditorEnabled && activeModal.type === 'LAYOUT_SYNC' && (
        <LayoutSyncModal
          allLayouts={editor.layouts}
          initialMode={activeModal.mode}
          onImportLayouts={editor.handleImportLayouts}
          onResetAll={editor.handleResetAll}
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
              showNotice(res.message);
            } else {
              sound.playError();
              triggerHaptic(20, hapticsEnabled);
              showNotice(res.message);
            }
          }}
          onGoShop={() => {
            sound.playClick();
            setActiveModal({ type: 'NONE' });
            editor.handleTabChange('SHOP');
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
            showNotice('닉네임이 변경되었습니다.');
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
            showNotice('진행 데이터가 초기화되었습니다.');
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
            editor.handleTabChange('SHOP');
          }}
          onClaimEmergencyStamina={() => {
            sound.playReward();
            triggerHaptic(15, hapticsEnabled);
            onUpdateProgress((prev) => grantEmergencyStamina(prev, 15, Date.now()));
            showNotice('긴급 응원 곡식 +15개를 보급받았습니다!');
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
            showNotice(`'${skin.name}' 스킨을 장착했습니다.`);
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
            showNotice(res.message);
            setActiveModal({ type: 'NONE' });
          }}
          onClose={() => setActiveModal({ type: 'NONE' })}
        />
      )}
    </div>
  );
};
