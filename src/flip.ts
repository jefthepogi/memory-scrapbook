// WebGL2 renderer. The curl geometry and spring come from engine/flip (Blood → WASM).
const COLS = 48, ROWS = 24, FOCAL = 5
interface Engine {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, align: number): number
  mesh(progress: number, tilt: number, cols: number, rows: number, out: number, length: number): number
  spring(target: number, dt: number, state: number, length: number): number
}
let wasm: { e: Engine; meshPtr: number; statePtr: number } | undefined
async function engine() {
  if (wasm) return wasm
  const bytes = await (await fetch(`${import.meta.env.BASE_URL}flip.wasm`)).arrayBuffer()
  const e = (await WebAssembly.instantiate(bytes)).instance.exports as unknown as Engine
  e.__wasm_call_ctors()
  const meshPtr = e.blood_alloc((COLS + 1) * (ROWS + 1) * 12, 16) >>> 0
  const statePtr = e.blood_alloc(8, 16) >>> 0
  return (wasm = { e, meshPtr, statePtr })
}

const VS = `#version 300 es
in vec3 p; in vec2 uv; uniform vec2 size, origin; uniform float shift;
out vec2 t; out float k, x;
void main() {
  float s = ${FOCAL}.0 / (${FOCAL}.0 - p.y);
  float h = size.y - 2.0 * origin.y;
  vec2 px = vec2(origin.x + shift + p.x * s, origin.y + h * .5 + (uv.y * h - h * .5) * s);
  gl_Position = vec4(px.x / size.x * 2.0 - 1.0, 1.0 - px.y / size.y * 2.0, -p.y * .5, 1);
  t = uv; k = p.z; x = p.x;
}`
const FS = `#version 300 es
precision highp float;
in vec2 t; in float k, x; uniform sampler2D front, back; uniform float tip, lift, gutter;
out vec4 o;
void main() {
  vec3 c = (k >= 0.0 ? texture(front, t) : texture(back, vec2(1.0 - t.x, t.y))).rgb;
  c *= 1.0 - .3 * (1.0 - abs(k));
  c *= 1.0 - .3 * lift * exp(-abs(x - tip) * 6.0);
  c *= 1.0 - .2 * gutter * exp(-abs(x) * 22.0);
  o = vec4(c, 1);
}`

interface BookOptions { urls: string[]; width: number; height: number; sides: number; start: number; onPage: (page: number) => void }
interface Turn { k: number; pos: number; vel: number; target: number; tilt: number }

export function createBook(stage: HTMLElement, { urls, width, height, sides, start, onPage }: BookOptions) {
  const double = sides === 2, n = urls.length, pad = Math.ceil(height * 0.13), dpr = Math.min(devicePixelRatio, 2)
  const canvas = document.createElement('canvas')
  const cssW = width * sides + pad * 2, cssH = height + pad * 2
  canvas.width = cssW * dpr
  canvas.height = cssH * dpr
  canvas.style.cssText = `width:${cssW}px;height:${cssH}px;touch-action:pan-y;cursor:grab`
  stage.append(canvas)
  const context = canvas.getContext('webgl2', { antialias: true })
  if (!context) {
    canvas.replaceWith('This browser cannot draw the book (WebGL2 is unavailable).')
    return { next() {}, prev() {}, goto(_page: number) {}, destroy() {} }
  }
  const gl: WebGL2RenderingContext = context

  const program = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const u = Object.fromEntries(['size', 'origin', 'shift', 'front', 'back', 'tip', 'lift', 'gutter'].map((k) => [k, gl.getUniformLocation(program, k)]))
  const H = height / width
  gl.uniform2f(u.size, cssW / width, cssH / width)
  gl.uniform2f(u.origin, (pad + (double ? width : 0)) / width, pad / width)
  gl.uniform1i(u.back, 1)

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (const [name, count, offset] of [['p', 3, 0], ['uv', 2, 12]] as const) {
    const at = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, count, gl.FLOAT, false, 20, offset)
  }
  const index: number[] = []
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const a = r * (COLS + 1) + c, b = a + COLS + 1
    index.push(a, a + 1, b, a + 1, b + 1, b)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW)

  // Each photo is cover-cropped to the page shape once, then kept as a mipmapped texture.
  const cache = new Map<number, WebGLTexture>()
  const upload = (tex: WebGLTexture, source: TexImageSource) => {
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  const texture = (i: number): WebGLTexture => {
    const key = i >= 0 && i < n ? i : -1
    const cached = cache.get(key)
    if (cached) return cached
    const tex = gl.createTexture()!
    cache.set(key, tex)
    const paper = document.createElement('canvas')
    paper.width = Math.min(1600, Math.round(width * dpr))
    paper.height = Math.round(paper.width * H)
    const g = paper.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, paper.width, paper.height)
    upload(tex, paper)
    if (key >= 0) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        if (dead || cache.get(key) !== tex) return
        const s = Math.max(paper.width / img.width, paper.height / img.height)
        g.drawImage(img, (paper.width - img.width * s) / 2, (paper.height - img.height * s) / 2, img.width * s, img.height * s)
        upload(tex, paper)
        draw()
      }
      img.src = urls[key]
    }
    return tex
  }

  const last = double ? Math.floor(n / 2) : n - 1
  const spreadOf = (i: number) => Math.max(0, Math.min(last, double ? Math.ceil(i / 2) : i))
  const left = (k: number) => (double ? 2 * k - 1 : -1)
  const right = (k: number) => (double ? 2 * k : k)
  // Shift that centres a closed book.
  const offset = (k: number) => (!double ? 0 : left(k) < 0 ? -0.5 : right(k) >= n ? 0.5 : 0)
  let spread = spreadOf(start), turn = null as Turn | null, frame = 0, then = 0, dead = false

  const quad = (vertices: Float32Array, a: WebGLTexture, b: WebGLTexture, elements = false) => {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW)
    if (elements) gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0)
    else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const flat = (i: number, side: number) => {
    if (i < 0 || i >= n) return
    const x0 = side < 0 ? -1 : 0, x1 = x0 + 1
    const t = texture(i)
    quad(new Float32Array([x0, 0, 1, 0, 0, x1, 0, 1, 1, 0, x0, 0, 1, 0, 1, x1, 0, 1, 1, 1]), t, t)
  }

  function draw() {
    if (dead) return
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    // A turn always joins spread k (progress 0) to k + 1 (progress 1).
    const k = turn ? turn.k : spread
    const p = turn ? Math.max(0, Math.min(1, turn.pos)) : 0
    gl.uniform1f(u.shift, offset(k) + (turn ? (offset(k + 1) - offset(k)) * p : 0))
    gl.uniform1f(u.gutter, double ? 1 : 0)
    gl.uniform1f(u.lift, Math.sin(Math.PI * p))
    gl.uniform1f(u.tip, Math.cos(Math.PI * p))
    flat(left(k), -1)
    flat(turn ? right(k + 1) : right(k), 1)
    if (!turn) return
    const { e, meshPtr } = wasm!
    const size = (COLS + 1) * (ROWS + 1) * 3
    e.mesh(p, turn.tilt, COLS, ROWS, meshPtr, size)
    const m = new Float32Array(e.memory.buffer, meshPtr, size)
    const v = new Float32Array((size / 3) * 5)
    for (let i = 0; i < size / 3; i++) v.set([m[i * 3], m[i * 3 + 1], m[i * 3 + 2], (i % (COLS + 1)) / COLS, Math.floor(i / (COLS + 1)) / ROWS], i * 5)
    gl.enable(gl.DEPTH_TEST)
    gl.uniform1f(u.lift, 0)
    quad(v, texture(right(k)), texture(double ? left(k + 1) : -1), true)
  }

  const finish = () => {
    if (!turn) return
    spread = turn.k + (turn.target > 0.5 ? 1 : 0)
    turn = null
    cancelAnimationFrame(frame)
    frame = 0
    onPage(Math.max(0, double ? left(spread) : spread))
    draw()
  }
  const tick = (now: number) => {
    if (!turn) return
    const { e, statePtr } = wasm!
    const s = new Float32Array(e.memory.buffer, statePtr, 2)
    s.set([turn.pos, turn.vel])
    e.spring(turn.target, Math.min(0.033, (now - then) / 1000), statePtr, 2)
    then = now
    ;[turn.pos, turn.vel] = s
    if (Math.abs(turn.target - turn.pos) < 0.002 && Math.abs(turn.vel) < 0.05) return finish()
    draw()
    frame = requestAnimationFrame(tick)
  }
  const release = (target: number) => {
    if (!turn) return
    turn.target = target
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
    then = performance.now()
    frame = requestAnimationFrame(tick)
  }
  const begin = (dir: number, tilt: number) => {
    if (turn) finish()
    if (!wasm || (dir > 0 ? spread >= last : spread <= 0)) return false
    turn = { k: dir > 0 ? spread : spread - 1, pos: dir > 0 ? 0 : 1, vel: 0, target: 0, tilt }
    return true
  }
  const flip = (dir: number) => { if (begin(dir, 0.12)) release(dir > 0 ? 1 : 0) }

  let drag = null as { dir: number; tilt: number; x: number; moved: boolean; at?: number } | null
  canvas.onpointerdown = (ev) => {
    const rect = canvas.getBoundingClientRect()
    const x = ev.clientX - rect.left
    const dir = x > (double ? cssW / 2 + offset(spread) * width : cssW / 3) ? 1 : -1
    const tilt = (0.5 - (ev.clientY - rect.top) / cssH) * 0.35
    drag = { dir, tilt, x: ev.clientX, moved: false }
    canvas.setPointerCapture(ev.pointerId)
  }
  canvas.onpointermove = (ev) => {
    if (!drag) return
    const dx = (drag.x - ev.clientX) * drag.dir
    if (!drag.moved && (dx < 6 || !begin(drag.dir, drag.tilt))) return
    if (!turn) return
    drag.moved = true
    const moved = Math.max(0, Math.min(1, dx / (width * 1.6)))
    const pos = drag.dir > 0 ? moved : 1 - moved
    const now = performance.now()
    turn.vel = Math.max(-6, Math.min(6, (pos - turn.pos) / Math.max(0.008, (now - (drag.at ?? now - 16)) / 1000)))
    drag.at = now
    turn.pos = pos
    draw()
  }
  canvas.onpointerup = canvas.onpointercancel = (ev) => {
    if (!drag) return
    // A click turns the page; a drag or flick decides by where the sheet is heading.
    if (performance.now() - (drag.at ?? 0) > 100 && turn) turn.vel = 0 // held still: not a flick
    if (drag.moved && turn) release(turn.pos + turn.vel * 0.15 > 0.5 ? 1 : 0)
    else if (ev.type === 'pointerup') flip(drag.dir)
    drag = null
  }

  engine().then(() => { draw(); onPage(Math.max(0, double ? left(spread) : spread)) })
  return {
    next: () => flip(1),
    prev: () => flip(-1),
    goto: (i: number) => { if (turn) finish(); spread = spreadOf(i); draw() },
    destroy: () => { dead = true; cancelAnimationFrame(frame); gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove() },
  }
}
