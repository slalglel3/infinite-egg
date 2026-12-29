import React, { useRef, useEffect } from 'react';
import { GameEngine } from '../game/gameEngine';

interface GameCanvasProps {
  engine: GameEngine;
  onJump: () => void;
  onTurn: () => void;
  onTogglePause?: () => void;
  isActive?: boolean;
}

const MAX_CANVAS_DPR = 2;

const GameCanvasComponent: React.FC<GameCanvasProps> = ({
  engine,
  onJump,
  onTurn,
  onTogglePause,
  isActive = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const onJumpRef = useRef(onJump);
  const onTurnRef = useRef(onTurn);
  const onTogglePauseRef = useRef(onTogglePause);

  onJumpRef.current = onJump;
  onTurnRef.current = onTurn;
  onTogglePauseRef.current = onTogglePause;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctxRef.current = ctx;

    // 1. 화면 리사이즈 핸들러 (고해상도 DPR 지원, 과도한 GPU 필레이트 방지를 위해 최대 2배 제한)
    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
      const width = window.innerWidth;
      const height = window.innerHeight;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.setScreenSize(width, height);
      engine.render(ctx);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    // 2. 키보드 단축키 핸들러 (입력창 포커스 중이거나 홈/로비 대기 상태에서는 키 입력 가로채기 금지)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (!engine.isRunning) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (onTogglePauseRef.current) {
          e.preventDefault();
          onTogglePauseRef.current();
        }
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        onJumpRef.current();
      } else if (
        e.code === 'KeyZ' ||
        e.code === 'KeyX' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        onTurnRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      ctxRef.current = null;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [engine]);

  // 3. 메인 게임 루프 (플레이 중일 때만 rAF 구동, 홈/일시정지/게임오버 시 1회 렌더 후 대기)
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;

    engine.render(ctx);
    if (!isActive) return;

    let animationFrameId: number;
    let lastTime = performance.now();

    const loop = (currentTime: number) => {
      const rawDt = (currentTime - lastTime) / 1000;
      lastTime = Math.max(lastTime, currentTime);
      const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(0.08, rawDt) : 0;

      engine.update(dt);
      engine.render(ctx);

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [engine, isActive]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full block touch-none select-none"
    />
  );
};

export const GameCanvas = React.memo(GameCanvasComponent);
