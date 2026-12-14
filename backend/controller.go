package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"math"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const controllerPairingWindow = 5 * time.Minute

type controllerMessage struct {
	Type  string   `json:"type"`
	Token string   `json:"token,omitempty"`
	X     *float64 `json:"x,omitempty"`
	Swing bool     `json:"swing,omitempty"`
}

type controllerPairing struct {
	host    *socketPeer
	phone   *socketPeer
	expires time.Time
}

type controllerHub struct {
	mu       sync.Mutex
	pairings map[string]*controllerPairing
	upgrader websocket.Upgrader
}

func newControllerHub() *controllerHub {
	return &controllerHub{pairings: make(map[string]*controllerPairing)}
}

func (h *controllerHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	socket, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	peer := &socketPeer{socket: socket, out: make(chan []byte, 32)}
	go peer.write()
	defer socket.Close()
	defer close(peer.out)
	socket.SetReadLimit(512)
	const timeout = 8 * time.Second
	_ = socket.SetReadDeadline(time.Now().Add(timeout))
	socket.SetPongHandler(func(string) error {
		return socket.SetReadDeadline(time.Now().Add(timeout))
	})

	var pairing *controllerPairing
	var token string
	var isHost bool
	defer func() {
		if pairing == nil {
			return
		}
		h.mu.Lock()
		defer h.mu.Unlock()
		if isHost {
			delete(h.pairings, token)
			if pairing.phone != nil {
				_ = pairing.phone.socket.Close()
			}
		} else if pairing.phone == peer {
			pairing.phone = nil
			if h.pairings[token] == pairing {
				pairing.host.send(controllerMessage{Type: "disconnected"})
			}
		}
	}()

	credits, last := 60.0, time.Now()
	for {
		kind, data, err := socket.ReadMessage()
		if err != nil || kind != websocket.TextMessage {
			return
		}
		now := time.Now()
		credits = math.Min(60, credits+now.Sub(last).Seconds()*60)
		last = now
		if credits < 1 {
			return
		}
		credits--
		var message controllerMessage
		if json.Unmarshal(data, &message) != nil {
			return
		}
		if pairing == nil {
			pairing, token, isHost = h.attach(peer, message, now)
			continue
		}
		if !isHost && message.Type == "input" && message.Token == "" &&
			message.X != nil && bounded(message.X, 1) {
			h.mu.Lock()
			if h.pairings[token] == pairing && pairing.phone == peer {
				pairing.host.send(message)
			}
			h.mu.Unlock()
		}
	}
}

func (h *controllerHub) attach(peer *socketPeer, message controllerMessage, now time.Time) (*controllerPairing, string, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	switch message.Type {
	case "host":
		if len(h.pairings) < maxRooms {
			var secret [24]byte
			if _, err := rand.Read(secret[:]); err == nil {
				token := base64.RawURLEncoding.EncodeToString(secret[:])
				pairing := &controllerPairing{host: peer, expires: now.Add(controllerPairingWindow)}
				h.pairings[token] = pairing
				peer.send(controllerMessage{Type: "pairing", Token: token})
				return pairing, token, true
			}
		}
	case "join":
		if pairing := h.pairings[message.Token]; pairing != nil && pairing.phone == nil &&
			(pairing.expires.IsZero() || now.Before(pairing.expires)) {
			pairing.phone = peer
			pairing.expires = time.Time{}
			peer.send(controllerMessage{Type: "connected"})
			pairing.host.send(controllerMessage{Type: "connected"})
			return pairing, message.Token, false
		}
	}
	peer.send(controllerMessage{Type: "unavailable"})
	return nil, "", false
}
