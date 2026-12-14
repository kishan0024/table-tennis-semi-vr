package main

import (
	"encoding/json"
	"io/fs"
	"net/http"
)

func routes(frontend fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /api/online", newOnlineHub())
	mux.Handle("GET /api/controller", newControllerHub())
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/avatars", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, roster)
	})
	mux.HandleFunc("/api/", http.NotFound)

	files := http.FileServerFS(frontend)
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		if _, err := fs.Stat(frontend, "index.html"); err != nil {
			http.Error(w, "Start the Vite dev server or build the frontend first.", http.StatusServiceUnavailable)
			return
		}
		files.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /controller", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFileFS(w, r, frontend, "index.html")
	})
	mux.Handle("GET /assets/", files)
	mux.Handle("GET /avatars/", files)
	return mux
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		http.Error(w, "Could not encode response.", http.StatusInternalServerError)
	}
}
