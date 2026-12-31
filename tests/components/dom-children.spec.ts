import { beforeEach, describe, expect, test } from 'vitest'
import * as CanvasEngine from 'canvasengine'
import { mount, signal } from 'canvasengine'
import { compile } from '../../packages/compiler/browser'
import { toFactory } from '../../packages/compiler/src/to-factory'
import { TestBed } from '../../packages/core/testing'

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

/** Compiles what a DOMContainer contains, which reads its variables in `scope`, and displays it */
const render = async (content: string, scope: Record<string, any> = {}) => {
    const { code } = compile(`<Container><DOMContainer>${content}</DOMContainer></Container>
<script>
import { ${Object.keys(scope).join(', ')} } from 'scope'
</script>`)
    const factory = toFactory(code, { external: { canvasengine: 'host.canvasengine', scope: 'host.scope' } })
    const component = new Function(factory.replace('export default', 'return'))()({ canvasengine: CanvasEngine, scope }).default
    const container = await TestBed.createComponent(component)
    await settle()
    return { container, dom: container.props.children[0].componentInstance.element as HTMLElement }
}

/** A component which tells when it is created, displayed and removed */
const createProbe = () => {
    const calls: string[] = []
    const Probe = () => {
        calls.push('create')
        mount(() => {
            calls.push('mount')
            return () => calls.push('unmount')
        })
        return CanvasEngine.h(CanvasEngine.DOMElement, { element: 'i' })
    }
    return { calls, Probe }
}

describe('what an HTML tag contains', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="root"></div>'
    })

    test.each([true, false])('mounts the content of a condition (true at first: %s)', async (isOpenAtFirst) => {
        const isOpen = signal(isOpenAtFirst)
        const name = signal('a')
        const { calls, Probe } = createProbe()
        const { dom } = await render(`<div>@if (isOpen) { <p><input value={name} /><Probe /></p> }</div>`, { isOpen, name, Probe })
        isOpen.set(true)
        await settle()
        expect(calls).toEqual(['create', 'mount'])
        expect(dom.querySelectorAll('input')).toHaveLength(1)

        const input = dom.querySelector('input')!
        input.value = 'b'
        input.dispatchEvent(new Event('input'))
        expect(name()).toBe('b')

        isOpen.set(false)
        await settle()
        expect(calls).toEqual(['create', 'mount', 'unmount'])
        expect(dom.querySelector('p')).toBeNull()

        isOpen.set(true)
        await settle()
        expect(calls).toEqual(['create', 'mount', 'unmount', 'create', 'mount'])
        expect(dom.querySelectorAll('p')).toHaveLength(1)
    })

    test('mounts the branch shown at first of an else', async () => {
        const isOpen = signal(false)
        const { calls, Probe } = createProbe()
        const { dom } = await render(`<div>@if (isOpen) { <b>yes</b> } @else { <Probe /> }</div>`, { isOpen, Probe })
        expect(calls).toEqual(['create', 'mount'])

        isOpen.set(true)
        await settle()
        expect(calls).toEqual(['create', 'mount', 'unmount'])
        expect(dom.innerHTML).toContain('<b>yes</b>')
        expect(dom.querySelector('i')).toBeNull()
    })

    test.each([
        ['a condition in a condition', `@if (yes) { @if (yes) { <Probe /> } }`],
        ['a loop', `@for (item of items) { <Probe /> }`],
        ['a condition in a loop', `@for (item of items) { @if (yes) { <Probe /> } }`],
        ['a loop in a condition', `@if (yes) { @for (item of items) { <Probe /> } }`],
    ])('mounts once the content of %s', async (_, content) => {
        const { calls, Probe } = createProbe()
        const { dom } = await render(`<div>${content}</div>`, { yes: signal(true), items: signal([1]), Probe })
        expect(dom.querySelectorAll('i')).toHaveLength(1)
        expect(calls).toEqual(['create', 'mount'])
    })

    test('puts the content of a condition at its place', async () => {
        const isOpen = signal(false)
        const isLast = signal(true)
        const { dom } = await render(`<div><a />@if (isOpen) { <b /> }<u />@if (isLast) { <s /> }</div>`, { isOpen, isLast })
        const tags = () => [...dom.querySelector('div')!.children].map((child) => child.tagName).join('')
        expect(tags()).toBe('AUS')

        isOpen.set(true)
        await settle()
        expect(tags()).toBe('ABUS')

        isLast.set(false)
        isOpen.set(false)
        await settle()
        expect(tags()).toBe('AU')
    })

    test('follows the conditions of the items of a loop', async () => {
        const createItem = (name: string) => ({ name, isOpen: signal(true) })
        const [a, b, c] = ['a', 'b', 'c'].map(createItem)
        const items = signal<any[]>([a, b])
        const { dom } = await render(
            `<div><u />@for (item of items) { @if (item.isOpen) { <i id={item.name} /> } }<s /></div>`,
            { items }
        )
        const names = () => [...dom.querySelector('div')!.children].map((child) => child.id || child.tagName).join('')
        expect(names()).toBe('UabS')

        items.set([c, a, b])
        await settle()
        expect(names()).toBe('UcabS')

        a.isOpen.set(false)
        await settle()
        expect(names()).toBe('UcbS')
        a.isOpen.set(true)
        await settle()
        expect(names()).toBe('UcabS')

        items.set([c, b])
        await settle()
        expect(names()).toBe('UcbS')

        // removed from the list: nobody listens to it anymore
        a.isOpen.set(false)
        a.isOpen.set(true)
        await settle()
        expect(names()).toBe('UcbS')
    })

    test('stops listening to its conditions when it is removed', async () => {
        const isShown = signal(true)
        const isOpen = signal(true)
        const { calls, Probe } = createProbe()
        const { dom } = await render(`@if (isShown) { <div>@if (isOpen) { <Probe /> }</div> }`, { isShown, isOpen, Probe })
        expect(calls).toEqual(['create', 'mount'])

        isShown.set(false)
        await settle()
        isOpen.set(false)
        isOpen.set(true)
        await settle()
        expect(calls).toEqual(['create', 'mount', 'unmount'])
        expect(dom.querySelector('i')).toBeNull()
    })

    test('shows an asynchronous component at its place', async () => {
        const { calls, Probe } = createProbe()
        const Later = async () => {
            await settle()
            return CanvasEngine.h(Probe)
        }
        const { dom } = await render(`<div><b /><Later /><u /></div>`, { Later })
        await settle()
        expect([...dom.querySelector('div')!.children].map((child) => child.tagName)).toEqual(['B', 'I', 'U'])
        expect(calls).toEqual(['create', 'mount'])
    })

    describe('Sprite', () => {
        test('shows it at its place, and follows its props', async () => {
            const width = signal(32)
            const { dom } = await render(`<div><b /><Sprite image="hero.png" width /><u /></div>`, { width })
            expect([...dom.querySelector('div')!.children].map((child) => child.tagName)).toEqual(['B', 'IMG', 'U'])

            const image = dom.querySelector('img')!
            expect(image.style.width).toBe('32px')
            width.set(64)
            await settle()
            expect(image.style.width).toBe('64px')
        })

        test.each([true, false])('adds and removes it with its condition (at first: %s)', async (isOpenAtFirst) => {
            const isOpen = signal(isOpenAtFirst)
            const { dom } = await render(`<div>@if (isOpen) { <Sprite image="hero.png" /> }</div>`, { isOpen })
            expect(dom.querySelectorAll('img')).toHaveLength(isOpenAtFirst ? 1 : 0)

            for (let i = 0; i < 3; i++) {
                isOpen.set(!isOpen())
                await settle()
                expect(dom.querySelectorAll('img')).toHaveLength(isOpen() ? 1 : 0)
            }
        })

        test.each(['<Hero />', '<div><Hero /></div>'])('runs the mount hook of a component made of a Sprite: %s', async (content) => {
            const calls: string[] = []
            const isOpen = signal(true)
            const Hero = () => {
                mount((element) => {
                    calls.push(element.tag)
                    return () => calls.push('unmount')
                })
                return CanvasEngine.h(CanvasEngine.Sprite, { image: 'hero.png' })
            }
            const { dom } = await render(`@if (isOpen) { ${content} }`, { Hero, isOpen })
            expect(dom.querySelectorAll('img')).toHaveLength(1)
            expect(calls).toEqual(['DOMSprite'])

            isOpen.set(false)
            await settle()
            expect(calls).toEqual(['DOMSprite', 'unmount'])
        })
    })
})
