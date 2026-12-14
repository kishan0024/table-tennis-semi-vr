
import { useEffect, useRef, useState } from 'react'
import Practice from './Practice.jsx'
import { createOnlineSession } from './onlineSession.js'
import './online.css'

function connectionLabel(connection, latency) {
  if (connection === 'reconnecting') return 'Reconnecting…'
  if (connection === 'connecting') return 'Connecting…'
  if (connection !== 'connected') return 'Offline'
  if (latency === null) return 'Connected'
  const quality = latency < 100 ? 'Good' : latency < 200 ? 'Fair' : 'Poor'
  return `${quality} connection · ${latency} ms`
}

function OnlineScore({ match, players, avatars, label, ownSeat }) {
  const [left, right] = match.score
  const difference = left - right
  const matchPoint = match.winner < 0 && Math.max(left, right) >= 10 && difference !== 0
  return (
    <div className="match-scoreboard online-scoreboard">
      <dl className="match-score" aria-label="Match score">
        {[ownSeat, 1 - ownSeat].map((index, position) => {
          const player = players[index]
          const avatar = avatars.find((entry) => entry.id === player?.avatar)
          return (
            <div className={`match-side match-side--${position === 0 ? 'player' : 'cpu'}`}
              key={index} style={{ '--player-accent': avatar?.accent }}>
              {avatar && <img src={avatar.image} alt={avatar.name} />}
              <dt>{player?.name ?? 'Player who left'}</dt>
              <dd>{match.score[index]}</dd>
            </div>
          )
        })}
      </dl>
      <p className="match-score-note">
        {match.winner < 0 && <span>{players[match.server]?.name ?? 'Player'} serves · </span>}
        {matchPoint && <span>{players[difference > 0 ? 0 : 1]?.name} match point · </span>}
        {label}
      </p>
    </div>
  )
}

function pointMessage(match, players) {
  if (match.winner >= 0) {
    const name = players[match.winner]?.name ?? 'Player'
    return `${name} wins${match.reason === 'forfeit' ? ' by forfeit' : ''}!`
  }
  if (match.pointWinner >= 0) {
    const name = players[match.pointWinner]?.name ?? 'Player'
    const reason = { net: ' Into the net.', out: ' Ball out.', 'double bounce': ' Double bounce.' }
    return `Point to ${name}.${reason[match.reason] ?? ''}`
  }
  if (match.rally >= 2) return `${match.rally} returns`
  if (match.ball?.contact === 'perfect') return 'Perfect smash!'
  if (match.ball?.contact === 'good') return 'Good hit!'
  if (match.ball?.contact === 'weak') return 'Weak contact.'
  return `${players[match.server]?.name ?? 'Player'} serves.`
}

export default function Online({ player, avatars, onSelectPlayer, onBack, ...courtProps }) {
  const [model, setModel] = useState({ connection: 'offline', latency: null })
  const [action, setAction] = useState('create')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [validation, setValidation] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const sessionRef = useRef(null)
  const lastOpponent = useRef(null)
  const titleRef = useRef(null)
  const { onContact } = courtProps

  useEffect(() => {
    const session = createOnlineSession(setModel, onContact)
    sessionRef.current = session
    session.start()
    return () => session.dispose()
  }, [onContact])

  const { state, seat, connection, error, latency } = model
  const session = sessionRef.current
  const ownSeat = seat?.seat
  const connected = connection === 'connected'
  const isBusy = connection === 'connecting' || connection === 'reconnecting'
  const label = connectionLabel(connection, latency)
  const inLobby = Boolean(seat && state)
  const inMatch = Boolean(seat && state?.match)

  useEffect(() => {
    if (!inMatch) titleRef.current?.focus()
  }, [inLobby, inMatch])

  function enter(event) {
    event.preventDefault()
    const guest = name.trim()
    const room = code.trim().toUpperCase()
    if (!guest || Array.from(guest).length > 24) {
      setValidation('Enter a display name from 1 to 24 characters.')
      return
    }
    if (action === 'join' && !/^[A-HJ-NP-Z2-9]{6}$/.test(room)) {
      setValidation('Enter the six-character room code.')
      return
    }
    setValidation('')
    session?.enter({ type: action, name: guest, avatar: player.id, ...(action === 'join' ? { code: room } : {}) })
  }

  function leaveRoom() {
    lastOpponent.current = null
    setCopyMessage('')
    session?.leave()
    courtProps.onExitFullscreen()
  }

  function returnToMenu() {
    session?.leave()
    onBack()
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(seat.code)
      setCopyMessage('Room code copied.')
    } catch {
      setCopyMessage('Select the room code to copy it.')
    }
  }

  if (state?.match && seat) {
    const players = state.players
    const local = avatars.find((entry) => entry.id === players[ownSeat]?.avatar) ?? player
    const opponent = avatars.find((entry) => entry.id === players[1 - ownSeat]?.avatar)
    if (opponent) lastOpponent.current = { player: players[1 - ownSeat], avatar: opponent }
    const displayPlayers = [...players]
    displayPlayers[1 - ownSeat] ??= lastOpponent.current?.player
    const match = state.match
    const result = state.phase === 'result'
    const paused = state.paused && state.reconnectMs > 0
    const rematchRequested = result && players[1 - ownSeat]?.rematch && !players[ownSeat]?.rematch
    const message = !connected ? label : paused
      ? `Opponent disconnected · ${Math.ceil(state.reconnectMs / 1000)} seconds to reconnect`
      : pointMessage(match, displayPlayers)
    const readyForRematch = result && connected && players.every((entry) => entry?.connected)
    return (
      <Practice
        {...courtProps}
        player={local}
        partner={opponent ?? lastOpponent.current?.avatar}
        onBack={leaveRoom}
        online={{
          session,
          scoreboard: <OnlineScore match={match} players={displayPlayers} avatars={avatars} label={label} ownSeat={ownSeat} />,
          message: <p className="practice-message" role="status">
            {message}{rematchRequested && ' Opponent wants a rematch.'}
          </p>,
          actions: result && <>
            <button type="button" className="practice-start"
              disabled={!readyForRematch || players[ownSeat]?.rematch}
              onClick={() => session.send({ type: 'rematch' })}>
              {players[ownSeat]?.rematch ? 'Waiting for rematch' : 'Rematch'}
            </button>
            <button type="button" className="club-button" onClick={returnToMenu}>Game modes</button>
          </>,
        }}
      />
    )
  }

  return (
    <section className="online-panel" aria-labelledby="online-title">
      <div className="online-content">
        <button className="club-button online-back" type="button" onClick={returnToMenu}>
          <span aria-hidden="true">←</span> Game modes
        </button>
        <header className="online-header">
          <h1 id="online-title" ref={titleRef} tabIndex={-1}>
            {seat ? 'Match' : 'Play'} <span>{seat ? 'lobby' : '1v1'}</span>
          </h1>
          {inLobby && <p className="online-connection" data-connected={connected}>{label}</p>}
        </header>
        {inLobby ? (
          <div className="online-layout">
            <div className="online-invite">
              <h2>Room code</h2>
              <strong className="online-room-code">{seat.code}</strong>
              <p>Share this code with your opponent.</p>
              <button className="club-button" type="button" onClick={copyCode}>Copy code</button>
              <p className="online-copy-status" role="status">{copyMessage}</p>
            </div>
            <div className="online-card online-lobby">
              <h2>Players</h2>
              <ul className="online-players" aria-label="Room players">
                {[ownSeat, 1 - ownSeat].map((index) => {
                  const entry = state.players[index]
                  const avatar = avatars.find((item) => item.id === entry?.avatar)
                  return (
                    <li key={index}>
                      <div className="online-seat-image" style={{ '--avatar-accent': avatar?.accent }}>
                        {avatar ? <img src={avatar.image} alt="" /> : <span aria-hidden="true">+</span>}
                      </div>
                      <div>
                        <strong>{entry ? `${entry.name}${index === ownSeat ? ' (you)' : ''}` : 'Open seat'}</strong>
                        <span className="online-seat-status" data-ready={Boolean(entry?.connected && entry.ready)}>
                          {!entry ? 'Waiting for opponent' : !entry.connected ? 'Disconnected' : entry.ready ? 'Ready' : 'Not ready'}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <p className="online-note">The match starts when both players are ready.</p>
              <div className="online-actions">
                <button className="practice-start" type="button" disabled={!connected}
                  onClick={() => session.send({ type: 'ready', ready: !state.players[ownSeat]?.ready })}>
                  {state.players[ownSeat]?.ready ? 'Cancel ready' : 'Ready'}
                </button>
                <button className="club-button" type="button" onClick={leaveRoom}>Leave room</button>
              </div>
              {error && <p className="online-error" role="alert">{error}</p>}
            </div>
          </div>
        ) : seat ? (
          <p role="status">{label}</p>
        ) : (
          <div className="online-layout">
            <div className="online-card online-roster">
              <h2 id="online-roster-title">Pick your player</h2>
              <figure className="online-feature" style={{ '--avatar-accent': player.accent }}>
                <img src={player.image} alt="" />
                <figcaption>{player.name}</figcaption>
              </figure>
              <fieldset className="online-avatars" aria-labelledby="online-roster-title" disabled={isBusy}>
                {avatars.map((avatar) => (
                  <label key={avatar.id} style={{ '--avatar-accent': avatar.accent }}>
                    <input type="radio" name="online-avatar" checked={avatar.id === player.id}
                      onChange={() => onSelectPlayer(avatar.id)} />
                    <span className="online-avatar">
                      <img src={avatar.image} alt="" />
                      <span>{avatar.name}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
            <form className="online-card online-form" onSubmit={enter}>
              <h2 id="online-room-title">Private room</h2>
              <fieldset className="online-switch" aria-labelledby="online-room-title" disabled={isBusy}>
                {['create', 'join'].map((option) => (
                  <label key={option}>
                    <input type="radio" name="online-action" checked={option === action} onChange={() => {
                      setAction(option)
                      setValidation('')
                    }} />
                    <span>{option === 'create' ? 'Create' : 'Join'}</span>
                  </label>
                ))}
              </fieldset>
              <p className="online-note">{action === 'create'
                ? 'Create a room and send the code to a friend.'
                : 'Enter the six-character code your friend shared.'}</p>
              <label className="online-field">Display name<input value={name} onChange={(event) => {
                setName(event.target.value)
                setValidation('')
              }} placeholder="Your name" autoComplete="nickname" disabled={isBusy} /></label>
              {action === 'join' && <label className="online-field">Room code<input className="online-code-input"
                value={code} onChange={(event) => {
                  setCode(event.target.value.toUpperCase())
                  setValidation('')
                }} placeholder="e.g. ABC234"
                maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={isBusy} /></label>}
              <button className="practice-start" type="submit" disabled={isBusy}>
                {action === 'create' ? 'Create room' : 'Join room'} <span aria-hidden="true">→</span>
              </button>
              {isBusy && <p className="online-note" role="status">{label}</p>}
              {(error || validation) && <p className="online-error" role="alert">{validation || error}</p>}
            </form>
          </div>
        )}
      </div>
    </section>
  )
}

