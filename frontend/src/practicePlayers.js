import * as THREE from 'three'
import { COURT } from './practicePhysics.js'
import { racketPose } from './practiceStrokes.js'

export const PRACTICE_FLOOR = -0.54
export const PLAYER_DEPTH = { near: 1.91, far: -2.07 }
const up = new THREE.Vector3(0, 1, 0)
const bodyStyles = {
  mira: { skin: '#c78455', shirt: '#d95146', shorts: '#4c233c', hair: '#30221e', trim: '#f8d7aa', shoe: '#e8ddd0', build: 0.91 },
  dante: { skin: '#915332', shirt: '#234896', shorts: '#212541', hair: '#30201a', trim: '#60bae1', shoe: '#e9dbc2', build: 1.17 },
  ren: { skin: '#e6ad83', shirt: '#e5a829', shorts: '#292832', hair: '#222630', trim: '#343640', shoe: '#2d3038', build: 0.98 },
  ines: { skin: '#be7d50', shirt: '#13686a', shorts: '#173b3f', hair: '#35251e', trim: '#75c7a8', shoe: '#e3cdae', build: 1.08 },
}
const torsoProfile = [
  [0.16, 0], [0.183, 0.04], [0.174, 0.15], [0.205, 0.27],
  [0.229, 0.31], [0.231, 0.37], [0.208, 0.42], [0.122, 0.451], [0, 0.454],
]

function jerseyGeometry(id, style) {
  const geometry = new THREE.LatheGeometry(torsoProfile.map(([x, y]) => new THREE.Vector2(x, y)), 32)
  const vertices = geometry.attributes.position
  const shirt = new THREE.Color(style.shirt)
  const trim = new THREE.Color(style.trim)
  const colors = []
  for (let i = 0; i < vertices.count; i++) {
    const x = Math.abs(vertices.getX(i))
    const y = vertices.getY(i)
    let panel = false
    switch (id) {
      case 'dante': panel = y >= 0.31 && y < 0.38; break
      case 'ren': panel = y > 0.40 || (y > 0.24 && x > 0.18); break
      case 'mira': panel = y < 0.32 && x > 0.142; break
      case 'ines': panel = y < 0.31 && x > 0.16; break
    }
    colors.push(...(panel ? trim : shirt).toArray())
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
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
  const lip = material('#8e4238')
  const paddleRed = material('#c3332b')
  const jersey = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 })

  function part(parent, geometry, surface, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(geometry, surface)
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    parent.add(mesh)
    return mesh
  }

  function makePlayer(avatar) {
    const id = avatar?.id ?? 'ren'
    const style = bodyStyles[id] ?? bodyStyles.ren
    const skin = material(style.skin)
    const shirt = material(style.shirt)
    const shorts = material(style.shorts)
    const hair = material(style.hair)
    const trim = material(style.trim)
    const shoeColor = material(style.shoe)
    const hairLight = material(new THREE.Color(style.hair).lerp(new THREE.Color('#86624c'), 0.23))
    const wood = material('#e6b777')
    const root = new THREE.Group()
    scene.add(root)

    const trunk = new THREE.Group()
    root.add(trunk)
    const { build } = style
    part(trunk, sphere, shorts, 0, 0.008, 0, 0.184 * build, 0.107, 0.122 * build)
    part(trunk, jerseyGeometry(id, style), jersey, 0, 0.035, 0, build, 1, 0.64 * build)
    part(trunk, sphere, trim, 0, 0.466, 0, 0.106, 0.024, 0.085)
    part(trunk, sphere, skin, 0, 0.505, 0.01, 0.067, 0.071, 0.065)
    for (const side of [-1, 1]) {
      part(trunk, sphere, trim, side * 0.035, 0.454, 0.087, 0.013, 0.052, 0.014).rotation.z = -side * 0.72
    }

    const head = new THREE.Group()
    head.position.set(0, 0.64, 0.026)
    trunk.add(head)
    const smiles = id === 'dante' || id === 'ines'
    part(head, sphere, skin, 0, 0.023, 0, 0.127 * Math.sqrt(build), 0.137, 0.113)
    part(head, sphere, skin, 0, -0.049, 0.023, 0.100 * build, 0.097, 0.087)
    part(head, sphere, skin, 0, -0.013, 0.112, 0.023, 0.033, 0.026)
    part(head, sphere, lip, 0, -0.064, 0.107, smiles ? 0.039 : 0.028, smiles ? 0.012 : 0.005, 0.013)
    if (smiles) part(head, sphere, eyeWhite, 0, -0.061, 0.118, 0.033, 0.006, 0.003)
    for (const side of [-1, 1]) {
      part(head, sphere, skin, side * 0.126, -0.012, 0, 0.031, 0.043, 0.026)
      part(head, sphere, hair, side * 0.049, 0.025, 0.103, 0.034, 0.016, 0.014)
      part(head, sphere, eyeWhite, side * 0.049, 0.022, 0.111, 0.028, 0.012, 0.010)
      part(head, sphere, pupil, side * 0.047, 0.022, 0.120, 0.011, 0.011, 0.005)
      part(head, sphere, hair, side * 0.049, 0.052, 0.107, 0.033, 0.009, 0.010).rotation.z = side * 0.12
    }
    part(head, sphere, hair, 0, 0.077, -0.035, 0.14, 0.117, 0.121)
    switch (id) {
      case 'mira': {
        const tie = material('#ed6658')
        part(head, sphere, hair, 0, 0.134, -0.129, 0.092, 0.100, 0.087)
        part(head, sphere, tie, 0, 0.103, -0.182, 0.048, 0.040, 0.038)
        for (let i = 0; i < 7; i++) {
          const width = 0.055 - i * 0.004
          const x = -i * 0.011
          const y = 0.067 - i * 0.047
          const z = -0.191 - Math.sin(i * 0.55) * 0.061
          for (const side of [-1, 1]) {
            part(head, sphere, side > 0 ? hair : hairLight, x + side * width * 0.32, y + side * 0.008, z,
              width * 0.78, 0.042, width).rotation.z = side * 0.48
          }
        }
        part(head, sphere, hair, -0.064, 0.103, 0.063, 0.072, 0.045, 0.075).rotation.z = 0.48
        part(head, sphere, hairLight, 0.066, 0.103, 0.065, 0.067, 0.032, 0.079).rotation.z = -0.55
        break
      }
      case 'dante':
        part(head, sphere, hair, 0, 0.122, 0.009, 0.135, 0.062, 0.111)
        for (let i = 0; i < 23; i++) {
          const angle = i * 2.4
          const radius = Math.sqrt(i / 22)
          part(head, sphere, i % 3 ? hair : hairLight, Math.cos(angle) * radius * 0.109,
            0.182 - radius * 0.030, Math.sin(angle) * radius * 0.087 + 0.01, 0.031, 0.031, 0.031)
        }
        break
      case 'ines':
        for (let i = 0; i < 16; i++) {
          const angle = i * 2.4
          const radius = Math.sqrt(i / 15)
          part(head, sphere, i % 3 ? hair : hairLight, Math.cos(angle) * radius * 0.101 - 0.023,
            0.230 - radius * 0.051, -0.081 + Math.sin(angle) * radius * 0.079, 0.054, 0.060, 0.054)
        }
        part(head, sphere, trim, 0, 0.109, 0.002, 0.136, 0.034, 0.119).rotation.x = 0.24
        part(head, sphere, hair, 0.025, 0.079, 0.096, 0.082, 0.027, 0.035).rotation.z = -0.31
        break
      default:
        for (let i = 0; i < 5; i++) {
          const lock = part(head, sphere, i % 2 ? hairLight : hair, -0.093 + i * 0.039,
            0.144 - i * 0.015, 0.053 + i * 0.006, 0.043, 0.104, 0.073)
          lock.rotation.z = -0.84 + i * 0.11
        }
    }

    const arms = [-1, 1].map((side) => ({
      sleeve: part(root, joint, id === 'ren' ? trim : shirt, 0, 0, 0, 0.080 * build, 1, 0.080 * build),
      binding: part(root, joint, id === 'ren' ? shirt : trim, 0, 0, 0, 0.070 * build, 1, 0.070 * build),
      upper: part(root, joint, skin, 0, 0, 0, 0.057 * build, 1, 0.057 * build),
      elbow: part(root, sphere, skin, 0, 0, 0, 0.051, 0.051, 0.051),
      lower: part(root, joint, skin, 0, 0, 0, 0.049, 1, 0.049),
      hand: side < 0 ? part(root, sphere, skin, 0, 0, 0, 0.044, 0.052, 0.031) : null,
    }))
    const legs = [-1, 1].map(() => {
      const shoe = new THREE.Group()
      root.add(shoe)
      part(shoe, sphere, sole, 0, 0.027, 0.041, 0.073, 0.028, 0.122)
      part(shoe, sphere, shoeColor, 0, 0.058, 0.037, 0.066, 0.045, 0.113)
      for (let i = 0; i < 3; i++) {
        part(shoe, box, sole, 0, 0.102 - i * 0.006, 0.055 + i * 0.021, 0.060 - i * 0.006, 0.007, 0.010)
      }
      return {
        shorts: part(root, joint, shorts, 0, 0, 0, 0.091 * build, 1, 0.091 * build),
        thigh: part(root, joint, skin, 0, 0, 0, 0.079 * build, 1, 0.079 * build),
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
      part(racket, paddleFace, side > 0 ? paddleRed : pupil, 0, 0, side * 0.013,
        0.131, 0.007, 0.128).rotation.x = Math.PI / 2
    }
    const grip = new THREE.Group()
    grip.position.set(0.013, -0.175, 0)
    racket.add(grip)
    const wrist = part(grip, sphere, skin, 0.041, -0.047, -0.012, 0.027, 0.027, 0.024)
    part(grip, sphere, skin, 0.025, -0.015, -0.017, 0.030, 0.041, 0.020).rotation.z = 0.41
    // The thumb and index finger brace opposite faces while the other fingers wrap the handle.
    part(grip, sphere, skin, 0.015, 0.026, 0.022, 0.012, 0.033, 0.011).rotation.z = 0.48
    part(grip, sphere, skin, -0.008, 0.044, -0.018, 0.010, 0.036, 0.011).rotation.z = 0.52
    for (let i = 0; i < 3; i++) {
      const fingerY = 0.003 - i * 0.016
      part(grip, sphere, skin, 0, fingerY, 0.019, 0.025 - i * 0.003, 0.009, 0.010)
      part(grip, sphere, skin, -0.020 + i * 0.003, fingerY, 0.009, 0.009, 0.008, 0.014)
    }
    return {
      root, trunk, head, arms, legs, racket, gripWrist: wrist.position.clone().add(grip.position),
      build, x: NaN, footstep: null,
    }
  }

  const near = makePlayer(player)
  const far = makePlayer(partner)
  near.root.rotation.y = Math.PI

  const shoulder = new THREE.Vector3()
  const elbow = new THREE.Vector3()
  const cuff = new THREE.Vector3()
  const cuffEdge = new THREE.Vector3()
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

  function plantFeet(rig, facing, dt) {
    const stance = 0.23
    const footTarget = (index) => rig.x + (index * 2 - 1) * facing * stance
    if (rig.legs.some((leg, index) => !Number.isFinite(leg.x) || Math.abs(leg.x - footTarget(index)) > 0.56)) {
      rig.legs.forEach((leg, index) => { leg.x = footTarget(index) })
      rig.footstep = null
    }
    if (!rig.footstep) {
      const drift = rig.x - (rig.legs[0].x + rig.legs[1].x) / 2
      const lead = drift * facing > 0 ? 1 : 0
      const index = Math.abs(footTarget(lead) - rig.legs[lead].x) > 0.085 ? lead : 1 - lead
      const leg = rig.legs[index]
      if (Math.abs(footTarget(index) - leg.x) > 0.085) {
        rig.footstep = { index, start: leg.x, progress: 0 }
      }
    }
    const step = rig.footstep
    if (!step) return
    step.progress = Math.min(1, step.progress + dt / 0.14)
    const blend = THREE.MathUtils.smoothstep(step.progress, 0, 1)
    rig.legs[step.index].x = THREE.MathUtils.lerp(step.start, footTarget(step.index), blend)
    if (step.progress === 1) rig.footstep = null
  }

  function pose(rig, bodyX, stroke, facing, ballX, seconds, dt) {
    const { turn, drive, transfer } = stroke
    rig.x = bodyX
    plantFeet(rig, facing, dt)
    const idle = Math.sin(seconds * 4) * 0.008
    const hipY = -0.125 + (stroke.y - 0.48) * 0.21 + idle - Math.abs(transfer) * 0.031
    rig.root.position.set(rig.x, 0, facing > 0 ? PLAYER_DEPTH.far : PLAYER_DEPTH.near)
    rig.root.updateMatrixWorld()
    rig.trunk.position.set(transfer * 0.075, hipY, 0.035 + drive * 0.048)
    rig.trunk.rotation.set(0.19 + drive * 0.14, turn, -transfer * 0.12)
    rig.trunk.updateMatrix()
    rig.head.rotation.set(-0.10, THREE.MathUtils.clamp((ballX - rig.x) * facing * 0.50 - turn * 0.72, -0.61, 0.61), 0)

    racketInWorld.set(stroke.x, stroke.y, stroke.z)
    rig.racket.position.copy(rig.root.worldToLocal(racketInWorld))
    rig.racket.rotation.set(stroke.pitch, stroke.yaw, stroke.roll)
    rig.racket.updateMatrix()

    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1
      const arm = rig.arms[i]
      shoulder.set(side * 0.195 * rig.build, 0.375, 0).applyMatrix4(rig.trunk.matrix)
      if (side === 1) {
        hand.copy(rig.gripWrist).applyMatrix4(rig.racket.matrix)
      } else {
        hand.set(-0.32 - transfer * 0.07, hipY + 0.16 + drive * 0.06, 0.26 - drive * 0.14)
      }
      elbow.copy(shoulder).lerp(hand, 0.48)
      elbow.x += side * (side > 0 ? 0.114 : 0.085)
      elbow.y -= side > 0 ? 0.077 : 0.093
      elbow.z -= 0.075
      cuff.copy(shoulder).lerp(elbow, 0.48)
      cuffEdge.copy(shoulder).lerp(elbow, 0.57)
      placeSegment(arm.sleeve, shoulder, cuff)
      placeSegment(arm.binding, cuff, cuffEdge)
      placeSegment(arm.upper, cuffEdge, elbow)
      placeSegment(arm.lower, elbow, hand)
      arm.elbow.position.copy(elbow)
      arm.hand?.position.copy(hand)

      const leg = rig.legs[i]
      const lift = rig.footstep?.index === i ? Math.sin(Math.PI * rig.footstep.progress) * 0.052 : 0
      leg.shoe.position.set((leg.x - rig.x) * facing, PRACTICE_FLOOR + lift, -side * 0.063)
      leg.shoe.rotation.y = side * 0.24 + turn * 0.19
      ankle.copy(leg.shoe.position)
      ankle.y += 0.071
      ankle.z -= 0.014
      hip.set(side * 0.106, -0.015, 0).applyMatrix4(rig.trunk.matrix)
      knee.copy(hip).lerp(ankle, 0.48)
      knee.x += side * 0.041
      knee.z += 0.17 + drive * 0.025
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
      const nearStroke = racketPose(state.paddleX, state.paddleY, COURT.paddleZ, -1, state)
      nearStroke.x *= widthScale
      pose(near, state.bodyX * widthScale, nearStroke, -1, ballX, seconds, dt)

      const opponent = state.match?.cpu ?? state.feeder
      const farStroke = racketPose(opponent.x, opponent.y, COURT.cpuPaddleZ, 1, opponent)
      farStroke.x *= widthScale
      const farTarget = (opponent.x - 0.12) * widthScale
      const farX = Number.isFinite(far.x) ? THREE.MathUtils.damp(far.x, farTarget, 13, dt) : farTarget
      pose(far, farX, farStroke, 1, ballX, seconds, dt)
    },
    get nearX() { return near.root.position.x },
    get farX() { return far.root.position.x },
  }
}
