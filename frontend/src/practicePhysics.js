export const STEP = 1 / 120
export const SWING_DURATION = 0.30
export const IMPACT_DURATION = 0.24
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
const matchReturnBuffer = 0.20
const readyHeight = 0.49
const feeds = [
  { x: 0, bounceZ: 0.8, flight: 1.05 },
  { x: -0.58, bounceZ: 1.04, flight: 1.0 },
  { x: 0.6, bounceZ: 0.55, flight: 1.13 },
  { x: -0.32, bounceZ: 0.65, flight: 1.08 },
  { x: 0.34, bounceZ: 1.02, flight: 1.01 },
]
const cpuAimErrors = [0.06, -0.15, 0.24, -0.06, 0.38, -0.21]
const cpuProfiles = {
  Easy: { reaction: 0.25, movement: 1.25, error: 1.28, reach: 0.27, pace: 2.85, width: 0.76 },
  Normal: { reaction: 0.19, movement: 1.75, error: 1, reach: 0.32, pace: 3.25, width: 1 },
  Hard: { reaction: 0.12, movement: 2.55, error: 0.96, reach: 0.37, pace: 3.55, width: 1.27 },
  Extreme: {
    reaction: 0.08, movement: 3.15, error: 0.8, reach: 0.37, pace: 4.15, width: 1,
    smashDelay: 0.17, smashReachPenalty: 0.17, attackOpenCourt: true,
    playerReach: 0.34, returnDistance: 0.35, playerTimingPenalty: 0.50, returnBuffer: 0.10,
  },
}
export const CPU_DIFFICULTIES = Object.keys(cpuProfiles)
const {
  halfWidth, halfLength, netHeight, paddleZ, cpuPaddleZ, paddleLimit,
  ballRadius,
} = COURT

export const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

function createCourt() {
  return {
    paddleX: 0,
    paddleY: readyHeight,
    bodyX: 0.12,
    ball: null,
    bounce: null,
    impact: null,
    swingTime: 0,
    swingTargetX: null,
    stroke: 'forehand',
    strokeContact: null,
    wait: 0.75,
    feeds: 0,
    returns: 0,
    message: 'Get ready for the first feed.',
  }
}

function createOpponent() {
  return { x: 0, y: readyHeight, swingTime: 0, stroke: 'forehand', strokeContact: null }
}

export function createPractice() {
  return { ...createCourt(), feeder: createOpponent() }
}

export function createMatch(difficulty = 'Normal') {
  return {
    ...createCourt(),
    match: {
      playerScore: 0,
      cpuScore: 0,
      winner: null,
      rally: 0,
      pointWinner: null,
      profile: cpuProfiles[difficulty] ?? cpuProfiles.Normal,
      cpu: { ...createOpponent(), attempts: 0 },
    },
    message: 'Get ready for the CPU serve.',
  }
}

export function movePaddle(state, x) {
  state.paddleX = clamp(x, -paddleLimit, paddleLimit)
}

export function swing(state, targetX = null) {
  if (state.swingTime > 0) return
  const { ball } = state
  const incoming = ball?.hitter === 'cpu' && !ball.netHit && ball.vz > 0
  const interceptX = incoming ? ball.x + ball.vx * Math.max(0, (paddleZ - ball.z) / ball.vz) : state.paddleX
  state.stroke = strokeFor(interceptX, state.bodyX, -1)
  state.strokeContact = null
  state.swingTargetX = targetX
  state.swingTime = SWING_DURATION
}

function strokeFor(ballX, bodyX, facing) {
  const offset = ballX - bodyX
  // Near the middle of the stance, use the side of the table as a tiebreaker.
  return (Math.abs(offset) > 0.22 ? offset : ballX) * facing >= 0 ? 'forehand' : 'backhand'
}

function recordContact(paddle, ball) {
  paddle.strokeContact = { x: ball.x, y: ball.y, z: ball.z, timeLeft: paddle.swingTime }
}

function returnDepth(state, ball) {
  const distance = state.match?.profile.returnDistance ?? swingDistance
  return Math.abs(ball.z - paddleZ) / distance
}

function isReturnable(state, ball) {
  return ball?.hitter === 'cpu' && !ball.netHit && ball.bounced && returnDepth(state, ball) <= 1
}

function playerOffset(state, ball) {
  return (ball.x - state.paddleX) / (state.match?.profile.playerReach ?? reachX)
}

function contactQuality(state, offsetX, depth) {
  const timingPenalty = state.match?.profile.playerTimingPenalty ?? 0.35
  return 1 - Math.abs(offsetX) * 0.75 - depth * timingPenalty
}

export function swingCue(state) {
  const { ball } = state
  if (!isReturnable(state, ball) || state.swingTime > 0) return null

  const offsetX = playerOffset(state, ball)
  if (Math.abs(offsetX) > 1) return 'outOfReach'

  const quality = contactQuality(state, offsetX, returnDepth(state, ball))
  if (quality >= 0.80) return 'perfect'
  return quality < 0.30 ? 'weak' : 'good'
}

function aimShot(ball, x, y, z, flight) {
  ball.vx = (x - ball.x) / flight
  ball.vy = (y - ball.y) / flight + GRAVITY * flight / 2
  ball.vz = (z - ball.z) / flight
}

function launchFeed(state, onContact) {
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
  const opponent = state.match?.cpu ?? state.feeder
  opponent.x = startX
  opponent.y = startY
  opponent.stroke = 'forehand'
  opponent.swingTime = SWING_DURATION
  recordContact(opponent, state.ball)
  onContact?.('paddle')
  state.feeds += 1
  if (state.match) {
    state.match.rally = 0
    state.match.pointWinner = null
  }
  state.message = state.match ? 'CPU serves.' : 'Line up left or right as the ball bounces.'
}

function tryReturn(state, ball, depth, onContact) {
  const offsetX = playerOffset(state, ball)
  const faceOffset = Math.abs(offsetX)
  if (faceOffset > 1) return

  const quality = contactQuality(state, offsetX, depth)
  const perfect = quality >= 0.80
  const weak = quality < 0.30
  const smash = perfect && Boolean(state.match)
  const speed = smash ? 5.65 : perfect ? 5.0 : 3.6
  const defaultTargetX = smash ? -ball.x * 0.84 + offsetX * 0.75 : ball.x * 0.55 + offsetX * 0.22
  const targetX = clamp(state.swingTargetX ?? defaultTargetX, -0.82, 0.82)
  const targetZ = weak ? ballRadius : smash ? -1.63 : perfect ? -1.51 : -1.11
  const targetY = weak ? (ballRadius + netHeight) / 2 : ballRadius
  const flight = (ball.z - targetZ) / speed
  aimShot(ball, targetX, targetY, targetZ, flight)
  ball.contact = perfect ? 'perfect' : weak ? 'weak' : 'good'
  ball.shotAge = 0
  ball.trailStartAge = 0
  ball.hitter = 'player'
  ball.bounced = false
  if (state.match) {
    state.match.cpu.attempts += 1
    state.match.rally += 1
  }
  state.impact = { x: ball.x, y: ball.y, z: ball.z, contact: ball.contact, time: IMPACT_DURATION }
  state.paddleY = ball.y
  recordContact(state, ball)
  onContact?.('paddle')
  state.message = smash ? 'Perfect smash!' : perfect ? 'Perfect hit!' : weak ? 'Weak contact.' : 'Good hit!'
}

function updateCPU(state, ball, dt, onContact) {
  const { cpu, profile } = state.match
  cpu.swingTime = Math.max(0, cpu.swingTime - dt)

  const receiving = ball?.hitter === 'player' && !ball.netHit
  const fastShot = ball?.contact === 'perfect'
  const reacting = receiving && ball.shotAge >= profile.reaction + (fastShot ? (profile.smashDelay ?? 0.14) : 0)
  const error = cpuAimErrors[(cpu.attempts - 1) % cpuAimErrors.length] ?? 0
  const readyX = cpu.swingTime > 0 ? cpu.x : 0
  const interceptX = reacting ? ball.x + ball.vx * Math.max(0, (cpuPaddleZ - ball.z) / ball.vz) : readyX
  const targetX = clamp(interceptX + (reacting ? error * profile.error : 0), -paddleLimit, paddleLimit)
  const movement = profile.movement * dt
  cpu.x += clamp(targetX - cpu.x, -movement, movement)
  const targetY = reacting && ball.bounced ? ball.y : readyHeight
  cpu.y += (targetY - cpu.y) * Math.min(1, dt * 16)

  if (!reacting || !ball.bounced || ball.z > cpuPaddleZ + 0.16 ||
      ball.z < cpuPaddleZ - 0.35 || cpu.swingTime > 0) return
  const offset = Math.abs(ball.x - cpu.x)
  const reach = profile.reach - (fastShot ? (profile.smashReachPenalty ?? 0.14) : 0)
  if (offset > reach) return

  const weak = offset > reach * 0.86
  const laneIndex = (state.feeds + cpu.attempts) % feeds.length
  const lane = feeds[laneIndex]
  const attack = profile.attackOpenCourt && !weak
  const targetZ = weak ? -ballRadius : attack ? 1.10 + 0.08 * laneIndex : lane.bounceZ
  const targetHeight = weak ? (ballRadius + netHeight) / 2 : ballRadius
  const flight = (targetZ - ball.z) / profile.pace
  const laneX = lane.x * profile.width
  // Keep even a wide legal return within the player's lateral travel at the racket plane.
  const atPaddle = attack
    ? (state.paddleX > 0 ? -1 : 1) * (laneIndex % 3 === 0 ? 0.74 : 0.9)
    : ball.x + (laneX - ball.x) * (paddleZ - ball.z) / (targetZ - ball.z)
  const playableX = clamp(atPaddle, -paddleLimit, paddleLimit)
  const bounceX = ball.x + (playableX - ball.x) * (targetZ - ball.z) / (paddleZ - ball.z)
  aimShot(ball, bounceX, targetHeight, targetZ, flight)
  ball.hitter = 'cpu'
  ball.bounced = false
  ball.contact = weak ? 'weak' : 'good'
  ball.shotAge = 0
  ball.trailStartAge = 0
  cpu.y = ball.y
  cpu.stroke = strokeFor(ball.x, cpu.x - 0.12, 1)
  cpu.swingTime = SWING_DURATION
  recordContact(cpu, ball)
  onContact?.('paddle')
  state.match.rally += 1
  state.impact = { x: ball.x, y: ball.y, z: ball.z, contact: ball.contact, time: IMPACT_DURATION }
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
  match.pointWinner = playerWon ? 'player' : 'cpu'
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

export function stepPractice(state, dt = STEP, onContact) {
  state.swingTime = Math.max(0, state.swingTime - dt)
  const bodyTarget = state.paddleX + 0.12
  state.bodyX = bodyTarget + clamp((state.bodyX - bodyTarget) * Math.exp(-dt * 13), -0.28, 0.28)
  if (state.feeder) {
    state.feeder.swingTime = Math.max(0, state.feeder.swingTime - dt)
    const step = Math.min(1, dt * 7)
    state.feeder.x += (0 - state.feeder.x) * step
    state.feeder.y += (readyHeight - state.feeder.y) * step
  }
  if (state.bounce) {
    state.bounce.time -= dt
    if (state.bounce.time <= 0) state.bounce = null
  }
  if (state.impact) {
    state.impact.time -= dt
    if (state.impact.time <= 0) state.impact = null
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
    if (state.wait <= 0) launchFeed(state, onContact)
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
    if (!out) onContact?.('table')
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
    ball.trailStartAge = ball.shotAge
  }

  if (isReturnable(state, ball)) {
    state.message = 'Swing as the ball reaches your racket!'
    const contactWindow = state.match ? (state.match.profile.returnBuffer ?? matchReturnBuffer) : SWING_DURATION
    if (state.swingTime > SWING_DURATION - contactWindow) tryReturn(state, ball, returnDepth(state, ball), onContact)
  }
  if (state.match) updateCPU(state, ball, dt, onContact)

  if (ball.z > 2.12 || ball.z < -2.12) {
    if (state.match) finishPoint(state, ball)
    else finishFeed(state, ball.contact ? 'Ball out.' : 'Missed. Watch the next bounce.')
  }
}
