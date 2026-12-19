'use client'

import { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { Pause, Play } from 'lucide-react'

type Scene = 'portrait' | 'landscape' | 'wave'
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const noise = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}

// A single motion preference for the three illustrations and the account screen.
export function MotionButton({
  paused,
  toggle,
}: {
  paused: boolean
  toggle: () => void
}) {
  const title = paused ? 'Play illustrations' : 'Pause illustrations'
  return (
    <button
      className="motion-control"
      aria-label={title}
      title={title}
      aria-pressed={paused}
      onClick={toggle}
    >
      {paused ? <Play /> : <Pause />}
    </button>
  )
}

export function DotArt({ scene, paused }: { scene: Scene; paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  useLayoutEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')
    if (!ctx) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = { x: -500, y: -500, power: 0 }
    const reveal = { value: clock.current ? 1 : 0 }
    let width = 0,
      height = 0,
      spacing = 8,
      visible = false,
      previous = 0
    let grid: { x: number; y: number; seed: number; density: number }[] = []
    // Rebuild the Juice head and shoulder mask only when its frame changes.
    function resize() {
      width = canvas.clientWidth
      height = canvas.clientHeight
      if (!width || !height) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      spacing =
        scene === 'portrait'
          ? Math.min(9, Math.max(5.5, width / 58))
          : Math.min(9, Math.max(5, width / 96))
      ctx!.textBaseline = 'middle'
      ctx!.textAlign = 'center'
      ctx!.font = '600 ' + spacing * 1.12 + 'px monospace'
      grid = []
      const cx = width * 0.55,
        cy = height * 0.35,
        r = Math.min(width, height) * 0.214
      for (let x = spacing / 2; x < width; x += spacing) {
        for (let y = spacing / 2; y < height; y += spacing) {
          const seed = noise(x, y)
          let density = 1
          if (scene === 'portrait') {
            const head = Math.hypot(x - cx, y - cy) / r
            const body = Math.hypot(
              (x - cx) / (width * 0.52),
              (y - height * 0.94) / (height * 0.41),
            )
            const neck =
              Math.abs(x - cx) < r * 0.34 &&
              y > cy + r * 0.62 &&
              y < height * 0.69
            density = Math.max(
              clamp((1.14 - head) / 0.29),
              clamp((1.06 - body) / 0.51),
              neck ? 0.94 : 0,
            )
            density *=
              clamp((1.06 - y / height) / 0.34) *
              clamp((1.07 - x / width) / 0.3)
            if (density < 0.04 || seed > density + 0.16) continue
          }
          grid.push({ x, y, seed, density })
        }
      }
      draw()
    }
    function draw() {
      if (!width || !height) return
      const c = ctx!,
        t = clock.current
      c.clearRect(0, 0, width, height)
      const sunX = width * (0.68 + 0.012 * Math.sin(t * 0.45)),
        sunY = height * (0.31 + 0.016 * Math.cos(t * 0.64))
      const sunR = Math.min(width * 0.105, height * 0.214)
      const band = ((t * 0.098 + 0.16) % 1.5) - 0.22
      let lastX = -1,
        hill = 0,
        ridge = 0,
        front = 0
      for (const pt of grid) {
        const { x, y, seed } = pt,
          nx = x / width,
          ny = y / height
        let d = pt.density,
          ink = '#1855dc',
          alpha = 1
        const scan = clamp(1 - Math.abs(ny + 0.12 * nx - band) * 13)
        if (scene === 'landscape') {
          // The original Kubicle sun, distant hills and two sine-wave ridges.
          if (x !== lastX) {
            lastX = x
            const u = nx * 800
            hill =
              0.553 +
              0.107 * Math.sin(u / 112 + 0.16 * t) +
              0.072 * Math.sin(u / 69 - 0.08 * t) +
              0.015 * Math.cos(u / 25)
            ridge =
              0.676 +
              0.138 * Math.sin((u - 120) / 142 - 0.14 * t) +
              0.039 * Math.cos(u / 40 + 0.15 * t)
            front =
              0.844 +
              0.106 * Math.sin((u - 400) / 113 + 0.16 * t) +
              0.022 * Math.sin(u / 45)
          }
          const wave =
            Math.sin(nx * 22 + ny * 18 - t * 0.62) +
            Math.sin(nx * 17 - ny * 16 + t * 0.56)
          if (ny > front) d = 0.69 + wave * 0.13
          else if (ny > ridge)
            d = 0.66 + 0.24 * Math.sin((ny - ridge) * 16) + wave * 0.09
          else if (ny > hill) {
            d = 0.43 + 0.21 * Math.sin((ny - hill) * 19)
            ink = '#829ffe'
          } else {
            const dist = Math.hypot(x - sunX, y - sunY) / sunR
            if (dist > 1.29) continue
            d = dist < 1 ? 0.96 - ny * 0.38 : clamp(1.27 - dist)
          }
          d *=
            clamp((ny - Math.min(hill, ridge, front)) * 28 + 0.4) +
            (ny < Math.min(hill, ridge, front) ? 1 : 0)
        } else if (scene === 'wave') {
          d =
            Math.sin(nx * Math.PI) ** 2 *
            clamp(
              1 -
                Math.abs(ny - 0.48 - 0.17 * Math.sin(nx * 9 + t * 0.75)) / 0.45,
            )
          if (d < 0.09) continue
          ink = '#8398c1'
          alpha = d * 0.8
        } else {
          d *= 0.93 + 0.08 * Math.sin(t * 1.4 - y * 0.028 + x * 0.012)
          alpha = 0.38 + d * 0.62
        }
        const proximity =
          pointer.power *
          clamp(1 - Math.hypot(pointer.x - x, pointer.y - y) / 92)
        const entrance = clamp((reveal.value * 1.35 - ny - seed * 0.09) * 5)
        if (!entrance) continue
        const pulse = Math.max(proximity, scan * 0.92)
        c.globalAlpha = alpha * entrance
        c.fillStyle = ink
        const px = x + (x - pointer.x) * proximity * 0.19,
          py = y + (y - pointer.y) * proximity * 0.19
        if (seed < 0.035 + pulse * 0.85 && d > 0.28) {
          const chars = '.:+*#%@'
          c.fillText(
            chars[Math.min(6, Math.floor((d * 0.67 + seed * 0.33) * 7))],
            px,
            py,
          )
        } else {
          c.beginPath()
          c.arc(
            px,
            py,
            Math.max(
              0.25,
              spacing * (0.065 + d * 0.31) * (1 + proximity * 0.25) * entrance,
            ),
            0,
            Math.PI * 2,
          )
          c.fill()
        }
      }
      c.globalAlpha = 1
    }
    function tick(now: number) {
      if (now - previous < 1 / 30) return
      clock.current += Math.min(0.06, now - previous)
      previous = now
      draw()
    }
    function sync() {
      gsap.ticker.remove(tick)
      gsap.killTweensOf([reveal, pointer])
      if (paused || motion.matches) {
        reveal.value = 1
        pointer.power = 0
        draw()
        return
      }
      if (!visible || document.hidden) return
      if (reveal.value < 1)
        gsap.to(reveal, { value: 1, duration: 1.05, ease: 'power2.out' })
      gsap.ticker.add(tick)
    }
    function move(e: PointerEvent) {
      if (paused || motion.matches || e.pointerType === 'touch') return
      pointer.x = e.offsetX
      pointer.y = e.offsetY
      gsap.to(pointer, { power: 1, duration: 0.18, overwrite: true })
    }
    function leave() {
      gsap.to(pointer, { power: 0, duration: 0.6, overwrite: true })
    }
    resize()
    const sizes = new ResizeObserver(resize)
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    sizes.observe(canvas)
    seen.observe(canvas)
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', leave)
    return () => {
      sizes.disconnect()
      seen.disconnect()
      gsap.ticker.remove(tick)
      gsap.killTweensOf([pointer, reveal])
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', leave)
    }
  }, [scene, paused])
  return <canvas aria-hidden ref={ref} className={'dots dots-' + scene} />
}
