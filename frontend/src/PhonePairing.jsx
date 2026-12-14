import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import './controller.css'

export default function PhonePairing({ phone, onStart, onKeyboard, onBack, onNewLink }) {
  const title = useRef(null)
  const [qr, setQR] = useState('')
  const [copied, setCopied] = useState(false)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const link = phone.token ? new URL(`/controller#${phone.token}`, location.origin).href : ''
  const connected = phone.status === 'connected'
  const unavailable = phone.status === 'unavailable'

  useEffect(() => { title.current.focus() }, [])

  useEffect(() => {
    let current = true
    setQR('')
    setCopied(false)
    if (link && !loopback) {
      QRCode.toDataURL(link, { width: 212, margin: 4 }).then((image) => {
        if (current) setQR(image)
      }).catch(() => {})
    }
    return () => { current = false }
  }, [link, loopback])

  const status = connected ? 'Phone connected' : unavailable ? 'Pairing is unavailable. Try a new link.' :
    phone.status === 'disconnected' ? 'Phone disconnected' : link ? 'Waiting for your phone' : 'Creating pairing link…'

  return (
    <section className="phone-pairing" aria-labelledby="pairing-title">
      <button className="club-button" type="button" onClick={onBack}>← Players</button>
      <h1 id="pairing-title" ref={title} tabIndex={-1}>Connect your phone</h1>
      {loopback ? (
        <p>Open the game on this PC using its local network address, then choose Phone again. Your phone and PC need to be on the same Wi-Fi.</p>
      ) : (
        <>
          <p>On the same Wi-Fi, scan the QR code with your phone or open the link there.</p>
          {qr && !unavailable && <img className="pairing-qr" src={qr} alt="Scan to open the phone controller" width="212" height="212" />}
          {link && !unavailable && (
            <div className="pairing-link">
              <input aria-label="Phone controller link" value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
              {navigator.clipboard && <button type="button" className="club-button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}>{copied ? 'Copied' : 'Copy link'}</button>}
            </div>
          )}
        </>
      )}
      <p className="pairing-status" role="status">{status}</p>
      <div className="pairing-actions">
        <button className="practice-start" type="button" onClick={onStart} disabled={!connected}>Start practice</button>
        <button className="club-button" type="button" onClick={onKeyboard}>Use keyboard</button>
        {!connected && !loopback && <button className="club-button" type="button" onClick={onNewLink}>New link</button>}
      </div>
    </section>
  )
}
