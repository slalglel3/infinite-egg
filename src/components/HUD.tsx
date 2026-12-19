import React from 'react';
import { GameMode, GameStats } from '../types/game';
import { Volume2, VolumeX, Home, Pause, Play, Shield, RotateCcw } from 'lucide-react';

interface HUDProps {
  stats: GameStats;
  activeSkinName?: string;
  onToggleMute: () => void;
  onGoHome: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  isMuted: boolean;
  isPaused: boolean;
}

const MODE_LABELS: Record<GameMode, string> = {
  NORMAL: '일반',
  ENDLESS_HARD: '무한 내리막',
  BOSS_RAID: '보스 250m',
  TIME_ATTACK: '타임어택',
};

const MODE_BADGE_STYLES: Record<GameMode, string> = {
  NORMAL: 'border-slate-700 bg-white/85 text-slate-800',
  ENDLESS_HARD: 'border-amber-600 bg-amber-50/90 text-amber-800',
  BOSS_RAID: 'border-rose-600 bg-rose-50/90 text-rose-700',
  TIME_ATTACK: 'border-sky-600 bg-sky-50/90 text-sky-800',
};

export const HUD: React.FC<HUDProps> = ({
  stats,
  activeSkinName,
  onToggleMute,
  onGoHome,
  onTogglePause,
  onRestart,
  isMuted,
  isPaused,
}) => {
  const hpRatio = stats.maxHp > 0 ? Math.max(0, Math.min(1, stats.hp / stats.maxHp)) : 0;

  let hpColor = '#059669';
  if (hpRatio < 0.3) {
    hpColor = '#dc2626';
  } else if (hpRatio < 0.6) {
    hpColor = '#d97706';
  }

  const cardSurface = 'border-slate-900 bg-white/60 backdrop-blur-[1px] text-slate-900';
  const subSurface = 'border-slate-400 bg-white/65 text-slate-700';

  const modeLabel = MODE_LABELS[stats.mode] ?? '일반';
  const modeStyle = MODE_BADGE_STYLES[stats.mode] ?? MODE_BADGE_STYLES.NORMAL;

  const targetDistance = stats.targetDistanceMeters;
  const remainingTimeSec =
    stats.timeLimitSec != null ? Math.max(0, stats.timeLimitSec - stats.elapsedSec) : null;
  const timeLow = remainingTimeSec != null && remainingTimeSec <= 7;

  return (
    <>
      <div className="absolute top-0 left-0 right-0 max-w-[390px] mx-auto p-3 pt-safe flex flex-col gap-1.5 pointer-events-none z-20 select-none">
        {/* 1. 상단 메인 HUD */}
        <div className="flex items-center justify-between gap-2">
          {/* 좌측: HP 게이지 & 수치 */}
          <div className={`flex flex-col gap-1 px-2.5 py-1.5 rounded-xl border-[1.5px] min-w-[96px] ${cardSurface}`}>
            <div className="flex items-center justify-between text-[10px] font-bold font-mono">
              <span>HP</span>
              <span style={{ color: hpColor }}>
                {Math.ceil(stats.hp)}/{Math.ceil(stats.maxHp)}
              </span>
            </div>
            <div className="w-20 h-2.5 rounded-full border border-slate-900 bg-transparent overflow-hidden p-[1.5px]">
              <div
                className="h-full rounded-full transition-all duration-100"
                style={{
                  width: `${hpRatio * 100}%`,
                  backgroundColor: 'transparent',
                  border: `1.5px solid ${hpColor}`,
                }}
              />
            </div>
          </div>

          {/* 중앙: 주행 거리 */}
          <div className={`px-3.5 py-1 rounded-xl border-[1.5px] flex items-baseline gap-1 ${cardSurface}`}>
            <span className="text-3xl sm:text-4xl font-black font-mono leading-none">
              {stats.distanceMeters.toLocaleString()}
            </span>
            <span className="text-xs font-bold font-mono text-slate-600">m</span>
          </div>

          {/* 우측: 일시정지 & 음소거 & 홈 이동 버튼 */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onTogglePause}
              className={`w-9 h-9 rounded-xl border-[1.5px] flex items-center justify-center active:scale-95 transition-transform ${
                isPaused
                  ? 'border-amber-600 text-amber-700 bg-amber-50/90'
                  : `${cardSurface}`
              }`}
              aria-label={isPaused ? '게임 재개' : '일시 정지'}
            >
              {isPaused ? <Play size={16} /> : <Pause size={16} />}
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className={`w-9 h-9 rounded-xl border-[1.5px] flex items-center justify-center active:scale-95 transition-transform ${cardSurface}`}
              aria-label="음소거 토글"
            >
              {isMuted ? <VolumeX size={16} className="text-rose-600" /> : <Volume2 size={16} />}
            </button>

            <button
              type="button"
              onClick={onGoHome}
              className={`w-9 h-9 rounded-xl border-[1.5px] flex items-center justify-center active:scale-95 transition-transform ${cardSurface}`}
              aria-label="홈으로"
            >
              <Home size={16} />
            </button>
          </div>
        </div>

        {/* 2. 하단 서브 상태 (모드 배지, 속도, 도전 목표/타이머, 실드, 일시정지) */}
        <div className="flex items-center justify-between gap-1 flex-wrap px-0.5 text-[10px] font-bold font-mono">
          <div className="flex items-center gap-1 flex-wrap">
            <span className={`px-2 py-0.5 rounded-lg border ${modeStyle}`}>
              {modeLabel}
            </span>

            <div className={`px-2 py-0.5 rounded-lg border ${subSurface}`}>
              {Math.round(stats.speed / 10)} km/h
            </div>

            {stats.mode === 'TIME_ATTACK' && remainingTimeSec != null && (
              <span
                className={`px-2 py-0.5 rounded-lg border ${
                  timeLow
                    ? 'border-rose-600 bg-rose-50/95 text-rose-700'
                    : 'border-sky-600 bg-sky-50/95 text-sky-800'
                }`}
              >
                TIME {remainingTimeSec.toFixed(1)}s
              </span>
            )}

            {stats.mode !== 'NORMAL' && targetDistance != null && (
              <span className="px-2 py-0.5 rounded-lg border border-slate-700 bg-white/85 text-slate-900">
                {Math.min(stats.distanceMeters, targetDistance)}/{targetDistance}m
              </span>
            )}

            {stats.shieldRemaining > 0 && (
              <span
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border border-emerald-700 bg-emerald-50/95 text-emerald-800"
                title="부활 실드"
              >
                <Shield size={11} />
                <span>×{stats.shieldRemaining}</span>
              </span>
            )}
          </div>

          {isPaused && (
            <div className="px-2 py-0.5 rounded-lg border border-amber-600 bg-amber-50/90 text-amber-800">
              PAUSED
            </div>
          )}
        </div>
      </div>

      {/* 3. 중앙 인터랙티브 일시정지 오버레이 */}
      {isPaused && (
        <div
          className="fixed inset-0 bg-white/75 backdrop-blur-[2px] flex items-center justify-center p-4 z-40 select-none"
          role="dialog"
          aria-modal="true"
          aria-label="일시정지"
        >
          <div className="w-full max-w-[310px] p-5 rounded-2xl border-2 border-slate-900 bg-white flex flex-col items-center gap-3 text-center">
            <div className="flex flex-col items-center gap-1">
              <h2 className="text-2xl font-black font-mono tracking-wider text-slate-900">
                PAUSED
              </h2>
              <div className="flex items-center gap-1.5 flex-wrap justify-center text-[11px] font-mono font-bold">
                <span className={`px-2 py-0.5 rounded-full border ${modeStyle}`}>
                  {modeLabel}
                </span>
                {activeSkinName && (
                  <span className="px-2 py-0.5 rounded-full border border-slate-400 text-slate-700">
                    {activeSkinName}
                  </span>
                )}
              </div>
            </div>

            <div className="w-full border border-slate-300 rounded-xl px-3 py-2 flex items-center justify-between text-xs font-mono text-slate-700">
              <span>현재 거리</span>
              <span className="font-black text-slate-900">
                {stats.distanceMeters.toLocaleString()} m
              </span>
            </div>

            <div className="w-full flex flex-col gap-2 mt-1">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full h-11 rounded-xl border-2 border-slate-900 bg-slate-900 text-white font-black text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
              >
                <Play size={16} />
                <span>계속하기</span>
              </button>

              <button
                type="button"
                onClick={onRestart}
                className="w-full h-11 rounded-xl border-2 border-slate-900 bg-transparent text-slate-900 font-black text-sm flex items-center justify-center gap-1.5 active:bg-slate-900/10"
              >
                <RotateCcw size={16} />
                <span>다시 시작</span>
              </button>

              <button
                type="button"
                onClick={onGoHome}
                className="w-full h-11 rounded-xl border-[1.5px] border-slate-500 bg-transparent text-slate-800 font-bold text-sm flex items-center justify-center gap-1.5 active:bg-slate-900/5"
              >
                <Home size={16} />
                <span>홈으로</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
