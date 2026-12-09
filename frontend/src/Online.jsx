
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

export default function Online({ player, avatars, onBack, ...courtProps }) {
  const [model, setModel] = useState({ connection: 'offline' })
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [validation, setValidation] = useState('')
  const sessionRef = useRef(null)
  const lastOpponent = useRef(null)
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

  function enter(event) {
    event.preventDefault()
    const action = event.nativeEvent.submitter?.value ?? 'join'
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
    session?.leave()
    courtProps.onExitFullscreen()
  }

  function returnToMenu() {
    session?.leave()
    onBack()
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
      <header className="online-header">
        <h1 id="online-title">1v1 Player</h1>
        <button className="club-button" type="button" onClick={returnToMenu}>Game modes</button>
      </header>
      {seat && state ? (
        <>
          <p className="online-room-code">Room code <strong>{seat.code}</strong></p>
          <p role="status">{label}</p>
          <ul className="online-players" aria-label="Room players">
            {state.players.map((entry, index) => {
              const avatar = avatars.find((item) => item.id === entry?.avatar)
              return (
                <li key={index}>
                  {avatar && <img src={avatar.image} alt={avatar.name} />}
                  {entry ? <div>
                    <strong>{entry.name}{index === ownSeat ? ' (you)' : ''}</strong>
                    <span>{entry.connected ? (entry.ready ? 'Ready' : 'Connected · Not ready') : 'Disconnected'}</span>
                  </div> : <span>Waiting for a player</span>}
                </li>
              )
            })}
          </ul>
          <div className="online-actions">
            <button className="practice-start" type="button" disabled={!connected}
              onClick={() => session.send({ type: 'ready', ready: !state.players[ownSeat].ready })}>
              {state.players[ownSeat]?.ready ? 'Cancel ready' : 'Ready'}
            </button>
            <button className="club-button" type="button" onClick={leaveRoom}>Leave room</button>
          </div>
        </>
      ) : seat ? (
        <p role="status">{label}</p>
      ) : (
        <form className="online-form" onSubmit={enter}>
          <label>Guest display name<input value={name} onChange={(event) => setName(event.target.value)}
            autoComplete="nickname" disabled={isBusy} /></label>
          <label>Private room code<input value={code} onChange={(event) => setCode(event.target.value)}
            maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={isBusy} /></label>
          <div className="online-actions">
            <button className="practice-start" type="submit" value="create" disabled={isBusy}>Create room</button>
            <button className="club-button" type="submit" value="join" disabled={isBusy}>Join room</button>
          </div>
          {isBusy && <p role="status">{label}</p>}
        </form>
      )}
      {(error || validation) && <p role="alert">{error || validation}</p>}
    </section>
  )
}

