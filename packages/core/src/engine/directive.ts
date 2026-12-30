import { Element } from "./reactive"

export const directives: { [key: string]: any } = {}

export abstract class Directive {
    abstract onDestroy(element: Element<any>);
    abstract onInit(element:  Element<any>);
    abstract onMount(element: Element<any>);
    abstract onUpdate(props: any, element: Element<any>);
    /** A signal inside the object given to the directive has changed. `element.props` already has its value. */
    onNestedUpdate?(element: Element<any>): void;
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
