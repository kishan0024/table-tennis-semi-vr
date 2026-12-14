package main

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestControllerPairingRelaysInputAndAllowsReconnect(t *testing.T) {
	server := httptest.NewServer(newControllerHub())
	defer server.Close()
	url := "ws" + strings.TrimPrefix(server.URL, "http")
	open := func(message controllerMessage) *websocket.Conn {
		t.Helper()
		socket, _, err := websocket.DefaultDialer.Dial(url, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { socket.Close() })
		if err := socket.SetReadDeadline(time.Now().Add(3 * time.Second)); err != nil {
			t.Fatal(err)
		}
		if err := socket.WriteJSON(message); err != nil {
			t.Fatal(err)
		}
		return socket
	}
	read := func(socket *websocket.Conn, want string) controllerMessage {
		t.Helper()
		var message controllerMessage
		if err := socket.ReadJSON(&message); err != nil {
			t.Fatal(err)
		}
		if message.Type != want {
			t.Fatalf("got %q, want %q", message.Type, want)
		}
		return message
	}

	host := open(controllerMessage{Type: "host"})
	token := read(host, "pairing").Token
	if len(token) != 32 {
		t.Fatalf("expected a pairing token, got %q", token)
	}
	read(open(controllerMessage{Type: "join", Token: "invalid"}), "unavailable")
	phone := open(controllerMessage{Type: "join", Token: token})
	read(phone, "connected")
	read(host, "connected")
	read(open(controllerMessage{Type: "join", Token: token}), "unavailable")

	invalid, position := 2.0, -0.75
	if err := phone.WriteJSON(controllerMessage{Type: "input", X: &invalid}); err != nil {
		t.Fatal(err)
	}
	if err := phone.WriteJSON(controllerMessage{Type: "input", X: &position, Swing: true}); err != nil {
		t.Fatal(err)
	}
	input := read(host, "input")
	if input.X == nil || *input.X != position || !input.Swing {
		t.Fatalf("unexpected controller input: %+v", input)
	}

	phone.Close()
	read(host, "disconnected")
	phone = open(controllerMessage{Type: "join", Token: token})
	read(phone, "connected")
	read(host, "connected")
	host.Close()
	if _, _, err := phone.ReadMessage(); !websocket.IsCloseError(err, websocket.CloseAbnormalClosure) {
		t.Fatalf("expected the phone connection to close with its host, got %v", err)
	}
	read(open(controllerMessage{Type: "join", Token: token}), "unavailable")
}
