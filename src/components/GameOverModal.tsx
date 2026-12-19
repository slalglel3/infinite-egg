import React, { useEffect } from 'react';
import { GameStats, RunRewardSummary, UserProgress } from '../types/game';
import { getSkinById } from '../data/skinCatalog';
import { RotateCcw, Home, Trophy, Sparkles, CheckCircle2 } from 'lucide-react';

interface GameOverModalProps {
  stats: GameStats;
  reason: 'CRACKED' | 'FALL';
  progress: UserProgress;
  isNewRecord: boolean;
  rewardSummary: RunRewardSummary | null;
  onRestart: () => void;
  onGoHome: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  stats,
  reason,
  progress,
  isNewRecord,
  rewardSummary,
  onRestart,
  onGoHome,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        onRestart();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onRestart]);

  const isCleared = Boolean(stats.challengeCleared || rewardSummary?.challengeCleared);
  const isTimeOver =
    !isCleared &&
    stats.mode === 'TIME_ATTACK' &&
    stats.timeLimitSec != null &&
    stats.elapsedSec >= stats.timeLimitSec;

  const unlockedSkins =
    rewardSummary?.newlyUnlockedSkinIds.map((id) => getSkinById(id)?.name ?? id) ?? [];

  return (
    <div className="absolute inset-0 bg-white/80 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 select-none overflow-y-auto">
      <div className="w-full max-w-[336px] p-5 rounded-2xl border-2 border-slate-900 bg-white flex flex-col items-center gap-3 text-center my-auto">
        <div className="flex flex-col items-center gap-1">
          <h2
            className={`text-2xl font-black font-mono tracking-wider ${
              isCleared ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {isCleared ? 'CLEAR!' : 'GAME OVER'}
          </h2>
          {isCleared ? (
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border border-emerald-700 bg-emerald-50 text-emerald-800">
              <CheckCircle2 size={12} />
              <span>도전 목표 달성</span>
            </span>
          ) : (
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border border-rose-600 text-rose-600">
              {isTimeOver
                ? 'TIME OVER (시간 초과)'
                : reason === 'CRACKED'
                  ? 'CRACKED (내구도 0)'
                  : 'FALL (경로 이탈/추락)'}
            </span>
          )}
        </div>

        {isNewRecord && stats.distanceMeters > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-mono font-black px-2.5 py-0.5 rounded-full border border-emerald-700 text-emerald-700">
            <Trophy size={12} />
            <span>NEW RECORD</span>
          </span>
        )}

        {/* 핵심 플레이 지표 요약 박스 */}
        <div className="w-full border border-slate-900 rounded-xl p-3 flex flex-col gap-1.5 font-mono text-xs">
          <div className="flex items-baseline justify-center gap-1 pb-2 border-b border-slate-300">
            <span className="text-3xl font-black text-slate-900">
              {stats.distanceMeters.toLocaleString()}
            </span>
            <span className="text-sm font-bold text-slate-600">m</span>
          </div>

          <div className="flex justify-between text-slate-700">
            <span>최고 기록</span>
            <span className="font-bold text-slate-900">
              {progress.bestDistanceMeters.toLocaleString()} m
            </span>
          </div>
          <div className="flex justify-between text-slate-700">
            <span>점프 수</span>
            <span className="font-bold text-slate-900">{stats.jumpsCount}회</span>
          </div>
          <div className="flex justify-between text-slate-700">
            <span>반창고 획득</span>
            <span className="font-bold text-slate-900">{stats.itemsCollected}</span>
          </div>
        </div>

        {/* 보상 정산 요약 */}
        {rewardSummary && (
          <div className="w-full border border-slate-400 bg-slate-50/80 rounded-xl p-2.5 flex flex-col gap-1.5 font-mono text-xs text-left">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">획득 보상</span>
              <div className="flex items-center gap-2 font-black">
                <span className="text-amber-700">+{rewardSummary.feathersEarned} 깃털</span>
                <span className="text-sky-700">+{rewardSummary.expEarned} EXP</span>
              </div>
            </div>

            {rewardSummary.levelsGained > 0 && (
              <div className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-amber-600 bg-amber-50 text-amber-800 font-black text-[11px]">
                <Sparkles size={12} />
                <span>
                  LEVEL UP! (LV.{rewardSummary.previousLevel} → LV.{rewardSummary.newLevel})
                </span>
              </div>
            )}

            {rewardSummary.challengeRewardText && (
              <div className="px-2 py-1 rounded-lg border border-emerald-700 bg-emerald-50 text-emerald-800 font-bold text-[11px] text-center">
                {rewardSummary.challengeRewardText}
              </div>
            )}

            {unlockedSkins.length > 0 && (
              <div className="px-2 py-1 rounded-lg border border-violet-600 bg-violet-50 text-violet-800 font-bold text-[11px]">
                신규 스킨 해금: {unlockedSkins.join(', ')}
              </div>
            )}

            {rewardSummary.newlyClaimableMissions > 0 && (
              <div className="text-[11px] font-bold text-emerald-700 text-center">
                새로 달성한 미션 {rewardSummary.newlyClaimableMissions}건 (미션 탭에서 수령)
              </div>
            )}
          </div>
        )}

        {/* 재시작 / 홈 버튼 */}
        <div className="w-full grid grid-cols-2 gap-2.5 mt-0.5">
          <button
            type="button"
            onClick={onRestart}
            className="h-12 rounded-xl border-2 border-slate-900 bg-transparent text-slate-900 font-black text-sm flex items-center justify-center gap-1.5 active:bg-slate-900/10"
          >
            <RotateCcw size={16} />
            <span>다시 시작</span>
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="h-12 rounded-xl border-2 border-slate-900 bg-transparent text-slate-900 font-black text-sm flex items-center justify-center gap-1.5 active:bg-slate-900/10"
          >
            <Home size={16} />
            <span>홈으로</span>
          </button>
        </div>
      </div>
    </div>
  );
};
