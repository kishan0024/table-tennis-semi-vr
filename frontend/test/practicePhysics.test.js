import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURT, STEP, createMatch, createPractice, movePaddle, stepPractice, swing, swingCue } from '../src/practicePhysics.js'
import { racketPose } from '../src/practiceStrokes.js'

function advanceUntil(state, condition, onContact) {
  for (let frame = 0; frame < 480; frame++) {
    if (condition()) return
    stepPractice(state, STEP, onContact)
  }
  assert.fail('Practice did not reach the expected state within four seconds.')
}

function hit(state, offsetX = 0) {
  advanceUntil(state, () => state.ball?.bounced && state.ball.z >= COURT.paddleZ)
  const ball = state.ball
  movePaddle(state, ball.x + offsetX)
  swing(state)
  stepPractice(state)
  const shot = { contact: ball.contact, speed: -ball.vz }
  advanceUntil(state, () => !state.ball)
  return shot
}

test('all feed patterns can be returned with perfect contact using only sideways aim', () => {
  const state = createPractice()
  for (let feed = 0; feed < 5; feed++) {
    assert.equal(hit(state).contact, 'perfect')
    assert.equal(state.message, 'Perfect return!')
  }
  assert.equal(state.returns, 5)
})

test('good contact clears the net and only perfect contact boosts the forward speed', () => {
  const clean = createPractice()
  const centered = hit(clean)
  const edge = createPractice()
  const good = hit(edge, 0.29)
  const offCenter = hit(createPractice(), 0.40)
  assert.equal(good.contact, 'good')
  assert.equal(offCenter.contact, 'good')
  assert.equal(good.speed, offCenter.speed)
  assert.ok(good.speed < centered.speed)
  assert.equal(edge.message, 'Good return!')
  assert.equal(edge.returns, 1)
})

test('very weak contact hits the net and a swing outside sideways reach misses', () => {
  const weak = createPractice()
  assert.equal(hit(weak, 0.49).contact, 'weak')
  assert.equal(weak.message, 'Weak contact. Into the net.')
  assert.equal(weak.returns, 0)

  const far = createPractice()
  assert.equal(hit(far, 0.65).contact, null)
  assert.match(far.message, /^Missed/)
  assert.equal(far.returns, 0)
})

test('a swing shortly before the bounce can connect as the ball moves into reach', () => {
  const state = createPractice()
  advanceUntil(state, () => state.ball?.z >= 0.74)
  assert.equal(state.ball.bounced, false)
  swing(state)
  advanceUntil(state, () => !state.ball)
  assert.equal(state.returns, 1)
})

test('an incoming ball near the paddle still requires a swing', () => {
  const state = createPractice()
  advanceUntil(state, () => state.ball?.z >= COURT.paddleZ)
  movePaddle(state, state.ball.x)
  advanceUntil(state, () => !state.ball)
  assert.equal(state.returns, 0)
})

test('left feeds use a forehand and right feeds use a backhand even after moving into position', () => {
  const state = createPractice()
  hit(state)
  for (const [aim, stroke] of [[-0.7, 'forehand'], [0.86, 'backhand']]) {
    movePaddle(state, aim)
    advanceUntil(state, () => state.ball?.bounced && state.ball.z >= COURT.paddleZ)
    swing(state)
    assert.equal(state.stroke, stroke)
    stepPractice(state)
    assert.equal(state.ball.hitter, 'player')
    const { x, y, z } = state.ball
    const pose = racketPose(state.paddleX, state.paddleY, COURT.paddleZ, -1, state)
    assert.deepEqual([pose.x, pose.y, pose.z], [x, y, z])
    swing(state)
    assert.equal(state.stroke, stroke)
    advanceUntil(state, () => !state.ball)
  }
})

test('forehand and backhand follow through in opposite directions before returning to ready', () => {
  const state = createPractice()
  swing(state)
  for (let i = 0; i < 23; i++) stepPractice(state)
  const pose = (stroke) => racketPose(0, 0.49, COURT.paddleZ, -1, { ...state, stroke })
  assert.ok(pose('forehand').x > 0)
  assert.ok(pose('backhand').x < 0)
  assert.ok(pose('forehand').y > pose('backhand').y)
  advanceUntil(state, () => state.swingTime === 0)
  assert.deepEqual(pose('forehand'), pose('backhand'))
})

test('the CPU returns a legal shot and harder levels send it back faster', () => {
  const speeds = ['Easy', 'Normal', 'Hard'].map((difficulty) => {
    const state = createMatch(difficulty)
    advanceUntil(state, () => state.ball?.bounced && state.ball.z >= 1.15)
    movePaddle(state, state.ball.x)
    swing(state)
    advanceUntil(state, () => state.ball?.hitter === 'player')
    advanceUntil(state, () => state.ball?.hitter === 'cpu')
    assert.equal(state.ball.contact, 'good')
    assert.equal(state.ball.bounced, false)
    assert.equal(state.match.cpu.swingTime > 0, true)
    assert.equal(state.match.playerScore + state.match.cpuScore, 0)
    return state.ball.vz
  })
  assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2])
})

test('a match reports each paddle hit and table bounce once', () => {
  const state = createMatch()
  const contacts = []
  const onContact = (contact) => contacts.push(contact)
  advanceUntil(state, () => state.ball?.bounced && state.ball.z >= 1.15, onContact)
  movePaddle(state, state.ball.x)
  swing(state)
  advanceUntil(state, () => state.match.rally === 2, onContact)
  assert.deepEqual(contacts, ['paddle', 'table', 'paddle', 'table', 'paddle'])
})

test('an empty swing and a ball falling past the table report no contact', () => {
  const state = createPractice()
  const contacts = []
  const onContact = (contact) => contacts.push(contact)
  swing(state)
  advanceUntil(state, () => state.swingTime === 0, onContact)
  advanceUntil(state, () => Boolean(state.ball), onContact)
  state.ball.x = COURT.halfWidth + 0.2
  advanceUntil(state, () => !state.ball, onContact)
  assert.deepEqual(contacts, ['paddle'])
})

test('a weak player shot into the net awards the CPU a single point', () => {
  const state = createMatch()
  assert.equal(hit(state, 0.49).contact, 'weak')
  assert.equal(state.match.cpuScore, 1)
  assert.equal(state.match.playerScore, 0)
  assert.equal(state.message, 'Point to CPU. Into the net.')
})

test('a selected lane controls where good returns and perfect smashes land', () => {
  for (const [depth, contact] of [[1.15, 'good'], [COURT.paddleZ, 'perfect']]) {
    for (const targetX of [-0.72, 0, 0.72]) {
      const state = createMatch()
      state.feeds = 1 // A wide incoming serve makes the automatic smash favor the opposite side.
      advanceUntil(state, () => state.ball?.bounced && state.ball.z >= depth)
      movePaddle(state, state.ball.x)
      swing(state, targetX)
      stepPractice(state)
      assert.equal(state.ball.hitter, 'player')
      assert.equal(state.ball.contact, contact)
      advanceUntil(state, () => state.bounce?.z < 0)
      assert.ok(Math.abs(state.bounce.x - targetX) < 0.01)
    }
  }
})

test('the match reports returns and keeps the point winner visible until the next serve', () => {
  const state = createMatch()
  advanceUntil(state, () => state.ball?.bounced && state.ball.z >= 1.15)
  movePaddle(state, 0.8)
  assert.equal(swingCue(state), 'outOfReach')
  movePaddle(state, state.ball.x)
  assert.equal(swingCue(state), 'good')
  swing(state)
  assert.equal(swingCue(state), null)
  advanceUntil(state, () => state.match.rally === 1)
  assert.equal(state.impact.contact, 'good')
  advanceUntil(state, () => state.match.rally === 2)
  assert.equal(state.match.pointWinner, null)
  advanceUntil(state, () => !state.ball)
  assert.equal(state.match.pointWinner, 'cpu')
  assert.equal(state.match.rally, 2)
  advanceUntil(state, () => Boolean(state.ball))
  assert.equal(state.match.pointWinner, null)
  assert.equal(state.match.rally, 0)
  assert.equal(state.match.cpuScore, 1)
})

test('legal Hard CPU returns stay inside the paddle travel range at the ideal hit depth', () => {
  const state = createMatch('Hard')
  let cpuReturns = 0
  for (let frame = 0; frame < 120 * 180 && !state.match.winner; frame++) {
    const ball = state.ball
    if (ball?.hitter === 'cpu' && !ball.netHit && ball.bounced && ball.z >= 1.15) {
      movePaddle(state, ball.x)
      swing(state)
    }
    const hitter = ball?.hitter
    stepPractice(state)
    if (hitter === 'player' && state.ball?.hitter === 'cpu' && state.ball.contact === 'good') {
      const { x, z, vx, vz } = state.ball
      const contactX = x + vx * (COURT.paddleZ - z) / vz
      assert.ok(Math.abs(contactX) <= COURT.paddleLimit + 1e-9)
      cpuReturns++
    }
  }
  assert.ok(cpuReturns >= 10)
  assert.ok(state.match.winner)
})

test('Extreme beats early center shots but can be beaten with timed returns', () => {
  function play(difficulty, { swingDepth, reactionDelay, maxAimError, aimForCorners = false }) {
    const state = createMatch(difficulty)
    let lastIncoming
    let lastHitter
    let incomingShots = 0
    let reactionTime = 0
    let swung = false
    for (let frame = 0; frame < 360 / STEP && !state.match.winner; frame++) {
      const ball = state.ball
      if (ball?.hitter === 'cpu' && !ball.netHit) {
        if (ball !== lastIncoming || lastHitter !== 'cpu') {
          incomingShots += 1
          reactionTime = 0
          swung = false
        }
        reactionTime += STEP
        if (reactionTime >= reactionDelay) {
          const timeToPaddle = Math.max(0, (COURT.paddleZ - ball.z) / ball.vz)
          const aimError = Math.sin(incomingShots * 2.3) * maxAimError
          const offset = ball.x + ball.vx * timeToPaddle + aimError - state.paddleX
          const movement = Math.max(-2.4 * STEP, Math.min(2.4 * STEP, offset))
          movePaddle(state, state.paddleX + movement)
        }
        if (!swung && ball.z >= swingDepth) {
          const corner = state.match.cpu.x >= 0 ? -0.72 : 0.72
          swing(state, aimForCorners ? corner : 0)
          swung = true
        }
      }
      lastIncoming = ball
      lastHitter = ball?.hitter
      stepPractice(state)
    }
    return state.match
  }

  const earlyCenter = { swingDepth: 1.11, reactionDelay: 0.13, maxAimError: 0.04 }
  const lateCorners = { swingDepth: 1.52, reactionDelay: 0.16, maxAimError: 0.03, aimForCorners: true }
  assert.equal(play('Hard', earlyCenter).winner, 'player')
  assert.equal(play('Extreme', earlyCenter).winner, 'cpu')
  const closeMatch = play('Extreme', lateCorners)
  assert.equal(closeMatch.winner, 'player')
  assert.ok(closeMatch.cpuScore >= 5)
})

test('the match continues at 11–10 and stops serving when a side wins by two', () => {
  const state = createMatch()
  state.match.playerScore = 10
  state.match.cpuScore = 10
  advanceUntil(state, () => state.match.cpuScore === 11)
  assert.equal(state.match.winner, null)
  advanceUntil(state, () => state.match.cpuScore === 12)
  assert.equal(state.match.winner, 'cpu')
  for (let i = 0; i < 240; i++) stepPractice(state)
  assert.equal(state.ball, null)
  assert.equal(state.match.cpuScore, 12)
})
