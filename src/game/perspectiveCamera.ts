import { GAME_CONSTANTS } from './constants';
import type { Point2D } from './roadGeometry';

export interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
}

export interface ProjectedSegment {
  p0: ProjectedPoint;
  p1: ProjectedPoint;
}

/**
 * 2D 평면 원근 호모그래피(Homography) 카메라.
 * 직선 곡률 0px을 유지하면서 상단(원경) ~ 하단(근경) 원근 스케일 차이를 적용하고,
 * 동차 근평면(w >= wMin) 클리핑으로 선분/다각형을 안전하게 화면 좌표로 사영합니다.
 */
export class PerspectiveCamera {
  public static readonly PERSPECTIVE_K = 1.8;
  public static readonly PERSPECTIVE_W_MIN = 0.2;
  public static readonly MOBILE_GUIDE_WIDTH = 390;
  public static readonly ANCHOR_Y_RATIO = 0.42;

  public x: number = 0;
  public y: number = 0;
  public screenWidth: number = 800;
  public screenHeight: number = 600;

  public setScreenSize(width: number, height: number): void {
    this.screenWidth = width;
    this.screenHeight = height;
  }

  public snapTo(worldX: number, worldY: number): void {
    this.x = worldX - this.screenWidth * 0.5;
    this.y = worldY - this.screenHeight * PerspectiveCamera.ANCHOR_Y_RATIO;
  }

  public follow(worldX: number, worldY: number, dt: number): void {
    const targetX = worldX - this.screenWidth * 0.5;
    const targetY = worldY - this.screenHeight * PerspectiveCamera.ANCHOR_Y_RATIO;

    this.x += (targetX - this.x) * dt * 8;
    this.y += (targetY - this.y) * dt * 8;
  }

  /**
   * 2D 평면 원근 호모그래피(Homography) 사영:
   * w = 1 - k * ry (ry가 위쪽 음수일수록 w 증가 -> scale 감소, 아래쪽 양수일수록 w 감소 -> scale 증가)
   * 기준점(계란 위치 Y=0.42H)에서는 정확히 1.0배(49.4px)를 유지합니다.
   */
  public projectWorldPoint(wx: number, wy: number): ProjectedPoint {
    const anchorX = this.screenWidth * 0.5;
    const anchorY = this.screenHeight * PerspectiveCamera.ANCHOR_Y_RATIO;
    const rx = wx - (this.x + anchorX);
    const ry = (wy - (this.y + anchorY)) * GAME_CONSTANTS.ROAD_VERTICAL_RATIO;

    const k = PerspectiveCamera.PERSPECTIVE_K / Math.max(400, this.screenHeight);
    const w = Math.max(PerspectiveCamera.PERSPECTIVE_W_MIN, 1 - k * ry);
    const scale = 1 / w;

    return {
      sx: anchorX + rx * scale,
      sy: anchorY + ry * scale,
      scale,
    };
  }

  /**
   * 3D 동차 근평면(w >= wMin) 클리핑 후 2D 평면 호모그래피로 선분 끝점 사영
   */
  public projectHomogeneousSegment(
    sx: number,
    sy: number,
    ex: number,
    ey: number
  ): ProjectedSegment | null {
    const anchorX = this.screenWidth * 0.5;
    const anchorY = this.screenHeight * PerspectiveCamera.ANCHOR_Y_RATIO;
    const k = PerspectiveCamera.PERSPECTIVE_K / Math.max(400, this.screenHeight);
    const wMin = PerspectiveCamera.PERSPECTIVE_W_MIN;

    let rx0 = sx - (this.x + anchorX);
    let ry0 = (sy - (this.y + anchorY)) * GAME_CONSTANTS.ROAD_VERTICAL_RATIO;
    let w0 = 1 - k * ry0;

    let rx1 = ex - (this.x + anchorX);
    let ry1 = (ey - (this.y + anchorY)) * GAME_CONSTANTS.ROAD_VERTICAL_RATIO;
    let w1 = 1 - k * ry1;

    if (w0 < wMin && w1 < wMin) {
      return null;
    }

    if (w0 < wMin) {
      const t = (wMin - w0) / (w1 - w0);
      rx0 += (rx1 - rx0) * t;
      ry0 += (ry1 - ry0) * t;
      w0 = wMin;
    } else if (w1 < wMin) {
      const t = (wMin - w0) / (w1 - w0);
      rx1 = rx0 + (rx1 - rx0) * t;
      ry1 = ry0 + (ry1 - ry0) * t;
      w1 = wMin;
    }

    const s0 = 1 / w0;
    const s1 = 1 / w1;
    return {
      p0: { sx: anchorX + rx0 * s0, sy: anchorY + ry0 * s0, scale: s0 },
      p1: { sx: anchorX + rx1 * s1, sy: anchorY + ry1 * s1, scale: s1 },
    };
  }

  /**
   * 지면 평면 좌표(gx, gy) 다각형을 동차 근평면(w >= wMin)으로 클리핑 후 화면 좌표로 사영합니다.
   * 충돌 판정과 렌더링이 수학적으로 100% 동일한 다각형 정점을 공유합니다.
   */
  public projectGroundPolygon(groundPoly: Point2D[]): Array<{ sx: number; sy: number }> {
    const anchorX = this.screenWidth * 0.5;
    const anchorY = this.screenHeight * PerspectiveCamera.ANCHOR_Y_RATIO;
    const camAnchorX = this.x + anchorX;
    const camAnchorGroundY = (this.y + anchorY) * GAME_CONSTANTS.ROAD_VERTICAL_RATIO;
    const k = PerspectiveCamera.PERSPECTIVE_K / Math.max(400, this.screenHeight);
    const wMin = PerspectiveCamera.PERSPECTIVE_W_MIN;

    const input = groundPoly.map((pt) => {
      const rx = pt.x - camAnchorX;
      const ry = pt.y - camAnchorGroundY;
      return { rx, ry, w: 1 - k * ry };
    });

    const clipped: Array<{ rx: number; ry: number; w: number }> = [];
    for (let i = 0; i < input.length; i++) {
      const curr = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const currIn = curr.w >= wMin;
      const prevIn = prev.w >= wMin;

      if (currIn !== prevIn) {
        const denom = curr.w - prev.w;
        const t = Math.abs(denom) > 1e-8 ? (wMin - prev.w) / denom : 0;
        clipped.push({
          rx: prev.rx + (curr.rx - prev.rx) * t,
          ry: prev.ry + (curr.ry - prev.ry) * t,
          w: wMin,
        });
      }
      if (currIn) {
        clipped.push(curr);
      }
    }

    if (clipped.length < 3) return [];

    return clipped.map((v) => {
      const s = 1 / v.w;
      return {
        sx: anchorX + v.rx * s,
        sy: anchorY + v.ry * s,
      };
    });
  }

  public traceGroundPolygon(ctx: CanvasRenderingContext2D, groundPoly: Point2D[]): boolean {
    const pts = this.projectGroundPolygon(groundPoly);
    if (pts.length < 3) return false;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].sx, pts[i].sy);
    }
    ctx.closePath();
    return true;
  }
}
