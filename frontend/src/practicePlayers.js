import * as THREE from 'three'
import { COURT, SWING_DURATION } from './practicePhysics.js'

export const PRACTICE_FLOOR = -0.54
export const PLAYER_DEPTH = { near: 1.91, far: -2.07 }
const up = new THREE.Vector3(0, 1, 0)
const bodyStyles = {
  mira: { skin: '#d59266', shirt: '#ef634f', shorts: '#572a42', hair: '#2b211e', trim: '#fff0c9' },
  dante: { skin: '#996040', shirt: '#2864ad', shorts: '#18263c', hair: '#251c17', trim: '#81c8f3' },
  ren: { skin: '#e5ac80', shirt: '#edb42f', shorts: '#262a31', hair: '#222429', trim: '#343b44' },
  ines: { skin: '#ba7956', shirt: '#228e81', shorts: '#18443e', hair: '#28201b', trim: '#9ce9c8' },
}

export function createPracticePlayers(scene, player, partner, widthScale) {
  const sphere = new THREE.SphereGeometry(1, 16, 12)
  const joint = new THREE.CylinderGeometry(0.83, 1, 1, 12)
  const box = new THREE.BoxGeometry()
  const paddleFace = new THREE.CylinderGeometry(1, 1, 1, 32)
  const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 })
  const sole = material('#f3e6d0')
  const eyeWhite = material('#fff2dc')
  const pupil = material('#25211b')

  function part(parent, geometry, surface, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(geometry, surface)
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    parent.add(mesh)
    return mesh
  }

  function makePlayer(avatar) {
    const style = bodyStyles[avatar?.id] ?? bodyStyles.ren
    const skin = material(style.skin)
    const shirt = material(style.shirt)
    const shorts = material(style.shorts)
    const hair = material(style.hair)
    const trim = material(style.trim)
    const rubber = material(avatar?.accent ?? '#db5748')
    const wood = material('#e6b777')
    const root = new THREE.Group()
    scene.add(root)

    const trunk = new THREE.Group()
    root.add(trunk)
    const torso = new THREE.LatheGeometry([
      [0.16, 0], [0.183, 0.04], [0.174, 0.15], [0.205, 0.27],
      [0.231, 0.37], [0.208, 0.42], [0.122, 0.451], [0, 0.454],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 24)
    part(trunk, sphere, shorts, 0, 0.008, 0, 0.184, 0.115, 0.122)
    part(trunk, torso, shirt, 0, 0.035, 0, 1, 1, 0.64)
    part(trunk, sphere, trim, 0, 0.466, 0.009, 0.100, 0.028, 0.083)
    part(trunk, sphere, skin, 0, 0.505, 0.01, 0.067, 0.071, 0.065)
    part(trunk, sphere, trim, 0, 0.406, -0.095, 0.105, 0.020, 0.021)
    part(trunk, box, trim, -0.101, 0.359, 0.126, 0.04, 0.036, 0.012)

    const head = new THREE.Group()
    head.position.set(0, 0.64, 0.026)
    trunk.add(head)
    part(head, sphere, skin, 0, 0, 0, 0.132, 0.158, 0.115)
    part(head, sphere, skin, 0, -0.014, 0.108, 0.029, 0.032, 0.025)
    part(head, sphere, material('#814239'), 0, -0.067, 0.102, 0.036, 0.010, 0.009)
    for (const side of [-1, 1]) {
      part(head, sphere, skin, side * 0.126, -0.012, 0, 0.031, 0.043, 0.026)
      part(head, sphere, eyeWhite, side * 0.049, 0.022, 0.102, 0.032, 0.016, 0.014)
      part(head, sphere, pupil, side * 0.048, 0.022, 0.114, 0.012, 0.013, 0.006)
      part(head, sphere, hair, side * 0.049, 0.054, 0.104, 0.038, 0.008, 0.011)
    }
    part(head, sphere, hair, 0, 0.077, -0.035, 0.14, 0.117, 0.121)
    switch (avatar?.id) {
      case 'mira': {
        const tie = material('#ed6658')
        part(head, sphere, hair, 0, 0.134, -0.129, 0.092, 0.100, 0.087)
        part(head, sphere, tie, 0, 0.103, -0.182, 0.048, 0.040, 0.038)
        for (let i = 0; i < 6; i++) {
          const width = 0.055 - i * 0.004
          part(head, sphere, hair, -i * 0.012, 0.064 - i * 0.054, -0.186 - i * 0.012, width, 0.045, width)
        }
        part(head, sphere, hair, -0.064, 0.103, 0.063, 0.072, 0.045, 0.075).rotation.z = 0.48
        break
      }
      case 'dante':
        for (let i = 0; i < 12; i++) {
          const angle = i / 12 * Math.PI * 2
          part(head, sphere, hair, Math.cos(angle) * 0.091, 0.131 + (i % 3) * 0.007,
            Math.sin(angle) * 0.080, 0.047, 0.048, 0.042)
        }
        break
      case 'ines':
        for (let i = 0; i < 10; i++) {
          const angle = i / 10 * Math.PI * 2
          part(head, sphere, hair, Math.cos(angle) * 0.090, 0.165 + (i % 3) * 0.014,
            -0.072 + Math.sin(angle) * 0.055, 0.055, 0.060, 0.055)
        }
        part(head, sphere, trim, 0, 0.098, 0.043, 0.132, 0.027, 0.101)
        break
      default:
        for (let i = 0; i < 5; i++) {
          const lock = part(head, sphere, hair, -0.108 + i * 0.044, 0.126 - i * 0.012,
            0.053 + i * 0.006, 0.050, 0.098, 0.073)
          lock.rotation.z = -0.77
        }
    }

    const arms = [-1, 1].map(() => ({
      sleeve: part(root, joint, shirt, 0, 0, 0, 0.080, 1, 0.080),
      upper: part(root, joint, skin, 0, 0, 0, 0.057, 1, 0.057),
      elbow: part(root, sphere, skin, 0, 0, 0, 0.051, 0.051, 0.051),
      lower: part(root, joint, skin, 0, 0, 0, 0.049, 1, 0.049),
      hand: part(root, sphere, skin, 0, 0, 0, 0.046, 0.058, 0.037),
    }))
    const legs = [-1, 1].map(() => {
      const shoe = new THREE.Group()
      root.add(shoe)
      part(shoe, sphere, sole, 0, 0.027, 0.041, 0.073, 0.028, 0.122)
      part(shoe, sphere, shorts, 0, 0.058, 0.037, 0.066, 0.045, 0.113)
      part(shoe, box, trim, 0, 0.094, 0.070, 0.075, 0.008, 0.015)
      return {
        shorts: part(root, joint, shorts, 0, 0, 0, 0.091, 1, 0.091),
        thigh: part(root, joint, skin, 0, 0, 0, 0.079, 1, 0.079),
        shin: part(root, joint, skin, 0, 0, 0, 0.065, 1, 0.065),
        sock: part(root, joint, sole, 0, 0, 0, 0.054, 1, 0.054),
        shoe,
      }
    })

    const racket = new THREE.Group()
    root.add(racket)
    part(racket, box, wood, 0, -0.162, 0, 0.038, 0.141, 0.026)
    part(racket, paddleFace, wood, 0, 0, 0, 0.139, 0.024, 0.137).rotation.x = Math.PI / 2
    for (const side of [-1, 1]) {
      part(racket, paddleFace, side < 0 ? rubber : pupil, 0, 0, side * 0.012,
        0.131, 0.007, 0.128).rotation.x = Math.PI / 2
    }
    return { root, trunk, head, arms, legs, racket, x: NaN, phase: 0 }
  }

  const near = makePlayer(player)
  const far = makePlayer(partner)
  near.root.rotation.y = Math.PI

  const shoulder = new THREE.Vector3()
  const elbow = new THREE.Vector3()
  const cuff = new THREE.Vector3()
  const hand = new THREE.Vector3()
  const hip = new THREE.Vector3()
  const hem = new THREE.Vector3()
  const knee = new THREE.Vector3()
  const calf = new THREE.Vector3()
  const ankle = new THREE.Vector3()
  const racketInWorld = new THREE.Vector3()
  const segment = new THREE.Vector3()

  function placeSegment(mesh, start, end) {
    mesh.position.copy(start).lerp(end, 0.5)
    segment.subVectors(end, start)
    const length = segment.length()
    mesh.scale.y = length
    if (length > 0.0001) mesh.quaternion.setFromUnitVectors(up, segment.divideScalar(length))
  }

  function pose(rig, racketX, racketY, racketZ, facing, swing, arc, ballX, seconds, dt) {
    const targetX = racketX - facing * 0.43
    const oldX = Number.isFinite(rig.x) ? rig.x : targetX
    const step = 1 - Math.exp(-dt * 17)
    rig.x = targetX + THREE.MathUtils.clamp((oldX - targetX) * (1 - step), -0.20, 0.20)
    const distance = Math.abs(rig.x - oldX)
    rig.phase += distance * 15
    const moving = Math.min(1, distance / Math.max(dt, 0.001) * 0.8)
    const idle = Math.sin(seconds * 4) * 0.011
    const hipY = -0.09 + (racketY - 0.48) * 0.32 + idle - swing * 0.045
    rig.root.position.set(rig.x, 0, facing > 0 ? PLAYER_DEPTH.far : PLAYER_DEPTH.near)
    rig.root.updateMatrixWorld()
    rig.trunk.position.set(-swing * 0.042, hipY, swing * 0.052)
    rig.trunk.rotation.set(0.10 + swing * 0.18, swing * 0.43, -swing * 0.12)
    rig.trunk.updateMatrix()
    rig.head.rotation.set(-0.09, THREE.MathUtils.clamp((ballX - rig.x) * facing * 0.45, -0.43, 0.43), 0)

    racketInWorld.set(racketX + arc * 0.14 * facing, racketY - arc * 0.04, racketZ - arc * 0.09 * facing)
    rig.racket.position.copy(rig.root.worldToLocal(racketInWorld))
    rig.racket.rotation.set(0.13 - swing * 0.77, 0.22 + swing * 0.67, -0.34 - swing * 0.58)
    rig.racket.updateMatrix()

    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1
      const arm = rig.arms[i]
      shoulder.set(side * 0.195, 0.375, 0).applyMatrix4(rig.trunk.matrix)
      if (side === 1) {
        hand.set(0, -0.205, 0).applyMatrix4(rig.racket.matrix)
      } else {
        hand.set(-0.31 - swing * 0.061, hipY + 0.12, 0.16 + swing * 0.12)
      }
      elbow.copy(shoulder).lerp(hand, 0.48)
      elbow.x += side * 0.106
      elbow.y -= 0.102
      elbow.z -= 0.069
      cuff.copy(shoulder).lerp(elbow, 0.55)
      placeSegment(arm.sleeve, shoulder, cuff)
      placeSegment(arm.upper, cuff, elbow)
      placeSegment(arm.lower, elbow, hand)
      arm.elbow.position.copy(elbow)
      arm.hand.position.copy(hand)

      const leg = rig.legs[i]
      const stride = Math.sin(rig.phase + i * Math.PI) * moving
      const lift = Math.max(0, stride) * 0.055
      leg.shoe.position.set(side * 0.202 + stride * 0.101, PRACTICE_FLOOR + lift, side * 0.058)
      leg.shoe.rotation.y = side * 0.19
      ankle.copy(leg.shoe.position)
      ankle.y += 0.071
      ankle.z -= 0.014
      hip.set(side * 0.105, hipY, -0.004)
      knee.copy(hip).lerp(ankle, 0.48)
      knee.z += 0.155 + swing * 0.043
      hem.copy(hip).lerp(knee, 0.69)
      calf.copy(knee).lerp(ankle, 0.73)
      placeSegment(leg.shorts, hip, hem)
      placeSegment(leg.thigh, hem, knee)
      placeSegment(leg.shin, knee, calf)
      placeSegment(leg.sock, calf, ankle)
    }
  }

  return {
    update(state, seconds, dt) {
      const { ball } = state
      const ballX = (ball?.x ?? 0) * widthScale
      const swingProgress = state.swingTime / SWING_DURATION
      const followThrough = Math.sin(Math.PI * swingProgress)
      const arc = Math.sin(Math.PI * 2 * swingProgress)
      pose(near, state.paddleX * widthScale, state.paddleY, COURT.paddleZ, -1, followThrough, arc, ballX, seconds, dt)
      const cpu = state.match?.cpu
      if (cpu) {
        const progress = cpu.swingTime / SWING_DURATION
        pose(far, cpu.x * widthScale, cpu.y, COURT.cpuPaddleZ, 1,
          Math.sin(Math.PI * progress), Math.sin(Math.PI * 2 * progress), ballX, seconds, dt)
      } else {
        const feeding = ball && ball.vz > 0 ? Math.max(0, 1 - (ball.z - COURT.cpuPaddleZ) / 0.85) : 0
        const preparing = ball ? 0 : Math.max(0, 1 - state.wait / 0.19)
        pose(far, ballX * feeding, 0.41 + feeding * 0.18, COURT.cpuPaddleZ, 1,
          preparing * 0.5 + feeding * 0.9, preparing - feeding, ballX, seconds, dt)
      }
    },
    get nearX() { return near.root.position.x },
    get farX() { return far.root.position.x },
  }
}
