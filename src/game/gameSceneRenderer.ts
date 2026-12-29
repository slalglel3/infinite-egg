import { Egg, EggSplat, Particle, SlopeSegment } from '../types/game';
import { GAME_CONSTANTS } from './constants';
import { EggRenderer } from './eggRenderer';
import { PerspectiveCamera } from './perspectiveCamera';
import { RoadAssetRenderer, type VisualMode } from './roadAssetRenderer';
import {
  buildSpanQuad,
  buildTurnCornerPolygon,
  clampSpanCapShifts,
  computeOppositeRoadCapSlope,
  getSegmentGroundGeometry,
  getSegmentSpanCapSlopes,
  getSegmentWalkSpans,
  Point2D,
  toGroundPoint,
} from './roadGeometry';
import barnBgUrl from '../assets/backgrounds/barn_bg.webp';
import bandageSpriteUrl from '../assets/sprites/pickup_bandage.webp';

export interface SceneRenderState {
  egg: Egg;
  segments: SlopeSegment[];
  particles: Particle[];
  splats: EggSplat[];
  visualMode: VisualMode;
  screenShake: number;
  animTime: number;
}

/**
 * 게임 씬 렌더러: 에셋 모드(ASSET/HYBRID)와 와이어프레임 폴백(WIREFRAME) 렌더링을 총괄합니다.
 */
export class GameSceneRenderer {
  private static readonly MOBILE_GUIDE_WIDTH = 390;

  private readonly eggRenderer: EggRenderer;
  private readonly roadAssetRenderer: RoadAssetRenderer;
  private readonly camera: PerspectiveCamera;

  private roadMaskCanvas: HTMLCanvasElement | null = null;
  private roadMaskCtx: CanvasRenderingContext2D | null = null;
  private bgImage: HTMLImageElement | null = null;
  private bandageImage: HTMLImageElement | null = null;

  constructor(
    camera: PerspectiveCamera,
    eggRenderer: EggRenderer,
    roadAssetRenderer: RoadAssetRenderer
  ) {
    this.camera = camera;
    this.eggRenderer = eggRenderer;
    this.roadAssetRenderer = roadAssetRenderer;

    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.decoding = 'async';
      img.onerror = () => {
        this.bgImage = null;
      };
      img.src = barnBgUrl;
      this.bgImage = img;

      const bandageImg = new Image();
      bandageImg.decoding = 'async';
      bandageImg.onerror = () => {
        this.bandageImage = null;
      };
      bandageImg.src = bandageSpriteUrl;
      this.bandageImage = bandageImg;
    }
  }

  public render(ctx: CanvasRenderingContext2D, state: SceneRenderState): void {
    ctx.save();

    if (state.screenShake > 0) {
      const shakeX = (Math.random() - 0.5) * state.screenShake;
      const shakeY = (Math.random() - 0.5) * state.screenShake;
      ctx.translate(shakeX, shakeY);
    }

    const wantAsset = state.visualMode === 'ASSET' || state.visualMode === 'HYBRID';
    let renderedAssetRoads = false;

    if (wantAsset && this.roadAssetRenderer.isReady()) {
      this.roadAssetRenderer.renderBackdrop(
        ctx,
        this.camera.screenWidth,
        this.camera.screenHeight,
        state.animTime,
        this.bgImage
      );
      renderedAssetRoads = this.roadAssetRenderer.renderRoads(
        ctx,
        state.segments,
        this.camera.x,
        this.camera.y,
        this.camera.screenWidth,
        this.camera.screenHeight,
        state.animTime
      );
    }

    this.eggRenderer.setFilledShell(renderedAssetRoads);

    if (!renderedAssetRoads) {
      // 에셋 미준비 또는 WIREFRAME 모드: 순백/배경 와이어프레임 안전 폴백
      this.drawWireframeBackground(ctx);
    }

    const drawEggBehindRoad = state.egg.state === 'DEAD_FALLING' && state.egg.jumpArcOffset < -12;
    if (drawEggBehindRoad) {
      this.drawEggProjected(ctx, state.egg);
    }

    // 2. 원근 비율 투영된 트랙 요소 (에셋 미준비/HYBRID/WIREFRAME 시 와이어프레임 렌더링)
    if (!renderedAssetRoads) {
      this.drawWireframeRoads(ctx, state.segments);
    } else if (state.visualMode === 'HYBRID') {
      ctx.save();
      ctx.globalAlpha = 0.55;
      this.drawWireframeRoads(ctx, state.segments);
      ctx.restore();
    }

    // 3. 회복 아이템 & 획득 반경 (에셋 준비 시 반창고 스프라이트, 미준비/WIREFRAME 시 와이어프레임 폴백)
    this.drawWireframeItems(ctx, state.segments, state.animTime, renderedAssetRoads);

    // 3.5. 길 위 장애물(돌멩이/짚더미/덩쿨) 와이어프레임 렌더링
    this.drawRoadObstacles(ctx, state.segments);

    // 4. 파손 흔적 & 달걀 본체 (접지점 기준으로 도로 위에 정렬)
    for (const splat of state.splats) {
      const p = this.camera.projectWorldPoint(splat.x, splat.y);
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(p.scale, p.scale);
      ctx.translate(-splat.x, -splat.y);
      this.eggRenderer.drawEggSplat(ctx, splat);
      ctx.restore();
    }

    if (!drawEggBehindRoad) {
      this.drawEggProjected(ctx, state.egg);
    }

    // 5. 판정 텍스트 & 와이어프레임 파편
    this.drawParticles(ctx, state.particles);

    ctx.restore();

    // 6. PC/웹 브라우저 확인용 모바일 화면 폭(390px) 좌우 가이드라인
    this.drawMobileViewportGuides(ctx);
  }

  private getRoadMaskContext(mainCtx: CanvasRenderingContext2D): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null {
    if (typeof document === 'undefined') return null;

    const physW = Math.max(1, Math.round(mainCtx.canvas?.width || this.camera.screenWidth));
    const physH = Math.max(1, Math.round(mainCtx.canvas?.height || this.camera.screenHeight));

    if (!this.roadMaskCanvas) {
      this.roadMaskCanvas = document.createElement('canvas');
      this.roadMaskCtx = this.roadMaskCanvas.getContext('2d');
    }
    if (!this.roadMaskCanvas || !this.roadMaskCtx) return null;

    if (this.roadMaskCanvas.width !== physW || this.roadMaskCanvas.height !== physH) {
      this.roadMaskCanvas.width = physW;
      this.roadMaskCanvas.height = physH;
    }

    const maskCtx = this.roadMaskCtx;
    if (typeof maskCtx.setTransform === 'function') {
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    }
    maskCtx.clearRect(0, 0, physW, physH);
    if (typeof mainCtx.getTransform === 'function' && typeof maskCtx.setTransform === 'function') {
      maskCtx.setTransform(mainCtx.getTransform());
    }
    return { canvas: this.roadMaskCanvas, ctx: maskCtx };
  }

  private drawEggProjected(ctx: CanvasRenderingContext2D, egg: Egg): void {
    if (egg.state === 'DEAD_CRACKED') return;

    const groundOffset = GAME_CONSTANTS.EGG_RADIUS_Y - 4;
    const pGround = this.camera.projectWorldPoint(egg.x, egg.y + groundOffset);
    const fallDrop = Math.max(0, -egg.jumpArcOffset);
    const fallDepthScale = fallDrop > 0 ? Math.max(0.32, 1 / (1 + fallDrop / 240)) : 1;
    const fallAlpha = fallDrop > 260 ? Math.max(0.12, 1 - (fallDrop - 260) / 180) : 1;

    const eggCenterScreenY = pGround.sy - (groundOffset + egg.jumpArcOffset) * pGround.scale;

    if (egg.state === 'DEAD_FALLING' && fallDrop > 3) {
      ctx.save();
      ctx.globalAlpha *= fallAlpha;
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pGround.sx, pGround.sy);
      ctx.lineTo(pGround.sx, eggCenterScreenY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha *= fallAlpha;
    if (fallDrop > 0) {
      ctx.translate(pGround.sx, eggCenterScreenY);
      ctx.scale(pGround.scale * fallDepthScale, pGround.scale * fallDepthScale);
      ctx.translate(-egg.x, -(egg.y - egg.jumpArcOffset));
    } else {
      ctx.translate(pGround.sx, pGround.sy - groundOffset * pGround.scale);
      ctx.scale(pGround.scale, pGround.scale);
      ctx.translate(-egg.x, -egg.y);
    }
    this.eggRenderer.drawEgg(ctx, egg);
    ctx.restore();
  }

  private drawMobileViewportGuides(ctx: CanvasRenderingContext2D): void {
    const mobileW = GameSceneRenderer.MOBILE_GUIDE_WIDTH;
    if (this.camera.screenWidth <= mobileW + 4) return;

    const leftX = (this.camera.screenWidth - mobileW) * 0.5;
    const rightX = (this.camera.screenWidth + mobileW) * 0.5;
    const labelY = Math.min(114, this.camera.screenHeight * 0.22);

    ctx.save();
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(leftX, 0);
    ctx.lineTo(leftX, this.camera.screenHeight);
    ctx.moveTo(rightX, 0);
    ctx.lineTo(rightX, this.camera.screenHeight);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(79, 70, 229, 0.75)';
    ctx.font = '700 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`MOBILE ${mobileW}px`, leftX + 6, labelY);
    ctx.textAlign = 'right';
    ctx.fillText(`${mobileW}px`, rightX - 6, labelY);
    ctx.restore();
  }

  private drawWireframeBackground(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, this.camera.screenWidth, this.camera.screenHeight);

    const hasBgImage =
      this.bgImage !== null &&
      this.bgImage.complete &&
      this.bgImage.naturalWidth > 0 &&
      this.bgImage.naturalHeight > 0;

    if (hasBgImage && this.bgImage) {
      const imgW = this.bgImage.naturalWidth;
      const imgH = this.bgImage.naturalHeight;
      const scale = Math.max(this.camera.screenWidth / imgW, this.camera.screenHeight / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const drawX = (this.camera.screenWidth - drawW) * 0.5;
      const drawY = (this.camera.screenHeight - drawH) * 0.5;

      ctx.drawImage(this.bgImage, drawX, drawY, drawW, drawH);

      ctx.fillStyle = 'rgba(255, 252, 245, 0.28)';
      ctx.fillRect(0, 0, this.camera.screenWidth, this.camera.screenHeight);
    }

    const gridStep = GAME_CONSTANTS.PIXELS_PER_METER;
    const offsetX = ((-this.camera.x % gridStep) + gridStep) % gridStep;
    const offsetY = ((-this.camera.y % gridStep) + gridStep) % gridStep;

    ctx.save();
    ctx.strokeStyle = hasBgImage ? 'rgba(15, 23, 42, 0.08)' : '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < this.camera.screenWidth; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.camera.screenHeight);
    }
    for (let y = offsetY; y < this.camera.screenHeight; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.camera.screenWidth, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private strokeProjectedLine(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    ex: number,
    ey: number
  ): void {
    const projected = this.camera.projectHomogeneousSegment(sx, sy, ex, ey);
    if (!projected) return;
    ctx.beginPath();
    ctx.moveTo(projected.p0.sx, projected.p0.sy);
    ctx.lineTo(projected.p1.sx, projected.p1.sy);
    ctx.stroke();
  }

  private drawWireframeRoads(ctx: CanvasRenderingContext2D, segments: SlopeSegment[]): void {
    const halfW = GAME_CONSTANTS.ROAD_WIDTH * 0.5;
    const visibleIndices: number[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const pStart = this.camera.projectWorldPoint(seg.startX, seg.startY);
      const pEnd = this.camera.projectWorldPoint(seg.endX, seg.endY);

      let minSx = Math.min(pStart.sx, pEnd.sx);
      let maxSx = Math.max(pStart.sx, pEnd.sx);
      let minSy = Math.min(pStart.sy, pEnd.sy);
      let maxSy = Math.max(pStart.sy, pEnd.sy);

      if (seg.type === 'GAP') {
        const dirSign = seg.direction === 'RIGHT_DOWN' ? 1 : -1;
        const gapDist = seg.gapDistance ?? 92;
        const gapEndX = seg.endX + dirSign * gapDist * GAME_CONSTANTS.SLOPE_COS;
        const gapEndY = seg.endY + (seg.gapHeight ?? gapDist * GAME_CONSTANTS.SLOPE_SIN);
        const pGapEnd = this.camera.projectWorldPoint(gapEndX, gapEndY);
        minSx = Math.min(minSx, pGapEnd.sx);
        maxSx = Math.max(maxSx, pGapEnd.sx);
        minSy = Math.min(minSy, pGapEnd.sy);
        maxSy = Math.max(maxSy, pGapEnd.sy);
      }

      if (
        maxSx < -320 ||
        minSx > this.camera.screenWidth + 320 ||
        maxSy < -280 ||
        minSy > this.camera.screenHeight + 280
      ) {
        continue;
      }
      visibleIndices.push(i);
    }

    const roadLayer = this.getRoadMaskContext(ctx);
    const strokeTarget = roadLayer ? roadLayer.ctx : ctx;

    strokeTarget.save();
    strokeTarget.globalCompositeOperation = 'source-over';
    strokeTarget.lineJoin = 'round';
    strokeTarget.lineCap = 'round';

    const erasePolys: Point2D[][] = [];

    for (const idx of visibleIndices) {
      const seg = segments[idx];

      if (seg.type === 'TURN') {
        const strokePoly = buildTurnCornerPolygon(segments, idx, halfW, 2.5);
        if (!strokePoly) continue;

        const prevSeg = idx > 0 ? segments[idx - 1] : null;
        strokeTarget.strokeStyle = prevSeg?.isCracked && !prevSeg.isCollapsed ? '#ea580c' : '#334155';
        strokeTarget.lineWidth = roadLayer ? 2.8 : 1.4;
        if (this.camera.traceGroundPolygon(strokeTarget, strokePoly)) {
          strokeTarget.stroke();
        }
        erasePolys.push(strokePoly);
        continue;
      }

      const geom = getSegmentGroundGeometry(seg);
      if (!geom) continue;

      const spans = getSegmentWalkSpans(seg, geom.gLen);
      const color =
        seg.type === 'GAP'
          ? '#0284c7'
          : seg.isCracked && !seg.isCollapsed
            ? '#ea580c'
            : '#334155';
      const baseWidth = seg.type === 'GAP' ? 1.8 : seg.isCracked && !seg.isCollapsed ? 1.9 : 1.4;
      strokeTarget.strokeStyle = color;
      strokeTarget.lineWidth = roadLayer ? baseWidth * 2 : baseWidth;

      const nextSeg = idx + 1 < segments.length ? segments[idx + 1] : null;
      const seamlessNext =
        !seg.isCollapsed &&
        seg.type !== 'GAP' &&
        nextSeg !== null &&
        nextSeg.type !== 'TURN' &&
        !nextSeg.isCollapsed &&
        nextSeg.direction === seg.direction &&
        Math.hypot(nextSeg.startX - seg.endX, nextSeg.startY - seg.endY) < 1;

      for (const sp of spans) {
        const { startCapSlope, endCapSlope } = getSegmentSpanCapSlopes(
          segments,
          idx,
          geom,
          sp.a,
          sp.b
        );
        const quad = buildSpanQuad(
          geom.g0,
          geom.t,
          geom.n,
          sp.a,
          sp.b,
          halfW,
          startCapSlope,
          endCapSlope
        );
        if (this.camera.traceGroundPolygon(strokeTarget, quad)) {
          strokeTarget.stroke();
        }
        if (seamlessNext && sp.b === geom.gLen) {
          erasePolys.push(
            buildSpanQuad(geom.g0, geom.t, geom.n, sp.a, sp.b + 2.5, halfW, startCapSlope, 0)
          );
        } else {
          erasePolys.push(quad);
        }
      }
    }

    if (roadLayer) {
      strokeTarget.globalCompositeOperation = 'destination-out';
      strokeTarget.fillStyle = '#000000';
      for (const poly of erasePolys) {
        if (this.camera.traceGroundPolygon(strokeTarget, poly)) {
          strokeTarget.fill();
        }
      }
      strokeTarget.restore();

      ctx.save();
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.drawImage(roadLayer.canvas, 0, 0);
      ctx.restore();
    } else {
      strokeTarget.restore();
    }

    for (const i of visibleIndices) {
      const seg = segments[i];

      if (seg.type === 'TURN') {
        const pStart = this.camera.projectWorldPoint(seg.startX, seg.startY);
        const d = 3.2 * pStart.scale;
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.75)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pStart.sx, pStart.sy - d);
        ctx.lineTo(pStart.sx + d, pStart.sy);
        ctx.lineTo(pStart.sx, pStart.sy + d);
        ctx.lineTo(pStart.sx - d, pStart.sy);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const pEnd = this.camera.projectWorldPoint(seg.endX, seg.endY);

      if (seg.isCollapsed) {
        ctx.save();
        const geom = getSegmentGroundGeometry(seg);
        if (geom) {
          const voidA = geom.gLen * 0.25;
          const voidB = geom.gLen * 0.75;
          const oppSlope = computeOppositeRoadCapSlope(geom.t);

          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 3]);
          if (
            this.camera.traceGroundPolygon(
              ctx,
              buildSpanQuad(geom.g0, geom.t, geom.n, voidA, voidB, halfW, oppSlope, oppSlope)
            )
          ) {
            ctx.stroke();
          }
        }

        const mid = this.camera.projectWorldPoint(
          (seg.startX + seg.endX) * 0.5,
          (seg.startY + seg.endY) * 0.5
        );
        ctx.fillStyle = '#dc2626';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('COLLAPSED', mid.sx, mid.sy - halfW * mid.scale - 6 * mid.scale);
        ctx.restore();
        continue;
      }

      if (seg.type === 'GAP') {
        ctx.save();
        const dirSign = seg.direction === 'RIGHT_DOWN' ? 1 : -1;
        const gapDist = seg.gapDistance ?? 92;
        const gapEndX = seg.endX + dirSign * gapDist * GAME_CONSTANTS.SLOPE_COS;
        const gapEndY = seg.endY + (seg.gapHeight ?? gapDist * GAME_CONSTANTS.SLOPE_SIN);

        ctx.strokeStyle = 'rgba(2, 132, 199, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        this.strokeProjectedLine(ctx, seg.startX, seg.startY, seg.endX, seg.endY);

        const geom = getSegmentGroundGeometry(seg);
        if (geom) {
          const { startCapSlope, endCapSlope } = getSegmentSpanCapSlopes(
            segments,
            i,
            geom,
            0,
            geom.gLen
          );
          const { endShift: cliffShift } = clampSpanCapShifts(
            geom.gLen,
            halfW,
            startCapSlope,
            endCapSlope
          );
          const capAx = geom.g1.x + geom.t.x * cliffShift + geom.n.x * halfW;
          const capAy = (geom.g1.y + geom.t.y * cliffShift + geom.n.y * halfW) / GAME_CONSTANTS.ROAD_VERTICAL_RATIO;
          const capBx = geom.g1.x - geom.t.x * cliffShift - geom.n.x * halfW;
          const capBy = (geom.g1.y - geom.t.y * cliffShift - geom.n.y * halfW) / GAME_CONSTANTS.ROAD_VERTICAL_RATIO;
          ctx.setLineDash([]);
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2.6;
          this.strokeProjectedLine(ctx, capAx, capAy, capBx, capBy);

          const gGapStart = geom.g1;
          const gGapEnd = toGroundPoint(gapEndX, gapEndY);
          const gapGLen = Math.hypot(gGapEnd.x - gGapStart.x, gGapEnd.y - gGapStart.y);
          if (gapGLen > 0.5) {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.75)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([5, 5]);
            if (
              this.camera.traceGroundPolygon(
                ctx,
                buildSpanQuad(
                  gGapStart,
                  geom.t,
                  geom.n,
                  0,
                  gapGLen,
                  halfW * 0.75,
                  endCapSlope,
                  endCapSlope
                )
              )
            ) {
              ctx.stroke();
            }
          }
        }

        const gapMid = this.camera.projectWorldPoint(
          (seg.endX + gapEndX) * 0.5,
          (seg.endY + gapEndY) * 0.5
        );
        ctx.setLineDash([]);
        ctx.fillStyle = '#0284c7';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('CLIFF', pEnd.sx, pEnd.sy - halfW * pEnd.scale - 6 * pEnd.scale);
        ctx.fillStyle = '#64748b';
        ctx.fillText(`GAP ${Math.round(gapDist)}px`, gapMid.sx, gapMid.sy - 4 * gapMid.scale);
        ctx.restore();
        continue;
      }

      ctx.save();
      if (seg.isCracked) {
        const mid = this.camera.projectWorldPoint(
          (seg.startX + seg.endX) * 0.5,
          (seg.startY + seg.endY) * 0.5
        );
        const s = mid.scale;
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(mid.sx - 12 * s, mid.sy - 8 * s);
        ctx.lineTo(mid.sx - 4 * s, mid.sy + 4 * s);
        ctx.lineTo(mid.sx + 4 * s, mid.sy - 4 * s);
        ctx.lineTo(mid.sx + 12 * s, mid.sy + 8 * s);
        ctx.stroke();

        ctx.fillStyle = '#ea580c';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('CRACKED', mid.sx, mid.sy - halfW * s - 6 * s);
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        this.strokeProjectedLine(ctx, seg.startX, seg.startY, seg.endX, seg.endY);
      }
      ctx.restore();
    }
  }

  private drawWireframeItems(
    ctx: CanvasRenderingContext2D,
    segments: SlopeSegment[],
    animTime: number,
    useAssetSprite: boolean = false
  ): void {
    const time = animTime * 4;
    const bandageSprite =
      useAssetSprite &&
      this.bandageImage &&
      this.bandageImage.complete &&
      this.bandageImage.naturalHeight > 0
        ? this.bandageImage
        : null;

    for (const seg of segments) {
      if (seg.item && !seg.item.collected) {
        const floatY = seg.item.y + Math.sin(time) * 3;
        const p = this.camera.projectWorldPoint(seg.item.x, floatY);
        if (p.sy < -80 || p.sy > this.camera.screenHeight + 80) continue;

        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.scale(p.scale, p.scale);

        if (bandageSprite) {
          ctx.fillStyle = 'rgba(255, 248, 220, 0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, 18 + Math.sin(time * 1.2) * 2, 0, Math.PI * 2);
          ctx.fill();

          const sway = Math.sin(time * 0.7) * 0.08;
          ctx.rotate(sway);
          ctx.drawImage(bandageSprite, -18, -18, 36, 36);
          ctx.rotate(-sway);

          ctx.font = '800 9px monospace';
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.strokeText('+25HP', 0, -21);
          ctx.fillStyle = '#047857';
          ctx.fillText('+25HP', 0, -21);

          ctx.restore();
          continue;
        }

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeStyle = '#047857';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-10, -10, 20, 20, 4);
        ctx.stroke();

        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-2.5, -6.5);
        ctx.lineTo(2.5, -6.5);
        ctx.lineTo(2.5, -2.5);
        ctx.lineTo(6.5, -2.5);
        ctx.lineTo(6.5, 2.5);
        ctx.lineTo(2.5, 2.5);
        ctx.lineTo(2.5, 6.5);
        ctx.lineTo(-2.5, 6.5);
        ctx.lineTo(-2.5, 2.5);
        ctx.lineTo(-6.5, 2.5);
        ctx.lineTo(-6.5, -2.5);
        ctx.lineTo(-2.5, -2.5);
        ctx.closePath();
        ctx.stroke();

        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#059669';
        ctx.fillText('+25HP', 0, -15);

        ctx.restore();
      }
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      const proj = this.camera.projectWorldPoint(p.x, p.y);
      ctx.save();
      ctx.globalAlpha = p.alpha;

      if (p.type === 'TEXT') {
        ctx.font = '800 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.strokeText(p.text || '', proj.sx, proj.sy);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text || '', proj.sx, proj.sy);
      } else if (p.type === 'CHUNK') {
        ctx.translate(proj.sx, proj.sy);
        ctx.scale(proj.scale, proj.scale);
        ctx.rotate(p.rotation || 0);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.4;
        const r = p.radius;
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, -r * 0.9);
        ctx.lineTo(r * 0.9, -r * 0.6);
        ctx.lineTo(r * 0.7, r * 0.8);
        ctx.lineTo(-r * 0.6, r * 0.9);
        ctx.closePath();
        ctx.stroke();
      } else if (p.type === 'SHELL') {
        ctx.translate(proj.sx, proj.sy);
        ctx.scale(proj.scale, proj.scale);
        ctx.rotate(p.rotation || 0);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -p.radius);
        ctx.lineTo(p.radius * 0.9, p.radius * 0.8);
        ctx.lineTo(-p.radius * 0.8, p.radius * 0.7);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawRoadObstacles(ctx: CanvasRenderingContext2D, segments: SlopeSegment[]): void {
    for (const seg of segments) {
      if (!seg.obstacles || seg.obstacles.length === 0) continue;

      for (const obs of seg.obstacles) {
        const p = this.camera.projectWorldPoint(obs.x, obs.y);
        if (p.scale <= 0.08 || p.scale > 6) continue;
        if (
          p.sx < -120 ||
          p.sx > this.camera.screenWidth + 120 ||
          p.sy < -120 ||
          p.sy > this.camera.screenHeight + 120
        ) {
          continue;
        }

        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.scale(p.scale, p.scale * (obs.hit ? 0.52 : 1));
        if (obs.hit) {
          ctx.globalAlpha = 0.42;
        }

        ctx.strokeStyle = obs.hit ? '#94a3b8' : '#dc2626';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (obs.kind === 'ROCK') {
          ctx.moveTo(-10, 3);
          ctx.lineTo(-4, -10);
          ctx.lineTo(8, -7);
          ctx.lineTo(10, 3);
          ctx.closePath();
        } else if (obs.kind === 'HAY') {
          ctx.roundRect(-13, -9, 26, 12, 4);
        } else {
          ctx.moveTo(-15, 0);
          ctx.lineTo(-5, -8);
          ctx.lineTo(5, 2);
          ctx.lineTo(15, -7);
        }
        ctx.stroke();

        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = obs.hit ? 'rgba(148, 163, 184, 0.7)' : 'rgba(220, 38, 38, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, -3, GAME_CONSTANTS.OBSTACLE_HIT_RADIUS * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = obs.hit ? '#64748b' : '#b91c1c';
        ctx.font = '700 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(obs.kind, 0, -15);

        ctx.restore();
      }
    }
  }
}
