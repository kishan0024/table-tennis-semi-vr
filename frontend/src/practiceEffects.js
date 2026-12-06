import { GRAVITY } from './practicePhysics.js'

export const MAX_TRAIL_PARTICLES = 16

const trails = {
  perfect: { count: MAX_TRAIL_PARTICLES, spacing: 0.011, size: 0.055, spread: 0.14, colors: ['#ffe27d', '#ff9a25', '#ff5020'] },
  good: { count: 8, spacing: 0.013, size: 0.026, spread: 0.08, colors: ['#dcfbff', '#75d9ff', '#438bea'] },
  weak: { count: 6, spacing: 0.020, size: 0.031, spread: 0.11, colors: ['#eadac6', '#bcae9e', '#988c80'] },
}

export function drawShotTrail(ball, drawParticle) {
  const trail = trails[ball?.contact]
  if (!trail || ball.netHit) return

  const count = Math.min(trail.count, Math.floor(ball.shotAge / trail.spacing))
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
