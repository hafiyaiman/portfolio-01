import { Source, type Texture } from "three";

async function readTexture(url: string, signal: AbortSignal, flipY: boolean) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Texture download failed: ${response.status}`);
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
    imageOrientation: flipY ? "flipY" : "none",
  });
}

/** Keeps the shader and sampler stable while replacing its pixels. Low detail
 * stays available while the high detail image downloads, or if it fails. */
export class StreamedTexture {
  readonly texture: Texture;
  private readonly fallback: Texture["source"];
  private readonly url: string;
  private readonly invalidate: () => void;
  private readonly load: typeof readTexture;
  private high: ImageBitmap | null = null;
  private pending: AbortController | null = null;
  private retryAt = 0;

  constructor(
    texture: Texture,
    url: string,
    invalidate: () => void,
    load = readTexture,
  ) {
    this.texture = texture;
    this.fallback = texture.source;
    this.url = url;
    this.invalidate = invalidate;
    this.load = load;
  }

  update(wanted: boolean) {
    if (!wanted) {
      this.pending?.abort();
      this.pending = null;
      if (this.high) {
        this.replace(this.fallback);
        this.high.close();
        this.high = null;
      }
      return;
    }
    if (this.high || this.pending || performance.now() < this.retryAt) return;
    const request = this.pending = new AbortController();
    this.load(this.url, request.signal, this.texture.flipY).then(image => {
      if (this.pending !== request) {
        image.close();
        return;
      }
      this.pending = null;
      this.high = image;
      this.replace(new Source(image));
    }, () => {
      if (this.pending !== request) return;
      this.pending = null;
      this.retryAt = performance.now() + 5000;
    });
  }

  private replace(source: Texture["source"]) {
    this.texture.dispose();
    this.texture.source = source;
    this.texture.needsUpdate = true;
    this.invalidate();
  }

  dispose() {
    this.update(false);
    this.texture.dispose();
  }
}

/** Only the performance page can force the old rendering behavior for comparisons. */
export function worldPerfFlag(flag: "noOcclusion" | "fullTextures") {
  if (typeof window === "undefined") return false;
  const search = new URLSearchParams(window.location.search);
  return search.has("perf") && search.has(flag);
}

export function streamAtlas(texture: Texture, directory: string, invalidate: () => void) {
  const file = texture.userData.highDetail;
  if (typeof file !== "string") return null;
  return new StreamedTexture(texture.clone(), directory + file, invalidate);
}
