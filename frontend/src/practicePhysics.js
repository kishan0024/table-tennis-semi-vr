export const STEP = 1 / 120
export const SWING_DURATION = 0.30
export const COURT = {
  halfWidth: 1,
  halfLength: 1.8,
  netHeight: 0.2,
  paddleZ: 1.55,
  cpuPaddleZ: -1.58,
  paddleLimit: 0.92,
  paddleRadiusX: 0.15,
  paddleRadiusY: 0.135,
  ballRadius: 0.04,
}

export const GRAVITY = 6.6
export const MATCH_TARGET = 11
const swingDistance = 0.50
const reachX = 0.50
const readyHeight = 0.49
const feeds = [
  { x: 0, bounceZ: 0.8, flight: 1.05 },
  { x: -0.58, bounceZ: 1.04, flight: 1.0 },
  { x: 0.6, bounceZ: 0.55, flight: 1.13 },
  { x: -0.32, bounceZ: 0.65, flight: 1.08 },
  { x: 0.34, bounceZ: 1.02, flight: 1.01 },
]
const cpuAimErrors = [0.06, -0.15, 0.24, -0.06, 0.34, -0.21]
const cpuProfiles = {
  Easy: { reaction: 0.25, movement: 1.25, error: 1.28, reach: 0.27, pace: 2.85, width: 0.76 },
  Normal: { reaction: 0.19, movement: 1.75, error: 1, reach: 0.32, pace: 3.25, width: 1 },
  Hard: { reaction: 0.12, movement: 2.55, error: 0.98, reach: 0.37, pace: 3.55, width: 1.27 },
}
export const CPU_DIFFICULTIES = Object.keys(cpuProfiles)
const {
  halfWidth, halfLength, netHeight, paddleZ, cpuPaddleZ, paddleLimit,
  ballRadius,
} = COURT

export const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

export function createPractice() {
  return {
    paddleX: 0,
    paddleY: readyHeight,
    ball: null,
    bounce: null,
    swingTime: 0,
    wait: 0.75,
    feeds: 0,
    returns: 0,
    message: 'Get ready for the first feed.',
  }
}

export function createMatch(difficulty = 'Normal') {
  return {
    ...createPractice(),
    match: {
      playerScore: 0,
      cpuScore: 0,
      winner: null,
      profile: cpuProfiles[difficulty] ?? cpuProfiles.Normal,
      cpu: { x: 0, y: readyHeight, swingTime: 0, attempts: 0 },
    },
    message: 'Get ready for the CPU serve.',
  }
}

export function movePaddle(state, x) {
  state.paddleX = clamp(x, -paddleLimit, paddleLimit)
}

export function swing(state) {
  if (state.swingTime === 0) state.swingTime = SWING_DURATION
}

function aimShot(ball, x, y, z, flight) {
  ball.vx = (x - ball.x) / flight
  ball.vy = (y - ball.y) / flight + GRAVITY * flight / 2
  ball.vz = (z - ball.z) / flight
}

function launchFeed(state) {
  const { x, bounceZ, flight } = feeds[state.feeds % feeds.length]
  const startX = x * 0.2
  const startY = 0.61
  state.ball = {
    x: startX, y: startY, z: cpuPaddleZ,
    bounced: false,
    contact: null,
    netHit: false,
    hitter: 'cpu',
  }
  aimShot(state.ball, x, ballRadius, bounceZ, flight)
  if (state.match) {
    const { cpu } = state.match
    cpu.x = startX
    cpu.y = startY
    cpu.swingTime = SWING_DURATION
  }
  state.feeds += 1
  state.message = state.match ? 'CPU serves.' : 'Line up left or right as the ball bounces.'
}

function tryReturn(state, ball, depth) {
  const offsetX = (ball.x - state.paddleX) / reachX
  const faceOffset = Math.abs(offsetX)
  if (faceOffset > 1) return

  const quality = 1 - faceOffset * 0.75 - depth * 0.35
  const perfect = quality >= 0.80
  const weak = quality < 0.30
  const speed = perfect ? 5.0 : 3.6
  const targetX = clamp(ball.x * 0.55 + offsetX * 0.22, -0.82, 0.82)
  const targetZ = weak ? ballRadius : perfect ? -1.51 : -1.11
  const targetY = weak ? (ballRadius + netHeight) / 2 : ballRadius
  const flight = (ball.z - targetZ) / speed
  aimShot(ball, targetX, targetY, targetZ, flight)
  ball.contact = perfect ? 'perfect' : weak ? 'weak' : 'good'
  ball.shotAge = 0
  ball.hitter = 'player'
  ball.bounced = false
  if (state.match) state.match.cpu.attempts += 1
  state.paddleY = ball.y
  state.message = perfect ? 'Perfect hit!' : weak ? 'Weak contact.' : 'Good hit!'
}

function updateCPU(state, ball, dt) {
  const { cpu, profile } = state.match
  cpu.swingTime = Math.max(0, cpu.swingTime - dt)

  const receiving = ball?.hitter === 'player' && !ball.netHit
  const fastShot = ball?.contact === 'perfect'
  const reacting = receiving && ball.shotAge >= profile.reaction + (fastShot ? 0.10 : 0)
  const error = cpuAimErrors[(cpu.attempts - 1) % cpuAimErrors.length] ?? 0
  const readyX = cpu.swingTime > 0 ? cpu.x : 0
  const targetX = reacting ? clamp(ball.x + error * profile.error, -paddleLimit, paddleLimit) : readyX
  const movement = profile.movement * dt
  cpu.x += clamp(targetX - cpu.x, -movement, movement)
  const targetY = reacting && ball.bounced ? ball.y : readyHeight
  cpu.y += (targetY - cpu.y) * Math.min(1, dt * 16)

  if (!reacting || !ball.bounced || ball.z > cpuPaddleZ + 0.16 ||
      ball.z < cpuPaddleZ - 0.35 || cpu.swingTime > 0) return
  const offset = Math.abs(ball.x - cpu.x)
  if (offset > profile.reach - (fastShot ? 0.08 : 0)) return

  const weak = offset > profile.reach * 0.72
  const lane = feeds[(state.feeds + cpu.attempts) % feeds.length]
  const targetZ = weak ? -ballRadius : lane.bounceZ
  const targetHeight = weak ? (ballRadius + netHeight) / 2 : ballRadius
  const flight = (targetZ - ball.z) / profile.pace
  aimShot(ball, lane.x * profile.width, targetHeight, targetZ, flight)
  ball.hitter = 'cpu'
  ball.bounced = false
  ball.contact = weak ? 'weak' : 'good'
  ball.shotAge = 0
  cpu.y = ball.y
  cpu.swingTime = SWING_DURATION
  state.message = weak ? 'CPU makes weak contact.' : 'CPU returns!'
}

function finishFeed(state, message) {
  state.ball = null
  state.wait = 0.95
  state.message = message
}

function finishPoint(state, ball) {
  const { match } = state
  // A fault before a legal bounce costs the hitter the point.
  const playerWon = (ball.hitter === 'player') === ball.bounced
  if (playerWon) match.playerScore += 1
  else match.cpuScore += 1
  if (Math.max(match.playerScore, match.cpuScore) >= MATCH_TARGET &&
      Math.abs(match.playerScore - match.cpuScore) >= 2) {
    match.winner = playerWon ? 'player' : 'cpu'
    finishFeed(state, playerWon ? 'You win the match!' : 'CPU wins the match.')
    return
  }
  const winner = playerWon ? 'Point to you.' : 'Point to CPU.'
  const reason = ball.netHit ? ' Into the net.' : ball.bounced ? '' : ' Ball out.'
  finishFeed(state, winner + reason)
}

export function stepPractice(state, dt = STEP) {
  state.swingTime = Math.max(0, state.swingTime - dt)
  if (state.bounce) {
    state.bounce.time -= dt
    if (state.bounce.time <= 0) state.bounce = null
  }
  const ball = state.ball
  const tracking = ball?.bounced && ball.hitter === 'cpu' && !ball.netHit &&
    Math.abs(ball.z - paddleZ) <= swingDistance + 0.2
  const targetHeight = tracking ? ball.y : readyHeight
  state.paddleY += (targetHeight - state.paddleY) * Math.min(1, dt * 16)
  if (!ball) {
    if (state.match?.winner) return
    if (state.match) updateCPU(state, null, dt)
    state.wait -= dt
    if (state.wait <= 0) launchFeed(state)
    return
  }

  const previousX = ball.x
  const previousY = ball.y
  const previousZ = ball.z
  const previousVY = ball.vy
  if (ball.contact) ball.shotAge += dt
  ball.x += ball.vx * dt
  ball.y += ball.vy * dt - GRAVITY * dt * dt / 2
  ball.z += ball.vz * dt
  ball.vy -= GRAVITY * dt

  const netFace = Math.sign(previousZ) * ballRadius
  if (!ball.netHit && Math.abs(previousZ) >= ballRadius && (ball.z - netFace) * netFace <= 0) {
    const t = (netFace - previousZ) / (ball.z - previousZ)
    const netX = previousX + (ball.x - previousX) * t
    const netY = previousY + (ball.y - previousY) * t
    if (Math.abs(netX) <= halfWidth + ballRadius && netY >= ballRadius && netY - ballRadius <= netHeight) {
      ball.x = netX
      ball.y = netY
      ball.z = netFace
      ball.vx *= 0.22
      ball.vy = Math.min(0, ball.vy) * 0.35
      ball.vz *= -0.12
      ball.netHit = true
      state.message = ball.contact === 'weak' ? 'Weak contact. Into the net.' : 'Into the net.'
      return
    }
  }

  if (previousY >= ballRadius && ball.y < ballRadius) {
    const t = (previousY - ballRadius) / (previousY - ball.y)
    const x = previousX + (ball.x - previousX) * t
    const z = previousZ + (ball.z - previousZ) * t
    const out = Math.abs(x) > halfWidth || Math.abs(z) > halfLength
    const wrongSide = ball.hitter === 'player' ? z >= 0 : z <= 0
    if (state.match && (ball.netHit || out || ball.bounced || wrongSide)) {
      finishPoint(state, ball)
      return
    }
    if (ball.netHit) {
      finishFeed(state, state.message)
      return
    }
    if (out) {
      finishFeed(state, ball.contact ? 'Ball out.' : 'Missed. Watch the next bounce.')
      return
    }
    state.bounce = { x, z, time: 0.28 }
    if (!state.match && ball.contact) {
      if (z < 0) {
        state.returns += 1
        finishFeed(state, ball.contact === 'perfect' ? 'Perfect return!' : 'Good return!')
      } else {
        finishFeed(state, 'Return landed short.')
      }
      return
    }
    if (ball.bounced) {
      finishFeed(state, 'Double bounce.')
      return
    }
    ball.y = ballRadius
    ball.vy = -(previousVY - GRAVITY * dt * t) * 0.76
    ball.bounced = true
  }

  const depth = Math.abs(ball.z - paddleZ) / swingDistance
  if (ball.hitter === 'cpu' && !ball.netHit && ball.bounced && depth <= 1) {
    state.message = 'Swing as the ball reaches your racket!'
    if (state.swingTime > 0) tryReturn(state, ball, depth)
  }
  if (state.match) updateCPU(state, ball, dt)

  if (ball.z > 2.12 || ball.z < -2.12) {
    if (state.match) finishPoint(state, ball)
    else finishFeed(state, ball.contact ? 'Ball out.' : 'Missed. Watch the next bounce.')
  }
}
