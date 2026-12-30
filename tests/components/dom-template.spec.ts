import { beforeEach, describe, expect, test } from 'vitest'
import * as CanvasEngine from 'canvasengine'
import { mount, signal } from 'canvasengine'
import { compile } from '../../packages/compiler/browser'
import { toFactory } from '../../packages/compiler/src/to-factory'
import { TestBed } from '../../packages/core/testing'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** Compiles a template, which reads its variables in `scope`, and displays it */
const render = async (template: string, scope: Record<string, any> = {}) => {
    const { code } = compile(`<Container>${template}</Container>
<script>
import { ${Object.keys(scope).join(', ')} } from 'scope'
</script>`)
    const factory = toFactory(code, { external: { canvasengine: 'host.canvasengine', scope: 'host.scope' } })
    const component = new Function(factory.replace('export default', 'return'))()({ canvasengine: CanvasEngine, scope }).default
    const container = await TestBed.createComponent(component)
    await settle()
    const domContainer = container.props.children.find((child: any) => child.tag === 'DOMContainer')
    return { container, dom: domContainer.componentInstance.element as HTMLElement }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('HTML of a compiled template', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="root"></div>'
    })

    test('calls the focus and blur handlers of an input', async () => {
        const calls: string[] = []
        const { dom } = await render(
            `<DOMContainer><input class="name" focus={() => say("focus")} blur={() => say("blur")} /></DOMContainer>`,
            { say: (name: string) => calls.push(name) }
        )
        const input = dom.querySelector('input')!

        input.dispatchEvent(new FocusEvent('focus'))
        input.dispatchEvent(new FocusEvent('blur'))

        expect(calls).toEqual(['focus', 'blur'])
    })

    test('puts an svg in its HTML parent, and mounts what comes next', async () => {
        const { container, dom } = await render(`
            <DOMContainer>
                <button><svg width="16" height="16"><rect width="16" height="16" /></svg> Play</button>
                <p>After</p>
            </DOMContainer>
            <Text text="Next" />
        `)
        const button = dom.querySelector('button')!

        expect([...button.childNodes].map((node) => node.nodeName)).toEqual(['svg', '#text'])
        expect(button.textContent).toBe('Play')
        expect(dom.querySelector('p')?.textContent).toBe('After')
        expect((container.componentInstance as any).children.map((child: any) => child.text).filter(Boolean)).toEqual(['Next'])
    })

    test.each(['rect', 'circle', 'ellipse', 'path', 'text', 'image'])('creates <%s> in the SVG namespace', async (tag) => {
        const { dom } = await render(`<DOMContainer><svg viewBox="0 0 16 16"><g><${tag} id="shape" /></g></svg></DOMContainer>`)
        const svg = dom.querySelector('svg')!

        expect(svg.namespaceURI).toBe(SVG_NAMESPACE)
        expect(svg.getAttribute('viewBox')).toBe('0 0 16 16')
        expect(svg.querySelector('#shape')?.tagName).toBe(tag)
        expect(svg.querySelector('#shape')?.namespaceURI).toBe(SVG_NAMESPACE)
    })

    test.each([false, true])('adds and removes an svg with its condition (at first: %s)', async (isOpenAtFirst) => {
        const isOpen = signal(isOpenAtFirst)
        const { dom } = await render(
            `<DOMContainer><button>@if (isOpen) { <svg><path d="M0 0L9 9" /></svg> }</button></DOMContainer>`,
            { isOpen }
        )
        expect(dom.querySelectorAll('svg')).toHaveLength(isOpenAtFirst ? 1 : 0)

        for (let i = 0; i < 3; i++) {
            isOpen.set(!isOpen())
            await settle()
            expect(dom.querySelectorAll('svg')).toHaveLength(isOpen() ? 1 : 0)
        }
    })

    test('runs the mount hook of a component made of an svg', async () => {
        const mounted: string[] = []
        const Icon = () => {
            mount((element) => { mounted.push(element.tag) })
            return CanvasEngine.h(CanvasEngine.Svg, { content: '<svg><circle r="4" /></svg>' })
        }
        const { dom } = await render(`<DOMContainer><button><Icon /></button></DOMContainer>`, { Icon })

        expect(dom.querySelectorAll('button > svg > circle')).toHaveLength(1)
        expect(mounted).toEqual(['DOMElement'])
    })

    test('still draws with PixiJS an svg which is not in a DOMContainer', async () => {
        const { container, dom } = await render(`<DOMContainer><p>Page</p></DOMContainer><svg><rect width="16" height="16" /></svg>`)

        expect(dom.querySelector('svg')).toBeNull()
        expect(container.props.children[1].tag).toBe('Graphics')
    })
})
