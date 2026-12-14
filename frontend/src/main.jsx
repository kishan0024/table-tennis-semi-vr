import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPracticeAudio } from './practiceAudio.js'
import { CPU_DIFFICULTIES } from './practicePhysics.js'
import { usePhoneHost } from './controllerConnection.js'
import Landing from './Landing.jsx'
import './styles.css'

const Practice = lazy(() => import('./Practice.jsx'))
const Online = lazy(() => import('./Online.jsx'))
const PhoneController = lazy(() => import('./PhoneController.jsx'))
const PhonePairing = lazy(() => import('./PhonePairing.jsx'))
const modeLabels = { practice: 'Start practice', match: 'Match vs CPU', online: '1v1 Player' }

function App() {
  const shellRef = useRef(null)
  const audioRef = useRef(null)
  if (!audioRef.current) audioRef.current = createPracticeAudio()
  const audio = audioRef.current
  const [avatars, setAvatars] = useState([])
  const [selectedID, setSelectedID] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState(() => window.location.hash)
  const [mode, setMode] = useState(() => window.location.hash === '#online' ? 'online' : null)
  const [difficulty, setDifficulty] = useState('Normal')
  const [fullscreen, setFullscreen] = useState(null)
  const [mouseLocked, setMouseLocked] = useState(false)
  const [practiceInput, setPracticeInput] = useState('keyboard')
  const [pairingAttempt, setPairingAttempt] = useState(0)
  const phonePractice = mode === 'practice' && practiceInput === 'phone'
  const phone = usePhoneHost(mode === 'pair' || phonePractice, pairingAttempt)
  const choosingPlayer = ['#players', '#practice', '#match'].includes(view)
  const preferredMode = view === '#practice' ? 'practice' : 'match'

  useEffect(() => () => audio.dispose(), [audio])

  useEffect(() => {
    function syncView() {
      setView(window.location.hash)
      setMode(window.location.hash === '#online' ? 'online' : null)
      void exitFullscreen()
    }

    window.addEventListener('hashchange', syncView)
    return () => window.removeEventListener('hashchange', syncView)
  }, [])

  useEffect(() => {
    if (mode) return
    if (choosingPlayer) {
      document.getElementById('title')?.focus()
      window.scrollTo(0, 0)
    } else if (view === '#modes') {
      document.getElementById('modes')?.scrollIntoView()
    }
  }, [view, choosingPlayer, mode])

  useEffect(() => {
    function syncFullscreen() {
      if (document.fullscreenElement === shellRef.current) {
        setFullscreen('native')
      } else {
        if (document.pointerLockElement === shellRef.current) document.exitPointerLock()
        setFullscreen((current) => current === 'native' ? null : current)
      }
    }

    function syncMouseLock() {
      setMouseLocked(document.pointerLockElement === shellRef.current)
    }

    document.addEventListener('fullscreenchange', syncFullscreen)
    document.addEventListener('pointerlockchange', syncMouseLock)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
      document.removeEventListener('pointerlockchange', syncMouseLock)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadRoster() {
      try {
        const response = await fetch('/api/avatars', { signal: controller.signal })
        if (!response.ok) throw new Error('The player roster is unavailable.')
        const roster = await response.json()
        if (!Array.isArray(roster) || roster.length === 0) {
          throw new Error('The player roster is empty.')
        }
        setAvatars(roster)
        setSelectedID(roster[0].id)
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load players. Check that the Go server is running.')
        }
      }
    }

    loadRoster()
    return () => controller.abort()
  }, [attempt])

  const selected = avatars.find((avatar) => avatar.id === selectedID)
  const partner = avatars.find((avatar) => avatar.id !== selectedID)
  const canLockMouse = Boolean(shellRef.current?.requestPointerLock) && window.matchMedia('(any-pointer: fine)').matches

  async function lockMouse() {
    const shell = shellRef.current
    if (!shell.requestPointerLock || document.pointerLockElement === shell) return
    try {
      await shell.requestPointerLock()
    } catch {
      // Absolute mouse positioning remains available if the browser declines the lock.
    }
  }

  async function enterFullscreen(event, allowMouseLock = true) {
    const shell = shellRef.current
    setFullscreen('viewport')
    // Request pointer lock while the click still grants user activation.
    if (allowMouseLock && canLockMouse && event.detail > 0 && event.nativeEvent.pointerType !== 'touch') void lockMouse()
    if (!document.fullscreenEnabled || !shell.requestFullscreen) return
    try {
      await shell.requestFullscreen()
    } catch {
      // The viewport layout also works when native fullscreen is unavailable.
    }
  }

  async function exitFullscreen() {
    if (document.pointerLockElement === shellRef.current) document.exitPointerLock()
    if (document.fullscreenElement === shellRef.current) {
      try {
        await document.exitFullscreen()
      } catch {
        return
      }
    }
    setFullscreen(null)
  }

  function startGame(nextMode, event) {
    if (nextMode === 'practice' && practiceInput === 'phone') {
      setMode('pair')
      return
    }
    audio.enable()
    setMode(nextMode)
    if (nextMode === 'online') {
      window.history.replaceState(null, '', '#online')
      setView('#online')
    } else {
      void enterFullscreen(event)
    }
  }

  function startPairedPractice(event, usePhone) {
    if (usePhone && phone.status !== 'connected') return
    setPracticeInput(usePhone ? 'phone' : 'keyboard')
    setMode('practice')
    audio.enable()
    void enterFullscreen(event, !usePhone)
  }

  function goBack() {
    setMode(null)
    void exitFullscreen()
  }

  function retryRoster() {
    setError('')
    setAttempt((current) => current + 1)
  }

  return (
    <main
      ref={shellRef}
      className={mode && mode !== 'pair' ? 'shell shell--practice' : 'shell'}
      onKeyDownCapture={mode ? audio.enable : undefined}
      onPointerUpCapture={mode ? audio.enable : undefined}
    >
      {!mode && (
        <header className="masthead">
          <a className="masthead-home" href="#">
            <span className="court-mark" aria-hidden="true" />
            <span>Topspin Hall</span>
          </a>
          <nav className="masthead-nav" aria-label="Game navigation">
            <a href="#modes">Game modes</a>
            {!choosingPlayer && <a className="club-button" href="#players">Play now</a>}
          </nav>
        </header>
      )}

      {mode === 'pair' ? (
        <Suspense fallback={<p role="status">Opening phone pairing…</p>}>
          <PhonePairing phone={phone} onBack={goBack}
            onStart={(event) => startPairedPractice(event, true)}
            onKeyboard={(event) => startPairedPractice(event, false)}
            onNewLink={() => setPairingAttempt((current) => current + 1)} />
        </Suspense>
      ) : mode === 'online' ? (
        error ? <div className="court-loading court-loading--menu">
          <div className="status">
            <p role="alert">{error}</p>
            <button type="button" onClick={retryRoster}>Try again</button>{' '}
            <a className="club-button" href="#modes">Game modes</a>
          </div>
        </div> : !selected ? (
          <p className="court-loading court-loading--menu" role="status">Loading players…</p>
        ) : <Suspense fallback={<p className="court-loading court-loading--menu" role="status">Loading 1v1 Player…</p>}>
          <Online
            player={selected}
            avatars={avatars}
            onSelectPlayer={setSelectedID}
            fullscreen={fullscreen}
            mouseLocked={mouseLocked}
            onContact={audio.play}
            onLockMouse={canLockMouse ? lockMouse : undefined}
            onEnterFullscreen={enterFullscreen}
            onExitFullscreen={exitFullscreen}
            onBack={() => {
              goBack()
              window.location.hash = 'modes'
            }}
          />
        </Suspense>
      ) : mode && selected ? (
        <Suspense fallback={<p className="court-loading" role="status">Loading the court…</p>}>
          <Practice
            mode={mode}
            difficulty={difficulty}
            player={selected}
            partner={partner}
            fullscreen={fullscreen}
            mouseLocked={mouseLocked}
            onContact={audio.play}
            onLockMouse={canLockMouse && !phonePractice ? lockMouse : undefined}
            onEnterFullscreen={(event) => enterFullscreen(event, !phonePractice)}
            onExitFullscreen={exitFullscreen}
            onBack={goBack}
            phone={phonePractice ? phone : undefined}
          />
        </Suspense>
      ) : choosingPlayer ? (
        <section className="selection" aria-labelledby="title">
          <div className="roster">
            <h1 id="title" tabIndex={-1}>Pick your <span>player.</span></h1>
            {error ? (
              <div className="status">
                <p role="alert">{error}</p>
                <button type="button" onClick={retryRoster}>
                  Try again
                </button>
              </div>
            ) : selected ? (
              <>
                <fieldset className="choices" aria-label="Players">
                  {avatars.map((avatar) => (
                    <label key={avatar.id} className="choice" style={{ '--accent': avatar.accent }}>
                      <input
                        type="radio"
                        name="player"
                        value={avatar.id}
                        checked={avatar.id === selectedID}
                        onChange={() => setSelectedID(avatar.id)}
                      />
                      <span className="choice-card">
                        <span className="portrait">
                          <img src={avatar.image} alt="" />
                        </span>
                        <span className="choice-name">{avatar.name}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <div className="play-actions">
                  <label className="cpu-difficulty">
                    Practice controls
                    <select value={practiceInput} onChange={(event) => setPracticeInput(event.target.value)}>
                      <option value="keyboard">Keyboard / mouse</option>
                      <option value="phone">Phone controller</option>
                    </select>
                  </label>
                  <label className="cpu-difficulty">
                    CPU difficulty
                    <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
                      {CPU_DIFFICULTIES.map((level) => <option key={level}>{level}</option>)}
                    </select>
                  </label>
                  <div className="play-buttons">
                    {[preferredMode, ...Object.keys(modeLabels).filter((item) => item !== preferredMode)].map((gameMode) => (
                      <button
                        key={gameMode}
                        type="button"
                        className={gameMode === preferredMode ? 'practice-start' : 'club-button'}
                        onClick={(event) => startGame(gameMode, event)}
                      >
                        {modeLabels[gameMode]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <p className="status" role="status">Loading players…</p>
            )}
          </div>

          {selected && (
            <figure className="preview" style={{ '--accent': selected.accent }}>
              <img key={selected.id} src={selected.image} alt="" />
              <figcaption>{selected.name}</figcaption>
            </figure>
          )}
        </section>
      ) : <Landing />}
    </main>
  )
}

createRoot(document.getElementById('root')).render(location.pathname === '/controller' ? (
  <Suspense fallback={<p role="status">Loading controller…</p>}><PhoneController /></Suspense>
) : <App />)
