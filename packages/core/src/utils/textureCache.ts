import type { CacheAsTextureOptions, Container, RenderGroup } from "pixi.js";
import type { GlobalAssetLoader } from "./GlobalAssetLoader";

/** True when Pixi has something new to draw in this group. Moving the container itself is not a change. */
function hasChanged(group: RenderGroup): boolean {
  if (group.structureDidChange || group.childrenRenderablesToUpdate.index > 0) return true;
  for (const depth in group.childrenToUpdate) {
    if (group.childrenToUpdate[depth].index > 0) return true;
  }
  // Pixi does not visit the groups of a cached content: their changes stay there until the next drawing
  return group.renderGroupChildren.some(hasChanged);
}

/**
 * Keeps the image of a container (`cacheAsTexture` of Pixi) up to date. Pixi never draws it again by itself: an image loaded
 * after the first frame would be missing.
 */
export class TextureCache {
  private enabled = false;
  private key: unknown;
  private hasKey = false;
  private scheduled = false;
  private loading = false;
  private stopLoader: (() => void) | undefined;

  constructor(
    private readonly container: Container,
    loader?: GlobalAssetLoader,
  ) {
    // With a key, only the images which arrive late draw the texture again
    this.stopLoader = loader?.onProgress(() => {
      this.loading = true;
    });
  }

  update(options: boolean | CacheAsTextureOptions | undefined, key: unknown) {
    const keyChanged = key !== this.key;
    this.key = key;
    this.hasKey = key !== undefined;
    if (!options) {
      if (this.enabled) this.disable();
      return;
    }
    if (this.enabled && keyChanged && this.sameOptions(options)) {
      this.container.updateCacheTexture();
      return;
    }
    this.options = options;
    this.enabled = true;
    this.container.cacheAsTexture(options);
    this.container.onRender = () => this.check();
  }

  destroy() {
    this.stopLoader?.();
    if (!this.container.destroyed) this.container.onRender = null as any;
    this.enabled = false;
  }

  private options: boolean | CacheAsTextureOptions | undefined;

  private sameOptions(options: boolean | CacheAsTextureOptions) {
    return JSON.stringify(options) === JSON.stringify(this.options);
  }

  private disable() {
    this.enabled = false;
    this.container.onRender = null as any;
    this.container.cacheAsTexture(false);
  }

  /** Runs during the rendering, before Pixi clears its lists of changes. */
  private check() {
    const group = this.container.renderGroup;
    if (!group || this.scheduled || group.textureNeedsUpdate) return;
    if (this.hasKey && !this.loading) return;
    if (!hasChanged(group)) return;
    this.loading = false;
    // The size of the texture is already chosen for this frame: draw it at the next one
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.enabled && !this.container.destroyed) this.container.updateCacheTexture();
    });
  }
}
