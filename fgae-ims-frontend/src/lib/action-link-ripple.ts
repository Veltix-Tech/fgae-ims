// Adds the shared Button ripple feedback to styled anchor action links without delaying navigation.
function triggerRipple(target: HTMLElement, point?: { x: number; y: number }) {
  if (
    target.getAttribute('aria-disabled') === 'true' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) return

  target.querySelectorAll(':scope > .button-ripple').forEach(node => node.remove())
  const bounds = target.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return

  const x = point ? point.x - bounds.left : bounds.width / 2
  const y = point ? point.y - bounds.top : bounds.height / 2
  const radius = Math.hypot(Math.max(x, bounds.width - x), Math.max(y, bounds.height - y))

  const span = document.createElement('span')
  span.className = 'button-ripple'
  span.setAttribute('aria-hidden', 'true')
  span.style.setProperty('--ripple-x', `${x}px`)
  span.style.setProperty('--ripple-y', `${y}px`)
  span.style.setProperty('--ripple-size', `${radius * 2}px`)
  target.appendChild(span)
  window.setTimeout(() => span.remove(), 600)
}

export function installActionLinkRipple(): () => void {
  const onPointerDown = (event: PointerEvent) => {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a.action-link')
    if (link) triggerRipple(link, { x: event.clientX, y: event.clientY })
  }
  const onClick = (event: MouseEvent) => {
    if (event.detail !== 0 || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a.action-link')
    if (link) triggerRipple(link)
  }
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('click', onClick)
  return () => {
    document.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('click', onClick)
  }
}
