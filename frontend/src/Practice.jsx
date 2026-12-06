import { useEffect, useRef, useState } from 'react'
import { MATCH_TARGET, STEP, createMatch, createPractice, movePaddle, stepPractice, swing } from './practicePhysics.js'
import { VIEW_HEIGHT, VIEW_WIDTH, courtViewport, createCourtBackdrop, paddleXAt, paintPractice } from './practiceCanvas.js'
import { createPracticeScene } from './practiceScene.js'
import './practice.css'

const movementKeys = new Set(['ArrowLeft', 'ArrowRight'])

function aimAtMouse(state, canvas, clientX) {
  const bounds = canvas.getBoundingClientRect()
  const viewport = courtViewport(bounds.width, bounds.height)
  if (viewport.scale === 0) return
  const viewX = (clientX - bounds.left - viewport.left) / viewport.scale
  movePaddle(state, paddleXAt(viewX))
}

function readStats(state) {
  return {
    feeds: state.feeds,
    returns: state.returns,
    playerScore: state.match?.playerScore,
    cpuScore: state.match?.cpuScore,
    winner: state.match?.winner,
    message: state.message,
  }
}

export default function Practice({
  mode, difficulty, player, partner, fullscreen, mouseLocked,
  onLockMouse, onEnterFullscreen, onExitFullscreen, onBack,
}) {
  const match = mode === 'match'
  const makeGame = () => match ? createMatch(difficulty) : createPractice()
  const canvasRef = useRef(null)
  const worldRef = useRef(null)
  const game = useRef(null)
  if (!game.current) game.current = makeGame()
  const keys = useRef(new Set())
  const [stats, setStats] = useState(() => readStats(game.current))
  const [hasCanvas, setHasCanvas] = useState(true)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.focus({ preventScroll: true })
    if (!fullscreen) return

    function moveMouse(event) {
      const state = game.current
      if (document.pointerLockElement) {
        const { scale } = courtViewport(canvas.clientWidth, canvas.clientHeight)
        if (scale === 0) return
        const viewDelta = event.movementX / scale
        movePaddle(state, state.paddleX + paddleXAt(VIEW_WIDTH / 2 + viewDelta))
      } else {
        aimAtMouse(state, canvas, event.clientX)
      }
    }

    function swingMouse(event) {
      if (document.pointerLockElement && event.button === 0) {
        event.preventDefault()
        swing(game.current)
      }
    }

    document.addEventListener('mousemove', moveMouse)
    document.addEventListener('mousedown', swingMouse)
    return () => {
      document.removeEventListener('mousemove', moveMouse)
      document.removeEventListener('mousedown', swingMouse)
    }
  }, [fullscreen, mouseLocked])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) {
      setHasCanvas(false)
      return
    }

    const worldCanvas = worldRef.current
    const scene = createPracticeScene(worldCanvas, player, partner)
    let useScene = Boolean(scene)
    let backdrop
    let viewport

    function useFallback(event) {
      event.preventDefault()
      useScene = false
      worldCanvas.style.visibility = 'hidden'
    }
    worldCanvas.addEventListener('webglcontextlost', useFallback)

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      if (!width || !height) return
      if (backdrop?.width === width && backdrop.height === height) return
      canvas.width = width
      canvas.height = height
      viewport = courtViewport(width, height)
      backdrop = createCourtBackdrop(width, height)
      if (useScene) {
        context.drawImage(backdrop, 0, 0)
        scene.resize(width, height, viewport)
      } else {
        paintPractice(context, backdrop, viewport, game.current, player, partner)
      }
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    let previous
    let elapsed = 0
    let published = readStats(game.current)
    let frame

    function update(now) {
      const state = game.current
      const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.1)
      elapsed += dt
      previous = now
      const horizontal = Number(keys.current.has('ArrowRight')) - Number(keys.current.has('ArrowLeft'))
      while (elapsed >= STEP) {
        if (horizontal) movePaddle(state, state.paddleX + horizontal * 2.4 * STEP)
        stepPractice(state)
        elapsed -= STEP
      }

      if (state.feeds !== published.feeds || state.returns !== published.returns ||
          state.match?.playerScore !== published.playerScore || state.match?.cpuScore !== published.cpuScore ||
          state.message !== published.message) {
        published = readStats(state)
        setStats(published)
      }

      if (useScene) scene.render(state, now / 1000, dt)
      else paintPractice(context, backdrop, viewport, state, player, partner)
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      worldCanvas.removeEventListener('webglcontextlost', useFallback)
      scene?.dispose()
    }
  }, [player, partner])

  function moveWithPointer(event) {
    if (!fullscreen || event.pointerType !== 'mouse') {
      aimAtMouse(game.current, event.currentTarget, event.clientX)
    }
  }

  function swingWithPointer(event) {
    if (event.button !== 0) return
    event.currentTarget.focus({ preventScroll: true })
    aimAtMouse(game.current, event.currentTarget, event.clientX)
    swing(game.current)
  }

  function handleKeyDown(event) {
    if (movementKeys.has(event.key)) {
      event.preventDefault()
      keys.current.add(event.key)
    }
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) swing(game.current)
    }
  }

  function resetGame() {
    keys.current.clear()
    game.current = makeGame()
    setStats(readStats(game.current))
    canvasRef.current.focus({ preventScroll: true })
  }

  function exitViewportFullscreen(event) {
    if (event.key === 'Escape' && fullscreen === 'viewport') {
      event.preventDefault()
      void onExitFullscreen()
      canvasRef.current?.focus({ preventScroll: true })
    }
  }

  return (
    <section
      className="practice"
      aria-labelledby="practice-title"
      onKeyDown={exitViewportFullscreen}
    >
      <header className="practice-header">
        <h1 id="practice-title" className="practice-title">{match ? 'Match vs CPU' : 'Practice court'}</h1>
        <button type="button" className="club-button" onClick={onBack}>← Players</button>
      </header>

      {hasCanvas ? (
        <>
          <div className="practice-stage">
              <canvas
                ref={canvasRef}
                width={VIEW_WIDTH}
                height={VIEW_HEIGHT}
                tabIndex={0}
                aria-label={match ? 'CPU match table' : 'Practice table'}
                aria-describedby="practice-controls"
                onPointerMove={moveWithPointer}
                onPointerDown={swingWithPointer}
                onKeyDown={handleKeyDown}
                onKeyUp={(event) => keys.current.delete(event.key)}
                onBlur={() => keys.current.clear()}
              />
              <canvas ref={worldRef} className="practice-world" aria-hidden="true" />
              <dl className="practice-stats" aria-label={match ? 'Match score' : 'Practice stats'}>
                {match ? (
                  <>
                    <div><dt>You</dt><dd>{stats.playerScore}</dd></div>
                    <div><dt>CPU</dt><dd>{stats.cpuScore}</dd></div>
                  </>
                ) : (
                  <>
                    <div><dt>Feeds</dt><dd>{stats.feeds}</dd></div>
                    <div><dt>Returns</dt><dd>{stats.returns}</dd></div>
                  </>
                )}
              </dl>
          </div>
          <footer className="practice-footer">
            <p className="practice-message" role="status">{stats.message}</p>
            <div className="practice-toolbar">
            <p id="practice-controls" className="practice-controls">
              <span><kbd>← →</kbd> or mouse to move sideways</span>
              <span><kbd>Space</kbd> or click to swing</span>
              {mouseLocked && <span><kbd>Esc</kbd> releases the mouse</span>}
              {match && <span>{difficulty} CPU · First to {MATCH_TARGET}, win by 2</span>}
            </p>
            <div className="practice-actions">
              {fullscreen && !mouseLocked && onLockMouse && (
                <button type="button" className="club-button" onClick={onLockMouse}>Lock mouse</button>
              )}
              <button
                type="button"
                className="club-button"
                onClick={fullscreen ? onExitFullscreen : onEnterFullscreen}
              >
                {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              </button>
              <button type="button" className="club-button" onClick={resetGame}>
                {match ? (stats.winner ? 'Play again' : 'Restart match') : 'Reset practice'}
              </button>
            </div>
            </div>
          </footer>
        </>
      ) : (
        <p role="alert">This browser could not open the court.</p>
      )}
    </section>
  )
}
