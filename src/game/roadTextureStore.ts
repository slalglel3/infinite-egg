const roadAssetUrls = import.meta.glob<string>('../assets/roads/*.webp', {
  eager: true,
  import: 'default',
});

/**
 * 도로 WebP 텍스처 로딩 및 미러링 오프스크린 캔버스 캐시를 담당하는 저장소.
 */
export class RoadTextureStore {
  private readonly rawUrlByFile = new Map<string, string>();
  private readonly rawImages = new Map<string, HTMLImageElement>();
  private readonly mirroredCanvases = new Map<string, HTMLCanvasElement>();

  constructor(assetUrls: Record<string, string> = roadAssetUrls) {
    for (const [globPath, url] of Object.entries(assetUrls)) {
      const fileName = globPath.split('/').pop();
      if (fileName) {
        this.rawUrlByFile.set(fileName, url);
      }
    }
    this.preloadAllImages();
  }

  private preloadAllImages(): void {
    if (typeof Image === 'undefined') {
      return;
    }
    for (const [fileName, url] of this.rawUrlByFile.entries()) {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      this.rawImages.set(fileName, img);
    }
  }

  public getAssetCount(): number {
    return this.rawUrlByFile.size;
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
      if (typeof document === 'undefined') {
        return img;
      }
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

  public clearMirroredCache(): void {
    this.mirroredCanvases.clear();
  }
}
