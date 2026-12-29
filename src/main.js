import { PageFlip } from 'page-flip'
import './style.css'

const RATIOS = { portrait: 5 / 7, landscape: 7 / 5, square: 1 }
const app = document.querySelector('#app')
let server = localStorage.server ?? import.meta.env.VITE_API_BASE ?? (location.hostname.endsWith('.vercel.app') ? 'http://localhost:8787' : '')
let books = [], cleanup

const h = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...kids)
  return el
}
const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className })

async function send(path, method, body) {
  const token = sessionStorage.token || prompt('Token (printed by the scrapbook server)')
  if (!token) return false
  const res = await fetch(server + path, { method, body, headers: { 'X-Token': token } })
  if (!res.ok) {
    if (res.status === 401) sessionStorage.removeItem('token')
    throw new Error(await res.text())
  }
  sessionStorage.token = token
  return true
}

function edit(book = { title: 'New journal', color: '#2a9d8f', ratio: 'portrait' }) {
  const title = h('input', { value: book.title, required: true, ariaLabel: 'Title' })
  const color = h('input', { type: 'color', value: book.color, ariaLabel: 'Cover color' })
  const ratio = h('select', { ariaLabel: 'Page shape' }, ...Object.keys(RATIOS).map((r) => h('option', { textContent: r })))
  ratio.value = book.ratio
  const dialog = h('dialog', { onclose: () => dialog.remove() })
  const save = async (e) => {
    e.preventDefault()
    const body = JSON.stringify({ title: title.value, color: color.value, ratio: ratio.value })
    try {
      if (await send(`/api/books${book.id ? `/${encodeURIComponent(book.id)}` : ''}`, book.id ? 'PUT' : 'POST', body)) { dialog.close(); load() }
    } catch (err) { alert(err.message) }
  }
  dialog.append(h('form', { onsubmit: save }, title, color, ratio,
    button('Cancel', () => dialog.close()), h('button', { textContent: 'Save' })))
  document.body.append(dialog)
  dialog.showModal()
}

function shelf() {
  app.replaceChildren(
    h('header', {}, h('h1', { textContent: 'Memory scrapbook' }), button('New journal', () => edit())),
    h('div', { className: 'shelf' }, ...books.map((b) => {
      const cover = h('a', { href: `#${encodeURIComponent(b.id)}`, className: 'cover', ariaLabel: `Open ${b.title}` })
      cover.style.backgroundColor = b.color
      if (b.pages?.[0]) cover.append(h('img', { src: server + b.pages[0], alt: '' }))
      return h('figure', {}, cover, h('figcaption', {}, b.title, button('Edit', () => edit(b))))
    })))
}

function reader(book, start) {
  const pages = book.pages ?? []
  const clamp = (i) => Math.max(0, Math.min(i, pages.length - 1))
  let page = clamp(start), flip, timer
  const stage = h('div', { className: 'stage' })
  const slider = h('input', { type: 'range', min: 0, max: Math.max(pages.length - 1, 0), ariaLabel: 'Page', oninput: () => { flip?.turnToPage(+slider.value); show(+slider.value) } })
  const count = h('output')
  const show = (i) => {
    page = i
    slider.value = i
    count.value = pages.length ? `${i + 1} of ${pages.length}` : ''
    history.replaceState(null, '', `#${encodeURIComponent(book.id)}/${i + 1}`)
  }
  const thumbs = h('nav', { className: 'thumbs', hidden: true }, ...pages.map((src, i) => {
    const b = button('', () => { flip.turnToPage(i); show(i); thumbs.hidden = true })
    b.append(h('img', { src: server + src, alt: `Page ${i + 1}`, loading: 'lazy' }))
    return b
  }))
  const draw = () => {
    flip?.destroy()
    flip = null
    stage.replaceChildren()
    if (!pages.length) return stage.append(h('p', { textContent: 'No pages yet. Add photos, or copy images into this journal’s folder and reload.' }))
    const r = RATIOS[book.ratio] ?? RATIOS.portrait
    const sides = stage.clientWidth < 700 ? 1 : 2
    const height = Math.floor(Math.min(stage.clientHeight, stage.clientWidth / sides / r))
    const width = Math.floor(height * r)
    const el = h('div')
    el.style.width = `${width * sides}px`
    stage.append(el)
    flip = new PageFlip(el, { width, height, showCover: true, usePortrait: sides === 1, maxShadowOpacity: 0.3, startPage: page })
    flip.loadFromHTML(pages.map((src) => h('div', { className: 'page' }, h('img', { src: server + src, alt: '' }))))
    flip.on('flip', (e) => show(e.data))
  }
  const files = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => {
    try {
      for (const f of files.files) if (!await send(`/api/books/${encodeURIComponent(book.id)}/pages`, 'POST', f)) return
    } catch (err) { alert(err.message) }
    load()
  } })
  app.replaceChildren(
    h('header', {}, h('a', { href: '#', textContent: 'All journals' }), h('h1', { textContent: book.title }), button('Add photos', () => files.click()), files),
    stage, thumbs,
    h('footer', {}, button('Previous', () => flip?.flipPrev()), slider, count, button('Next', () => flip?.flipNext()),
      button('All pages', () => { thumbs.hidden = !thumbs.hidden }),
      button('Full screen', () => document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen?.())))
  const keys = (e) => {
    if (e.target.matches('input')) return
    if (e.key === 'ArrowLeft') flip?.flipPrev()
    if (e.key === 'ArrowRight') flip?.flipNext()
  }
  const resize = () => { clearTimeout(timer); timer = setTimeout(draw, 150) }
  addEventListener('keydown', keys)
  addEventListener('resize', resize)
  show(page)
  draw()
  return () => { removeEventListener('keydown', keys); removeEventListener('resize', resize); clearTimeout(timer); flip?.destroy() }
}

function route() {
  cleanup?.()
  cleanup = null
  const [id, page] = location.hash.slice(1).split('/')
  const book = books.find((b) => encodeURIComponent(b.id) === id)
  if (book) cleanup = reader(book, (+page || 1) - 1)
  else shelf()
}

async function load() {
  try {
    const res = await fetch(`${server}/api/books`)
    if (!res.ok) throw new Error(res.statusText)
    books = await res.json()
    route()
  } catch {
    const url = h('input', { value: server || 'http://localhost:8787', ariaLabel: 'Server address' })
    app.replaceChildren(h('p', { textContent: 'Can’t reach your library. Start the scrapbook server, then connect.' }), url,
      button('Connect', () => { server = localStorage.server = url.value.replace(/\/+$/, ''); load() }))
  }
}
addEventListener('hashchange', route)
load()
