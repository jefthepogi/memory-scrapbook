import { PageFlip } from 'page-flip'
import { smooth, center } from './flip.js'
import './style.css'

const RATIOS = { portrait: 5 / 7, landscape: 7 / 5, square: 1 }
const app = document.querySelector('#app')
let server = localStorage.server ?? import.meta.env.VITE_API_BASE ?? (location.hostname.endsWith('.vercel.app') ? 'http://localhost:8787' : '')
let books = [], role = 0, cleanup
const key = () => localStorage.getItem(`key:${server}`) ?? ''

const h = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...kids)
  return el
}
const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className })

async function api(path, method = 'GET', body) {
  const res = await fetch(server + path, { method, body, headers: { Authorization: `Bearer ${key()}` } })
  if (!res.ok) throw Object.assign(new Error(await res.text()), { status: res.status })
  return (res.headers.get('Content-Type') ?? '').includes('json') ? res.json() : true
}

async function share(object, label) {
  const relation = h('select', { ariaLabel: 'Access' }, h('option', { value: 'viewer', textContent: 'Can view' }), h('option', { value: 'editor', textContent: 'Can edit' }))
  const link = h('input', { readOnly: true, ariaLabel: 'Invite link' })
  const create = async () => {
    const { code } = await api('/api/invites', 'POST', JSON.stringify({ relation: relation.value, object }))
    const q = new URLSearchParams({ join: code, server: new URL(server || '/', location.href).origin })
    link.value = `${location.origin}${location.pathname}#${q}`
    link.select()
    navigator.clipboard?.writeText(link.value)
  }
  const members = (await api('/api/members')).filter((m) => m.object === object).map((m) => {
    const row = h('div', {}, `${m.name} (${m.relation}) `, button('Remove from library', async () => { await api(`/api/members/${m.user}`, 'DELETE'); row.remove() }))
    return row
  })
  const dialog = h('dialog', { onclose: () => dialog.remove() })
  dialog.append(h('form', {}, h('strong', { textContent: `Share ${label}` }), relation, button('Copy invite link', create), link,
    h('small', { textContent: /localhost|127\.0\.0\.1/.test(server || location.host) ? 'This address only works on this computer. See docs/setup.md to share with others.' : 'Each link works once, for 7 days.' }),
    ...members, button('Close', () => dialog.close())))
  document.body.append(dialog)
  dialog.showModal()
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
      await api(`/api/books${book.id ? `/${encodeURIComponent(book.id)}` : ''}`, book.id ? 'PUT' : 'POST', body)
      dialog.close()
      load()
    } catch (err) { alert(err.message) }
  }
  dialog.append(h('form', { onsubmit: save }, title, color, ratio,
    button('Cancel', () => dialog.close()), h('button', { textContent: 'Save' })))
  document.body.append(dialog)
  dialog.showModal()
}

function shelf() {
  app.replaceChildren(
    h('header', {}, h('h1', { textContent: 'Memory scrapbook' }), ...(role >= 2 ? [button('New journal', () => edit())] : []), ...(role === 3 ? [button('Share workspace', () => share('workspace', 'workspace'))] : [])),
    h('div', { className: 'shelf' }, ...books.map((b) => {
      const cover = h('a', { href: `#${encodeURIComponent(b.id)}`, className: 'cover', ariaLabel: `Open ${b.title}` })
      cover.style.backgroundColor = b.color
      if (b.pages?.[0]) cover.append(h('img', { src: server + b.pages[0], alt: '' }))
      return h('figure', {}, cover, h('figcaption', {}, b.title, ...(b.role >= 2 ? [button('Edit', () => edit(b))] : [])))
    })))
}

function reader(book, start) {
  const pages = book.pages ?? []
  const clamp = (i) => Math.max(0, Math.min(i, pages.length - 1))
  let page = clamp(start), flip, timer
  const stage = h('div', { className: 'stage' })
  const slider = h('input', { type: 'range', min: 0, max: Math.max(pages.length - 1, 0), ariaLabel: 'Page', oninput: () => { flip?.turnToPage(+slider.value); show(+slider.value); flip?.center() } })
  const count = h('output')
  const show = (i) => {
    page = i
    slider.value = i
    count.value = pages.length ? `${i + 1} of ${pages.length}` : ''
    history.replaceState(null, '', `#${encodeURIComponent(book.id)}/${i + 1}`)
  }
  const thumbs = h('nav', { className: 'thumbs', hidden: true }, ...pages.map((src, i) => {
    const b = button('', () => { flip.turnToPage(i); show(i); flip.center(); thumbs.hidden = true })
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
    flip = new PageFlip(el, { width, height, showCover: true, usePortrait: sides === 1, maxShadowOpacity: 0.5, flippingTime: 900, startPage: page })
    flip.loadFromHTML(pages.map((src) => h('div', { className: 'page' }, h('img', { src: server + src, alt: '' }))))
    smooth(flip)
    center(flip, el, sides === 2 ? width : 0)
    flip.on('flip', (e) => show(e.data))
  }
  const files = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => {
    try {
      for (const f of files.files) await api(`/api/books/${encodeURIComponent(book.id)}/pages`, 'POST', f)
    } catch (err) { alert(err.message) }
    load()
  } })
  app.replaceChildren(
    h('header', {}, h('a', { href: '#', textContent: 'All journals' }), h('h1', { textContent: book.title }), ...(book.role >= 2 ? [button('Add photos', () => files.click()), files] : []), ...(role === 3 ? [button('Share', () => share(`journal:${book.id}`, book.title))] : [])),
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

// Handles the owner link and invite links, then removes the secret from the address bar.
async function accept() {
  const q = new URLSearchParams(location.hash.slice(1))
  if (!q.has('key') && !q.has('join')) return
  history.replaceState(null, '', location.pathname)
  if (q.has('key')) return localStorage.setItem(`key:${server}`, q.get('key'))
  const target = q.get('server') === location.origin ? '' : q.get('server')
  if (target && target !== server && !confirm(`Connect to the library at ${target}?`)) return
  server = localStorage.server = target ?? ''
  const name = prompt('Your name, so the owner knows who joined')
  if (!name) return
  try {
    const res = await api('/api/join', 'POST', JSON.stringify({ code: q.get('join'), name }))
    localStorage.setItem(`key:${server}`, res.key)
  } catch (err) { alert(err.message) }
}

async function load() {
  try {
    await accept()
    ;({ books, role } = await api('/api/books'))
    route()
  } catch (err) {
    const url = h('input', { value: server || location.origin, ariaLabel: 'Server address' })
    app.replaceChildren(h('p', { textContent: err.status === 401 ? 'Open the owner link printed by the server, or an invite link.' : 'Can’t reach your library. Start the scrapbook server, then connect.' }), url,
      button('Connect', () => { server = localStorage.server = url.value.replace(/\/+$/, ''); load() }))
  }
}
addEventListener('hashchange', () => /^#(key|join)=/.test(location.hash) ? load() : route())
load()
