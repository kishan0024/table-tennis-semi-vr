import { useEffect, useRef, useState } from 'react'
import { COURT, MATCH_TARGET, STEP, createMatch, createPractice, movePaddle, stepPractice, swing } from './practicePhysics.js'
import { VIEW_HEIGHT, VIEW_WIDTH, courtViewport, createCourtBackdrop, paddleXAt, paintPractice } from './practiceCanvas.js'
import { createPracticeScene } from './practiceScene.js'
import './practice.css'

const movementKeys = new Set(['ArrowLeft', 'ArrowRight'])
const shotLanes = { Left: -0.72, Center: 0, Right: 0.72 }
const aimDeadZone = 26

function pointerPaddleX(canvas, clientX) {
  const bounds = canvas.getBoundingClientRect()
  const viewport = courtViewport(bounds.width, bounds.height)
  if (viewport.scale === 0) return
  const viewX = (clientX - bounds.left - viewport.left) / viewport.scale
  return paddleXAt(viewX)
}

function readStats(state) {
  return {
    feeds: state.feeds,
    returns: state.returns,
    playerScore: state.match?.playerScore,
    cpuScore: state.match?.cpuScore,
    pointWinner: state.match?.pointWinner,
    rally: state.match?.rally,
    winner: state.match?.winner,
    message: state.message,
  }
}

function MatchScore({ player, partner, stats, difficulty }) {
  const matchPoint = !stats.winner && Math.max(stats.playerScore, stats.cpuScore) >= MATCH_TARGET - 1 &&
    stats.playerScore !== stats.cpuScore

  return (
    <div className="match-scoreboard">
      <dl className="match-score" aria-label="Match score" data-point={stats.pointWinner}>
        <div className="match-side match-side--player" style={{ '--player-accent': player.accent }}>
          <img src={player.image} alt="" />
          <dt>You</dt>
          <dd>{stats.playerScore}</dd>
        </div>
        <div className="match-side match-side--cpu" style={{ '--player-accent': partner?.accent }}>
          <dt>CPU</dt>
          <dd>{stats.cpuScore}</dd>
          {partner && <img src={partner.image} alt="" />}
        </div>
      </dl>
      <p className="match-score-note">
        {matchPoint ? (stats.playerScore > stats.cpuScore ? 'Your match point' : 'CPU match point') : `${difficulty} CPU`}
      </p>
    </div>
  )
}

export default function Practice({
  mode, difficulty, player, partner, fullscreen, mouseLocked,
  onContact, onLockMouse, onEnterFullscreen, onExitFullscreen, onBack, online, phone,
}) {
  const match = mode === 'match'
  const session = online?.session
  const phoneConnected = phone?.status === 'connected'
  const subscribeToPhone = phone?.subscribe
  const makeGame = () => match ? createMatch(difficulty) : createPractice()
  const canvasRef = useRef(null)
  const worldRef = useRef(null)
  const game = useRef(null)
  if (!game.current) game.current = makeGame()
  const keys = useRef(new Set())
  const mouseAim = useRef(null)
  const [aimLane, setAimLane] = useState(null)
  const [stats, setStats] = useState(() => readStats(game.current))
  const [hasCanvas, setHasCanvas] = useState(true)

  function setPaddle(x) {
    if (x === undefined) return
    if (session) session.move(x)
    else movePaddle(game.current, x)
  }

  function takeSwing(target) {
    if (session) session.swing(target)
    else swing(game.current, target)
  }

  function startMouseAim(clientX) {
    mouseAim.current = { clientX, delta: 0, lane: 'Center' }
    setAimLane('Center')
  }

  function steerMouseAim(canvas, pixels) {
    const aim = mouseAim.current
    aim.delta += pixels
    const { scale } = courtViewport(canvas.clientWidth, canvas.clientHeight)
    const threshold = aimDeadZone * scale
    const lane = aim.delta < -threshold ? 'Left' : aim.delta > threshold ? 'Right' : 'Center'
    if (lane === aim.lane) return
    aim.lane = lane
    setAimLane(lane)
  }

  function cancelMouseAim() {
    mouseAim.current = null
    setAimLane(null)
  }

  function finishMouseAim() {
    const aim = mouseAim.current
    if (!aim) return
    takeSwing(shotLanes[aim.lane])
    cancelMouseAim()
  }

  useEffect(() => subscribeToPhone?.(({ x, swing: pressed }) => {
    setPaddle(x * COURT.paddleLimit)
    if (pressed) takeSwing()
  }), [subscribeToPhone])

  useEffect(() => {
    if (!phoneConnected) return
    keys.current.clear()
    cancelMouseAim()
  }, [phoneConnected])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.focus({ preventScroll: true })
    cancelMouseAim()

    function ownsMouseLock() {
      return !phoneConnected && document.pointerLockElement?.contains(canvas)
    }

    function moveMouse(event) {
      if (!ownsMouseLock()) return
      if (mouseAim.current) {
        steerMouseAim(canvas, event.movementX)
        return
      }
      const { scale } = courtViewport(canvas.clientWidth, canvas.clientHeight)
      if (scale === 0) return
      const viewDelta = event.movementX / scale
      setPaddle((session?.x() ?? game.current.paddleX) + paddleXAt(VIEW_WIDTH / 2 + viewDelta))
    }

    function pressMouse(event) {
      if (ownsMouseLock() && event.button === 0) {
        event.preventDefault()
        startMouseAim(event.clientX)
      }
    }

    function releaseMouse(event) {
      if (ownsMouseLock() && event.button === 0) finishMouseAim()
    }

    document.addEventListener('mousemove', moveMouse)
    document.addEventListener('mousedown', pressMouse)
    document.addEventListener('mouseup', releaseMouse)
    window.addEventListener('blur', cancelMouseAim)
    return () => {
      document.removeEventListener('mousemove', moveMouse)
      document.removeEventListener('mousedown', pressMouse)
      document.removeEventListener('mouseup', releaseMouse)
      window.removeEventListener('blur', cancelMouseAim)
    }
  }, [fullscreen, mouseLocked, session, phoneConnected])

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
      let state = game.current
      const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.1)
      previous = now
      const horizontal = Number(keys.current.has('ArrowRight')) - Number(keys.current.has('ArrowLeft'))
      if (session) {
        if (horizontal) session.move(session.x() + horizontal * 2.4 * dt)
        state = session.frame(now) ?? state
        game.current = state
      } else {
        elapsed += dt
        while (elapsed >= STEP) {
          if (horizontal) movePaddle(state, state.paddleX + horizontal * 2.4 * STEP)
          stepPractice(state, STEP, onContact)
          elapsed -= STEP
        }
      }

      if (!session && (state.feeds !== published.feeds || state.returns !== published.returns ||
          state.match?.playerScore !== published.playerScore || state.match?.cpuScore !== published.cpuScore ||
          state.match?.rally !== published.rally || state.match?.pointWinner !== published.pointWinner ||
          state.message !== published.message)) {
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
  }, [player, partner, onContact, session])

  function handlePointerMove(event) {
    if (phoneConnected || !event.isPrimary) return
    const canvas = event.currentTarget
    if (event.pointerType === 'mouse') {
      if (document.pointerLockElement?.contains(canvas)) return
      const aim = mouseAim.current
      if (aim) {
        steerMouseAim(canvas, event.clientX - aim.clientX)
        aim.clientX = event.clientX
        return
      }
    }
    setPaddle(pointerPaddleX(canvas, event.clientX))
  }

  function handlePointerDown(event) {
    if (phoneConnected || !event.isPrimary || event.button !== 0) return
    const canvas = event.currentTarget
    if (event.pointerType === 'mouse' && document.pointerLockElement?.contains(canvas)) return
    canvas.focus({ preventScroll: true })
    setPaddle(pointerPaddleX(canvas, event.clientX))
    if (event.pointerType === 'mouse') {
      canvas.setPointerCapture(event.pointerId)
      startMouseAim(event.clientX)
    } else if (event.pointerType !== 'touch') {
      takeSwing()
    }
  }

  function handlePointerUp(event) {
    if (phoneConnected || !event.isPrimary || event.button !== 0) return
    if (event.pointerType === 'mouse') {
      if (!document.pointerLockElement?.contains(event.currentTarget) && mouseAim.current) {
        steerMouseAim(event.currentTarget, event.clientX - mouseAim.current.clientX)
        finishMouseAim()
      }
      return
    }
    if (event.pointerType !== 'touch') return
    setPaddle(pointerPaddleX(event.currentTarget, event.clientX))
    takeSwing()
  }

  function handleKeyDown(event) {
    if (phoneConnected) return
    if (movementKeys.has(event.key)) {
      event.preventDefault()
      keys.current.add(event.key)
    }
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) takeSwing()
    }
  }

  function resetGame() {
    keys.current.clear()
    cancelMouseAim()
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
      className={match || online ? 'practice practice--match' : 'practice'}
      aria-labelledby="practice-title"
      onKeyDown={exitViewportFullscreen}
    >
      <header className="practice-header">
        <h1 id="practice-title" className="practice-title">{online ? '1v1 Player' : match ? 'Match vs CPU' : 'Practice court'}</h1>
        <button type="button" className="club-button" onClick={onBack}>{online ? 'Leave match' : '← Players'}</button>
      </header>

      {hasCanvas ? (
        <>
          <div className="practice-stage">
            <canvas
              ref={canvasRef}
              width={VIEW_WIDTH}
              height={VIEW_HEIGHT}
              tabIndex={0}
              aria-label={online ? '1v1 match table' : match ? 'CPU match table' : 'Practice table'}
              aria-describedby="practice-controls"
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onLostPointerCapture={event => {
                if (event.pointerType === 'mouse') cancelMouseAim()
              }}
              onKeyDown={handleKeyDown}
              onKeyUp={(event) => keys.current.delete(event.key)}
              onBlur={() => keys.current.clear()}
            />
            <canvas ref={worldRef} className="practice-world" aria-hidden="true" />
            {online ? online.scoreboard : match ? (
              <MatchScore player={player} partner={partner} stats={stats} difficulty={difficulty} />
            ) : (
              <dl className="practice-stats" aria-label="Practice stats">
                <div><dt>Feeds</dt><dd>{stats.feeds}</dd></div>
                <div><dt>Returns</dt><dd>{stats.returns}</dd></div>
              </dl>
            )}
            {aimLane && <output className="practice-shot-aim">Aim: {aimLane}</output>}
          </div>
          <footer className="practice-footer">
            {online ? online.message : <p className="practice-message" role="status" data-point={stats.pointWinner}>
              {stats.message}
              {stats.winner && <span className="practice-result-score">{stats.playerScore}–{stats.cpuScore}</span>}
              {!stats.winner && stats.rally >= 2 && <span className="practice-rally">{stats.rally} returns</span>}
            </p>}
            <div className="practice-toolbar">
              <div id="practice-controls" className="practice-controls">
                {phone && <span role="status">{phoneConnected ? 'Phone controller connected' : 'Phone disconnected. Keyboard and mouse are active.'}</span>}
                {!phoneConnected && <>
                  <span className="practice-desktop-controls"><kbd>← →</kbd> or mouse to move</span>
                  <span className="practice-desktop-controls"><kbd>Space</kbd> or click to swing. Hold and drag to aim.</span>
                  <span className="practice-touch-controls">Drag to aim, release to swing</span>
                </>}
                {mouseLocked && <span><kbd>Esc</kbd> releases the mouse</span>}
                {(match || online) && <span>First to {MATCH_TARGET}, win by 2</span>}
              </div>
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
                {online ? online.actions : <button type="button" className={stats.winner ? 'practice-start' : 'club-button'} onClick={resetGame}>
                  {match ? (stats.winner ? 'Play again' : 'Restart match') : 'Reset practice'}
                </button>}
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
