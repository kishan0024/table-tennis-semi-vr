package main

import (
	"errors"
	"log"
	"net/http"
	"os"
	"time"
)

type avatar struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Image  string `json:"image"`
	Accent string `json:"accent"`
}

var roster = []avatar{
	{ID: "mira", Name: "Mira", Image: "/avatars/mira.png", Accent: "#ff886f"},
	{ID: "dante", Name: "Dante", Image: "/avatars/dante.png", Accent: "#74aaff"},
	{ID: "ren", Name: "Ren", Image: "/avatars/ren.png", Accent: "#f6cb65"},
	{ID: "ines", Name: "Ines", Image: "/avatars/ines.png", Accent: "#6ce1c4"},
}

func main() {
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}

	server := &http.Server{
		Addr:              addr,
		Handler:           routes(os.DirFS("../frontend/dist")),
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("Listening on %s", addr)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
