const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

// page-flip plays its frames at constant speed. Re-sample them so a turn starts and lands softly.
export function smooth(flip) {
  const render = flip.getRender()
  const play = render.startAnimation.bind(render)
  render.startAnimation = (frames, duration, done) => {
    const last = frames.length - 1
    play(last > 0 ? frames.map((_, i) => frames[Math.round(ease(i / last) * last)]) : frames, duration, done)
  }
}

// Slide a closed book to the middle, and back out as it opens.
export function center(flip, el, width) {
  flip.center = (state = 'read') => {
    const i = flip.getCurrentPageIndex(), n = flip.getPageCount()
    const shift = state !== 'read' ? 0 : i === 0 ? -width / 2 : i === n - 1 && n % 2 === 0 ? width / 2 : 0
    el.style.transform = `translateX(${shift}px)`
    el.classList.toggle('open', shift === 0 && width > 0)
  }
  flip.on('changeState', (e) => flip.center(e.data === 'fold_corner' ? 'read' : e.data))
  flip.center()
  requestAnimationFrame(() => el.classList.add('ready'))
}
