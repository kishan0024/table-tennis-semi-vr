
import { COURT, clamp } from './practicePhysics.js'

export const onlineSessionKey = 'topspin-hall-online-seat'
const snapshotInterval = 1000 / 30
const reconnectWindow = 15000
const socketOpenTimeout = 3000
const silenceTimeout = 5000
const serverDisconnectTimeout = 8000

function onlineSocketURL() {
  const url = new URL('/api/online', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return url
}

function deliverLeave(seat) {
  const socket = new WebSocket(onlineSocketURL())
  const timeout = setTimeout(() => socket.close(), socketOpenTimeout)
  socket.onopen = () => socket.send(JSON.stringify({ type: 'leave', code: seat.code, token: seat.token }))
  socket.onmessage = () => socket.close()
  socket.onclose = () => clearTimeout(timeout)
}

export function readOnlineSeat() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(onlineSessionKey))
    return stored?.code && stored?.token && [0, 1].includes(stored?.seat) ? stored : null
  } catch {
    return null
  }
}

function saveSeat(seat) {
  try {
    if (seat) sessionStorage.setItem(onlineSessionKey, JSON.stringify(seat))
    else sessionStorage.removeItem(onlineSessionKey)
  } catch {
    // The current tab can still reconnect through the in-memory credential.
  }
}

function lerp(from, to, fraction) {
  return from + (to - from) * fraction
}

function courtPoint(point, sign) {
  return point && { ...point, x: point.x * sign, z: point.z * sign }
}

export function projectedCourt(old, match, seat, fraction) {
  const sign = seat === 0 ? 1 : -1
  const paddles = match.paddles.map((paddle, index) => {
    const previous = old?.paddles[index] ?? paddle
    return {
      ...paddle,
      x: sign * lerp(previous.x, paddle.x, fraction),
      y: lerp(previous.y, paddle.y, fraction),
      bodyX: sign * lerp(previous.bodyX, paddle.bodyX, fraction),
      strokeContact: courtPoint(paddle.strokeContact, sign),
    }
  })
  const player = paddles[seat]
  const ball = courtPoint(match.ball, sign)
  if (ball) {
    if (old?.ball && old.shot === match.shot) {
      ball.x = lerp(old.ball.x * sign, ball.x, fraction)
      ball.y = lerp(old.ball.y, ball.y, fraction)
      ball.z = lerp(old.ball.z * sign, ball.z, fraction)
    }
    ball.vx *= sign
    ball.vz *= sign
    ball.hitter = ball.hitter === seat ? 'player' : 'cpu'
  }
  return {
    paddleX: player.x,
    paddleY: player.y,
    bodyX: player.bodyX,
    swingTime: player.swingTime,
    stroke: player.stroke,
    strokeContact: player.strokeContact,
    feeder: paddles[1 - seat],
    ball,
    bounce: courtPoint(match.bounce, sign),
    impact: courtPoint(match.impact, sign),
  }
}

export function createOnlineSession(publish, playContact) {
  let socket
  let seat = readOnlineSeat()
  let state = null
  let previous = null
  let receivedAt = 0
  let pending = null
  let connection = 'offline'
  let error = ''
  let latency = null
  let deadline = 0
  let retry
  let pingTimer
  let openTimer
  let silenceTimer
  let stopped = false
  let localX = 0
  let lastMove = null

  function update() {
    publish({ seat, state, connection, error, latency })
  }

  function send(command) {
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 8192) return false
    socket.send(JSON.stringify(command))
    return true
  }

  function reset(message = '') {
    seat = null
    state = null
    previous = null
    pending = null
    deadline = 0
    error = message
    latency = null
    lastMove = null
    saveSeat(null)
    clearTimeout(retry)
    clearTimeout(openTimer)
    clearTimeout(silenceTimer)
    clearInterval(pingTimer)
    const active = socket
    socket = null
    active?.close()
    connection = 'offline'
    update()
  }

  function scheduleReconnect() {
    if (!deadline) deadline = Date.now() + reconnectWindow
    if (Date.now() >= deadline) {
      reset('The reconnect window ended. Create or join a room to play again.')
      return
    }
    connection = 'reconnecting'
    update()
    retry = setTimeout(connect, 350)
  }

  function connect() {
    if (stopped) return
    connection = seat ? 'reconnecting' : 'connecting'
    update()
    const active = new WebSocket(onlineSocketURL())
    socket = active
    openTimer = setTimeout(() => disconnect(active), socketOpenTimeout)
    function expectPong() {
      clearTimeout(silenceTimer)
      silenceTimer = setTimeout(() => disconnect(active, true), silenceTimeout)
    }
    active.onopen = () => {
      if (socket !== active || stopped) return
      clearTimeout(openTimer)
      expectPong()
      if (seat) send({ type: 'resume', code: seat.code, token: seat.token })
      else if (pending) send(pending)
      const ping = () => send({ type: 'ping', ping: Date.now() })
      ping()
      pingTimer = setInterval(ping, 1800)
    }
    active.onmessage = ({ data }) => {
      if (socket !== active || stopped) return
      const message = JSON.parse(data)
      switch (message.type) {
        case 'seat':
          seat = { code: message.code, token: message.token, seat: message.seat }
          saveSeat(seat)
          deadline = 0
          pending = null
          connection = 'connected'
          error = ''
          break
        case 'state': {
          const next = message.state
          const match = next.match
          const oldMatch = state?.match
          if (!match || !oldMatch || oldMatch.round !== match.round || state?.paused || next.paused) {
            previous = match
            localX = match ? match.paddles[seat.seat].x * (seat.seat === 0 ? 1 : -1) : 0
            lastMove = null
          } else {
            previous = oldMatch
            if (match.hits > oldMatch.hits) playContact('paddle')
            if (match.bounces > oldMatch.bounces) playContact('table')
          }
          state = next
          receivedAt = performance.now()
          break
        }
        case 'pong':
          latency = Math.max(0, Date.now() - message.ping)
          expectPong()
          break
        case 'error':
          if (message.code === 'resume_failed' && seat && deadline > Date.now()) {
            disconnect(active)
            return
          }
          if (!state || message.code === 'resume_failed' || message.code === 'room_missing') {
            reset(message.message)
            return
          }
          error = message.message
          break
        case 'expired':
        case 'left':
          reset(message.message)
          return
        default:
          return
      }
      update()
    }
    active.onclose = () => disconnect(active)
  }

  function disconnect(active, silent = false) {
    if (socket !== active || stopped) return
    clearTimeout(openTimer)
    clearTimeout(silenceTimer)
    clearInterval(pingTimer)
    socket = null
    latency = null
    // The server still owns the grace period and may detect the lost link later.
    if (silent && !deadline) deadline = Date.now() + reconnectWindow + serverDisconnectTimeout
    if (active.readyState < WebSocket.CLOSING) active.close()
    if (seat) scheduleReconnect()
    else reset('Could not connect to the game server. Try again.')
  }

  function canPlay() {
    return connection === 'connected' && state?.phase === 'playing' && !state.paused
  }

  return {
    start() {
      if (seat) {
        deadline = Date.now() + reconnectWindow
        connect()
      } else update()
    },
    enter(command) {
      if (socket) return
      pending = command
      error = ''
      connect()
    },
    send,
    leave() {
      const leavingSeat = seat
      const sent = connection === 'connected' && send({ type: 'leave' })
      reset()
      if (leavingSeat && !sent) deliverLeave(leavingSeat)
    },
    dispose() {
      stopped = true
      clearTimeout(retry)
      clearTimeout(openTimer)
      clearTimeout(silenceTimer)
      clearInterval(pingTimer)
      socket?.close()
    },
    move(x) {
      if (canPlay()) localX = clamp(x, -COURT.paddleLimit, COURT.paddleLimit)
    },
    x: () => localX,
    swing(target) {
      if (canPlay()) send({ type: 'input', x: localX, swing: true, target })
    },
    frame(now) {
      if (!state?.match) return null
      if (canPlay() && now - (lastMove?.at ?? -Infinity) >= snapshotInterval - 2) {
        if (localX !== lastMove?.x && send({ type: 'input', x: localX })) lastMove = { x: localX, at: now }
      }
      const fraction = clamp((now - receivedAt) / snapshotInterval, 0, 1)
      return projectedCourt(previous, state.match, seat.seat, fraction)
    },
  }
}

