import { useCallback, useReducer } from 'react';
import { HomeTabsLayoutMap } from '../types/homeLayout';
import { loadHomeLayouts } from '../data/defaultHomeLayouts';
import { decodeLayoutsFromUrlHash } from '../utils/layoutSync';

const MAX_HISTORY_STEPS = 60;
const EDIT_GROUP_WINDOW_MS = 700;

interface EditGroupMeta {
  elementId: string;
  groupKey: string;
  at: number;
}

export interface EditorHistoryState {
  present: HomeTabsLayoutMap;
  past: HomeTabsLayoutMap[];
  future: HomeTabsLayoutMap[];
  lastGroup: EditGroupMeta | null;
}

export type EditorHistoryAction =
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

export function cloneLayoutMap(map: HomeTabsLayoutMap): HomeTabsLayoutMap {
  return {
    SHOP: map.SHOP.map((el) => ({ ...el })),
    SKINS: map.SKINS.map((el) => ({ ...el })),
    MAIN: map.MAIN.map((el) => ({ ...el })),
    MISSIONS: map.MISSIONS.map((el) => ({ ...el })),
    CHALLENGE: map.CHALLENGE.map((el) => ({ ...el })),
  };
}

export function layoutsEqual(a: HomeTabsLayoutMap, b: HomeTabsLayoutMap): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function editorHistoryReducer(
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

export function getInitialLayouts(): HomeTabsLayoutMap {
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#layout=')) {
    const fromHash = decodeLayoutsFromUrlHash(window.location.hash);
    if (fromHash) return fromHash;
  }
  return loadHomeLayouts();
}

export function useEditorHistory() {
  const [historyState, dispatchHistory] = useReducer(editorHistoryReducer, undefined, () => ({
    present: getInitialLayouts(),
    past: [],
    future: [],
    lastGroup: null,
  }));

  const handleUndo = useCallback(() => {
    dispatchHistory({ type: 'UNDO' });
  }, []);

  const handleRedo = useCallback(() => {
    dispatchHistory({ type: 'REDO' });
  }, []);

  return {
    layouts: historyState.present,
    canUndo: historyState.past.length > 0,
    canRedo: historyState.future.length > 0,
    undoCount: historyState.past.length,
    redoCount: historyState.future.length,
    dispatchHistory,
    handleUndo,
    handleRedo,
  };
}
