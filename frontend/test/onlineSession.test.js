
import assert from 'node:assert/strict'
import test from 'node:test'
import { createOnlineSession, onlineSessionKey, projectedCourt } from '../src/onlineSession.js'

function matchAt(x, shot = 1) {
  const paddle = { x, y: 0.5, bodyX: x + 0.12, swingTime: 0, stroke: 'forehand', strokeContact: null }
  return {
    round: 0, shot, hits: 1, bounces: 0,
    paddles: [paddle, { ...paddle, x: -0.5, bodyX: -0.62 }],
    ball: { x, y: 0.2, z: 1.2, vx: 0.6, vz: -3, hitter: 0 },
    bounce: { x: 0.2, z: -0.4, time: 0.2 },
    impact: null,
  }
}

test('both seats see the same rally from opposite ends of the court', () => {
  const previous = matchAt(0)
  const match = matchAt(0.4)
  match.paddles[0].strokeContact = { x: 0.3, y: 0.4, z: 1.55, timeLeft: 0.2 }
  const host = projectedCourt(previous, match, 0, 0.5)
  const guest = projectedCourt(previous, match, 1, 0.5)
  assert.equal(host.ball.x, 0.2)
  assert.equal(guest.ball.x, -host.ball.x)
  assert.equal(guest.ball.z, -host.ball.z)
  assert.equal(guest.ball.vz, -host.ball.vz)
  assert.equal(host.ball.hitter, 'player')
  assert.equal(guest.ball.hitter, 'cpu')
  assert.equal(guest.paddleX, 0.5)
  assert.equal(guest.feeder.strokeContact.z, -1.55)
  assert.equal(guest.bounce.z, -host.bounce.z)
  assert.equal(match.ball.hitter, 0)
})

test('a new shot does not interpolate through the previous shot', () => {
  const frame = projectedCourt(matchAt(-0.7, 1), matchAt(0.7, 2), 0, 0)
  assert.equal(frame.ball.x, 0.7)
})

test('session stores a private seat, suppresses paused input, and resumes with its token', async (t) => {
  const storage = new Map()
  const instances = []
  class Socket {
    static OPEN = 1
    readyState = 0
    bufferedAmount = 0
    sent = []
    constructor(url) {
      this.url = url
      instances.push(this)
    }
    send(data) { this.sent.push(JSON.parse(data)) }
    close() { this.disconnect() }
    open() {
      this.readyState = Socket.OPEN
      this.onopen()
    }
    disconnect() {
      this.readyState = 3
      this.onclose()
    }
    receive(message) { this.onmessage({ data: JSON.stringify(message) }) }
  }
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => ({ callback, delay }))
  t.mock.method(globalThis, 'clearTimeout', () => {})
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'clearInterval', () => {})
  const priorSocket = globalThis.WebSocket
  globalThis.WebSocket = Socket
  globalThis.location = { href: 'https://table.example/#online', protocol: 'https:' }
  globalThis.sessionStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) }
  t.after(() => {
    globalThis.WebSocket = priorSocket
    delete globalThis.location
    delete globalThis.sessionStorage
  })
  let view
  const audio = []
  const session = createOnlineSession((value) => { view = value }, (contact) => audio.push(contact))
  t.after(() => session.dispose())
  session.start()
  session.enter({ type: 'create', avatar: 'mira', name: 'Host' })
  const first = instances[0]
  assert.equal(first.url.href, 'wss://table.example/api/online')
  first.open()
  assert.equal(first.sent[0].type, 'create')
  first.receive({ type: 'seat', code: 'ABC234', token: 'private', seat: 0 })
  const state = { phase: 'playing', match: matchAt(0), paused: false }
  first.receive({ type: 'state', state })
  assert.equal(JSON.parse(storage.get(onlineSessionKey)).token, 'private')
  session.move(0.99)
  session.frame(performance.now())
  assert.deepEqual(first.sent.at(-1), { type: 'input', x: 0.92 })
  const length = first.sent.length
  first.receive({ type: 'state', state: { ...state, paused: true } })
  session.swing()
  assert.equal(first.sent.length, length)
  first.disconnect()
  assert.equal(view.connection, 'reconnecting')
  const retry = globalThis.setTimeout.mock.calls.findLast((call) => call.arguments[1] === 350)
  retry.arguments[0]()
  instances[1].open()
  assert.deepEqual(instances[1].sent[0], { type: 'resume', code: 'ABC234', token: 'private' })
  instances[1].receive({ type: 'seat', code: 'ABC234', token: 'private', seat: 0 })
  instances[1].receive({ type: 'state', state })
  instances[1].receive({ type: 'state', state: { ...state, match: { ...state.match, hits: 2, bounces: 1 } } })
  assert.deepEqual(audio, ['paddle', 'table'])
  session.leave()
  assert.equal(instances[1].sent.at(-1).type, 'leave')
  assert.equal(storage.has(onlineSessionKey), false)
})

