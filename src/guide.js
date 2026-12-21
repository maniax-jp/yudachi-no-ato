// On-screen guide (#help). Not part of the 3D scene; maintained by Claude (see DOT.md).
//
// A first-time visitor sees the guide as soon as the street is on screen, and it fades out
// once they have walked a little. H and the "?" button keep toggling it at any time
// (walk.js handles the key, index.html the button).
export function createGuide(walk, view, { quiet = false } = {}) {
  const help = document.querySelector('#help'), loading = document.querySelector('#loading')

  // A mouse or touch press leaves the keyboard focus on the button. Hand it back to the picture.
  // A keyboard press (detail 0) keeps the focus where the visitor put it.
  for (const button of document.querySelectorAll('#guide,#motion')) {
    button.addEventListener('click', e => { if (e.detail > 0) view.focus({ preventScroll: true }) })
  }
  // Embedded viewers (Google Drive's preview, for one) refuse to capture the mouse.
  // Dragging still works there, so only the two hints about the capture go away.
  document.addEventListener('pointerlockerror', () => {
    for (const hint of document.querySelectorAll('#help .lock')) hint.hidden = true
  })
  if (quiet || !help) return   // test pages start without the guide

  function reveal() {
    help.hidden = false
    let last = walk.state(), travelled = 0
    const timer = setInterval(() => {
      const now = walk.state()
      travelled += Math.hypot(now.x - last.x, now.z - last.z)
      last = now
      if (travelled < 1.5) return   // metres walked since the guide appeared
      clearInterval(timer)
      if (help.hidden) return       // the visitor already closed it
      help.style.opacity = 0
      setTimeout(() => { help.hidden = true; help.style.opacity = '' }, 400)
    }, 200)
  }
  // The loading notice covers the page until the first frame has been drawn (main.js fades it).
  const waiting = setInterval(() => {
    if (loading?.isConnected && loading.style.opacity !== '0') return
    clearInterval(waiting)
    setTimeout(reveal, 350)
  }, 100)
}
