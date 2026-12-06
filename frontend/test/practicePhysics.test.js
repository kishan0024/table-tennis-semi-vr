import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURT, createMatch, createPractice, movePaddle, stepPractice, swing } from '../src/practicePhysics.js'

function advanceUntil(state, condition) {
  for (let frame = 0; frame < 480; frame++) {
    if (condition()) return
    stepPractice(state)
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

test('a weak player shot into the net awards the CPU a single point', () => {
  const state = createMatch()
  assert.equal(hit(state, 0.49).contact, 'weak')
  assert.equal(state.match.cpuScore, 1)
  assert.equal(state.match.playerScore, 0)
  assert.equal(state.message, 'Point to CPU. Into the net.')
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
