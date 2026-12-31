import { describe, expect, test, vi } from 'vitest'
import { FederatedPointerEvent, Rectangle } from 'pixi.js'
import { Button, Container, Rect } from 'canvasengine'
import { TestBed } from '../../packages/core/testing'

type Pointer = { button: number; pointerType: 'mouse' | 'touch' | 'pen' }

const LEFT: Pointer = { button: 0, pointerType: 'mouse' }
const MIDDLE: Pointer = { button: 1, pointerType: 'mouse' }
const RIGHT: Pointer = { button: 2, pointerType: 'mouse' }
const FINGER: Pointer = { button: 0, pointerType: 'touch' }

/** Mounts the component, and sends pointers to it as PixiJS does: from the root, with its own mapping of the events. */
const mount = async (component: any, props: any) => {
    const element = await TestBed.createComponent(component, props)
    const instance = element.componentInstance as any
    instance.hitArea = new Rectangle(0, 0, 100, 40)
    const app = (TestBed as any).lastApp
    const boundary = app.renderer.events.rootBoundary
    boundary.rootTarget = app.stage

    const send = (type: 'pointerdown' | 'pointerup', { button, pointerType }: Pointer) => {
        const event = new FederatedPointerEvent(boundary)
        Object.assign(event, { type, button, pointerType, pointerId: 1 })
        event.global.copyFrom(instance.toGlobal({ x: 10, y: 10 }))
        boundary.mapEvent(event)
    }
    const press = (pointer: Pointer) => {
        send('pointerdown', pointer)
        send('pointerup', pointer)
    }
    return { instance, send, press }
}

/** Handlers which write their name in `calls`. */
const record = (...names: string[]) => {
    const calls: string[] = []
    const handlers = Object.fromEntries(names.map((name) => [name, () => { calls.push(name) }]))
    return { calls, handlers }
}

describe('click', () => {
    test('is not called by the right button of the mouse', async () => {
        const { calls, handlers } = record('click', 'rightdown', 'rightclick')
        const { press } = await mount(Rect, { width: 100, height: 40, color: 'red', ...handlers })
        press(RIGHT)
        expect(calls).toEqual(['rightdown', 'rightclick'])
    })

    test('is not called by the middle button of the mouse', async () => {
        const { calls, handlers } = record('click')
        const { press } = await mount(Container, handlers)
        press(MIDDLE)
        expect(calls).toEqual([])
    })

    test.each([['the left button', LEFT], ['a finger', FINGER]])('is called once by %s', async (_, pointer) => {
        const { calls, handlers } = record('click', 'rightclick')
        const { press } = await mount(Container, handlers)
        press(pointer)
        expect(calls).toEqual(['click'])
    })

    test('is called by the keyboard, whose event has no button', async () => {
        const { calls, handlers } = record('click')
        const { instance } = await mount(Container, handlers)
        instance.emit('pointertap', {})
        expect(calls).toEqual(['click'])
    })

    test('leaves every button to an explicit pointertap', async () => {
        const buttons: number[] = []
        const { press } = await mount(Container, {
            pointertap: (event: FederatedPointerEvent) => { buttons.push(event.button) },
        })
        for (const pointer of [LEFT, MIDDLE, RIGHT]) press(pointer)
        expect(buttons).toEqual([0, 1, 2])
    })
})

describe('Button', () => {
    const mountButton = async () => {
        const { calls, handlers } = record('click', 'pressDown', 'pressUp')
        const applyControl = vi.fn(async () => {})
        const button = await mount(Button, { ...handlers, controls: { applyControl }, controlName: 'jump' })
        return { ...button, calls, applyControl }
    }

    test.each([['right', RIGHT], ['middle', MIDDLE]])('is not pressed by the %s button of the mouse', async (_, pointer) => {
        const { press, calls, applyControl } = await mountButton()
        press(pointer)
        expect(calls).toEqual([])
        expect(applyControl).not.toHaveBeenCalled()
    })

    test.each([['the left button', LEFT], ['a finger', FINGER]])('is pressed once by %s', async (_, pointer) => {
        const { press, calls, applyControl } = await mountButton()
        press(pointer)
        expect(calls).toEqual(['pressDown', 'pressUp', 'click'])
        expect(applyControl.mock.calls).toEqual([['jump', true], ['jump', false]])
    })

    // The browser sends one pointerup for the buttons held together, with the last one lifted
    test('is released when the last button lifted is the right one', async () => {
        const { send, calls, applyControl } = await mountButton()
        send('pointerdown', LEFT)
        send('pointerup', RIGHT)
        expect(calls).toEqual(['pressDown', 'pressUp'])
        expect(applyControl.mock.calls).toEqual([['jump', true], ['jump', false]])
    })
})
