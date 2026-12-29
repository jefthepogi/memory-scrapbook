// The "All pages" panel: thumbnails, plus a floating toolbar to reorder and delete.
import { ArrowLeft, ArrowRight, BookOpen, Trash2 } from 'lucide'
import { button, h } from './dom'

interface Options {
  files: string[]
  urls: string[]
  canEdit: boolean
  open: (page: number) => void
  reorder: (files: string[]) => Promise<void>
  remove: (file: string) => Promise<void>
}

export function organizer({ files, urls, canEdit, open, reorder, remove }: Options): HTMLElement {
  let selected = -1, busy = false
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    busy = true
    try { await action() } catch (err) { alert((err as Error).message) }
    busy = false
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= files.length || from === to) return
    const next = [...files]
    next.splice(to, 0, ...next.splice(from, 1))
    run(() => reorder(next))
  }
  const tools = [
    button('Open', () => open(selected), '', BookOpen),
    button('Earlier', () => move(selected, selected - 1), '', ArrowLeft),
    button('Later', () => move(selected, selected + 1), '', ArrowRight),
    button('Delete', () => { if (confirm(`Delete page ${selected + 1}? It moves to the library’s .trash folder.`)) run(() => remove(files[selected])) }, 'danger', Trash2),
  ]
  const enable = () => tools.forEach((t) => (t.disabled = selected < 0))
  const thumbs = urls.map((src, i) => {
    const thumb: HTMLButtonElement = h('button', { type: 'button', draggable: canEdit, onclick: () => {
      if (!canEdit) return open(i)
      selected = i
      thumbs.forEach((t, j) => t.setAttribute('aria-pressed', String(i === j)))
      enable()
    } }, h('img', { src, alt: `Page ${i + 1}`, loading: 'lazy' }), String(i + 1))
    thumb.ondragstart = (e) => e.dataTransfer?.setData('text/plain', String(i))
    thumb.ondragover = (e) => { if (canEdit) e.preventDefault() }
    thumb.ondrop = (e) => {
      e.preventDefault()
      const from = e.dataTransfer?.getData('text/plain')
      if (from) move(Number(from), i)
    }
    return thumb
  })
  enable()
  return h('nav', { className: 'thumbs', hidden: true },
    ...(canEdit ? [h('div', { className: 'toolbar', role: 'toolbar' }, ...tools)] : []),
    h('div', { className: 'grid' }, ...thumbs))
}
