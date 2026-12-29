import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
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
import {
  HomeLayoutElement,
  HomeTabsLayoutMap,
  LayerAction,
  ResizeHandleDir,
  WireframeElementKind,
} from '../../types/homeLayout';
import {
  clampElementRect,
  cloneDefaultAllLayouts,
  cloneDefaultTabLayout,
  ELEMENT_MIN_HEIGHT,
  ELEMENT_MIN_WIDTH,
  HOME_TAB_META,
  loadHomeLayouts,
  MOBILE_STAGE_WIDTH,
  moveElementLayer,
  normalizeTabZOrder,
  saveHomeLayouts,
} from '../../data/defaultHomeLayouts';
import { CHALLENGES, getRemainingBossEntries, isChallengeUnlocked } from '../../data/challenges';
import { getCategoryMissionItems } from '../../data/missions';
import { computeLayoutChanges, decodeLayoutsFromUrlHash } from '../../utils/layoutSync';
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

type DragInteraction =
  | {
      mode: 'MOVE';
      elementId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      hasMoved: boolean;
      startLayouts: HomeTabsLayoutMap;
    }
  | {
      mode: 'RESIZE';
      elementId: string;
      handle: ResizeHandleDir;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      startLayouts: HomeTabsLayoutMap;
    };

const MAX_HISTORY_STEPS = 60;
const EDIT_GROUP_WINDOW_MS = 700;
const DRAG_MOVE_THRESHOLD_PX = 5;
const TAB_ORDER: HomeTabType[] = ['SHOP', 'SKINS', 'MAIN', 'MISSIONS', 'CHALLENGE'];

interface EditGroupMeta {
  elementId: string;
  groupKey: string;
  at: number;
}

interface EditorHistoryState {
  present: HomeTabsLayoutMap;
  past: HomeTabsLayoutMap[];
  future: HomeTabsLayoutMap[];
  lastGroup: EditGroupMeta | null;
}

type EditorHistoryAction =
  | { type: 'COMMIT'; updater: (prev: HomeTabsLayoutMap) => HomeTabsLayoutMap }
  | {
      type: 'GROUPED_UPDATE';
      elementId: string;
      groupKey: string;
      now: number;
      updater: (prev: HomeTabsLayoutMap) => HomeTabsLayoutMap;
    }
  | { type: 'SET_TRANSIENT'; updater: (prev: HomeTabsLayoutMap) => HomeTabsLayoutMap }
  | { type: 'COMMIT_DRAG'; startLayouts: HomeTabsLayoutMap }
  | { type: 'UNDO' }
  | { type: 'REDO' };

function cloneLayoutMap(map: HomeTabsLayoutMap): HomeTabsLayoutMap {
  return {
    SHOP: map.SHOP.map((el) => ({ ...el })),
    SKINS: map.SKINS.map((el) => ({ ...el })),
    MAIN: map.MAIN.map((el) => ({ ...el })),
    MISSIONS: map.MISSIONS.map((el) => ({ ...el })),
    CHALLENGE: map.CHALLENGE.map((el) => ({ ...el })),
  };
}

function layoutsEqual(a: HomeTabsLayoutMap, b: HomeTabsLayoutMap): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function editorHistoryReducer(
  state: EditorHistoryState,
  action: EditorHistoryAction
): EditorHistoryState {
  switch (action.type) {
    case 'COMMIT': {
      const next = action.updater(state.present);
      if (layoutsEqual(state.present, next)) {
        return state.lastGroup ? { ...state, lastGroup: null } : state;
      }
      return {
        present: next,
        past: [...state.past, cloneLayoutMap(state.present)].slice(-MAX_HISTORY_STEPS),
        future: [],
        lastGroup: null,
      };
    }

    case 'GROUPED_UPDATE': {
      const next = action.updater(state.present);
      if (layoutsEqual(state.present, next)) return state;
      const canMerge =
        state.lastGroup !== null &&
        state.lastGroup.elementId === action.elementId &&
        state.lastGroup.groupKey === action.groupKey &&
        action.now - state.lastGroup.at <= EDIT_GROUP_WINDOW_MS &&
        state.past.length > 0;

      if (canMerge) {
        return {
          ...state,
          present: next,
          future: [],
          lastGroup: {
            elementId: action.elementId,
            groupKey: action.groupKey,
            at: action.now,
          },
        };
      }

      return {
        present: next,
        past: [...state.past, cloneLayoutMap(state.present)].slice(-MAX_HISTORY_STEPS),
        future: [],
        lastGroup: {
          elementId: action.elementId,
          groupKey: action.groupKey,
          at: action.now,
        },
      };
    }

    case 'SET_TRANSIENT': {
      const next = action.updater(state.present);
      if (layoutsEqual(state.present, next)) return state;
      return {
        ...state,
        present: next,
        lastGroup: null,
      };
    }

    case 'COMMIT_DRAG': {
      if (layoutsEqual(action.startLayouts, state.present)) {
        return state;
      }
      return {
        ...state,
        past: [...state.past, cloneLayoutMap(action.startLayouts)].slice(-MAX_HISTORY_STEPS),
        future: [],
        lastGroup: null,
      };
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        present: cloneLayoutMap(previous),
        past: state.past.slice(0, -1),
        future: [cloneLayoutMap(state.present), ...state.future].slice(0, MAX_HISTORY_STEPS),
        lastGroup: null,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        present: cloneLayoutMap(next),
        past: [...state.past, cloneLayoutMap(state.present)].slice(-MAX_HISTORY_STEPS),
        future: state.future.slice(1),
        lastGroup: null,
      };
    }
  }
}

function getInitialLayouts(): HomeTabsLayoutMap {
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#layout=')) {
    const fromHash = decodeLayoutsFromUrlHash(window.location.hash);
    if (fromHash) return fromHash;
  }
  return loadHomeLayouts();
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
  const [activeMissionCategory, setActiveMissionCategory] = useState<MissionCategory>('DAILY');
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [eggBounceToken, setEggBounceToken] = useState(0);
  const [gachaShakeToken, setGachaShakeToken] = useState(0);
  const [historyState, dispatchHistory] = useReducer(editorHistoryReducer, undefined, () => ({
    present: getInitialLayouts(),
    past: [],
    future: [],
    lastGroup: null,
  }));
  const layouts = historyState.present;
  const canUndo = historyState.past.length > 0;
  const canRedo = historyState.future.length > 0;

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const initial = historyState.present.MAIN;
    return initial[initial.length - 1]?.id ?? null;
  });
  const [copiedElement, setCopiedElement] = useState<HomeLayoutElement | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);

  // PC(>=840px)·모바일 공통 실행 모드 기본 시작
  const [isPreviewMode, setIsPreviewMode] = useState(true);
  const [isMobileEditMode, setIsMobileEditMode] = useState(false);
  const [snapGrid, setSnapGrid] = useState(true);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );

  // 모바일 시트 & 단일 모달 스택 가드
  const [mobileLayerOpen, setMobileLayerOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<HomeModalState>({ type: 'NONE' });

  const dragRef = useRef<DragInteraction | null>(null);
  const activeTabRef = useRef<HomeTabType>(activeTab);
  const cheerIndexRef = useRef(0);
  const snapPx = snapGrid ? 4 : 0;
  activeTabRef.current = activeTab;

  const isEditorEnabled = useEditorMode();
  const isDesktopViewport = viewportWidth >= 840;
  const mobileFrameWidth = isDesktopViewport ? MOBILE_STAGE_WIDTH : Math.min(viewportWidth, 430);
  const stageScale = isDesktopViewport ? 1 : mobileFrameWidth / MOBILE_STAGE_WIDTH;
  const stageScaleRef = useRef<number>(stageScale);
  stageScaleRef.current = stageScale;

  // ?editor=1 개발자 모드에서만 에디터 UI 및 편집 가능 상태를 활성화
  const stageEditable = isEditorEnabled && (isDesktopViewport ? !isPreviewMode : isMobileEditMode);

  const showClipboardNotice = useCallback((msg: string) => {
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
    const onResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    saveHomeLayouts(layouts);
  }, [layouts]);

  // Undo/Redo 등으로 현재 선택된 ID가 사라진 경우 해당 탭 최상단 요소로 안전 보정
  useEffect(() => {
    if (selectedId && !layouts[activeTab].some((el) => el.id === selectedId)) {
      const topEl = [...layouts[activeTab]].sort((a, b) => b.zIndex - a.zIndex)[0] ?? null;
      setSelectedId(topEl?.id ?? null);
    }
  }, [layouts, activeTab, selectedId]);

  const handleUndo = useCallback(() => {
    dispatchHistory({ type: 'UNDO' });
  }, []);

  const handleRedo = useCallback(() => {
    dispatchHistory({ type: 'REDO' });
  }, []);

  const handleTabChange = useCallback(
    (nextTab: HomeTabType) => {
      setActiveTab(nextTab);
      const nextList = layouts[nextTab];
      const topEl = [...nextList].sort((a, b) => b.zIndex - a.zIndex)[0] ?? null;
      setSelectedId(topEl?.id ?? null);
    },
    [layouts]
  );

  const handleNavPreviewTabChange = useCallback(
    (nextTab: HomeTabType) => {
      sound.playTurn();
      handleTabChange(nextTab);
    },
    [handleTabChange]
  );

  const handleCopyElement = useCallback(
    (id: string) => {
      const tab = activeTabRef.current;
      const src = layouts[tab].find((el) => el.id === id);
      if (!src) return;
      setCopiedElement({ ...src });
      showClipboardNotice(`복사됨: ${src.name} (원하는 탭에서 붙여넣기)`);
    },
    [layouts, showClipboardNotice]
  );

  const handlePasteElement = useCallback(() => {
    if (!copiedElement) return;
    const tab = activeTabRef.current;
    const existingList = layouts[tab];
    const pasteId = `${tab.toLowerCase()}-paste-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const maxZ = existingList.reduce((m, el) => Math.max(m, el.zIndex), 0);

    // 같은 탭 내 동일 좌표에 이미 요소가 있으면 +12px 계단 오프셋, 빈 위치면 원래 좌표 유지
    let targetX = copiedElement.x;
    let targetY = copiedElement.y;
    for (let step = 0; step < 8; step += 1) {
      const overlap = existingList.some(
        (el) => Math.abs(el.x - targetX) < 4 && Math.abs(el.y - targetY) < 4
      );
      if (!overlap) break;
      targetX += 12;
      targetY += 12;
    }

    const rect = clampElementRect({
      x: targetX,
      y: targetY,
      w: copiedElement.w,
      h: copiedElement.h,
    });
    const hasSameName = existingList.some((el) => el.name === copiedElement.name);
    const pasted: HomeLayoutElement = {
      ...copiedElement,
      ...rect,
      id: pasteId,
      name: hasSameName ? `${copiedElement.name} 사본` : copiedElement.name,
      zIndex: maxZ + 1,
    };

    dispatchHistory({
      type: 'COMMIT',
      updater: (prev) => ({
        ...prev,
        [tab]: normalizeTabZOrder([...prev[tab], pasted]),
      }),
    });
    setSelectedId(pasteId);
    showClipboardNotice(`붙여넣기 완료: ${pasted.name}`);
  }, [copiedElement, layouts, showClipboardNotice]);

  // 편집 모드 키보드 단축키 (Ctrl+Z/Y, Ctrl+C/V, 화살표 이동, Delete 삭제)
  useEffect(() => {
    if (!stageEditable || activeModal.type !== 'NONE') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          dispatchHistory({ type: 'UNDO' });
          return;
        }
        if ((lower === 'z' && e.shiftKey) || lower === 'y') {
          e.preventDefault();
          dispatchHistory({ type: 'REDO' });
          return;
        }
        if (lower === 'c' && selectedId) {
          e.preventDefault();
          handleCopyElement(selectedId);
          return;
        }
        if (lower === 'v' && copiedElement) {
          e.preventDefault();
          handlePasteElement();
          return;
        }
      }

      if (!selectedId) return;
      const step = snapGrid ? 4 : 1;
      const tab = activeTabRef.current;
      const cur = layouts[tab].find((el) => el.id === selectedId);
      if (!cur) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatchHistory({
          type: 'GROUPED_UPDATE',
          elementId: selectedId,
          groupKey: 'nudge',
          now: Date.now(),
          updater: (prev) => ({
            ...prev,
            [tab]: prev[tab].map((el) =>
              el.id === selectedId ? { ...el, ...clampElementRect({ ...el, x: el.x - step }) } : el
            ),
          }),
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatchHistory({
          type: 'GROUPED_UPDATE',
          elementId: selectedId,
          groupKey: 'nudge',
          now: Date.now(),
          updater: (prev) => ({
            ...prev,
            [tab]: prev[tab].map((el) =>
              el.id === selectedId ? { ...el, ...clampElementRect({ ...el, x: el.x + step }) } : el
            ),
          }),
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        dispatchHistory({
          type: 'GROUPED_UPDATE',
          elementId: selectedId,
          groupKey: 'nudge',
          now: Date.now(),
          updater: (prev) => ({
            ...prev,
            [tab]: prev[tab].map((el) =>
              el.id === selectedId ? { ...el, ...clampElementRect({ ...el, y: el.y - step }) } : el
            ),
          }),
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dispatchHistory({
          type: 'GROUPED_UPDATE',
          elementId: selectedId,
          groupKey: 'nudge',
          now: Date.now(),
          updater: (prev) => ({
            ...prev,
            [tab]: prev[tab].map((el) =>
              el.id === selectedId ? { ...el, ...clampElementRect({ ...el, y: el.y + step }) } : el
            ),
          }),
        });
      } else if (e.key === 'Delete') {
        e.preventDefault();
        const remaining = normalizeTabZOrder(layouts[tab].filter((el) => el.id !== selectedId));
        dispatchHistory({
          type: 'COMMIT',
          updater: (prev) => ({ ...prev, [tab]: remaining }),
        });
        setSelectedId([...remaining].sort((a, b) => b.zIndex - a.zIndex)[0]?.id ?? null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    stageEditable,
    activeModal.type,
    selectedId,
    snapGrid,
    layouts,
    copiedElement,
    handleCopyElement,
    handlePasteElement,
  ]);

  const currentElements = layouts[activeTab];
  const selectedElement = useMemo(
    () => currentElements.find((el) => el.id === selectedId) ?? null,
    [currentElements, selectedId]
  );
  const diffSummary = useMemo(() => computeLayoutChanges(layouts), [layouts]);

  const handleUpdateElement = useCallback((id: string, patch: Partial<HomeLayoutElement>) => {
    const tab = activeTabRef.current;
    const applyPatch = (prev: HomeTabsLayoutMap): HomeTabsLayoutMap => ({
      ...prev,
      [tab]: prev[tab].map((el) => {
        if (el.id !== id) return el;
        const merged = { ...el, ...patch };
        if (
          patch.x !== undefined ||
          patch.y !== undefined ||
          patch.w !== undefined ||
          patch.h !== undefined
        ) {
          return { ...merged, ...clampElementRect(merged, 0) };
        }
        return merged;
      }),
    });

    if (patch.kind !== undefined) {
      dispatchHistory({ type: 'COMMIT', updater: applyPatch });
      return;
    }

    const groupKey =
      patch.name !== undefined || patch.description !== undefined ? 'text' : 'rect';
    dispatchHistory({
      type: 'GROUPED_UPDATE',
      elementId: id,
      groupKey,
      now: Date.now(),
      updater: applyPatch,
    });
  }, []);

  const handleLayerAction = useCallback((id: string, action: LayerAction) => {
    const tab = activeTabRef.current;
    dispatchHistory({
      type: 'COMMIT',
      updater: (prev) => ({
        ...prev,
        [tab]: moveElementLayer(prev[tab], id, action),
      }),
    });
  }, []);

  const handleCreateElement = useCallback(
    (kind: WireframeElementKind) => {
      const tab = activeTabRef.current;
      const newId = `${tab.toLowerCase()}-custom-${Date.now().toString(36)}`;
      const maxZ = layouts[tab].reduce((m, el) => Math.max(m, el.zIndex), 0);
      const defaultW = kind === 'skin-catalog' ? 350 : 280;
      const defaultH =
        kind === 'skin-catalog'
          ? 360
          : kind === 'slot-grid' || kind === 'avatar'
            ? 160
            : kind === 'banner' || kind === 'asset-slot'
              ? 100
              : kind === 'button' ||
                  kind === 'segmented' ||
                  kind === 'badge' ||
                  kind === 'resource-chip' ||
                  kind === 'active-backing'
                ? 42
                : 74;

      const created: HomeLayoutElement = {
        id: newId,
        name: `새 요소 ${layouts[tab].length + 1}`,
        description: '신규 추가된 UI 요소 설명',
        kind,
        x: kind === 'skin-catalog' ? 20 : 55,
        y: 160,
        w: defaultW,
        h: defaultH,
        zIndex: maxZ + 1,
      };
      dispatchHistory({
        type: 'COMMIT',
        updater: (prev) => ({
          ...prev,
          [tab]: normalizeTabZOrder([...prev[tab], created]),
        }),
      });
      setSelectedId(newId);
    },
    [layouts]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      const tab = activeTabRef.current;
      const remaining = normalizeTabZOrder(layouts[tab].filter((el) => el.id !== id));
      dispatchHistory({
        type: 'COMMIT',
        updater: (prev) => ({
          ...prev,
          [tab]: remaining,
        }),
      });
      if (selectedId === id) {
        const nextTop = [...remaining].sort((a, b) => b.zIndex - a.zIndex)[0] ?? null;
        setSelectedId(nextTop?.id ?? null);
      }
    },
    [layouts, selectedId]
  );

  const handleResetTab = useCallback(() => {
    const tab = activeTabRef.current;
    const resetList = cloneDefaultTabLayout(tab);
    dispatchHistory({
      type: 'COMMIT',
      updater: (prev) => ({
        ...prev,
        [tab]: resetList,
      }),
    });
    setSelectedId(resetList[resetList.length - 1]?.id ?? null);
  }, []);

  const handleResetAll = useCallback(() => {
    const fresh = cloneDefaultAllLayouts();
    dispatchHistory({
      type: 'COMMIT',
      updater: () => fresh,
    });
    const list = fresh[activeTabRef.current];
    setSelectedId(list[list.length - 1]?.id ?? null);
  }, []);

  const handleImportLayouts = useCallback((imported: HomeTabsLayoutMap) => {
    dispatchHistory({
      type: 'COMMIT',
      updater: () => cloneLayoutMap(imported),
    });
    const list = imported[activeTabRef.current];
    const topEl = [...list].sort((a, b) => b.zIndex - a.zIndex)[0] ?? null;
    setSelectedId(topEl?.id ?? null);
  }, []);

  // 전역 포인터 드래그/리사이즈 핸들러 (5px 이동 임계값 + 모바일 스케일 보정 + 드래그 종료 시 단일 Undo 커밋)
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const rawDx = e.clientX - drag.startClientX;
      const rawDy = e.clientY - drag.startClientY;

      if (drag.mode === 'MOVE') {
        if (!drag.hasMoved) {
          if (Math.hypot(rawDx, rawDy) < DRAG_MOVE_THRESHOLD_PX) {
            return;
          }
          drag.hasMoved = true;
        }

        const scale = stageScaleRef.current || 1;
        const dx = rawDx / scale;
        const dy = rawDy / scale;
        const tab = activeTabRef.current;
        const next = clampElementRect(
          {
            x: drag.origX + dx,
            y: drag.origY + dy,
            w: drag.origW,
            h: drag.origH,
          },
          snapPx
        );
        dispatchHistory({
          type: 'SET_TRANSIENT',
          updater: (prev) => ({
            ...prev,
            [tab]: prev[tab].map((el) => (el.id === drag.elementId ? { ...el, ...next } : el)),
          }),
        });
        return;
      }

      // 8방향 리사이즈 계산
      const scale = stageScaleRef.current || 1;
      const dx = rawDx / scale;
      const dy = rawDy / scale;
      const tab = activeTabRef.current;

      let nx = drag.origX;
      let ny = drag.origY;
      let nw = drag.origW;
      let nh = drag.origH;

      if (drag.handle.includes('e')) {
        nw = drag.origW + dx;
      }
      if (drag.handle.includes('s')) {
        nh = drag.origH + dy;
      }
      if (drag.handle.includes('w')) {
        const clampedDx = Math.min(drag.origW - ELEMENT_MIN_WIDTH, Math.max(-drag.origX, dx));
        nx = drag.origX + clampedDx;
        nw = drag.origW - clampedDx;
      }
      if (drag.handle.includes('n')) {
        const clampedDy = Math.min(drag.origH - ELEMENT_MIN_HEIGHT, Math.max(-drag.origY, dy));
        ny = drag.origY + clampedDy;
        nh = drag.origH - clampedDy;
      }

      const snap = (v: number) => (snapPx > 1 ? Math.round(v / snapPx) * snapPx : Math.round(v));
      nw = Math.max(ELEMENT_MIN_WIDTH, Math.min(MOBILE_STAGE_WIDTH - nx, snap(nw)));
      nh = Math.max(ELEMENT_MIN_HEIGHT, Math.min(900, snap(nh)));
      nx = Math.max(0, Math.min(MOBILE_STAGE_WIDTH - ELEMENT_MIN_WIDTH, snap(nx)));
      ny = Math.max(0, Math.min(1150, snap(ny)));

      dispatchHistory({
        type: 'SET_TRANSIENT',
        updater: (prev) => ({
          ...prev,
          [tab]: prev[tab].map((el) =>
            el.id === drag.elementId ? { ...el, x: nx, y: ny, w: nw, h: nh } : el
          ),
        }),
      });
    };

    const handlePointerUp = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag) {
        dispatchHistory({ type: 'COMMIT_DRAG', startLayouts: drag.startLayouts });
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [snapPx]);

  // 선택 전용 vs 선택 후 이동 분리:
  // 아직 선택되지 않은 요소를 클릭/터치하면 선택만 하고 드래그를 시작하지 않음!
  // 이미 선택된 상태일 때만 5px 임계값 이후 이동 가능!
  const handleSelectMouseDown = useCallback(
    (e: React.PointerEvent, elementId: string) => {
      e.stopPropagation();
      const target = currentElements.find((el) => el.id === elementId);
      if (!target) return;

      if (selectedId !== elementId) {
        setSelectedId(elementId);
        dragRef.current = null;
        return;
      }

      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // 합성 마우스 이벤트 등 무시
      }
      dragRef.current = {
        mode: 'MOVE',
        elementId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: target.x,
        origY: target.y,
        origW: target.w,
        origH: target.h,
        hasMoved: false,
        startLayouts: cloneLayoutMap(layouts),
      };
    },
    [currentElements, layouts, selectedId]
  );

  const handleResizeHandleDown = useCallback(
    (e: React.PointerEvent, elementId: string, handle: ResizeHandleDir) => {
      e.stopPropagation();
      const target = currentElements.find((el) => el.id === elementId);
      if (!target) return;
      setSelectedId(elementId);
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // 합성 마우스 이벤트 등 무시
      }
      dragRef.current = {
        mode: 'RESIZE',
        elementId,
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: target.x,
        origY: target.y,
        origW: target.w,
        origH: target.h,
        startLayouts: cloneLayoutMap(layouts),
      };
    },
    [currentElements, layouts]
  );

  const sortedForRender = useMemo(
    () => [...currentElements].sort((a, b) => a.zIndex - b.zIndex),
    [currentElements]
  );

  const stageHeightPx = useMemo(() => {
    const maxBottom = currentElements.reduce((m, el) => Math.max(m, el.y + el.h + 10), 652);
    return Math.max(652, maxBottom);
  }, [currentElements]);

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
            undoCount={historyState.past.length}
            redoCount={historyState.future.length}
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
