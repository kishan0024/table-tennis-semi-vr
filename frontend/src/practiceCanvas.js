import { COURT, swingCue } from './practicePhysics.js'
import { CUE_RADIUS, contactColor, drawShotTrail, impactRing } from './practiceEffects.js'
import { racketPose } from './practiceStrokes.js'

export const VIEW_WIDTH = 1000
export const VIEW_HEIGHT = 600
const { halfWidth, halfLength, netHeight, paddleZ, paddleRadiusX, paddleRadiusY, ballRadius } = COURT
const horizontalScale = 323
const verticalScale = 214
export const COURT_VIEW = {
  depthScale: 0.42,
  verticalScale,
  horizontalScale,
  cameraHeight: 452 / verticalScale,
  horizon: 26,
}

export function courtViewport(width, height) {
  // Narrow portrait screens can crop the sidelines while keeping the full table in view.
  const portraitCrop = height ? Math.max(0, Math.min(1, (0.75 - width / height) / 0.2)) : 0
  const visibleWidth = VIEW_WIDTH - 150 * portraitCrop
  const scale = Math.min(width / visibleWidth, height / VIEW_HEIGHT)
  return {
    scale,
    left: (width - VIEW_WIDTH * scale) / 2,
    top: (height - VIEW_HEIGHT * scale) * 0.35,
  }
}

function project(x, y, z) {
  const scale = 1 / (1 + (halfLength - z) * COURT_VIEW.depthScale)
  return {
    x: VIEW_WIDTH / 2 + x * horizontalScale * scale,
    y: COURT_VIEW.horizon + (COURT_VIEW.cameraHeight - y) * verticalScale * scale,
    scale,
  }
}

export function paddleXAt(viewX) {
  const center = project(0, 0, paddleZ)
  return (viewX - center.x) / (horizontalScale * center.scale)
}

function polygon(ctx, fill, points) {
  ctx.beginPath()
  points.forEach(({ x, y }, index) => {
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function line(ctx, color, width, ...points) {
  ctx.beginPath()
  points.forEach(({ x, y }, index) => {
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function shape(ctx, color, ...vertices) {
  polygon(ctx, color, vertices.map(([x, y]) => ({ x, y })))
}

function drawWindows(ctx) {
  for (const x of [227, 350, 565, 688]) {
    ctx.fillStyle = '#76533b'
    ctx.fillRect(x, 21, 85, 90)
    ctx.fillStyle = '#f9e9a6'
    ctx.fillRect(x + 5, 26, 75, 79)
    shape(ctx, '#fff6ce', [x + 5, 26], [x + 55, 26], [x + 30, 105], [x + 5, 105])
    ctx.fillStyle = '#9a7049'
    ctx.fillRect(x + 40, 26, 4, 79)
    ctx.fillRect(x + 5, 62, 75, 4)
    ctx.fillRect(x - 4, 107, 93, 6)
  }
}

function drawFloor(ctx) {
  const floor = ctx.createLinearGradient(0, 210, 0, VIEW_HEIGHT)
  floor.addColorStop(0, '#b9743b')
  floor.addColorStop(0.45, '#d89852')
  floor.addColorStop(1, '#efb86e')
  ctx.fillStyle = floor
  ctx.fillRect(0, 206, VIEW_WIDTH, VIEW_HEIGHT - 206)

  // The boards and painted court lines converge toward the back wall.
  const boardX = (edge, y) => 500 + (edge - 500) * (y - 133) / (VIEW_HEIGHT - 133)
  const shades = ['#ffd68d27', '#86461e23', '#ffe8a52a', '#a95f2428', '#ffce7730']
  for (let column = -43; column < 68; column++) {
    const left = column * 40
    const right = left + 40
    let start = 206
    for (let row = 0; start < VIEW_HEIGHT; row++) {
      const end = row === 0
        ? start + 10 + (column * column % 9) * 4
        : Math.min(VIEW_HEIGHT, start + 15 + (start - 200) * 0.26)
      const shade = Math.abs(column * 7 + row * 13) % shades.length
      shape(ctx, shades[shade],
        [boardX(left, start), start], [boardX(right, start), start],
        [boardX(right, end), end], [boardX(left, end), end])
      line(ctx, '#783f203f', 1, { x: boardX(left, start), y: start }, { x: boardX(right, start), y: start })
      start = end
    }
    line(ctx, '#743e2257', 1, { x: boardX(left, 206), y: 206 }, { x: left, y: VIEW_HEIGHT })
  }

  const sunlight = ctx.createLinearGradient(0, 210, 0, 540)
  sunlight.addColorStop(0, '#ffeab24d')
  sunlight.addColorStop(1, '#ffeab200')
  shape(ctx, sunlight, [252, 207], [345, 207], [214, 560], [20, 560])
  shape(ctx, sunlight, [372, 207], [438, 207], [408, 560], [273, 560])
  line(ctx, '#ffe9bdac', 2, { x: 28, y: 600 }, { x: 345, y: 253 },
    { x: 655, y: 253 }, { x: 972, y: 600 })
}

function drawVenue(ctx) {
  const plaster = ctx.createLinearGradient(0, 0, 0, 210)
  plaster.addColorStop(0, '#e4bd82')
  plaster.addColorStop(1, '#f1d9a7')
  ctx.fillStyle = plaster
  ctx.fillRect(0, 0, VIEW_WIDTH, 215)
  shape(ctx, '#ca9b63', [0, 0], [173, 0], [173, 206], [0, 306])
  shape(ctx, '#d5a66c', [827, 0], [1000, 0], [1000, 306], [827, 206])
  drawWindows(ctx)

  ctx.fillStyle = '#386047'
  ctx.fillRect(173, 126, 654, 86)
  for (let x = 179; x < 825; x += 37) {
    ctx.fillStyle = '#284f3d'
    ctx.fillRect(x, 135, 2, 71)
    ctx.fillStyle = '#6d8a565c'
    ctx.fillRect(x + 3, 135, 1, 71)
  }
  ctx.fillStyle = '#704f35'
  ctx.fillRect(171, 121, 658, 7)
  ctx.fillRect(171, 200, 658, 10)
  drawFloor(ctx)

  for (const side of [-1, 1]) {
    ctx.save()
    if (side === 1) {
      ctx.translate(VIEW_WIDTH, 0)
      ctx.scale(-1, 1)
    }
    shape(ctx, '#294d3e', [0, 168], [173, 123], [173, 207], [0, 349])
    for (let x = 20; x < 173; x += 29) {
      line(ctx, '#73926558', 2, { x, y: 168 - x * 0.25 }, { x, y: 349 - x * 0.82 })
    }
    shape(ctx, '#765133', [0, 162], [173, 121], [173, 128], [0, 170])
    shape(ctx, '#70462e', [0, 339], [173, 203], [173, 211], [0, 350])

    // Timber benches along the sidelines.
    shape(ctx, '#66391e3d', [0, 382], [195, 251], [246, 257], [0, 457])
    shape(ctx, '#784b30', [0, 365], [212, 225], [212, 246], [0, 417])
    shape(ctx, '#dba85e', [0, 352], [185, 224], [212, 225], [0, 396])
    line(ctx, '#ffe1a2', 2, { x: 0, y: 374 }, { x: 200, y: 225 })
    line(ctx, '#65432d', 4, { x: 48, y: 388 }, { x: 48, y: 419 })
    line(ctx, '#65432d', 3, { x: 164, y: 295 }, { x: 164, y: 317 })
    ctx.restore()
  }

  // Club pennants supply accents above the far baseline.
  for (const [x, color] of [[432, '#a94434'], [500, '#2b5945'], [568, '#a94434']]) {
    shape(ctx, '#8d69466b', [x - 24, 102], [x + 27, 102], [x + 27, 154], [x + 1, 171], [x - 24, 154])
    shape(ctx, color, [x - 25, 98], [x + 25, 98], [x + 25, 150], [x, 167], [x - 25, 150])
    line(ctx, '#f5d69a', 2, { x: x - 20, y: 103 }, { x: x + 20, y: 103 })
    ellipse(ctx, x, 126, 7, 7, '#f5d69a')
  }
}

function drawTable(ctx) {
  const farLeft = project(-halfWidth, 0, -halfLength)
  const farRight = project(halfWidth, 0, -halfLength)
  const nearLeft = project(-halfWidth, 0, halfLength)
  const nearRight = project(halfWidth, 0, halfLength)
  const lowerLeft = project(-halfWidth, -0.075, halfLength)
  const lowerRight = project(halfWidth, -0.075, halfLength)

  shape(ctx, '#53361f49', [farLeft.x + 19, farLeft.y + 42], [farRight.x + 13, farRight.y + 42],
    [nearRight.x + 35, VIEW_HEIGHT], [nearLeft.x - 39, VIEW_HEIGHT])
  for (const sign of [-1, 1]) {
    line(ctx, '#193c33', 13, project(sign * 0.75, -0.05, 1.4), project(sign * 0.81, -0.46, 1.4))
    line(ctx, '#52816a', 2, project(sign * 0.75, -0.08, 1.4), project(sign * 0.81, -0.44, 1.4))
  }
  const table = ctx.createLinearGradient(0, farLeft.y, 0, nearLeft.y)
  table.addColorStop(0, '#39835b')
  table.addColorStop(1, '#18664c')
  polygon(ctx, table, [farLeft, farRight, nearRight, nearLeft])
  polygon(ctx, '#153b31', [nearLeft, nearRight, lowerRight, lowerLeft])
  line(ctx, '#4f9c76', 2, lowerLeft, lowerRight)
  line(ctx, '#fff1cb', 3, farLeft, farRight, nearRight, nearLeft, farLeft)
  line(ctx, '#fff1cba6', 1.5, project(0, 0, -halfLength), project(0, 0, halfLength))
}

function drawNet(ctx) {
  const bottomLeft = project(-halfWidth, 0, 0)
  const bottomRight = project(halfWidth, 0, 0)
  const topLeft = project(-halfWidth, netHeight, 0)
  const topRight = project(halfWidth, netHeight, 0)
  polygon(ctx, '#0b1a28a5', [topLeft, topRight, bottomRight, bottomLeft])
  for (let i = 1; i < 38; i++) {
    const x = -halfWidth + i * 2 * halfWidth / 38
    line(ctx, '#b4d8d540', 1, project(x, 0, 0), project(x, netHeight, 0))
  }
  for (let i = 1; i < 5; i++) {
    const y = i * netHeight / 5
    line(ctx, '#b4d8d540', 1, project(-halfWidth, y, 0), project(halfWidth, y, 0))
  }
  line(ctx, '#f4f5dc', 2.5, topLeft, topRight)
  for (const x of [-1.04, 1.04]) {
    line(ctx, '#0c171b', 5, project(x, 0, 0), project(x, netHeight + 0.023, 0))
    const cap = project(x, netHeight + 0.02, 0)
    ellipse(ctx, cap.x, cap.y, 3, 2, '#d4e5d9')
  }
}

function drawPaddle(ctx, { x, y, z, yaw, roll }, color, facing) {
  const p = project(x, y, z)
  const rx = paddleRadiusX * horizontalScale
  const ry = paddleRadiusY * verticalScale
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.scale(p.scale, p.scale)
  ctx.rotate(-facing * roll)
  ctx.scale(Math.cos(yaw), 1)
  ctx.fillStyle = '#342725'
  ctx.fillRect(-7, 12, 14, 32)
  ctx.fillStyle = '#e3a76e'
  ctx.fillRect(-4, 16, 8, 24)
  ellipse(ctx, 1, 3, rx + 2, ry + 2, '#121818')
  ellipse(ctx, 0, 0, rx, ry, '#f5d5a4')
  ellipse(ctx, 0, -1, rx - 3, ry - 3, color)
  ctx.restore()
}

function ring(ctx, x, y, radius, color, opacity, width) {
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
  ctx.restore()
}

function drawBall(ctx, ball, cue) {
  ctx.save()
  drawShotTrail(ball, (x, y, z, size, color, opacity) => {
    const spark = project(x, y, z)
    const radius = Math.max(1, size * verticalScale * spark.scale)
    ctx.globalAlpha = opacity
    ellipse(ctx, spark.x, spark.y, radius, radius, color)
  })
  ctx.restore()
  const p = project(ball.x, ball.y, ball.z)
  const radius = Math.max(4.5, ballRadius * 210 * p.scale)
  if (cue) {
    const ringRadius = Math.max(11, CUE_RADIUS * verticalScale * p.scale)
    ring(ctx, p.x, p.y, ringRadius, '#102023', 0.9, 7)
    ring(ctx, p.x, p.y, ringRadius, contactColor(cue), 1, 4.5)
  }
  ellipse(ctx, p.x, p.y, radius + 1, radius + 1, '#102023')
  ellipse(ctx, p.x, p.y, radius, radius, ball.contact === 'perfect' ? '#ffcf62' : '#fff9d9')
  ellipse(ctx, p.x - radius * 0.24, p.y - radius * 0.28, radius * 0.43, radius * 0.40, '#ffffff')
}

export function createCourtBackdrop(width, height) {
  const backdrop = document.createElement('canvas')
  backdrop.width = width
  backdrop.height = height
  const ctx = backdrop.getContext('2d', { alpha: false })
  const { scale, left } = courtViewport(width, height)
  const backdropScale = Math.max(width / VIEW_WIDTH, scale)
  ctx.setTransform(backdropScale, 0, 0, height / VIEW_HEIGHT, Math.min(0, left), 0)
  drawVenue(ctx)
  return backdrop
}

export function paintPractice(ctx, backdrop, viewport, state, player, partner) {
  if (!backdrop) return
  ctx.resetTransform()
  ctx.drawImage(backdrop, 0, 0)
  const { scale, left, top } = viewport
  ctx.setTransform(scale, 0, 0, scale, left, top)
  const { ball, bounce } = state
  drawTable(ctx)
  if (ball && Math.abs(ball.x) < halfWidth && Math.abs(ball.z) < halfLength) {
    const shadow = project(ball.x, 0, ball.z)
    ellipse(ctx, shadow.x, shadow.y, (10 + ball.y * 7) * shadow.scale,
      (4 + ball.y * 3) * shadow.scale, ball.y < 0.18 ? '#071016aa' : '#07101667')
  }
  if (bounce) {
    const p = project(bounce.x, 0, bounce.z)
    const radius = (12 + (0.28 - bounce.time) * 67) * p.scale
    ctx.beginPath()
    ctx.ellipse(p.x, p.y, radius, radius * 0.34, 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(228, 255, 195, ' + bounce.time / 0.28 + ')'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  const opponent = state.match?.cpu ?? state.feeder
  drawPaddle(ctx, racketPose(opponent.x, opponent.y, COURT.cpuPaddleZ, 1, opponent), partner?.accent ?? '#ae4736', 1)
  if (ball && ball.z < 0) drawBall(ctx, ball)
  drawNet(ctx)
  drawPaddle(ctx, racketPose(state.paddleX, state.paddleY, paddleZ, -1, state), player.accent, -1)
  if (ball && ball.z >= 0) drawBall(ctx, ball, swingCue(state))
  if (state.impact) {
    const { x, y, z } = state.impact
    const p = project(x, y, z)
    const { radius, color, opacity } = impactRing(state.impact)
    ring(ctx, p.x, p.y, radius * verticalScale * p.scale, color, opacity, 2)
  }
}
