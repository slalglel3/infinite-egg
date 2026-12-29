import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { HomeTabType } from '../types/game';
import {
  HomeLayoutElement,
  HomeTabsLayoutMap,
  LayerAction,
  ResizeHandleDir,
  WireframeElementKind,
} from '../types/homeLayout';
import {
  clampElementRect,
  cloneDefaultAllLayouts,
  cloneDefaultTabLayout,
  ELEMENT_MIN_HEIGHT,
  ELEMENT_MIN_WIDTH,
  loadHomeLayouts,
  MOBILE_STAGE_WIDTH,
  moveElementLayer,
  normalizeTabZOrder,
  saveHomeLayouts,
} from '../data/defaultHomeLayouts';
import { computeLayoutChanges, decodeLayoutsFromUrlHash } from '../utils/layoutSync';

const MAX_HISTORY_STEPS = 60;
const EDIT_GROUP_WINDOW_MS = 700;
const DRAG_MOVE_THRESHOLD_PX = 5;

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

export interface UseHomeLayoutEditorOptions {
  activeTab: HomeTabType;
  setActiveTab: React.Dispatch<React.SetStateAction<HomeTabType>>;
  isEditorEnabled: boolean;
  isDesktopViewport: boolean;
  stageScale: number;
  hasActiveModal: boolean;
  onNotice: (msg: string) => void;
}

export function useHomeLayoutEditor({
  activeTab,
  setActiveTab,
  isEditorEnabled,
  isDesktopViewport,
  stageScale,
  hasActiveModal,
  onNotice,
}: UseHomeLayoutEditorOptions) {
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

  // PC(>=840px)·모바일 공통 실행 모드 기본 시작
  const [isPreviewMode, setIsPreviewMode] = useState(true);
  const [isMobileEditMode, setIsMobileEditMode] = useState(false);
  const [snapGrid, setSnapGrid] = useState(true);
  const [mobileLayerOpen, setMobileLayerOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const dragRef = useRef<DragInteraction | null>(null);
  const activeTabRef = useRef<HomeTabType>(activeTab);
  const stageScaleRef = useRef<number>(stageScale);
  activeTabRef.current = activeTab;
  stageScaleRef.current = stageScale;

  const snapPx = snapGrid ? 4 : 0;
  // ?editor=1 개발자 모드에서만 에디터 UI 및 편집 가능 상태를 활성화
  const stageEditable = isEditorEnabled && (isDesktopViewport ? !isPreviewMode : isMobileEditMode);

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
    [layouts, setActiveTab]
  );

  const handleCopyElement = useCallback(
    (id: string) => {
      const tab = activeTabRef.current;
      const src = layouts[tab].find((el) => el.id === id);
      if (!src) return;
      setCopiedElement({ ...src });
      onNotice(`복사됨: ${src.name} (원하는 탭에서 붙여넣기)`);
    },
    [layouts, onNotice]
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
    onNotice(`붙여넣기 완료: ${pasted.name}`);
  }, [copiedElement, layouts, onNotice]);

  // 편집 모드 키보드 단축키 (Ctrl+Z/Y, Ctrl+C/V, 화살표 이동, Delete 삭제)
  useEffect(() => {
    if (!stageEditable || hasActiveModal) return;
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
    hasActiveModal,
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

  // 선택 전용 vs 선택 후 이동 분리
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

  return {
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
    undoCount: historyState.past.length,
    redoCount: historyState.future.length,
    isPreviewMode,
    setIsPreviewMode,
    isMobileEditMode,
    setIsMobileEditMode,
    snapGrid,
    setSnapGrid,
    stageEditable,
    mobileLayerOpen,
    setMobileLayerOpen,
    mobileInspectorOpen,
    setMobileInspectorOpen,
    handleUndo,
    handleRedo,
    handleTabChange,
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
  };
}
