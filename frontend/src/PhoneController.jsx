import { useEffect, useRef, useState } from 'react'
import { openControllerSocket } from './controllerConnection.js'
import './controller.css'

const positionInterval = 1000 / 30
const statuses = {
  opening: 'Connecting to the court…',
  connected: 'Connected to the court',
  disconnected: 'Connection lost. Reconnecting…',
  unavailable: 'This link is unavailable. Scan a fresh QR code on the PC.',
  missing: 'On the PC, choose Phone in Practice and scan the QR code.',
}

export default function PhoneController() {
  const token = location.hash.slice(1)
  const validLink = /^[A-Za-z0-9_-]{32}$/.test(token)
  const [status, setStatus] = useState(validLink ? 'opening' : 'missing')
  const [position, setPosition] = useState(0)
  const [releaseToSwing, setReleaseToSwing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const socketRef = useRef(null)
  const positionRef = useRef(0)
  const sendTimer = useRef(null)
  const lastPositionSent = useRef(-Infinity)

  useEffect(() => {
    document.title = 'Phone Controller | Topspin Hall'
    if (!validLink) return
    let socket
    let retry
    let failures = 0

    function connect() {
      if (document.hidden || socket) return
      setStatus('opening')
      const connection = openControllerSocket({ type: 'join', token })
      socket = connection
      let rejected = false
      connection.addEventListener('message', (event) => {
        if (socket !== connection) return
        const message = JSON.parse(event.data)
        if (message.type === 'connected') {
          socketRef.current = connection
          failures = 0
          setStatus('connected')
          send()
        } else if (message.type === 'unavailable') {
          rejected = true
          connection.close()
        }
      })
      connection.addEventListener('close', () => {
        if (socket !== connection) return
        socket = null
        clearInput()
        if (rejected || ++failures >= 5) {
          setStatus('unavailable')
        } else {
          setStatus('disconnected')
          retry = setTimeout(connect, 1000)
        }
      })
    }

    function clearInput() {
      socketRef.current = null
      clearTimeout(sendTimer.current)
      sendTimer.current = null
    }

    function stop() {
      clearTimeout(retry)
      clearInput()
      const previous = socket
      socket = null
      previous?.close()
    }

    function visibility() {
      if (document.hidden) {
        stop()
        setStatus('disconnected')
      } else {
        connect()
      }
    }

    connect()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', stop)
    window.addEventListener('pageshow', connect)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('pageshow', connect)
    }
  }, [attempt, token, validLink])

  function send(swing = false) {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return
    if (!swing && socket.bufferedAmount > 1024) return
    socket.send(JSON.stringify({ type: 'input', x: positionRef.current / 100, swing }))
    lastPositionSent.current = performance.now()
  }

  function move(event) {
    const next = Number(event.currentTarget.value)
    positionRef.current = next
    setPosition(next)
    if (sendTimer.current !== null) return
    const wait = positionInterval - (performance.now() - lastPositionSent.current)
    if (wait <= 0) {
      send()
      return
    }
    sendTimer.current = setTimeout(() => {
      sendTimer.current = null
      send()
    }, wait)
  }

  function swing() {
    clearTimeout(sendTimer.current)
    sendTimer.current = null
    send(true)
  }

  const connected = status === 'connected'

  return (
    <main className="phone-controller">
      <header>
        <h1>Phone controller</h1>
        <p className="controller-status" data-connected={connected} role="status">{statuses[status]}</p>
      </header>
      {validLink && (
        <fieldset className="controller-inputs" disabled={!connected} aria-label="Paddle controls">
          <label className="controller-position">
            <span>Paddle position</span>
            <input type="range" min="-100" max="100" value={position} onChange={move}
              onPointerUp={releaseToSwing ? swing : undefined} />
            <span className="controller-ends" aria-hidden="true"><span>Left</span><span>Right</span></span>
          </label>
          <button type="button" className="controller-swing" onClick={swing}>Swing</button>
          <label className="controller-gesture">
            <input type="checkbox" checked={releaseToSwing} onChange={(event) => setReleaseToSwing(event.target.checked)} />
            Swing when I release the slider
          </label>
        </fieldset>
      )}
      {status === 'unavailable' && <button className="club-button" type="button" onClick={() => setAttempt(attempt + 1)}>Reconnect</button>}
    </main>
  )
}
