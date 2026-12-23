import { describe, expect, it } from 'vitest'
import { Container, GlobalUniformSystem, Matrix, Point, updateRenderGroupTransforms } from 'pixi.js'
import { TilemapPipe } from '../../packages/tilemap/lib/index.mjs'

const createGlobalUniforms = () => new GlobalUniformSystem({
  renderTarget: { renderTarget: { size: [100, 100] }, projectionMatrix: new Matrix() }, renderPipes: {}, type: 1
} as any)

/** Runs the pipe and returns the matrix given to the shader. */
const execute = (globalUniforms: GlobalUniformSystem, transforms: { worldTransform: Matrix, groupTransform: Matrix }): Matrix => {
  const pipe = new TilemapPipe({ globalUniforms } as any, {
    pipe_uniforms: { uniforms: { u_proj_trans: new Matrix(), u_anim_frame: new Float32Array(2) }, update() {} },
    init() {}, execute() {}
  } as any)
  const { worldTransform, groupTransform } = transforms
  pipe.execute({ tilemap: { isRenderable: true, state: {}, tileAnim: [0, 0], worldTransform, groupTransform } as any } as any)
  return (pipe as any).adaptor.pipe_uniforms.uniforms.u_proj_trans
}

// Regression for #76: the pipe must use the current global uniform context, not the
// last entry of globalUniforms._activeUniforms (a per-frame pool, not a stack).
describe('TilemapPipe.execute with a nested filter pass', () => {
  it('uses the parent filter context after the nested pass was popped', () => {
    const globalUniforms = createGlobalUniforms()
    const projectionMatrix = new Matrix()
    globalUniforms.push({ projectionMatrix, worldTransformMatrix: new Matrix(), offset: new Point(153, 122) } as any)
    globalUniforms.push({ projectionMatrix, worldTransformMatrix: new Matrix(), offset: new Point(423, 524) } as any)
    globalUniforms.pop()

    const matrix = execute(globalUniforms, new Container())
    expect(matrix.tx).toBe(-153)
    expect(matrix.ty).toBe(-122)
  })
})

// The world of a Viewport is a render group: the camera must move the tiles once, not twice
describe('TilemapPipe.execute inside a render group', () => {
  it('applies the transform of the render group once', () => {
    const stage = new Container({ isRenderGroup: true })
    const world = new Container({ isRenderGroup: true, x: -100, y: -80, scale: 1.5 })
    const tilemap = new Container({ x: 200, y: 160 })
    stage.addChild(world)
    world.addChild(tilemap)
    updateRenderGroupTransforms(stage.renderGroup, true)

    const globalUniforms = createGlobalUniforms()
    globalUniforms.push({ projectionMatrix: new Matrix(), worldTransformMatrix: world.renderGroup.worldTransform, offset: new Point() } as any)

    // 200 * 1.5 - 100 and 160 * 1.5 - 80
    expect(execute(globalUniforms, tilemap)).toMatchObject({ a: 1.5, d: 1.5, tx: 200, ty: 160 })
  })
})
