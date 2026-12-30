/**
 * The tiles which block the vision: a function which tells if a tile is a wall, or the rows of the map, where any value which
 * is not `0`, `false` or empty is a wall.
 */
export type FogObstacles = ((tileX: number, tileY: number) => unknown) | ArrayLike<ArrayLike<unknown>>;

const UNKNOWN = 0;
const OPEN = 1;
const WALL = 2;

/** Tells what is seen from a point, in a map where some tiles block the vision. */
export class FogWalls {
  #obstacles: FogObstacles | undefined;
  #tileSize = 1;
  #columns = 0;
  #rows = 0;
  /** What is known of each tile. `obstacles` is asked once for each tile, and only for the ones which are near a source. */
  #tiles = new Uint8Array(0);

  /** Forgets the walls, which can have changed, such as a door. Returns whether there are obstacles. */
  reset(obstacles: unknown, tileSize: number, mapWidth: number, mapHeight: number): boolean {
    this.#obstacles =
      typeof obstacles === "function" || (obstacles && typeof obstacles === "object") ? (obstacles as FogObstacles) : undefined;
    if (!this.#obstacles) return false;
    this.#tileSize = tileSize;
    this.#columns = Math.ceil(mapWidth / tileSize);
    this.#rows = Math.ceil(mapHeight / tileSize);
    const count = this.#columns * this.#rows;
    if (this.#tiles.length === count) this.#tiles.fill(UNKNOWN);
    else this.#tiles = new Uint8Array(count);
    return true;
  }

  /** There is no wall outside of the map. */
  isWall(tileX: number, tileY: number): boolean {
    if (tileX < 0 || tileY < 0 || tileX >= this.#columns || tileY >= this.#rows) return false;
    const index = tileY * this.#columns + tileX;
    if (this.#tiles[index] === UNKNOWN) {
      const obstacles = this.#obstacles!;
      const value = typeof obstacles === "function" ? obstacles(tileX, tileY) : obstacles[tileY]?.[tileX];
      this.#tiles[index] = value ? WALL : OPEN;
    }
    return this.#tiles[index] === WALL;
  }

  /**
   * Whether a point is seen from another one. A wall is seen when the side of the wall turned to the source is seen: otherwise,
   * each tile of a long wall would hide the next one.
   */
  isSeen(fromX: number, fromY: number, x: number, y: number): boolean {
    const size = this.#tileSize;
    const tileX = Math.floor(x / size);
    const tileY = Math.floor(y / size);
    const fromTileX = Math.floor(fromX / size);
    const fromTileY = Math.floor(fromY / size);
    if (!this.isWall(tileX, tileY)) return this.#isClear(fromX, fromY, x, y);

    const stepX = Math.sign(fromTileX - tileX);
    const stepY = Math.sign(fromTileY - tileY);
    // The source is in this wall
    if (stepX === 0 && stepY === 0) return true;
    // Points just before the sides of the tile, on the side of the source
    const sideX = stepX > 0 ? (tileX + 1) * size + 0.01 : tileX * size - 0.01;
    const sideY = stepY > 0 ? (tileY + 1) * size + 0.01 : tileY * size - 0.01;
    const openX = stepX !== 0 && !this.isWall(tileX + stepX, tileY);
    const openY = stepY !== 0 && !this.isWall(tileX, tileY + stepY);
    if (openX && this.#isClear(fromX, fromY, sideX, y)) return true;
    if (openY && this.#isClear(fromX, fromY, x, sideY)) return true;
    // The corner of a room only touches it by its angle
    return (
      stepX !== 0 && stepY !== 0 && !openX && !openY &&
      !this.isWall(tileX + stepX, tileY + stepY) &&
      this.#isClear(fromX, fromY, sideX, sideY)
    );
  }

  /** Whether no wall is on the line between two points. The tile of the source never blocks it. */
  #isClear(fromX: number, fromY: number, toX: number, toY: number): boolean {
    const size = this.#tileSize;
    let tileX = Math.floor(fromX / size);
    let tileY = Math.floor(fromY / size);
    const endX = Math.floor(toX / size);
    const endY = Math.floor(toY / size);
    const dx = toX - fromX;
    const dy = toY - fromY;
    const stepX = Math.sign(endX - tileX);
    const stepY = Math.sign(endY - tileY);
    // Part of the line, from 0 to 1, at which it enters the next column and the next row
    let nextX = stepX === 0 ? Infinity : ((tileX + (stepX > 0 ? 1 : 0)) * size - fromX) / dx;
    let nextY = stepY === 0 ? Infinity : ((tileY + (stepY > 0 ? 1 : 0)) * size - fromY) / dy;
    const widthX = stepX === 0 ? Infinity : size / Math.abs(dx);
    const widthY = stepY === 0 ? Infinity : size / Math.abs(dy);

    let left = Math.abs(endX - tileX) + Math.abs(endY - tileY);
    while (left > 0) {
      // A line which goes exactly through an angle is stopped only by walls on both sides
      if (tileX !== endX && tileY !== endY && Math.abs(nextX - nextY) < 1e-9) {
        if (this.isWall(tileX + stepX, tileY) && this.isWall(tileX, tileY + stepY)) return false;
        tileX += stepX;
        tileY += stepY;
        nextX += widthX;
        nextY += widthY;
        left -= 2;
      } else if (tileY === endY || (tileX !== endX && nextX < nextY)) {
        tileX += stepX;
        nextX += widthX;
        left--;
      } else {
        tileY += stepY;
        nextY += widthY;
        left--;
      }
      if (this.isWall(tileX, tileY)) return false;
    }
    return true;
  }
}
