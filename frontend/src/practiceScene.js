import * as THREE from 'three'
import { COURT_VIEW, VIEW_HEIGHT, VIEW_WIDTH } from './practiceCanvas.js'
import { COURT, swingCue } from './practicePhysics.js'
import { CUE_RADIUS, MAX_TRAIL_PARTICLES, contactColor, drawShotTrail, impactRing } from './practiceEffects.js'
import { createPracticePlayers, PLAYER_DEPTH, PRACTICE_FLOOR } from './practicePlayers.js'

const { horizontalScale, verticalScale, depthScale, cameraHeight, horizon } = COURT_VIEW
const widthScale = horizontalScale / verticalScale
const tableWidth = COURT.halfWidth * 2 * widthScale
const tableLength = COURT.halfLength * 2

export function createPracticeScene(canvas, player, partner) {
  const attributes = { alpha: true, antialias: true }
  const context = canvas.getContext('webgl2', attributes)
  if (!context) return null

  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attributes })
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const focalLength = verticalScale / depthScale
  const fieldOfView = THREE.MathUtils.radToDeg(2 * Math.atan(VIEW_HEIGHT / (2 * focalLength)))
  const camera = new THREE.PerspectiveCamera(fieldOfView, VIEW_WIDTH / VIEW_HEIGHT, 0.1, 20)
  camera.position.set(0, cameraHeight, COURT.halfLength + 1 / depthScale)

  scene.add(new THREE.HemisphereLight('#fff1d3', '#788567', 2.06))
  const sunlight = new THREE.DirectionalLight('#ffe3af', 2.2)
  sunlight.position.set(-3, 6, 2)
  scene.add(sunlight)
  const fill = new THREE.DirectionalLight('#daf6ff', 1.13)
  fill.position.set(4, 2, -3)
  scene.add(fill)

  const basic = (color) => new THREE.MeshBasicMaterial({ color })
  const standard = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 })
  const unitBox = new THREE.BoxGeometry()
  const plane = new THREE.PlaneGeometry(1, 1)

  function block(surface, x, y, z, width, height, length) {
    const mesh = new THREE.Mesh(unitBox, surface)
    mesh.position.set(x, y, z)
    mesh.scale.set(width, height, length)
    scene.add(mesh)
    return mesh
  }

  const green = basic('#226c51')
  const apron = standard('#154f3b')
  const frame = standard('#263e36')
  const stripe = basic('#fff0ca')
  const meshThread = basic('#25392f')
  const meshBacking = new THREE.MeshBasicMaterial({
    color: '#142c26', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
  })
  block(green, 0, -0.022, 0, tableWidth, 0.044, tableLength)
  block(apron, 0, -0.079, 0, tableWidth - 0.02, 0.07, tableLength - 0.02)
  block(stripe, 0, 0.001, 0, 0.009, 0.002, tableLength)
  for (const side of [-1, 1]) {
    block(stripe, side * (tableWidth / 2 - 0.01), 0.001, 0, 0.018, 0.002, tableLength)
    block(stripe, 0, 0.001, side * (tableLength / 2 - 0.01), tableWidth, 0.002, 0.018)
    block(apron, side * 1.12, -0.27, 0, 0.052, 0.068, 2.64)
    for (const z of [-1.19, 1.19]) {
      block(frame, side * 1.12, (PRACTICE_FLOOR - 0.07) / 2, z, 0.076, -PRACTICE_FLOOR - 0.07, 0.095)
      block(frame, side * 1.12, PRACTICE_FLOOR + 0.02, z, 0.15, 0.036, 0.19)
    }
  }
  const net = new THREE.Mesh(plane, meshBacking)
  net.scale.set(tableWidth, COURT.netHeight, 1)
  net.position.set(0, COURT.netHeight / 2, 0)
  scene.add(net)
  block(stripe, 0, COURT.netHeight, 0, tableWidth + 0.06, 0.012, 0.023)
  block(meshThread, 0, 0.014, 0, tableWidth + 0.06, 0.01, 0.013)
  for (let i = 1; i < 42; i++) {
    block(meshThread, tableWidth * (i / 42 - 0.5), COURT.netHeight / 2, 0, 0.003, COURT.netHeight, 0.003)
  }
  for (let i = 1; i < 5; i++) {
    block(meshThread, 0, COURT.netHeight * i / 5, 0, tableWidth, 0.003, 0.003)
  }
  for (const side of [-1, 1]) {
    block(frame, side * (tableWidth / 2 + 0.034), 0.081, 0, 0.038, 0.265, 0.043)
    block(stripe, side * (tableWidth / 2 + 0.034), 0.221, 0, 0.045, 0.013, 0.050)
  }

  const shadowMap = document.createElement('canvas')
  shadowMap.width = shadowMap.height = 64
  const shadowContext = shadowMap.getContext('2d')
  const gradient = shadowContext.createRadialGradient(32, 32, 5, 32, 32, 32)
  gradient.addColorStop(0, '#31220eef')
  gradient.addColorStop(0.58, '#31220e88')
  gradient.addColorStop(1, '#31220e00')
  shadowContext.fillStyle = gradient
  shadowContext.fillRect(0, 0, 64, 64)
  const shadowTexture = new THREE.CanvasTexture(shadowMap)
  shadowTexture.colorSpace = THREE.SRGBColorSpace

  function shadow(y, width, length, opacity) {
    const shape = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      map: shadowTexture, transparent: true, depthWrite: false, opacity,
    }))
    shape.rotation.x = -Math.PI / 2
    shape.position.y = y
    shape.scale.set(width, length, 1)
    scene.add(shape)
    return shape
  }
  const tableShadow = shadow(PRACTICE_FLOOR, 4.3, 5.1, 0.46)
  tableShadow.position.set(0.15, PRACTICE_FLOOR, 0.13)
  const nearShadow = shadow(PRACTICE_FLOOR + 0.002, 0.92, 0.66, 0.66)
  nearShadow.position.z = PLAYER_DEPTH.near + 0.04
  const farShadow = shadow(PRACTICE_FLOOR + 0.002, 0.85, 0.68, 0.65)
  farShadow.position.z = PLAYER_DEPTH.far - 0.02
  const ballShadow = shadow(0.003, 0.19, 0.19, 0.75)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), standard('#fff1cc'))
  ball.scale.setScalar(COURT.ballRadius)
  scene.add(ball)
  const trail = Array.from({ length: MAX_TRAIL_PARTICLES }, () => {
    const particle = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false,
    }))
    scene.add(particle)
    return particle
  })
  let particleIndex = 0
  function drawParticle(x, y, z, size, color, opacity) {
    const particle = trail[particleIndex++]
    particle.visible = true
    particle.position.set(x * widthScale, y, z)
    particle.scale.setScalar(size)
    particle.material.color.set(color)
    particle.material.opacity = opacity
  }
  const bounce = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32),
    new THREE.MeshBasicMaterial({ color: '#ffeeaa', transparent: true, depthWrite: false }))
  bounce.rotation.x = -Math.PI / 2
  scene.add(bounce)

  function ballRing(innerRadius, opacity) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(innerRadius, 1, 32),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity }))
    scene.add(mesh)
    return mesh
  }

  const cueBorder = ballRing(0.73, 0.9)
  cueBorder.material.color.set('#102023')
  cueBorder.scale.setScalar(CUE_RADIUS * 1.07)
  const cueRing = ballRing(0.8, 1)
  cueRing.scale.setScalar(CUE_RADIUS)
  cueRing.renderOrder = 1
  const strikeRing = ballRing(0.89, 1)

  const cast = createPracticePlayers(scene, player, partner, widthScale)

  return {
    resize(width, height, viewport) {
      renderer.setSize(width, height, false)
      camera.updateProjectionMatrix()
      // Fit the original court projection into the same viewport as the 2D renderer.
      const projection = camera.projectionMatrix.elements
      projection[0] *= VIEW_WIDTH * viewport.scale / width
      projection[5] *= VIEW_HEIGHT * viewport.scale / height
      projection[9] = 2 * (viewport.top + horizon * viewport.scale) / height - 1
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    },
    render(state, seconds, dt) {
      cast.update(state, seconds, dt)
      nearShadow.position.x = cast.nearX
      farShadow.position.x = cast.farX
      ball.visible = Boolean(state.ball)
      ballShadow.visible = ball.visible && Math.abs(state.ball.x) < COURT.halfWidth &&
        Math.abs(state.ball.z) < COURT.halfLength
      if (state.ball) {
        const { x, y, z } = state.ball
        ball.position.set(x * widthScale, y, z)
        ball.material.color.set(state.ball.contact === 'perfect' ? '#ffcf62' : '#fff1cc')
        ballShadow.position.set(ball.position.x, 0.003, z)
        ballShadow.material.opacity = THREE.MathUtils.clamp(0.69 - y * 0.4, 0.25, 0.69)
      }
      const cue = swingCue(state)
      cueRing.visible = Boolean(cue)
      cueBorder.visible = cueRing.visible
      if (cue) {
        cueRing.position.copy(ball.position)
        cueRing.position.z += 0.02
        cueBorder.position.copy(cueRing.position)
        cueRing.material.color.set(contactColor(cue))
      }
      strikeRing.visible = Boolean(state.impact)
      if (state.impact) {
        const { x, y, z } = state.impact
        const { radius, color, opacity } = impactRing(state.impact)
        strikeRing.position.set(x * widthScale, y, z + 0.025)
        strikeRing.scale.setScalar(radius)
        strikeRing.material.color.set(color)
        strikeRing.material.opacity = opacity
      }
      particleIndex = 0
      drawShotTrail(state.ball, drawParticle)
      for (let i = particleIndex; i < trail.length; i++) trail[i].visible = false
      bounce.visible = Boolean(state.bounce)
      if (state.bounce) {
        const { x, z, time } = state.bounce
        bounce.position.set(x * widthScale, 0.006, z)
        bounce.scale.setScalar(0.067 + (0.28 - time) * 0.46)
        bounce.material.opacity = time / 0.28
      }
      renderer.render(scene, camera)
    },
    dispose() {
      const geometries = new Set()
      const materials = new Set()
      scene.traverse((object) => {
        if (object.isMesh) {
          geometries.add(object.geometry)
          materials.add(object.material)
        }
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      shadowTexture.dispose()
      renderer.dispose()
    },
  }
}
