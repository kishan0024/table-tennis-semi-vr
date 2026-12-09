package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestOnlineScoringAndService(t *testing.T) {
	cases := []struct {
		score  [2]int
		server int
	}{
		{[2]int{0, 0}, 0}, {[2]int{1, 0}, 0}, {[2]int{1, 1}, 1}, {[2]int{3, 1}, 0},
		{[2]int{10, 9}, 1}, {[2]int{10, 10}, 0}, {[2]int{10, 11}, 1}, {[2]int{11, 11}, 0},
	}
	for _, trial := range cases {
		if got := serveFor(trial.score, 0); got != trial.server {
			t.Errorf("score %v: server %d, want %d", trial.score, got, trial.server)
		}
		if got := serveFor(trial.score, 1); got != 1-trial.server {
			t.Errorf("score %v: rematch server %d, want %d", trial.score, got, 1-trial.server)
		}
	}
	match := newOnlineMatch(0)
	match.Score = [2]int{9, 10}
	match.award(0, "out")
	match.award(0, "out")
	if match.Winner != -1 {
		t.Fatal("match ended at 11–10")
	}
	match.award(0, "out")
	if match.Winner != 0 || match.Score != [2]int{12, 10} {
		t.Fatalf("unexpected result: %d, %v", match.Winner, match.Score)
	}
	match = newOnlineMatch(0)
	for range 11 {
		match.award(1, "out")
	}
	if match.Winner != 1 || match.Score != [2]int{0, 11} {
		t.Fatal("11–0 should end the match")
	}
}

func TestOnlineBothPlayersCanReturnAndFinishPoint(t *testing.T) {
	match := newOnlineMatch(0)
	match.serve()
	for i := 0; i < 1200 && match.Ball != nil; i++ {
		ball := match.Ball
		seat := 1 - ball.Hitter
		if match.Rally < 6 && ball.Bounced && (paddleZ*side(seat)-ball.Z)*side(seat) < 0.33 {
			x := ball.X * side(seat)
			match.input(seat, &x, nil, true)
		}
		match.step()
	}
	if match.Rally != 6 || match.Ball != nil || match.Score[0]+match.Score[1] != 1 ||
		match.Hits != 7 || match.Bounces < 7 {
		t.Fatalf("six alternating returns should produce one point and seven hits: %+v", match)
	}
}

func TestOnlineDisconnectDeadlines(t *testing.T) {
	now := time.Now()
	room := &onlineRoom{phase: "playing", match: newOnlineMatch(0)}
	room.seats = [2]*onlineSeat{
		{playerStatus: playerStatus{Connected: true}},
		{deadline: now.Add(reconnectGrace)},
	}
	if room.expire(now.Add(reconnectGrace-time.Nanosecond)) || room.phase != "playing" || room.bothConnected() {
		t.Fatal("match must be paused during the full reconnect grace")
	}
	if room.expire(now.Add(reconnectGrace)) || room.match.Winner != 0 ||
		room.match.Reason != "forfeit" || room.phase != "result" {
		t.Fatal("connected player should receive the forfeit at the deadline")
	}
	room.seats[0].Connected = false
	room.seats[0].deadline = now.Add(reconnectGrace)
	if !room.expire(now.Add(reconnectGrace)) {
		t.Fatal("empty room survived")
	}
	lobby := &onlineRoom{phase: "lobby", idleUntil: now.Add(idleGrace)}
	lobby.seats[0] = &onlineSeat{playerStatus: playerStatus{Connected: true}}
	if lobby.expire(now.Add(idleGrace-time.Nanosecond)) || !lobby.expire(now.Add(idleGrace)) {
		t.Fatal("idle lobby did not expire at the boundary")
	}
}

func TestOnlineCommandValidation(t *testing.T) {
	valid := []string{
		`{"type":"create","name":"Asha","avatar":"mira"}`,
		`{"type":"join","name":"Lee","avatar":"ren","code":"ABC234"}`,
		`{"type":"ready","ready":false}`,
		`{"type":"input","x":-0.92,"swing":true,"target":0.82}`,
	}
	invalid := []string{
		`null`, `{"type":"unknown"}`, `{"type":"input"}`, `{"type":"ready"}`,
		`{"type":"input","x":0.93}`, `{"type":"input","x":1e350}`,
		`{"type":"input","x":"0"}`, `{"type":"input","x":0,"target":0}`,
		`{"type":"input","swing":true,"target":-0.83}`, `{"type":"leave"} {}`,
		`{"type":"input","x":0,"winner":0}`, `{"type":"join","name":"Lee","avatar":"ren","code":"ABC01O"}`,
		`{"type":"create","name":" ","avatar":"mira"}`, `{"type":"create","name":"A","avatar":"unknown"}`,
		`{"type":"create","name":"a\u0000b","avatar":"mira"}`,
		`{"type":"create","name":"abcdefghijklmnopqrstuvwxyz","avatar":"mira"}`,
		`{"type":"leave","code":"ABC234"}`, `{"type":"leave","code":"ABC234","token":"short"}`,
	}
	for _, data := range valid {
		if _, err := decodeCommand([]byte(data)); err != nil {
			t.Errorf("rejected %s: %v", data, err)
		}
	}
	for _, data := range invalid {
		if _, err := decodeCommand([]byte(data)); err == nil {
			t.Errorf("accepted %s", data)
		}
	}
}

type testEnvelope struct {
	Type  string
	Code  string
	Token string
	Seat  int
	State roomSnapshot
}

func openOnlineClient(t *testing.T, server *httptest.Server) *websocket.Conn {
	t.Helper()
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func onlineSend(t *testing.T, conn *websocket.Conn, event string) {
	t.Helper()
	if err := conn.WriteMessage(websocket.TextMessage, []byte(event)); err != nil {
		t.Fatal(err)
	}
}

func onlineRead(t *testing.T, conn *websocket.Conn, accept func(testEnvelope) bool) testEnvelope {
	t.Helper()
	_ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			t.Fatal(err)
		}
		var message testEnvelope
		if err := json.Unmarshal(data, &message); err != nil {
			t.Fatal(err)
		}
		if accept(message) {
			return message
		}
	}
}

func TestOnlineWebSocketLifecycle(t *testing.T) {
	hub := newOnlineHub()
	server := httptest.NewServer(hub)
	defer server.Close()
	host := openOnlineClient(t, server)
	guest := openOnlineClient(t, server)
	third := openOnlineClient(t, server)
	seatMessage := func(event testEnvelope) bool { return event.Type == "seat" }
	errorCode := func(code string) func(testEnvelope) bool {
		return func(event testEnvelope) bool { return event.Type == "error" && event.Code == code }
	}
	state := func(phase string, check func(roomSnapshot) bool) func(testEnvelope) bool {
		return func(event testEnvelope) bool {
			return event.Type == "state" && event.State.Phase == phase && check(event.State)
		}
	}
	onlineSend(t, guest, `{"type":"join","code":"ZZZZZZ","name":"Guest","avatar":"ren"}`)
	onlineRead(t, guest, errorCode("room_missing"))
	onlineSend(t, host, `{"type":"create","name":"Host","avatar":"mira"}`)
	first := onlineRead(t, host, seatMessage)
	join := `{"type":"join","code":"` + first.Code + `","name":"Guest","avatar":"ren"}`
	onlineSend(t, guest, join)
	second := onlineRead(t, guest, seatMessage)
	if first.Seat != 0 || second.Seat != 1 || first.Token == second.Token || second.Code != first.Code {
		t.Fatal("the two players need separate seats and credentials for one room")
	}
	onlineSend(t, third, join)
	onlineRead(t, third, errorCode("room_full"))
	resume := `{"type":"resume","code":"` + second.Code + `","token":"` + second.Token + `"}`
	onlineSend(t, third, resume)
	onlineRead(t, third, errorCode("resume_failed"))
	onlineSend(t, guest, `{"type":"input","x":0.8,"swing":true}`)
	onlineSend(t, host, `{"type":"ready","ready":true}`)
	onlineRead(t, guest, state("lobby", func(s roomSnapshot) bool {
		return s.Match == nil && s.Players[0].Ready && !s.Players[1].Ready
	}))
	onlineSend(t, guest, `{"type":"ready","ready":true}`)
	started := state("playing", func(s roomSnapshot) bool { return s.Match.Ball == nil })
	left := onlineRead(t, host, started)
	right := onlineRead(t, guest, started)
	if !reflect.DeepEqual(left.State.Match, right.State.Match) || left.State.Match.Paddles[1].X != 0 {
		t.Fatal("clients did not start from the same match or early input changed it")
	}
	onlineSend(t, guest, `{"type":"input","x":0.5}`)
	onlineRead(t, host, state("playing", func(s roomSnapshot) bool { return s.Match.Paddles[1].X == -0.5 }))
	_ = guest.Close()
	paused := onlineRead(t, host, state("playing", func(s roomSnapshot) bool {
		return s.Paused && s.ReconnectMS > 0
	}))
	onlineSend(t, third, resume)
	onlineRead(t, third, seatMessage)
	resumed := onlineRead(t, host, state("playing", func(s roomSnapshot) bool { return !s.Paused }))
	if resumed.State.Match.Score != paused.State.Match.Score {
		t.Fatal("reconnect changed the score")
	}

	hub.mu.Lock()
	room := hub.rooms[first.Code]
	room.match.Score = [2]int{10, 0}
	room.match.award(0, "out")
	hub.mu.Unlock()
	result := state("result", func(s roomSnapshot) bool { return s.Match.Winner == 0 })
	onlineRead(t, host, result)
	onlineRead(t, third, result)
	onlineSend(t, host, `{"type":"input","x":0.9,"swing":true}`)
	onlineSend(t, host, `{"type":"rematch"}`)
	onlineRead(t, third, state("result", func(s roomSnapshot) bool {
		return s.Players[0].Rematch && !s.Players[1].Rematch && s.Match.Paddles[0].X == 0
	}))
	onlineSend(t, third, `{"type":"rematch"}`)
	onlineRead(t, host, state("playing", func(s roomSnapshot) bool {
		return s.Match.Round == 1 && s.Match.Server == 1 && s.Match.Score == [2]int{}
	}))
	departure := openOnlineClient(t, server)
	onlineSend(t, departure, `{"type":"leave","code":"`+first.Code+`","token":"`+strings.Repeat("A", 32)+`"}`)
	onlineRead(t, departure, errorCode("seat_missing"))
	onlineSend(t, departure, `{"type":"leave","code":"`+first.Code+`","token":"`+second.Token+`"}`)
	onlineRead(t, departure, func(s testEnvelope) bool { return s.Type == "left" })
	onlineRead(t, third, func(s testEnvelope) bool { return s.Type == "left" })
	onlineRead(t, host, state("result", func(s roomSnapshot) bool {
		return s.Match.Winner == 0 && s.Match.Reason == "forfeit" &&
			s.Players[1] != nil && s.Players[1].Name == "Guest" && !s.Players[1].Connected
	}))
	onlineSend(t, host, `{"type":"leave"}`)
	onlineRead(t, host, func(s testEnvelope) bool { return s.Type == "left" })
	hub.mu.Lock()
	defer hub.mu.Unlock()
	if len(hub.rooms) != 0 {
		t.Fatal("room survived after both players left")
	}
}

func TestOnlineRejectsExcessiveMessages(t *testing.T) {
	server := httptest.NewServer(newOnlineHub())
	defer server.Close()
	conn := openOnlineClient(t, server)
	batch := make(chan error, 1)
	go func() {
		for range 160 {
			if err := conn.WriteMessage(websocket.TextMessage, []byte(`{"type":"ping","ping":42}`)); err != nil {
				batch <- err
				return
			}
		}
		batch <- nil
	}()
	_ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			if networkError, ok := err.(interface{ Timeout() bool }); ok && networkError.Timeout() {
				t.Fatal("message flood was not rejected")
			}
			break
		}
	}
	<-batch
}

func TestOnlineRejectsCrossOriginAndOversizedMessages(t *testing.T) {
	server := httptest.NewServer(newOnlineHub())
	defer server.Close()
	url := "ws" + strings.TrimPrefix(server.URL, "http")
	conn, response, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {"https://other.example"}})
	if err == nil {
		conn.Close()
		t.Fatal("cross-origin socket accepted")
	}
	if response == nil || response.StatusCode != http.StatusForbidden {
		t.Fatalf("unexpected origin rejection: %v", err)
	}
	conn = openOnlineClient(t, server)
	onlineSend(t, conn, strings.Repeat("x", 1025))
	_ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
	if _, _, err := conn.ReadMessage(); !websocket.IsCloseError(err, websocket.CloseMessageTooBig) {
		t.Fatalf("expected size limit close, got %v", err)
	}
}
