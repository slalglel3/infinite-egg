import roadManifestRaw from '../assets/roads/roadManifest.json';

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

const roadManifest = roadManifestRaw as unknown as RoadManifest;

const roadAssetUrls = import.meta.glob<string>('../assets/roads/*.webp', {
  eager: true,
  import: 'default',
});

/**
 * Loads, indexes, and caches road WebP textures (including lazily mirrored offscreen canvases).
 */
export class RoadTextureStore {
  private readonly manifest: RoadManifest;
  private readonly rawUrlByFile = new Map<string, string>();
  private readonly rawImages = new Map<string, HTMLImageElement>();
  private readonly mirroredCanvases = new Map<string, HTMLCanvasElement>();

  constructor(manifest: RoadManifest = roadManifest, assetUrls: Record<string, string> = roadAssetUrls) {
    this.manifest = manifest;
    for (const [globPath, url] of Object.entries(assetUrls)) {
      const fileName = globPath.split('/').pop();
      if (fileName) {
        this.rawUrlByFile.set(fileName, url);
      }
    }
    this.preloadAllImages();
  }

  public getManifest(): RoadManifest {
    return this.manifest;
  }

  public preloadAllImages(): void {
    for (const [fileName, url] of this.rawUrlByFile.entries()) {
      if (this.rawImages.has(fileName)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      this.rawImages.set(fileName, img);
    }
  }

  public isReady(): boolean {
    if (this.rawImages.size === 0) return false;
    for (const img of this.rawImages.values()) {
      if (!img.complete || img.naturalWidth <= 0) {
        return false;
      }
    }
    return true;
  }

  public getTextureSource(file: string, mirror: boolean): CanvasImageSource | null {
    const img = this.rawImages.get(file);
    if (!img || !img.complete || img.naturalWidth <= 0) {
      return null;
    }
    if (!mirror) {
      return img;
    }
    const cacheKey = `mirror:${file}`;
    let mirrored = this.mirroredCanvases.get(cacheKey);
    if (!mirrored) {
      mirrored = document.createElement('canvas');
      mirrored.width = img.naturalWidth;
      mirrored.height = img.naturalHeight;
      const octx = mirrored.getContext('2d');
      if (!octx) return img;
      octx.translate(mirrored.width, 0);
      octx.scale(-1, 1);
      octx.drawImage(img, 0, 0);
      this.mirroredCanvases.set(cacheKey, mirrored);
    }
    return mirrored;
  }
}
