import roadManifestRaw from '../assets/roads/roadManifest.json';
import { SlopeSegment } from '../types/game';
import { GAME_CONSTANTS } from './constants';

export interface RoadPieceMeta {
  id: string;
  file: string;
  mirror: boolean;
  w: number;
  h: number;
  a_px: [number, number];
  b_px: [number, number];
  normal_px: [number, number];
  pad_top_px: number;
  pad_bot_px: number;
  walk_half_w_px: number;
  walk_half_w_ortho_px: number;
  gap_t0: number;
  gap_t1: number;
  length_px: number;
}

export interface CornerPieceMeta {
  id: string;
  file: string;
  mirror: boolean;
  w: number;
  h: number;
  pivot_px: [number, number];
  deck_w_px: number;
}

export interface RoadManifest {
  ltr: Record<'short' | 'cont' | 'long' | 'broken', RoadPieceMeta[]>;
  rtl: Record<'short' | 'cont' | 'long' | 'broken', RoadPieceMeta[]>;
  corners: {
    left: CornerPieceMeta[];
    right: CornerPieceMeta[];
  };
}

export interface SegmentVisualCache {
  type: SlopeSegment['type'];
  dirKey?: 'ltr' | 'rtl';
  side?: 'left' | 'right';
  asset?: RoadPieceMeta;
  fillerAsset?: RoadPieceMeta;
  cornerAsset?: CornerPieceMeta;
  trimStart: number;
  trimEnd: number;
  extStart: number;
  extEnd: number;
  leftSpan: number;
  rightSpan: number;
  natTotal: number;
}

export const ROAD_VIS_WIDTH_SCALE = 1.24;

const defaultRoadManifest = roadManifestRaw as unknown as RoadManifest;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function posMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/**
 * 도로 세그먼트(STRAIGHT/GAP/TURN)에 적합한 WebP 에셋 변형을 매칭하고
 * 인접 세그먼트 간 트림/확장 조인 값을 캐싱·계산하는 매처.
 */
export class RoadSegmentMatcher {
  private readonly manifest: RoadManifest;
  private readonly segmentCache = new Map<number, SegmentVisualCache>();
  private readonly lastBucketChoice = new Map<string, string>();

  constructor(manifest: RoadManifest = defaultRoadManifest) {
    this.manifest = manifest;
  }

  public reset(): void {
    this.segmentCache.clear();
    this.lastBucketChoice.clear();
  }

  public getVisual(segmentId: number): SegmentVisualCache | undefined {
    return this.segmentCache.get(segmentId);
  }

  public syncSegments(segments: SlopeSegment[]): void {
    if (this.segmentCache.size > segments.length + 32) {
      const liveIds = new Set(segments.map((s) => s.id));
      for (const cachedId of this.segmentCache.keys()) {
        if (!liveIds.has(cachedId)) {
          this.segmentCache.delete(cachedId);
        }
      }
    }

    let added = false;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (this.segmentCache.has(seg.id)) continue;
      added = true;
      this.assignSegmentVisual(seg);
    }

    if (added) {
      this.recomputeSegmentJoins(segments);
    }
  }

  private pickVariant(
    dirKey: 'ltr' | 'rtl',
    bucket: 'short' | 'cont' | 'long' | 'broken',
    variantSeed: number
  ): RoadPieceMeta | undefined {
    const dirBuckets = this.manifest[dirKey];
    if (!dirBuckets) return undefined;
    const items = dirBuckets[bucket];
    if (!items || items.length === 0) return undefined;

    const bucketKey = `${dirKey}_${bucket}`;
    const lastId = this.lastBucketChoice.get(bucketKey) ?? '';
    const candidates = items.length > 1 ? items.filter((item) => item.id !== lastId) : items;
    const pool = candidates.length > 0 ? candidates : items;
    const chosen = pool[posMod(variantSeed, pool.length)];
    this.lastBucketChoice.set(bucketKey, chosen.id);
    return chosen;
  }

  private assignSegmentVisual(seg: SlopeSegment): void {
    const vseed = seg.id * 131 + 17;

    if (seg.type === 'TURN') {
      const side: 'left' | 'right' = seg.direction === 'RIGHT_DOWN' ? 'right' : 'left';
      const corners = this.manifest.corners?.[side] ?? [];
      let cornerAsset: CornerPieceMeta | undefined;
      if (corners.length > 0) {
        const key = `corner_${side}`;
        const lastId = this.lastBucketChoice.get(key) ?? '';
        const candidates = corners.length > 1 ? corners.filter((c) => c.id !== lastId) : corners;
        const pool = candidates.length > 0 ? candidates : corners;
        cornerAsset = pool[posMod(vseed, pool.length)];
        this.lastBucketChoice.set(key, cornerAsset.id);
      }
      this.segmentCache.set(seg.id, {
        type: seg.type,
        side,
        cornerAsset,
        trimStart: 0,
        trimEnd: 0,
        extStart: 0,
        extEnd: 0,
        leftSpan: 0,
        rightSpan: 0,
        natTotal: 0,
      });
      return;
    }

    const dirKey: 'ltr' | 'rtl' = seg.direction === 'RIGHT_DOWN' ? 'ltr' : 'rtl';

    if (seg.type === 'GAP') {
      const brokenAsset = this.pickVariant(dirKey, 'broken', vseed);
      const fillerAsset = this.pickVariant(dirKey, 'short', vseed + 17);
      this.segmentCache.set(seg.id, {
        type: seg.type,
        dirKey,
        asset: brokenAsset,
        fillerAsset,
        trimStart: 0,
        trimEnd: 0,
        extStart: 0,
        extEnd: 0,
        leftSpan: seg.length,
        rightSpan: 120,
        natTotal: 340,
      });
      return;
    }

    const bucket: 'short' | 'cont' | 'long' =
      seg.length < 130 ? 'short' : seg.length < 192 ? 'cont' : 'long';
    const roadAsset = this.pickVariant(dirKey, bucket, vseed);
    this.segmentCache.set(seg.id, {
      type: seg.type,
      dirKey,
      asset: roadAsset,
      trimStart: 0,
      trimEnd: 0,
      extStart: 0,
      extEnd: 0,
      leftSpan: 0,
      rightSpan: 0,
      natTotal: 0,
    });
  }

  private recomputeSegmentJoins(segments: SlopeSegment[]): void {
    const visW = GAME_CONSTANTS.ROAD_WIDTH * ROAD_VIS_WIDTH_SCALE;
    const miterExt = visW * 0.14;

    for (const seg of segments) {
      const v = this.segmentCache.get(seg.id);
      if (v && v.type === 'STRAIGHT') {
        v.trimStart = 0;
        v.trimEnd = 0;
        v.extStart = 0;
        v.extEnd = 0;
      }
    }

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const v = this.segmentCache.get(seg.id);
      if (!v) continue;

      if (seg.type === 'STRAIGHT') {
        if (i > 0 && segments[i - 1].type === 'TURN') {
          v.extStart = miterExt;
        }
        if (i + 1 < segments.length && segments[i + 1].type === 'TURN') {
          v.extEnd = miterExt;
        }
      } else if (seg.type === 'GAP') {
        const asset = v.asset;
        if (!asset) continue;
        const whwOrtho = asset.walk_half_w_ortho_px || asset.walk_half_w_px;
        const natTotal = clamp((asset.length_px / Math.max(16, 2 * whwOrtho)) * visW, 220, 390);
        const g0 = asset.gap_t0;
        const g1 = asset.gap_t1;

        const leftNat = g0 * natTotal;
        const prevSeg = i > 0 ? segments[i - 1] : undefined;
        const prevPrevIsGap = i >= 2 && segments[i - 2].type === 'GAP';
        let maxBack = seg.length;

        if (prevSeg?.type === 'TURN') {
          maxBack += miterExt;
        } else if (prevSeg?.type === 'STRAIGHT') {
          maxBack += prevSeg.length * (prevPrevIsGap ? 0.42 : 0.85);
        }

        const leftSpan = Math.min(leftNat, maxBack);
        v.leftSpan = leftSpan;
        v.natTotal = natTotal;

        if (prevSeg?.type === 'STRAIGHT' && leftSpan > seg.length + 8) {
          const pv = this.segmentCache.get(prevSeg.id);
          if (pv) {
            pv.trimEnd = Math.min(prevSeg.length * 0.92, leftSpan - seg.length - 4);
          }
        }

        const rightNat = (1 - g1) * natTotal;
        const nextSeg = i + 1 < segments.length ? segments[i + 1] : undefined;
        if (nextSeg?.type === 'STRAIGHT') {
          const nextNextIsTurn = i + 2 < segments.length && segments[i + 2].type === 'TURN';
          const nextNextIsGap = i + 2 < segments.length && segments[i + 2].type === 'GAP';
          let maxFwd = nextSeg.length * (nextNextIsGap ? 0.48 : 1.0);
          if (nextNextIsTurn) {
            maxFwd += miterExt;
          }
          const rightSpan = Math.min(rightNat, maxFwd);
          v.rightSpan = rightSpan;
          const nv = this.segmentCache.get(nextSeg.id);
          if (nv) {
            nv.trimStart = Math.max(0, rightSpan - 4);
          }
        } else {
          v.rightSpan = Math.min(rightNat, 130);
        }
      }
    }
  }
}
