import type { Egg, EggSplat, GameStats, Particle, RoadObstacle, SlopeDirection, SlopeSegment } from '../types/game';
import type { SkinPassiveEffects } from '../data/skinCatalog';
import { GAME_CONSTANTS } from './constants';
import { EggRenderer } from './eggRenderer';
import { findSupportingSegment, getSegmentGroundGeometry, toGroundPoint } from './roadGeometry';
import { sound } from '../audio/sound';

export interface EggPhysicsCallbacks {
  onSpawnTextParticle: (x: number, y: number, text: string, color: string) => void;
  onSpawnParticles: (particles: Particle[]) => void;
  onAddSplat: (splat: EggSplat) => void;
  onScreenShake: (amount: number) => void;
  onGameOver: (reason: 'CRACKED' | 'FALL') => void;
}

/**
 * 계란의 구르기·점프·착지·충돌·붕괴·사망 물리 시퀀스를 전담하는 컨트롤러.
 * Canvas 렌더링과 분리되어 순수 게임 상태와 콜백으로 동작합니다.
 */
export class EggPhysicsController {
  private jumpActiveDuration: number = GAME_CONSTANTS.JUMP_DURATION_SEC;
  private damageFlashTimer: number = 0;
  private invincibleTimer: number = 0;
  private fallVelZ: number = 0;

  constructor(
    private readonly eggRenderer: EggRenderer,
    private readonly callbacks: EggPhysicsCallbacks
  ) {}

  public createEgg(
    x: number,
    y: number,
    direction: SlopeDirection,
    maxHp: number,
    jumpPeakHeight: number
  ): Egg {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      rotation: 0,
      direction,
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
  }

  public resetTimers(): void {
    this.jumpActiveDuration = GAME_CONSTANTS.JUMP_DURATION_SEC;
    this.damageFlashTimer = 0;
    this.invincibleTimer = 0;
    this.fallVelZ = 0;
  }

  public getEggGroundY(egg: Egg): number {
    return egg.y + GAME_CONSTANTS.EGG_RADIUS_Y - 4;
  }

  public updateVisualTimers(egg: Egg, animTime: number, safeDt: number): void {
    if (this.invincibleTimer > 0) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - safeDt);
      egg.flashDamage = this.invincibleTimer > 0 ? Math.floor(animTime * 16) % 2 === 0 : false;
    } else if (this.damageFlashTimer > 0) {
      this.damageFlashTimer -= safeDt;
      if (this.damageFlashTimer <= 0) {
        egg.flashDamage = false;
      }
    }

    egg.squishX += (1 - egg.squishX) * safeDt * 10;
    egg.squishY += (1 - egg.squishY) * safeDt * 10;
  }

  /** 사망 연출 시퀀스 진행 (완료 시 true 반환) */
  public updateDeathSequence(egg: Egg, stats: GameStats, safeDt: number): boolean {
    if (egg.state === 'SURPRISED_FALL') {
      stats.eggState = egg.state;
      egg.deathTimer += safeDt;
      egg.x += egg.vx * 0.5 * safeDt;
      egg.y += egg.vy * 0.5 * safeDt;
      egg.jumpArcOffset = Math.sin(Math.min(1, egg.deathTimer / 0.18) * Math.PI) * 7;
      if (egg.deathTimer >= 0.18) {
        egg.state = 'DEAD_FALLING';
        egg.jumpArcOffset = 0;
        this.fallVelZ = 95;
        sound.playFallWhistle();
      }
      return true;
    }

    if (egg.state === 'DEAD_FALLING') {
      stats.eggState = egg.state;
      egg.deathTimer += safeDt;
      const drag = Math.max(0, 1 - 2.2 * safeDt);
      egg.vx *= drag;
      egg.vy *= drag;
      egg.x += egg.vx * safeDt;
      egg.y += egg.vy * safeDt;
      this.fallVelZ += 1350 * safeDt;
      egg.jumpArcOffset -= this.fallVelZ * safeDt;
      egg.rotation += (egg.direction === 'RIGHT_DOWN' ? 9 : -9) * safeDt;

      if (egg.deathTimer >= 1.15) {
        this.callbacks.onGameOver('FALL');
      }
      return true;
    }

    if (egg.state === 'DEAD_CRACKED') {
      stats.eggState = egg.state;
      egg.deathTimer += safeDt;
      if (egg.deathTimer >= 1.35) {
        this.callbacks.onGameOver('CRACKED');
      }
      return true;
    }

    return false;
  }

  /** [점프] 버튼 — 속도 무관 고정 거리 도약 */
  public triggerJump(egg: Egg, stats: GameStats): void {
    if (egg.state !== 'ROLLING') return;

    egg.state = 'JUMPING';
    egg.jumpStartX = egg.x;
    egg.jumpStartY = egg.y;
    egg.jumpProgress = 0;
    egg.jumpArcOffset = 0;
    stats.jumpsCount += 1;

    // 속도가 빨라져도 이동 거리는 항상 JUMP_DISTANCE_FORWARD로 고정하고 체공 시간만 자연스럽게 단축
    this.jumpActiveDuration = Math.max(
      0.22,
      Math.min(
        GAME_CONSTANTS.JUMP_DURATION_SEC,
        GAME_CONSTANTS.JUMP_DISTANCE_FORWARD / Math.max(340, stats.speed)
      )
    );

    sound.playJump();
  }

  /** [방향 전환] 버튼 — 별도 판정 원 없이 진행 방향만 즉시 전환 */
  public triggerTurn(egg: Egg): void {
    if (egg.state !== 'ROLLING') return;

    egg.direction = egg.direction === 'RIGHT_DOWN' ? 'LEFT_DOWN' : 'RIGHT_DOWN';
    sound.playTurn();
  }

  /** 구르는 상태 (ROLLING) — 계란 바닥 접점만으로 길 위 유지 / 이탈 낙하 체크 */
  public updateRolling(
    egg: Egg,
    stats: GameStats,
    segments: SlopeSegment[],
    skinEffects: Required<SkinPassiveEffects>,
    dt: number
  ): void {
    const currentSeg = segments[egg.currentSegmentIndex];
    if (!currentSeg) return;

    const dirSign = egg.direction === 'RIGHT_DOWN' ? 1 : -1;
    const moveDist = stats.speed * dt;
    const dx = dirSign * moveDist * GAME_CONSTANTS.SLOPE_COS;
    const dy = moveDist * GAME_CONSTANTS.SLOPE_SIN;

    egg.x += dx;
    egg.y += dy;
    egg.jumpArcOffset = 0;

    const rollAngle = moveDist / GAME_CONSTANTS.EGG_RADIUS_X;
    egg.rotation += dirSign * rollAngle;
    egg.expression = 'NORMAL';

    const groundY = this.getEggGroundY(egg);
    const support = findSupportingSegment(
      segments,
      egg.x,
      groundY,
      egg.direction,
      egg.currentSegmentIndex
    );

    if (!support) {
      this.startFallSequence(
        egg,
        dirSign * stats.speed * 0.36 * GAME_CONSTANTS.SLOPE_COS,
        stats.speed * 0.36 * GAME_CONSTANTS.SLOPE_SIN
      );
      return;
    }

    egg.currentSegmentIndex = support.segmentIndex;
    this.checkGroundedInteractions(egg, stats, segments, skinEffects, groundY, true);
  }

  /** 점프 상태 (JUMPING) */
  public updateJumping(
    egg: Egg,
    stats: GameStats,
    segments: SlopeSegment[],
    skinEffects: Required<SkinPassiveEffects>,
    dt: number
  ): void {
    const dirSign = egg.direction === 'RIGHT_DOWN' ? 1 : -1;
    const dur = Math.max(0.18, this.jumpActiveDuration || GAME_CONSTANTS.JUMP_DURATION_SEC);
    egg.jumpProgress += dt / dur;

    const p = Math.min(1, egg.jumpProgress);
    egg.x = egg.jumpStartX + dirSign * p * GAME_CONSTANTS.JUMP_DISTANCE_FORWARD * GAME_CONSTANTS.SLOPE_COS;
    egg.y = egg.jumpStartY + p * GAME_CONSTANTS.JUMP_DISTANCE_FORWARD * GAME_CONSTANTS.SLOPE_SIN;
    egg.jumpArcOffset = Math.sin(p * Math.PI) * egg.jumpPeakHeight;

    if (egg.direction === 'RIGHT_DOWN') {
      egg.rotation += dt * 10;
    } else {
      egg.rotation -= dt * 10;
    }

    if (egg.jumpProgress >= 1) {
      egg.jumpArcOffset = 0;
      this.handleJumpLanding(egg, stats, segments, skinEffects);
    }
  }

  private getObstacleLabel(kind: RoadObstacle['kind']): string {
    switch (kind) {
      case 'ROCK':
        return '돌멩이!';
      case 'HAY':
        return '짚더미!';
      case 'VINE':
        return '가시덩쿨!';
    }
  }

  private checkGroundedInteractions(
    egg: Egg,
    stats: GameStats,
    segments: SlopeSegment[],
    skinEffects: Required<SkinPassiveEffects>,
    groundY: number,
    collectItems: boolean
  ): void {
    const startIdx = Math.max(0, egg.currentSegmentIndex - 1);
    const endIdx = Math.min(segments.length - 1, egg.currentSegmentIndex + 2);
    const gp = toGroundPoint(egg.x, groundY);
    const halfW = GAME_CONSTANTS.ROAD_WIDTH * 0.5;

    for (let i = startIdx; i <= endIdx; i++) {
      const seg = segments[i];

      if (collectItems && seg.item && !seg.item.collected) {
        const distToItem = Math.hypot(egg.x - seg.item.x, groundY - seg.item.y);
        if (distToItem < 42) {
          seg.item.collected = true;
          const healAmount = Math.round(
            GAME_CONSTANTS.BANDAGE_HEAL_HP * (1 + Math.max(0, skinEffects.healBonusPct) / 100)
          );
          egg.hp = Math.min(egg.maxHp, egg.hp + healAmount);
          stats.hp = egg.hp;
          stats.itemsCollected++;
          sound.playHeal();
          this.callbacks.onSpawnTextParticle(egg.x, egg.y - 25, `+${healAmount} HP`, '#059669');
        }
      }

      if (seg.type === 'TURN') continue;
      const geom = getSegmentGroundGeometry(seg);
      if (!geom) continue;

      const relX = gp.x - geom.g0.x;
      const relY = gp.y - geom.g0.y;
      const alongG = relX * geom.t.x + relY * geom.t.y;
      const perpG = Math.abs(relX * geom.n.x + relY * geom.n.y);
      if (alongG < -2 || alongG > geom.gLen + 2 || perpG > halfW + 2) continue;

      const alongWorld = (alongG / geom.gLen) * geom.worldLength;

      if (seg.obstacles && seg.obstacles.length > 0) {
        for (const obs of seg.obstacles) {
          if (obs.hit) continue;
          if (Math.abs(alongWorld - obs.t * geom.worldLength) <= GAME_CONSTANTS.OBSTACLE_HIT_RADIUS) {
            obs.hit = true;
            this.applyDamage(
              egg,
              stats,
              skinEffects,
              obs.damage,
              `${this.getObstacleLabel(obs.kind)} -${obs.damage}HP`
            );
            if (egg.state === 'DEAD_CRACKED') return;
          }
        }
      }

      if (seg.isCracked && !seg.isCollapsed && !seg.isPassed) {
        if (alongWorld >= geom.worldLength * 0.35 && alongWorld <= geom.worldLength * 0.75) {
          seg.isCollapsed = true;
          this.triggerCrackedRoadCollapse(egg, stats);
          return;
        }
      }
    }
  }

  private handleJumpLanding(
    egg: Egg,
    stats: GameStats,
    segments: SlopeSegment[],
    skinEffects: Required<SkinPassiveEffects>
  ): void {
    const groundY = this.getEggGroundY(egg);
    const support = findSupportingSegment(
      segments,
      egg.x,
      groundY,
      egg.direction,
      egg.currentSegmentIndex
    );

    if (support) {
      egg.currentSegmentIndex = support.segmentIndex;
      egg.state = 'ROLLING';

      const landedSeg = segments[support.segmentIndex];
      if (!support.isCornerWedge && landedSeg && landedSeg.isCracked && !landedSeg.isCollapsed) {
        if (support.alongWorldDist >= support.worldLength * 0.56) {
          landedSeg.isPassed = true;
        }
      }

      this.checkGroundedInteractions(egg, stats, segments, skinEffects, groundY, true);
    } else {
      const dirSign = egg.direction === 'RIGHT_DOWN' ? 1 : -1;
      this.startFallSequence(
        egg,
        dirSign * stats.speed * 0.25 * GAME_CONSTANTS.SLOPE_COS,
        stats.speed * 0.25 * GAME_CONSTANTS.SLOPE_SIN
      );
    }
  }

  private triggerCrackedRoadCollapse(egg: Egg, stats: GameStats): void {
    sound.playImpact(10);
    this.callbacks.onScreenShake(14);

    const chunks: Particle[] = [];
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 120;
      chunks.push({
        x: egg.x + (Math.random() - 0.5) * 32,
        y: egg.y + GAME_CONSTANTS.EGG_RADIUS_Y,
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
    this.callbacks.onSpawnParticles(chunks);

    const dirSign = egg.direction === 'RIGHT_DOWN' ? 1 : -1;
    egg.expression = 'PAIN';
    this.callbacks.onSpawnTextParticle(egg.x, egg.y - 25, '다리 붕괴!', '#ea580c');
    this.startFallSequence(
      egg,
      dirSign * stats.speed * 0.25 * GAME_CONSTANTS.SLOPE_COS,
      stats.speed * 0.25 * GAME_CONSTANTS.SLOPE_SIN
    );
  }

  private applyDamage(
    egg: Egg,
    stats: GameStats,
    skinEffects: Required<SkinPassiveEffects>,
    damage: number,
    label: string
  ): void {
    if (this.invincibleTimer > 0) return;

    const reduction = Math.min(80, Math.max(0, skinEffects.damageReductionPct)) / 100;
    const reducedDamage = Math.max(1, Math.round(damage * (1 - reduction)));
    const displayLabel =
      reducedDamage !== damage ? label.replace(`-${damage}HP`, `-${reducedDamage}HP`) : label;

    egg.hp = Math.max(0, egg.hp - reducedDamage);
    stats.hp = egg.hp;

    egg.squishX = 1.35;
    egg.squishY = 0.72;
    this.callbacks.onScreenShake(Math.min(14, 4 + reducedDamage * 0.45));
    egg.expression = 'PAIN';

    sound.playImpact(reducedDamage);
    this.callbacks.onSpawnTextParticle(egg.x, egg.y - 25, displayLabel, '#dc2626');

    egg.flashDamage = true;
    this.damageFlashTimer = 0.12;

    if (egg.hp <= 0) {
      if (stats.shieldRemaining > 0) {
        stats.shieldRemaining -= 1;
        const revivedHp = Math.max(1, Math.round(egg.maxHp * 0.35));
        egg.hp = revivedHp;
        stats.hp = revivedHp;
        this.invincibleTimer = 1.6;
        egg.flashDamage = true;
        this.damageFlashTimer = 0.2;
        sound.playReward();
        this.callbacks.onSpawnTextParticle(egg.x, egg.y - 32, 'SHIELD!', '#2563eb');
        return;
      }
      this.startCrackedSequence(egg);
    }
  }

  private startFallSequence(egg: Egg, vx: number, vy: number = 0): void {
    egg.state = 'SURPRISED_FALL';
    egg.expression = 'SURPRISED';
    egg.vx = vx;
    egg.vy = vy;
    this.fallVelZ = 0;
    egg.jumpArcOffset = 0;
    egg.deathTimer = 0;
    sound.playSurpriseBoing();
  }

  private startCrackedSequence(egg: Egg): void {
    egg.state = 'DEAD_CRACKED';
    egg.jumpArcOffset = 0;
    egg.deathTimer = 0;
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

    this.callbacks.onAddSplat({
      x: egg.x,
      y: egg.y + GAME_CONSTANTS.EGG_RADIUS_Y - 4,
      rotation: Math.random() * Math.PI * 2,
      radius: 26,
      shellFragments,
    });

    const breakParticles = this.eggRenderer.createBreakExplosion(egg.x, egg.y);
    this.callbacks.onSpawnParticles(breakParticles);
  }
}
