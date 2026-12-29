import { createElement, type IconNode } from 'lucide'

type Tags = HTMLElementTagNameMap
export function h<K extends keyof Tags>(tag: K, props: Partial<Tags[K]> = {}, ...kids: (Node | string)[]): Tags[K] {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...kids)
  return el
}

export function button(text: string, onclick: () => unknown, className = '', icon?: IconNode): HTMLButtonElement {
  const el = h('button', { type: 'button', onclick, className })
  if (icon) el.append(createElement(icon))
  el.append(text)
  return el
}
