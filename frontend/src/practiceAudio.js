import paddleHit from './audio/paddle-hit.wav?inline'
import tableBounce from './audio/table-bounce.wav?inline'

// Trimmed from "Ping pong sounds" by Aj_ (CC0).
// https://opengameart.org/content/ping-pong-sounds
const contactSounds = { paddle: paddleHit, table: tableBounce }

export function createPracticeAudio() {
  let context
  const buffers = new Map()

  async function loadSound(audioContext, contact, dataUrl) {
    try {
      const encoded = dataUrl.slice(dataUrl.indexOf(',') + 1)
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
      const buffer = await audioContext.decodeAudioData(bytes.buffer)
      if (context === audioContext) buffers.set(contact, buffer)
    } catch {
      // A sound that fails to load does not interrupt the game.
    }
  }

  return {
    enable() {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext
      if (!AudioContext) return
      try {
        if (!context) {
          context = new AudioContext()
          for (const [contact, url] of Object.entries(contactSounds)) {
            void loadSound(context, contact, url)
          }
        }
        if (context.state !== 'running') void context.resume().catch(() => {})
      } catch {
        // Audio is optional on browsers or devices that block it.
      }
    },
    play(contact) {
      const buffer = buffers.get(contact)
      if (!buffer || context?.state !== 'running') return
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      source.start()
    },
    dispose() {
      if (context) void context.close().catch(() => {})
      context = undefined
      buffers.clear()
    },
  }
}
