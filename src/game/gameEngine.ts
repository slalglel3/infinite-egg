import { Egg, SlopeSegment, Particle, GameStats, EggSplat, GameMode } from '../types/game';
import { getSkinEffects, type SkinPassiveEffects } from '../data/skinCatalog';
import { getChallengeConfig } from '../data/challenges';
import { GAME_CONSTANTS } from './constants';
import { MapGenerator } from './mapGenerator';
import { EggRenderer } from './eggRenderer';
import { RoadAssetRenderer, type VisualMode } from './roadAssetRenderer';
import { PerspectiveCamera } from './perspectiveCamera';
import { EggPhysicsController, type EggPhysicsCallbacks } from './eggPhysicsController';
import { GameSceneRenderer } from './gameSceneRenderer';
import { sound } from '../audio/sound';

export { PerspectiveCamera } from './perspectiveCamera';
export { EggPhysicsController } from './eggPhysicsController';
export { GameSceneRenderer } from './gameSceneRenderer';

export class GameEngine {
  private mapGen: MapGenerator;
  private eggRenderer: EggRenderer;
  private roadAssetRenderer: RoadAssetRenderer;
  private camera: PerspectiveCamera;
  private physics: EggPhysicsController;
  private sceneRenderer: GameSceneRenderer;
  private visualMode: VisualMode = 'ASSET';

  public egg: Egg;
  public segments: SlopeSegment[] = [];
  public particles: Particle[] = [];
  public splats: EggSplat[] = [];
  public stats: GameStats;

  // 게임 상태 플래그
  public isRunning: boolean = false;
  public isPaused: boolean = false;
  public isGameOver: boolean = false;
  public gameOverReason: 'CRACKED' | 'FALL' | null = null;
  private screenShake: number = 0;
  private animTime: number = 0;

  // 모드 및 스킨 패시브 런타임 캐시
  private currentMode: GameMode = 'NORMAL';
  private activeSkinEffects: Required<SkinPassiveEffects> = getSkinEffects('little-egg');
  private speedIncreaseIntervalM: number = GAME_CONSTANTS.SPEED_INCREASE_INTERVAL_M;
  private baseSpeed: number = GAME_CONSTANTS.INITIAL_SPEED;
  private maxSpeed: number = GAME_CONSTANTS.MAX_SPEED;
  private speedStep: number = GAME_CONSTANTS.SPEED_INCREASE_STEP;

  // 콜백
  public onGameOver?: (stats: GameStats, reason: 'CRACKED' | 'FALL') => void;
  private readonly physicsCallbacks: EggPhysicsCallbacks = {
    spawnTextParticle: (x: number, y: number, text: string, color: string) =>
      this.spawnTextParticle(x, y, text, color),
    spawnCollapseChunks: (x: number, y: number) => this.spawnCollapseChunks(x, y),
    addScreenShake: (amount: number) => {
      this.screenShake = amount;
    },
    onStartCracked: () => this.startCrackedSequence(),
  };

  public get cameraX(): number {
    return this.camera.x;
  }
  public set cameraX(value: number) {
    this.camera.x = value;
  }

  public get cameraY(): number {
    return this.camera.y;
  }
  public set cameraY(value: number) {
    this.camera.y = value;
  }

  constructor() {
    this.mapGen = new MapGenerator();
    this.eggRenderer = new EggRenderer();
    this.roadAssetRenderer = new RoadAssetRenderer();
    this.camera = new PerspectiveCamera();
    this.physics = new EggPhysicsController();
    this.sceneRenderer = new GameSceneRenderer(
      this.camera,
      this.eggRenderer,
      this.roadAssetRenderer
    );

    const maxHp = GAME_CONSTANTS.BASE_HP;

    this.egg = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      rotation: 0,
      direction: 'RIGHT_DOWN',
      state: 'ROLLING',
      expression: 'NORMAL',
      currentSegmentIndex: 0,
      jumpStartY: 0,
      jumpStartX: 0,
      jumpProgress: 0,
      jumpPeakHeight: GAME_CONSTANTS.JUMP_PEAK_PIXELS,
      jumpArcOffset: 0,
      dropStartY: 0,
      deathTimer: 0,
      maxHp,
      hp: maxHp,
      squishX: 1,
      squishY: 1,
      flashDamage: false,
      crackLevel: 0,
    };

    this.stats = {
      distanceMeters: 0,
      speed: GAME_CONSTANTS.INITIAL_SPEED,
      hp: maxHp,
      maxHp,
      itemsCollected: 0,
      isNewRecord: false,
      eggState: 'ROLLING',
      mode: 'NORMAL',
      jumpsCount: 0,
      elapsedSec: 0,
      targetDistanceMeters: undefined,
      timeLimitSec: undefined,
      challengeCleared: false,
      shieldRemaining: 0,
    };
  }

  public setScreenSize(width: number, height: number): void {
    this.camera.setScreenSize(width, height);
  }

  public getVisualMode(): VisualMode {
    return this.visualMode;
  }

  public setVisualMode(mode: VisualMode): void {
    this.visualMode = mode;
  }

  public stop(): void {
    this.isRunning = false;
    this.isPaused = false;
  }

  /** 일시정지 상태 설정 */
  public setPaused(paused: boolean): void {
    if (!this.isRunning || this.isGameOver) {
      this.isPaused = false;
      return;
    }
    this.isPaused = paused;
  }

  /** 일시정지 토글 후 현재 일시정지 상태 반환 */
  public togglePause(): boolean {
    this.setPaused(!this.isPaused);
    return this.isPaused;
  }

  // 게임 재시작 및 완전 초기화
  public restart(options?: { mode?: GameMode; skinId?: string }): void {
    const mode: GameMode = options?.mode ?? 'NORMAL';
    const skinId: string = options?.skinId ?? 'little-egg';
    const effects = getSkinEffects(skinId);
    const challengeCfg = getChallengeConfig(mode);

    this.currentMode = mode;
    this.activeSkinEffects = effects;

    const speedMult = 1 + Math.min(0.25, Math.max(0, effects.speedBonusPct) / 100);
    this.baseSpeed = GAME_CONSTANTS.INITIAL_SPEED * speedMult;
    this.maxSpeed = Math.min(GAME_CONSTANTS.MAX_SPEED * 1.15, GAME_CONSTANTS.MAX_SPEED * speedMult);
    this.speedStep = GAME_CONSTANTS.SPEED_INCREASE_STEP * speedMult;
    this.speedIncreaseIntervalM = challengeCfg?.speedIntervalMeters ?? GAME_CONSTANTS.SPEED_INCREASE_INTERVAL_M;

    const jumpPeakHeight =
      GAME_CONSTANTS.JUMP_PEAK_PIXELS * (1 + Math.min(0.3, Math.max(0, effects.jumpPeakBonusPct) / 100));

    this.mapGen.bandageMultiplier = 1 + Math.max(0, effects.bandageSpawnBonusPct) / 100;
    this.mapGen.reset(0, 0);
    this.roadAssetRenderer.reset();
    this.physics.reset();
    this.segments = this.mapGen.generateInitialMap();

    const maxHp = GAME_CONSTANTS.BASE_HP + Math.max(0, effects.maxHpBonus);
    const shieldRemaining = Math.max(0, Math.floor(effects.reviveShield));
    const firstSeg = this.segments[0];
    const spawnT = 0.5;
    const spawnGroundX = firstSeg.startX + (firstSeg.endX - firstSeg.startX) * spawnT;
    const spawnGroundY = firstSeg.startY + (firstSeg.endY - firstSeg.startY) * spawnT;

    this.egg = {
      x: spawnGroundX,
      y: spawnGroundY - GAME_CONSTANTS.EGG_RADIUS_Y + 4,
      vx: 0,
      vy: 0,
      rotation: 0,
      direction: firstSeg.direction,
      state: 'ROLLING',
      expression: 'NORMAL',
      currentSegmentIndex: 0,
      jumpStartY: 0,
      jumpStartX: 0,
      jumpProgress: 0,
      jumpPeakHeight,
      jumpArcOffset: 0,
      dropStartY: 0,
      deathTimer: 0,
      maxHp,
      hp: maxHp,
      squishX: 1,
      squishY: 1,
      flashDamage: false,
      crackLevel: 0,
    };

    this.stats = {
      distanceMeters: 0,
      speed: this.baseSpeed,
      hp: maxHp,
      maxHp,
      itemsCollected: 0,
      isNewRecord: false,
      eggState: 'ROLLING',
      mode,
      jumpsCount: 0,
      elapsedSec: 0,
      targetDistanceMeters: challengeCfg?.targetDistanceMeters,
      timeLimitSec: challengeCfg?.timeLimitSec,
      challengeCleared: false,
      shieldRemaining,
    };

    this.particles = [];
    this.splats = [];
    this.camera.snapTo(this.egg.x, this.egg.y);
    this.isRunning = true;
    this.isPaused = false;
    this.isGameOver = false;
    this.gameOverReason = null;
    this.screenShake = 0;
    this.animTime = 0;
  }

  public triggerJump(): void {
    if (!this.isRunning || this.isGameOver || this.isPaused) return;
    this.physics.triggerJump(this.egg, this.stats);
  }

  public triggerTurn(): void {
    if (!this.isRunning || this.isGameOver || this.isPaused) return;
    this.physics.triggerTurn(this.egg);
  }

  public update(dt: number): void {
    if (!this.isRunning || this.isPaused) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = Math.min(0.08, dt);
    this.animTime += safeDt;

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - safeDt * 25);
    }

    this.physics.updateTimers(this.egg, safeDt, this.animTime);
    this.updateParticles(safeDt);

    const deathOutcome = this.physics.updateDeathSequence(this.egg, this.stats, safeDt);
    if (deathOutcome) {
      if (!this.isGameOver) {
        this.isGameOver = true;
        this.gameOverReason = deathOutcome;
        this.onGameOver?.(this.stats, deathOutcome);
      }
      return;
    }
    if (
      this.egg.state === 'SURPRISED_FALL' ||
      this.egg.state === 'DEAD_FALLING' ||
      this.egg.state === 'DEAD_CRACKED' ||
      this.isGameOver
    ) {
      return;
    }

    this.stats.elapsedSec += safeDt;

    // 고속 이동 및 프레임 드랍 시에도 길 경계를 뛰어넘지 않도록 1/90s 이하로 서브 스텝 분할
    const subSteps = Math.max(1, Math.ceil(safeDt / (1 / 90)));
    const stepDt = safeDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const currentMeters = Math.floor(this.egg.y / GAME_CONSTANTS.PIXELS_PER_METER);
      this.stats.distanceMeters = Math.max(this.stats.distanceMeters, currentMeters);

      const speedStepCount = Math.floor(this.stats.distanceMeters / this.speedIncreaseIntervalM);
      this.stats.speed = Math.min(this.maxSpeed, this.baseSpeed + speedStepCount * this.speedStep);

      if (this.egg.state === 'ROLLING') {
        this.physics.updateRolling(
          this.egg,
          this.segments,
          this.stats,
          this.activeSkinEffects,
          stepDt,
          this.physicsCallbacks
        );
      } else if (this.egg.state === 'JUMPING') {
        this.physics.updateJumping(
          this.egg,
          this.segments,
          this.stats,
          this.activeSkinEffects,
          stepDt,
          this.physicsCallbacks
        );
      }

      if (this.egg.state !== 'ROLLING' && this.egg.state !== 'JUMPING') {
        break;
      }
    }

    // 도전 모드 규칙 처리
    if (!this.isGameOver && (this.egg.state === 'ROLLING' || this.egg.state === 'JUMPING')) {
      const target = this.stats.targetDistanceMeters;
      if (this.currentMode === 'ENDLESS_HARD') {
        if (target && !this.stats.challengeCleared && this.stats.distanceMeters >= target) {
          this.stats.challengeCleared = true;
          sound.playReward();
          this.spawnTextParticle(this.egg.x, this.egg.y - 30, `${target}m CLEAR!`, '#16a34a');
        }
      } else if (this.currentMode === 'BOSS_RAID') {
        if (target && this.stats.distanceMeters >= target) {
          this.stats.challengeCleared = true;
          this.isGameOver = true;
          this.gameOverReason = null;
          this.stats.eggState = this.egg.state;
          sound.playReward();
          this.onGameOver?.(this.stats, 'CRACKED');
          return;
        }
      } else if (this.currentMode === 'TIME_ATTACK') {
        if (target && this.stats.distanceMeters >= target) {
          this.stats.challengeCleared = true;
          this.isGameOver = true;
          this.gameOverReason = null;
          this.stats.eggState = this.egg.state;
          sound.playReward();
          this.onGameOver?.(this.stats, 'CRACKED');
          return;
        }
        if (this.stats.timeLimitSec !== undefined && this.stats.elapsedSec >= this.stats.timeLimitSec) {
          this.stats.challengeCleared = false;
          this.isGameOver = true;
          this.gameOverReason = 'CRACKED';
          this.stats.eggState = this.egg.state;
          sound.playError();
          this.onGameOver?.(this.stats, 'CRACKED');
          return;
        }
      }
    }

    this.stats.eggState = this.egg.state;
    this.camera.follow(this.egg.x, this.egg.y, safeDt);
    this.ensureMapSegments();
  }

  public render(ctx: CanvasRenderingContext2D): void {
    this.sceneRenderer.render(ctx, {
      egg: this.egg,
      segments: this.segments,
      particles: this.particles,
      splats: this.splats,
      visualMode: this.visualMode,
      screenShake: this.screenShake,
      animTime: this.animTime,
    });
  }

  private startCrackedSequence(): void {
    this.egg.state = 'DEAD_CRACKED';
    this.egg.jumpArcOffset = 0;
    this.egg.deathTimer = 0;
    sound.playBreakSplat();

    const shellFragments = [];
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const dist = 18 + Math.random() * 18;
      shellFragments.push({
        offsetX: Math.cos(angle) * dist,
        offsetY: Math.sin(angle) * dist,
        size: 5 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
      });
    }

    this.splats.push({
      x: this.egg.x,
      y: this.egg.y + GAME_CONSTANTS.EGG_RADIUS_Y - 4,
      rotation: Math.random() * Math.PI * 2,
      radius: 26,
      shellFragments,
    });

    const breakParticles = this.eggRenderer.createBreakExplosion(this.egg.x, this.egg.y);
    this.particles.push(...breakParticles);
  }

  private ensureMapSegments(): void {
    while (this.segments.length - this.egg.currentSegmentIndex < 30) {
      this.mapGen.generateDynamicPattern(this.segments, this.stats.distanceMeters);
    }

    if (this.egg.currentSegmentIndex > 75) {
      const removeCount = 10;
      this.segments.splice(0, removeCount);
      this.egg.currentSegmentIndex -= removeCount;
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);

      if (p.vRot) {
        p.rotation = (p.rotation || 0) + p.vRot * dt;
      }
      if (p.type === 'SHELL' || p.type === 'CHUNK') {
        p.vy += (p.type === 'CHUNK' ? 750 : 480) * dt;
      }
    }
  }

  private spawnCollapseChunks(x: number, y: number): void {
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 120;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 32,
        y,
        vx: Math.cos(angle) * speed,
        vy: -20 - Math.random() * 80,
        radius: 4 + Math.random() * 4,
        color: '#ea580c',
        alpha: 1,
        life: 0,
        maxLife: 1.0,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
        type: 'CHUNK',
      });
    }
  }

  private spawnTextParticle(x: number, y: number, text: string, color: string): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: -55,
      radius: 0,
      color,
      alpha: 1,
      life: 0,
      maxLife: 0.85,
      type: 'TEXT',
      text,
    });
  }
}
