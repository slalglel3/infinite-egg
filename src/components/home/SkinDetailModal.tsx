import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, ShoppingBag, Sparkles, X } from 'lucide-react';
import {
  evaluateSkinUnlockProgress,
  SkinCatalogItem,
} from '../../data/skinCatalog';
import type { UserProgress } from '../../types/game';

interface SkinDetailModalProps {
  skins: SkinCatalogItem[];
  initialIndex: number;
  progress: UserProgress;
  ownedSkinIds: string[];
  equippedSkinId: string;
  feathers: number;
  onEquipOrBuySkin: (skinId: string) => void;
  onGoShop: () => void;
  onClose: () => void;
}

const SWIPE_THRESHOLD_PX = 42;

export const SkinDetailModal: React.FC<SkinDetailModalProps> = ({
  skins,
  initialIndex,
  progress,
  ownedSkinIds,
  equippedSkinId,
  feathers,
  onEquipOrBuySkin,
  onGoShop,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.max(0, Math.min(skins.length - 1, initialIndex))
  );
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const swipeRef = useRef<{ startX: number; active: boolean } | null>(null);

  const skin = skins[currentIndex];
  const isEquipped = skin.id === equippedSkinId;
  const evalRes = evaluateSkinUnlockProgress(skin, {
    ...progress,
    ownedSkinIds,
    equippedSkinId,
    feathers,
  });
  const isOwned = evalRes.status === 'OWNED';
  const isBuyable = evalRes.status === 'BUYABLE';
  const buyPrice = skin.unlockRule.kind === 'BUYABLE' ? skin.unlockRule.priceFeathers : skin.priceFeathers ?? 0;
  const canAfford = feathers >= buyPrice;

  const goPrev = useCallback(() => {
    setCurrentIndex((idx) => (idx - 1 + skins.length) % skins.length);
  }, [skins.length]);

  const goNext = useCallback(() => {
    setCurrentIndex((idx) => (idx + 1) % skins.length);
  }, [skins.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext, onClose]);

  const handleSwipeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    swipeRef.current = { startX: e.clientX, active: true };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // 합성 이벤트 무시
    }
  };

  const handleSwipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sw = swipeRef.current;
    if (!sw?.active) return;
    const dx = e.clientX - sw.startX;
    setDragOffsetX(Math.max(-90, Math.min(90, dx)));
  };

  const handleSwipeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const sw = swipeRef.current;
    swipeRef.current = null;
    if (!sw?.active) return;
    const dx = e.clientX - sw.startX;
    setDragOffsetX(0);
    if (dx <= -SWIPE_THRESHOLD_PX) {
      goNext();
    } else if (dx >= SWIPE_THRESHOLD_PX) {
      goPrev();
    }
  };

  const gradeClass =
    skin.grade === '전설'
      ? 'border-amber-600 bg-amber-100 text-amber-900'
      : skin.grade === '영웅'
        ? 'border-violet-600 bg-violet-50 text-violet-800'
        : skin.grade === '희귀'
          ? 'border-blue-600 bg-blue-50 text-blue-800'
          : 'border-slate-500 bg-slate-100 text-slate-700';

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/55 backdrop-blur-[1.5px] flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`스킨 상세: ${skin.name}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handleSwipeStart}
        onPointerMove={handleSwipeMove}
        onPointerUp={handleSwipeEnd}
        onPointerCancel={handleSwipeEnd}
        className="w-full max-w-[360px] bg-white border-2 border-slate-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col touch-pan-y"
      >
        {/* 상단 바: 인덱스 + 등급 + 닫기 */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono font-black text-slate-700">
              {currentIndex + 1} / {skins.length}
            </span>
            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-black ${gradeClass}`}>
              {skin.grade}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="스킨 상세 닫기"
            className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-700 flex items-center justify-center hover:bg-slate-100"
          >
            <X size={15} />
          </button>
        </div>

        {/* 중앙 쇼케이스 (좌우 화살표 + 드래그 스와이프 영역) */}
        <div className="relative px-3 pt-4 pb-3 flex flex-col items-center gap-2.5 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px]">
          {/* 스킨 이름 / 영문명 */}
          <div className="text-center">
            <h3 className="text-base font-black text-slate-900 leading-tight">{skin.name}</h3>
            <p className="text-[10px] font-mono font-bold text-slate-500">{skin.engName}</p>
          </div>

          {/* 좌우 화살표 + 중앙 계란·둥지 와이어프레임 */}
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label="이전 스킨"
              className="w-10 h-10 rounded-xl border-2 border-slate-900 bg-white text-slate-900 flex items-center justify-center shrink-0 active:scale-95 hover:bg-slate-100"
            >
              <ChevronLeft size={20} />
            </button>

            <div
              style={{
                transform: `translateX(${dragOffsetX * 0.45}px) rotate(${dragOffsetX * 0.04}deg)`,
                transition: dragOffsetX === 0 ? 'transform 180ms ease-out' : 'none',
              }}
              className="relative flex-1 h-44 rounded-2xl border-[1.5px] border-dashed border-slate-500 bg-white/90 flex flex-col items-center justify-center gap-1.5 p-2"
            >
              {/* 뒤쪽 짚 둥지 프레임 */}
              <div className="absolute bottom-2.5 left-4 right-4 h-12 rounded-full border border-dashed border-amber-500/80 bg-amber-50/70 pointer-events-none flex items-end justify-center pb-1">
                <span className="text-[8px] font-mono text-amber-800/70">[둥지 에셋]</span>
              </div>

              {/* 중앙 계란 캐릭터 와이어프레임 */}
              <svg viewBox="0 0 100 116" className="w-24 h-28 relative z-10" fill="none">
                <path
                  d="M 50 10 C 74 10, 92 38, 92 65 C 92 90, 75 106, 50 106 C 25 106, 8 90, 8 65 C 8 38, 26 10, 50 10 Z"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                  fill="#ffffff"
                />
                <line
                  x1="50"
                  y1="12"
                  x2="50"
                  y2="104"
                  stroke="#cbd5e1"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <line
                  x1="10"
                  y1="62"
                  x2="90"
                  y2="62"
                  stroke="#cbd5e1"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <circle cx="38" cy="62" r="3" stroke="#0f172a" strokeWidth="1.8" />
                <circle cx="64" cy="62" r="3" stroke="#0f172a" strokeWidth="1.8" />
                <path
                  d="M 44 71 Q 51 77 58 71"
                  stroke="#0f172a"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>

              {!isOwned && !isBuyable && (
                <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md border border-slate-500 bg-slate-100 text-slate-700 text-[9px] font-bold flex items-center gap-0.5 z-20">
                  <Lock size={10} />
                  <span>잠금</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={goNext}
              aria-label="다음 스킨"
              className="w-10 h-10 rounded-xl border-2 border-slate-900 bg-white text-slate-900 flex items-center justify-center shrink-0 active:scale-95 hover:bg-slate-100"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <span className="text-[10px] font-mono text-slate-400">
            ← 좌우 화살표 또는 드래그로 순차 확인 →
          </span>
        </div>

        {/* 스탯 / 설명 / 액션 영역 */}
        <div className="p-3.5 flex flex-col gap-2.5 bg-white border-t border-slate-200">
          <div className="px-3 py-2 rounded-xl border border-amber-500/80 bg-amber-50/70 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-amber-900 flex items-center gap-1 shrink-0">
              <Sparkles size={12} /> 고유 능력
            </span>
            <span className="text-xs font-black text-slate-900 truncate">{skin.statLine}</span>
          </div>

          <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col gap-1">
            <p className="text-xs text-slate-800 leading-relaxed">{skin.description}</p>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 gap-2">
              <span className="truncate">획득 조건: {skin.unlockHint}</span>
              {!isOwned && !isBuyable && (
                <span className="font-bold text-slate-700 shrink-0">{evalRes.label}</span>
              )}
            </div>
            {!isOwned && !isBuyable && evalRes.target > 1 && (
              <div className="w-full h-1.5 rounded-full border border-slate-400 bg-white overflow-hidden mt-0.5">
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${Math.round(evalRes.ratio * 100)}%` }}
                />
              </div>
            )}
          </div>

          {isOwned ? (
            <button
              type="button"
              onClick={() => onEquipOrBuySkin(skin.id)}
              className={`h-11 rounded-xl border-2 text-xs font-black flex items-center justify-center gap-1.5 transition-colors ${
                isEquipped
                  ? 'border-amber-600 bg-amber-100 text-amber-950'
                  : 'border-slate-900 bg-slate-900 text-white active:opacity-90'
              }`}
            >
              {isEquipped && <Check size={15} />}
              <span>{isEquipped ? '현재 장착됨' : '이 스킨 장착하기'}</span>
            </button>
          ) : isBuyable ? (
            canAfford ? (
              <button
                type="button"
                onClick={() => onEquipOrBuySkin(skin.id)}
                className="h-11 rounded-xl border-2 border-slate-900 bg-amber-200 text-slate-900 text-xs font-black flex items-center justify-center gap-1.5 active:bg-amber-300"
              >
                <span>깃털 {buyPrice.toLocaleString()}개로 해금 · 장착</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoShop}
                className="h-11 rounded-xl border-2 border-rose-500 bg-rose-50 text-rose-800 text-xs font-black flex items-center justify-center gap-1.5 active:bg-rose-100"
              >
                <ShoppingBag size={14} />
                <span>
                  깃털이 부족합니다 ({feathers.toLocaleString()}/{buyPrice.toLocaleString()}) · 상점으로 이동
                </span>
              </button>
            )
          ) : (
            <button
              type="button"
              disabled
              className="h-11 rounded-xl border border-slate-300 bg-slate-100 text-slate-500 text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed"
            >
              <Lock size={13} />
              <span>잠금 상태 ({evalRes.label})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
