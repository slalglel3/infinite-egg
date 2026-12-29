import React, { useState, useEffect, useRef, useCallback } from 'react';
import { App as CapApp } from '@capacitor/app';
import { GameEngine } from './game/gameEngine';
import { GameCanvas } from './components/GameCanvas';
import { HUD } from './components/HUD';
import { Controls } from './components/Controls';
import { HomeView } from './components/home/HomeView';
import { GameOverModal } from './components/GameOverModal';
import { GameMode, GameStats, RunRewardSummary, UserProgress } from './types/game';
import { getSkinById, getSkinEffects } from './data/skinCatalog';
import {
  calculateRunRewards,
  consumeRunEntry,
  loadUserProgress,
  resetAllProgress,
  saveUserProgress,
  syncTimedProgress,
  updateSettings,
} from './utils/storage';
import { sound } from './audio/sound';

const INITIAL_STATS: GameStats = {
  distanceMeters: 0,
  speed: 0,
  hp: 100,
  maxHp: 100,
  itemsCollected: 0,
  isNewRecord: false,
  eggState: 'ROLLING',
  mode: 'NORMAL',
  jumpsCount: 0,
  elapsedSec: 0,
  challengeCleared: false,
  shieldRemaining: 0,
};

export function App() {
  const [gameState, setGameState] = useState<'HOME' | 'PLAYING' | 'GAMEOVER'>('HOME');
  const [userProgress, setUserProgress] = useState<UserProgress>(() => loadUserProgress());
  const [currentMode, setCurrentMode] = useState<GameMode>('NORMAL');
  const [stats, setStats] = useState<GameStats>(INITIAL_STATS);
  const [gameOverReason, setGameOverReason] = useState<'CRACKED' | 'FALL'>('CRACKED');
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [lastRewardSummary, setLastRewardSummary] = useState<RunRewardSummary | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const progressRef = useRef<UserProgress>(userProgress);
  progressRef.current = userProgress;
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const lastSavedProgressRef = useRef<UserProgress>(userProgress);

  const persistProgress = useCallback((next: UserProgress) => {
    if (lastSavedProgressRef.current === next) return;
    lastSavedProgressRef.current = next;
    saveUserProgress(next);
  }, []);

  const engineRef = useRef<GameEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new GameEngine();
  }
  const engine = engineRef.current;

  // sound 음소거 설정 동기화
  useEffect(() => {
    sound.setMuted(userProgress.settings.soundMuted);
  }, [userProgress.settings.soundMuted]);

  // userProgress 변경 시에만 자동 영속화 (동일 참조 중복 쓰기 방지)
  useEffect(() => {
    persistProgress(userProgress);
  }, [userProgress, persistProgress]);

  // 1초 주기 활동력 자동 회복 & 일일/주간/월간 롤오버 반영
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      setUserProgress((prev) => {
        const synced = syncTimedProgress(prev, now);
        const changed =
          synced.stamina !== prev.stamina ||
          synced.challengeDateKey !== prev.challengeDateKey ||
          synced.bossEntriesUsed !== prev.bossEntriesUsed ||
          synced.endlessBonusClaimed !== prev.endlessBonusClaimed ||
          synced.missions.daily.periodKey !== prev.missions.daily.periodKey ||
          synced.missions.weekly.periodKey !== prev.missions.weekly.periodKey ||
          synced.missions.monthly.periodKey !== prev.missions.monthly.periodKey;
        if (!changed) return prev;
        progressRef.current = synced;
        return synced;
      });
    };

    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, []);

  const handleUpdateProgress = useCallback(
    (updater: (prev: UserProgress) => UserProgress) => {
      setUserProgress((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        progressRef.current = next;
        persistProgress(next);
        return next;
      });
    },
    [persistProgress]
  );

  const handleEngineGameOver = useCallback(
    (finalStats: GameStats, reason: 'CRACKED' | 'FALL') => {
      const current = progressRef.current;
      const skinEffects = getSkinEffects(current.equippedSkinId);
      const { progress: nextProgress, summary } = calculateRunRewards(
        finalStats,
        skinEffects,
        current
      );
      progressRef.current = nextProgress;
      persistProgress(nextProgress);
      setUserProgress(nextProgress);
      setLastRewardSummary(summary);
      setIsNewRecord(summary.isNewRecord);
      setGameOverReason(reason);
      setStats({ ...finalStats });
      setIsPaused(false);
      setGameState('GAMEOVER');
    },
    [persistProgress]
  );

  useEffect(() => {
    engine.onGameOver = handleEngineGameOver;
  }, [engine, handleEngineGameOver]);

  // 주기적으로 HUD stats 상태 동기화 (표시 필드 변경 시에만 갱신해 불필요한 30Hz 리렌더 방지)
  useEffect(() => {
    if (gameState !== 'PLAYING' || isPaused) return;

    const intervalId = setInterval(() => {
      const next = engine.stats;
      setStats((prev) => {
        const unchanged =
          prev.distanceMeters === next.distanceMeters &&
          prev.hp === next.hp &&
          prev.maxHp === next.maxHp &&
          prev.shieldRemaining === next.shieldRemaining &&
          prev.eggState === next.eggState &&
          prev.challengeCleared === next.challengeCleared &&
          prev.itemsCollected === next.itemsCollected &&
          prev.mode === next.mode &&
          Math.floor(prev.elapsedSec * 10) === Math.floor(next.elapsedSec * 10);
        return unchanged ? prev : { ...next };
      });
    }, 33);

    return () => clearInterval(intervalId);
  }, [engine, gameState, isPaused]);

  const handleGoHome = useCallback(() => {
    sound.playTurn();
    engine.stop();
    setIsPaused(false);
    setGameState('HOME');
  }, [engine]);

  // 안드로이드 하드웨어 뒤로가기 버튼 처리 (마운트 1회 등록 + 언마운트 시 안전 해제)
  useEffect(() => {
    let disposed = false;
    let handler: { remove: () => Promise<void> } | null = null;
    try {
      CapApp.addListener('backButton', () => {
        if (gameStateRef.current === 'PLAYING' || gameStateRef.current === 'GAMEOVER') {
          engine.stop();
          setIsPaused(false);
          setGameState('HOME');
        }
      })
        .then((h) => {
          if (disposed) {
            h.remove().catch(() => {});
          } else {
            handler = h;
          }
        })
        .catch(() => {});
    } catch {
      // 웹 환경 무시
    }

    return () => {
      disposed = true;
      if (handler && typeof handler.remove === 'function') {
        handler.remove().catch(() => {});
      }
    };
  }, [engine]);

  const handleJump = useCallback(() => {
    if (gameState === 'PLAYING') {
      engine.triggerJump();
    }
  }, [engine, gameState]);

  const handleTurn = useCallback(() => {
    if (gameState === 'PLAYING') {
      engine.triggerTurn();
    }
  }, [engine, gameState]);

  // 단일 게임 시작 게이트 (활동력/입장권 검증·차감 → 엔진 초기화)
  const startRun = useCallback(
    (mode: GameMode): boolean => {
      const entry = consumeRunEntry(progressRef.current, mode);
      if (!entry.ok) {
        if (entry.progress !== progressRef.current) {
          progressRef.current = entry.progress;
          persistProgress(entry.progress);
          setUserProgress(entry.progress);
        }
        return false;
      }

      const next = entry.progress;
      progressRef.current = next;
      persistProgress(next);
      setUserProgress(next);
      setCurrentMode(mode);
      setLastRewardSummary(null);
      setIsNewRecord(false);
      setIsPaused(false);

      engine.restart({ mode, skinId: next.equippedSkinId });
      setStats({ ...engine.stats });
      setGameState('PLAYING');
      return true;
    },
    [engine, persistProgress]
  );

  const handleRestartCurrentMode = useCallback(() => {
    const ok = startRun(currentMode);
    if (!ok) {
      // 활동력 또는 입장권이 부족하면 안전하게 홈 화면으로 이동
      engine.stop();
      setIsPaused(false);
      setGameState('HOME');
    }
  }, [currentMode, engine, startRun]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !progressRef.current.settings.soundMuted;
    sound.setMuted(nextMuted);
    handleUpdateProgress((prev) => updateSettings(prev, { soundMuted: nextMuted }));
  }, [handleUpdateProgress]);

  const handleResetAllProgress = useCallback(() => {
    const fresh = resetAllProgress();
    lastSavedProgressRef.current = fresh;
    progressRef.current = fresh;
    sound.setMuted(fresh.settings.soundMuted);
    setUserProgress(fresh);
    setLastRewardSummary(null);
    setIsNewRecord(false);
    setCurrentMode('NORMAL');
    engine.stop();
    setIsPaused(false);
    setGameState('HOME');
  }, [engine]);

  const handleTogglePause = useCallback(() => {
    if (!engine.isRunning || engine.isGameOver) return;
    const paused = engine.togglePause();
    setIsPaused(paused);
  }, [engine]);

  const activeSkinName = getSkinById(userProgress.equippedSkinId)?.name ?? '꼬마 에그';

  return (
    <div className="relative w-full h-full overflow-hidden select-none touch-none bg-white">
      {/* 1. 순수 와이어프레임 게임 캔버스 */}
      <GameCanvas
        engine={engine}
        onJump={handleJump}
        onTurn={handleTurn}
        onTogglePause={handleTogglePause}
        isActive={gameState === 'PLAYING' && !isPaused}
      />

      {/* 2. 플레이 중 HUD & 조작 버튼 */}
      {gameState === 'PLAYING' && (
        <>
          <HUD
            stats={stats}
            activeSkinName={activeSkinName}
            onToggleMute={handleToggleMute}
            onGoHome={handleGoHome}
            onTogglePause={handleTogglePause}
            onRestart={handleRestartCurrentMode}
            isMuted={userProgress.settings.soundMuted}
            isPaused={isPaused}
          />
          <Controls
            onJump={handleJump}
            onTurn={handleTurn}
            disabled={isPaused}
          />
        </>
      )}

      {/* 3. 5대 탭 와이어프레임 홈 화면 */}
      {gameState === 'HOME' && (
        <HomeView
          progress={userProgress}
          onUpdateProgress={handleUpdateProgress}
          onStartRun={startRun}
          onToggleMute={handleToggleMute}
          onResetAllProgress={handleResetAllProgress}
        />
      )}

      {/* 4. 게임 오버 / 클리어 결과 모달 */}
      {gameState === 'GAMEOVER' && (
        <GameOverModal
          stats={stats}
          reason={gameOverReason}
          progress={userProgress}
          isNewRecord={isNewRecord}
          rewardSummary={lastRewardSummary}
          onRestart={handleRestartCurrentMode}
          onGoHome={handleGoHome}
        />
      )}
    </div>
  );
}

export default App;
