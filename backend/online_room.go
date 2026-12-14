package main

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gorilla/websocket"
)

const (
	roomAlphabet   = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	reconnectGrace = 15 * time.Second
	idleGrace      = 15 * time.Minute
	maxRooms       = 256
)

type playerCommand struct {
	Type   string   `json:"type"`
	Code   string   `json:"code,omitempty"`
	Token  string   `json:"token,omitempty"`
	Name   string   `json:"name,omitempty"`
	Avatar string   `json:"avatar,omitempty"`
	Ready  *bool    `json:"ready,omitempty"`
	X      *float64 `json:"x,omitempty"`
	Target *float64 `json:"target,omitempty"`
	Swing  bool     `json:"swing,omitempty"`
	Ping   int64    `json:"ping,omitempty"`
}

type playerStatus struct {
	Name      string `json:"name"`
	Avatar    string `json:"avatar"`
	Connected bool   `json:"connected"`
	Ready     bool   `json:"ready"`
	Rematch   bool   `json:"rematch"`
}

type onlineSeat struct {
	playerStatus
	token    string
	peer     *onlinePeer
	deadline time.Time
}

type onlineRoom struct {
	code      string
	seats     [2]*onlineSeat
	lineup    [2]playerStatus
	phase     string
	match     onlineMatch
	idleUntil time.Time
}

type roomSnapshot struct {
	Phase       string           `json:"phase"`
	Players     [2]*playerStatus `json:"players"`
	Match       *onlineMatch     `json:"match"`
	Paused      bool             `json:"paused"`
	ReconnectMS int64            `json:"reconnectMs"`
}

type socketPeer struct {
	socket *websocket.Conn
	out    chan []byte
}

type onlinePeer struct {
	socketPeer
	room *onlineRoom
	seat int
}

type onlineHub struct {
	mu       sync.Mutex
	rooms    map[string]*onlineRoom
	upgrader websocket.Upgrader
}

func newOnlineHub() *onlineHub {
	return &onlineHub{rooms: make(map[string]*onlineRoom)}
}

func decodeCommand(data []byte) (playerCommand, error) {
	var cmd playerCommand
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&cmd); err != nil {
		return cmd, err
	}
	if decoder.Decode(new(any)) != io.EOF || !cmd.valid() {
		return cmd, errors.New("invalid message")
	}
	return cmd, nil
}

func (cmd playerCommand) valid() bool {
	switch cmd.Type {
	case "create":
		return cmd.Code == "" && validIdentity(cmd.Name, cmd.Avatar)
	case "join":
		return validCode(cmd.Code) && validIdentity(cmd.Name, cmd.Avatar)
	case "resume":
		return validSeatCredential(cmd.Code, cmd.Token)
	case "ready":
		return cmd.Ready != nil
	case "input":
		return (cmd.X != nil || cmd.Swing) && bounded(cmd.X, paddleLimit) &&
			bounded(cmd.Target, 0.82) && (cmd.Target == nil || cmd.Swing)
	case "ping":
		return cmd.Ping > 0
	case "leave":
		return (cmd.Code == "" && cmd.Token == "") || validSeatCredential(cmd.Code, cmd.Token)
	case "rematch":
		return true
	default:
		return false
	}
}

func bounded(value *float64, limit float64) bool {
	return value == nil || math.Abs(*value) <= limit
}

func validCode(code string) bool {
	return len(code) == 6 && strings.Trim(code, roomAlphabet) == ""
}

func validSeatCredential(code, credential string) bool {
	token, err := base64.RawURLEncoding.DecodeString(credential)
	return validCode(code) && err == nil && len(token) == 24
}

func validIdentity(name, avatarID string) bool {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > 24 || strings.ContainsFunc(name, unicode.IsControl) {
		return false
	}
	for _, avatar := range roster {
		if avatar.ID == avatarID {
			return true
		}
	}
	return false
}

func (p *socketPeer) send(message any) {
	data, err := json.Marshal(message)
	if err != nil {
		return
	}
	select {
	case p.out <- data:
	default:
		// A full writer queue means the client can no longer keep up with play.
		_ = p.socket.Close()
	}
}

func (p *onlinePeer) fail(code, message string) {
	p.send(map[string]string{"type": "error", "code": code, "message": message})
}

func (h *onlineHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	socket, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	peer := &onlinePeer{socketPeer: socketPeer{socket: socket, out: make(chan []byte, 32)}}
	go peer.write()
	defer func() {
		_ = socket.Close()
		h.mu.Lock()
		h.disconnect(peer, time.Now())
		h.mu.Unlock()
		close(peer.out)
	}()
	socket.SetReadLimit(1024)
	_ = socket.SetReadDeadline(time.Now().Add(8 * time.Second))
	socket.SetPongHandler(func(string) error {
		return socket.SetReadDeadline(time.Now().Add(8 * time.Second))
	})

	credits, last := 80.0, time.Now()
	for {
		kind, data, err := socket.ReadMessage()
		if err != nil {
			return
		}
		now := time.Now()
		credits = math.Min(80, credits+now.Sub(last).Seconds()*60)
		last = now
		if credits < 1 || kind != websocket.TextMessage {
			return
		}
		credits--
		command, err := decodeCommand(data)
		if err != nil {
			peer.fail("invalid_message", "Check the room code and the guest name, then try again.")
			continue
		}
		h.mu.Lock()
		h.handle(peer, command, now)
		h.mu.Unlock()
	}
}

func (p *socketPeer) write() {
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	defer p.socket.Close()
	for {
		select {
		case data, ok := <-p.out:
			if !ok {
				return
			}
			_ = p.socket.SetWriteDeadline(time.Now().Add(2 * time.Second))
			if p.socket.WriteMessage(websocket.TextMessage, data) != nil {
				return
			}
		case <-tick.C:
			if p.socket.WriteControl(websocket.PingMessage, nil, time.Now().Add(2*time.Second)) != nil {
				return
			}
		}
	}
}

func (h *onlineHub) handle(p *onlinePeer, cmd playerCommand, now time.Time) {
	if cmd.Type == "ping" {
		p.send(map[string]any{"type": "pong", "ping": cmd.Ping})
		return
	}
	if p.room == nil {
		h.enter(p, cmd, now)
		return
	}
	room := p.room
	if room.expire(now) {
		h.remove(room)
		return
	}
	seat := room.seats[p.seat]
	switch cmd.Type {
	case "input":
		if room.phase == "playing" && room.bothConnected() {
			room.match.input(p.seat, cmd.X, cmd.Target, cmd.Swing)
		}
		return
	case "ready":
		if room.phase != "lobby" {
			return
		}
		seat.Ready = *cmd.Ready
		room.idleUntil = now.Add(idleGrace)
		if room.bothConnected() && room.seats[0].Ready && room.seats[1].Ready {
			room.phase = "playing"
			room.match = newOnlineMatch(0)
			for i, player := range room.seats {
				room.lineup[i] = playerStatus{Name: player.Name, Avatar: player.Avatar}
			}
		}
	case "rematch":
		if room.phase != "result" || !room.bothConnected() {
			return
		}
		seat.Rematch = true
		room.idleUntil = now.Add(idleGrace)
		if room.seats[0].Rematch && room.seats[1].Rematch {
			room.phase = "playing"
			room.match = newOnlineMatch(room.match.Round + 1)
			for _, player := range room.seats {
				player.Rematch = false
			}
		}
	case "leave":
		h.leave(p, room, p.seat, now)
		return
	default:
		p.fail("already_seated", "Leave your current room before joining another.")
		return
	}
	room.broadcast(now)
}

func (h *onlineHub) enter(p *onlinePeer, cmd playerCommand, now time.Time) {
	if cmd.Type == "input" || cmd.Type == "ready" || cmd.Type == "rematch" ||
		(cmd.Type == "leave" && cmd.Token == "") {
		p.fail("no_room", "Create or join a room first.")
		return
	}
	room := h.rooms[cmd.Code]
	if room != nil && room.expire(now) {
		h.remove(room)
		room = nil
	}
	if cmd.Type == "leave" {
		if room != nil {
			for i, seat := range room.seats {
				if seat != nil && seat.token == cmd.Token {
					h.leave(p, room, i, now)
					return
				}
			}
		}
		p.fail("seat_missing", "This seat is no longer available.")
		return
	}
	if cmd.Type == "create" {
		if len(h.rooms) >= maxRooms {
			p.fail("capacity", "All rooms are in use. Try again shortly.")
			return
		}
		code, err := h.generateCode()
		if err != nil {
			p.fail("unavailable", "Could not create a room. Try again.")
			return
		}
		room = &onlineRoom{code: code, phase: "lobby", idleUntil: now.Add(idleGrace)}
	}
	if room == nil {
		p.fail("room_missing", "This room code is invalid or expired. Check the code or create a room.")
		return
	}
	seatIndex := -1
	if cmd.Type == "resume" {
		for i, seat := range room.seats {
			if seat != nil && seat.token == cmd.Token && !seat.Connected && now.Before(seat.deadline) {
				seatIndex = i
				break
			}
		}
		if seatIndex < 0 {
			p.fail("resume_failed", "Could not reconnect to this seat.")
			return
		}
	} else {
		if room.phase == "lobby" {
			for i, seat := range room.seats {
				if seat == nil {
					seatIndex = i
					break
				}
			}
		}
		if seatIndex < 0 {
			p.fail("room_full", "This room has no open seats. Check the code or create a room.")
			return
		}
		var tokenBytes [24]byte
		if _, err := rand.Read(tokenBytes[:]); err != nil {
			p.fail("unavailable", "Could not reserve a seat. Try again.")
			return
		}
		room.seats[seatIndex] = &onlineSeat{
			playerStatus: playerStatus{Name: strings.TrimSpace(cmd.Name), Avatar: cmd.Avatar},
			token:        base64.RawURLEncoding.EncodeToString(tokenBytes[:]),
		}
	}
	if cmd.Type == "create" {
		h.rooms[room.code] = room
		go h.run(room)
	}
	seat := room.seats[seatIndex]
	p.room, p.seat = room, seatIndex
	seat.peer, seat.Connected, seat.deadline = p, true, time.Time{}
	if room.phase != "playing" {
		room.idleUntil = now.Add(idleGrace)
	}
	p.send(map[string]any{"type": "seat", "code": room.code, "token": seat.token, "seat": seatIndex})
	room.broadcast(now)
}

func (h *onlineHub) leave(requester *onlinePeer, room *onlineRoom, index int, now time.Time) {
	seat := room.seats[index]
	if seat.peer != nil {
		seat.peer.room = nil
		if seat.peer != requester {
			seat.peer.send(map[string]string{"type": "left"})
		}
	}
	room.seats[index] = nil
	requester.send(map[string]string{"type": "left"})
	if room.phase == "playing" {
		room.finishForfeit(1-index, now)
	}
	if room.seats[0] == nil && room.seats[1] == nil {
		h.remove(room)
		return
	}
	room.broadcast(now)
}

func (h *onlineHub) generateCode() (string, error) {
	for range 16 {
		var raw [6]byte
		if _, err := rand.Read(raw[:]); err != nil {
			return "", err
		}
		for i, n := range raw {
			raw[i] = roomAlphabet[int(n)%len(roomAlphabet)]
		}
		code := string(raw[:])
		if h.rooms[code] == nil {
			return code, nil
		}
	}
	return "", errors.New("room code collision")
}

func (h *onlineHub) disconnect(p *onlinePeer, now time.Time) {
	if p.room == nil {
		return
	}
	room := p.room
	seat := room.seats[p.seat]
	seat.peer, seat.Connected, seat.deadline = nil, false, now.Add(reconnectGrace)
	if room.phase == "lobby" {
		seat.Ready = false
	}
	p.room = nil
	room.broadcast(now)
}

func (room *onlineRoom) bothConnected() bool {
	return room.seats[0] != nil && room.seats[0].Connected &&
		room.seats[1] != nil && room.seats[1].Connected
}

func (room *onlineRoom) finishForfeit(winner int, now time.Time) {
	room.match.forfeit(winner)
	room.phase = "result"
	room.idleUntil = now.Add(idleGrace)
}

func (room *onlineRoom) expire(now time.Time) bool {
	if room.phase != "playing" && !now.Before(room.idleUntil) {
		return true
	}
	for i, seat := range room.seats {
		if seat == nil || seat.Connected || now.Before(seat.deadline) {
			continue
		}
		room.seats[i] = nil
		if room.phase == "playing" {
			other := room.seats[1-i]
			if other != nil && (other.Connected || now.Before(other.deadline)) {
				room.finishForfeit(1-i, now)
			}
		}
	}
	return room.seats[0] == nil && room.seats[1] == nil
}

func (room *onlineRoom) broadcast(now time.Time) {
	snapshot := roomSnapshot{Phase: room.phase, Paused: room.phase == "playing" && !room.bothConnected()}
	if room.phase != "lobby" {
		snapshot.Match = &room.match
	}
	for i, seat := range room.seats {
		if seat != nil {
			snapshot.Players[i] = &seat.playerStatus
			if !seat.Connected {
				snapshot.ReconnectMS = max(snapshot.ReconnectMS, seat.deadline.Sub(now).Milliseconds())
			}
		} else if room.phase == "result" && room.lineup[i].Name != "" {
			snapshot.Players[i] = &room.lineup[i]
		}
	}
	for _, seat := range room.seats {
		if seat != nil && seat.peer != nil {
			seat.peer.send(map[string]any{"type": "state", "state": snapshot})
		}
	}
}

func (h *onlineHub) remove(room *onlineRoom) {
	delete(h.rooms, room.code)
	for _, seat := range room.seats {
		if seat != nil && seat.peer != nil {
			seat.peer.room = nil
			seat.peer.send(map[string]string{"type": "expired", "message": "This room expired. Create or join a room to play."})
		}
	}
}

func (h *onlineHub) run(room *onlineRoom) {
	const idleTick = 250 * time.Millisecond
	const activeTick = time.Second / 120
	ticker := time.NewTicker(idleTick)
	defer ticker.Stop()
	frame := 0
	active := false
	for now := range ticker.C {
		h.mu.Lock()
		if h.rooms[room.code] != room {
			h.mu.Unlock()
			return
		}
		var seats = room.seats
		phase := room.phase
		if room.expire(now) {
			h.remove(room)
			h.mu.Unlock()
			return
		}
		if room.phase == "playing" && room.bothConnected() {
			room.match.step()
			if room.match.Winner >= 0 {
				room.phase = "result"
				room.idleUntil = now.Add(idleGrace)
			}
		}
		if playing := room.phase == "playing"; playing != active {
			active = playing
			frame = 0
			if active {
				ticker.Reset(activeTick)
			} else {
				ticker.Reset(idleTick)
			}
		}
		frame++
		if seats != room.seats || phase != room.phase ||
			(frame%4 == 0 && (active || !room.bothConnected())) {
			room.broadcast(now)
		}
		h.mu.Unlock()
	}
}
