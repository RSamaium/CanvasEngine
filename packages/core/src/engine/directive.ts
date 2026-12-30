import { Element } from "./reactive"

export const directives: { [key: string]: any } = {}

export abstract class Directive {
    abstract onDestroy(element: Element<any>);
    abstract onInit(element:  Element<any>);
    abstract onMount(element: Element<any>);
    /**
     * Called when the value given to the directive changes.
     *
     * @param props - The whole value of the directive
     * @param element - The element which has the directive
     * @param changed - The path of the only property which changed, when its signal is inside the object:
     *                  `"playing"` for `sound={{ playing }}`, `"spatial.maxDistance"` for a deeper one
     */
    abstract onUpdate(props: any, element: Element<any>, changed?: string);
}

export function registerDirective(name: string, directive: any) {
    directives[name] = directive
}

export function applyDirective(element: Element<any>, directiveName: string) {
    if (!directives[directiveName]) {
        return null
    }
    const directive = new directives[directiveName]()
    directive.onInit?.(element)
    return directive
}
