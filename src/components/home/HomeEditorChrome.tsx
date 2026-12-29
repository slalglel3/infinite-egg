import React from 'react';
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
} from 'lucide-react';
import { HomeTabType } from '../../types/game';
import { HomeLayoutElement, LayerAction } from '../../types/homeLayout';
import { HOME_TAB_META } from '../../data/defaultHomeLayouts';

const TAB_ORDER: HomeTabType[] = ['SHOP', 'SKINS', 'MAIN', 'MISSIONS', 'CHALLENGE'];

export interface MobileEditorToolbarProps {
  activeTab: HomeTabType;
  isMobileEditMode: boolean;
  totalChanges: number;
  canUndo: boolean;
  canRedo: boolean;
  snapGrid: boolean;
  onEnterEditMode: () => void;
  onExitEditMode: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenLayerSheet: () => void;
  onToggleSnap: () => void;
  onOpenExportModal: () => void;
  onTabChange: (tab: HomeTabType) => void;
  onStartNormalRun: () => void;
}

export const MobileEditorToolbar: React.FC<MobileEditorToolbarProps> = ({
  activeTab,
  isMobileEditMode,
  totalChanges,
  canUndo,
  canRedo,
  snapGrid,
  onEnterEditMode,
  onExitEditMode,
  onUndo,
  onRedo,
  onOpenLayerSheet,
  onToggleSnap,
  onOpenExportModal,
  onTabChange,
  onStartNormalRun,
}) => (
  <div
    role="toolbar"
    aria-label="모바일 UI 편집 툴바"
    className="w-full px-2 py-1.5 border-b border-slate-200 bg-slate-50/90 flex flex-col gap-1 shrink-0 z-30"
  >
    {!isMobileEditMode ? (
      <div className="w-full flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={onEnterEditMode}
          className="h-8 px-2.5 rounded-lg border border-blue-600 bg-blue-50 text-blue-700 text-[11px] font-black flex items-center gap-1 active:bg-blue-100"
        >
          <Pencil size={12} />
          <span>UI 편집</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenExportModal}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
              totalChanges > 0
                ? 'border-blue-600 bg-white text-blue-700'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <FileCode2 size={12} />
            <span>{totalChanges > 0 ? `AGY 반영 (${totalChanges})` : '내보내기/불러오기'}</span>
          </button>

          <button
            type="button"
            onClick={onStartNormalRun}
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
            onClick={onExitEditMode}
            className="h-8 px-2 rounded-lg border-2 border-slate-900 bg-slate-900 text-white text-[11px] font-black flex items-center gap-0.5 shrink-0"
          >
            <Check size={12} />
            <span>완료</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label="실행 취소"
              title="실행 취소"
              className="w-7 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 disabled:opacity-30 flex items-center justify-center active:bg-slate-100"
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label="다시 실행"
              title="다시 실행"
              className="w-7 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 disabled:opacity-30 flex items-center justify-center active:bg-slate-100"
            >
              <Redo2 size={13} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenLayerSheet}
            className="h-8 px-1.5 rounded-lg border border-slate-400 bg-white text-slate-800 text-[11px] font-bold flex items-center gap-1 shrink-0"
          >
            <Layers size={12} />
            <span>레이어+</span>
          </button>

          <button
            type="button"
            onClick={onToggleSnap}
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
            onClick={onOpenExportModal}
            className="h-8 px-1.5 rounded-lg border border-blue-600 bg-blue-50 text-blue-700 text-[11px] font-black flex items-center gap-0.5 shrink-0"
          >
            <FileCode2 size={12} />
            <span>반영{totalChanges > 0 ? `(${totalChanges})` : ''}</span>
          </button>
        </div>

        {/* 모바일 편집 중 상단 5탭 빠른 전환 스트립 */}
        <div className="w-full grid grid-cols-5 gap-1">
          {TAB_ORDER.map((t) => {
            const meta = HOME_TAB_META[t];
            const isActive = activeTab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onTabChange(t)}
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
);

export interface MobilePasteBarProps {
  copiedElementName: string;
  onPaste: () => void;
}

export const MobilePasteBar: React.FC<MobilePasteBarProps> = ({ copiedElementName, onPaste }) => (
  <div className="w-full px-2.5 py-1 border-t border-emerald-200 bg-emerald-50/95 flex items-center justify-between gap-2 shrink-0 z-30">
    <span className="text-[10px] font-bold text-emerald-900 truncate">
      클립보드: {copiedElementName}
    </span>
    <button
      type="button"
      onClick={onPaste}
      className="h-7 px-2.5 rounded-lg border border-emerald-700 bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1 shrink-0 active:bg-emerald-700"
    >
      <ClipboardPaste size={12} />
      <span>여기에 붙여넣기</span>
    </button>
  </div>
);

export interface MobileSelectionQuickBarProps {
  selectedElement: HomeLayoutElement;
  onOpenInspector: () => void;
  onLayerAction: (id: string, action: LayerAction) => void;
  onCopy: (id: string) => void;
  onDelete: (id: string) => void;
}

export const MobileSelectionQuickBar: React.FC<MobileSelectionQuickBarProps> = ({
  selectedElement,
  onOpenInspector,
  onLayerAction,
  onCopy,
  onDelete,
}) => (
  <div className="w-full px-2.5 py-1.5 border-t border-blue-200 bg-blue-50/95 flex items-center justify-between gap-1.5 shrink-0 z-30">
    <button
      type="button"
      onClick={onOpenInspector}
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
        onClick={() => onLayerAction(selectedElement.id, 'UP')}
        className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 flex items-center justify-center active:bg-slate-100"
        aria-label="선택 요소 앞으로"
        title="앞으로"
      >
        <ArrowUp size={13} />
      </button>
      <button
        type="button"
        onClick={() => onLayerAction(selectedElement.id, 'DOWN')}
        className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-800 flex items-center justify-center active:bg-slate-100"
        aria-label="선택 요소 뒤로"
        title="뒤로"
      >
        <ArrowDown size={13} />
      </button>
      <button
        type="button"
        onClick={() => onCopy(selectedElement.id)}
        className="w-8 h-8 rounded-lg border border-slate-300 bg-white text-slate-700 flex items-center justify-center active:bg-slate-100"
        aria-label="선택 요소 복사"
        title="복사 (다른 탭에 붙여넣기)"
      >
        <Copy size={12} />
      </button>
      <button
        type="button"
        onClick={() => onDelete(selectedElement.id)}
        className="w-8 h-8 rounded-lg border border-rose-300 bg-white text-rose-600 flex items-center justify-center active:bg-rose-50"
        aria-label="선택 요소 삭제"
        title="삭제"
      >
        <Trash2 size={12} />
      </button>
    </div>
  </div>
);
