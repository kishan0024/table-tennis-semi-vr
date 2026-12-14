import { useCallback, useEffect, useRef, useState } from 'react'

export function openControllerSocket(identify) {
  const url = new URL('/api/controller', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  socket.addEventListener('open', () => socket.send(JSON.stringify(identify)))
  return socket
}

export function usePhoneHost(active, attempt) {
  const [status, setStatus] = useState('opening')
  const [token, setToken] = useState('')
  const receiver = useRef(null)
  const latestPosition = useRef(null)
  const subscribe = useCallback((onInput) => {
    receiver.current = onInput
    if (latestPosition.current !== null) onInput({ x: latestPosition.current })
    return () => { receiver.current = null }
  }, [])

  useEffect(() => {
    setStatus('opening')
    setToken('')
    if (!active) return
    const socket = openControllerSocket({ type: 'host' })
    let connected = false

    function receive(event) {
      const message = JSON.parse(event.data)
      if (message.type === 'input') {
        if (connected) {
          latestPosition.current = message.x
          receiver.current?.(message)
        }
        return
      }
      connected = message.type === 'connected'
      if (!connected) latestPosition.current = null
      if (message.type === 'pairing') setToken(message.token)
      setStatus(message.type)
    }

    function closed() {
      connected = false
      latestPosition.current = null
      setStatus('unavailable')
    }

    socket.addEventListener('message', receive)
    socket.addEventListener('close', closed)
    return () => {
      socket.removeEventListener('message', receive)
      socket.removeEventListener('close', closed)
      latestPosition.current = null
      socket.close()
    }
  }, [active, attempt])

  return { status, token, subscribe }
}
