import { SWING_DURATION } from './practicePhysics.js'

const impact = 0.33
const ease = (value) => value * value * (3 - 2 * value)
const lerp = (from, to, by) => from + (to - from) * by

export function racketPose(x, y, z, facing, { swingTime, stroke, strokeContact }) {
  const active = swingTime > 0
  const contact = active ? strokeContact : null
  const progress = contact
    ? lerp(impact, 1, 1 - swingTime / contact.timeLeft)
    : active ? 1 - swingTime / SWING_DURATION : 0
  const load = progress < impact ? Math.sin(Math.PI * progress / impact) : 0
  const release = progress > impact ? Math.sin(Math.PI * (progress - impact) / (1 - impact)) : 0
  const recover = contact ? ease((progress - impact) / (1 - impact)) : 1
  const forehand = !active || stroke === 'forehand'
  const side = forehand ? 1 : -1

  return {
    x: lerp(contact?.x ?? x, x, recover) + facing * (0.04 * recover + side * (0.13 * load - 0.19 * release)),
    y: lerp(contact?.y ?? y, y, recover) - 0.045 * load + (forehand ? 0.145 : 0.085) * release,
    z: lerp(contact?.z ?? z, z, recover) + facing * (-0.045 * recover - 0.17 * load + 0.095 * release),
    pitch: -0.17 + 0.25 * load - 0.43 * release,
    yaw: 0.12 + side * (0.68 * load - 0.72 * release),
    roll: -0.35 + side * (-0.35 * load + 0.72 * release),
    turn: side * ((forehand ? 0.61 : 0.30) * load - (forehand ? 0.52 : 0.24) * release),
    transfer: side * (0.85 * load - release),
    drive: release,
  }
}
