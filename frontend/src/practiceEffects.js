import { GRAVITY, IMPACT_DURATION } from './practicePhysics.js'

export const MAX_TRAIL_PARTICLES = 16
export const CUE_RADIUS = 0.095

const contactColors = {
  perfect: '#ffd46e',
  good: '#d4f7ff',
  weak: '#f1c4a5',
  outOfReach: '#ff927c',
}

export function contactColor(contact) {
  return contactColors[contact]
}

export function impactRing(impact) {
  const remaining = impact.time / IMPACT_DURATION
  return {
    radius: 0.06 + (1 - remaining) * (impact.contact === 'perfect' ? 0.2 : 0.12),
    color: contactColor(impact.contact),
    opacity: remaining ** 2 * 0.92,
  }
}

const trails = {
  perfect: { count: MAX_TRAIL_PARTICLES, spacing: 0.011, size: 0.055, spread: 0.14, colors: ['#ffe27d', '#ff9a25', '#ff5020'] },
  good: { count: 8, spacing: 0.013, size: 0.026, spread: 0.08, colors: ['#dcfbff', '#75d9ff', '#438bea'] },
  weak: { count: 6, spacing: 0.020, size: 0.031, spread: 0.11, colors: ['#eadac6', '#bcae9e', '#988c80'] },
}

export function drawShotTrail(ball, drawParticle) {
  const trail = trails[ball?.contact]
  if (!trail || ball.netHit) return

  const ageSinceBounce = ball.shotAge - (ball.trailStartAge ?? 0)
  const count = Math.min(trail.count, Math.floor(ageSinceBounce / trail.spacing))
  for (let i = count; i > 0; i--) {
    const age = i * trail.spacing
    const fade = 1 - i / (trail.count + 1)
    const phase = i * 2.4 + ball.shotAge * 38
    const spread = (1 - fade) * trail.spread
    const x = ball.x - ball.vx * age + Math.cos(phase) * spread
    const y = ball.y - ball.vy * age - GRAVITY * age * age / 2 + Math.sin(phase) * spread
    const z = ball.z - ball.vz * age
    const size = trail.size * (0.25 + fade * 0.75)
    const color = trail.colors[Math.min(2, Math.floor(3 * i / trail.count))]
    drawParticle(x, y, z, size, color, fade * 0.88)
  }
}
