package main

import (
	"context"
	"embed"
	"io"
	"io/fs"
	"net/http"
	"time"
)

//go:embed all:site
var assets embed.FS

func editorHandler(ctx context.Context, host string, connections chan<- int, quit func()) http.Handler {
	site, err := fs.Sub(assets, "site")
	if err != nil {
		panic(err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /__session", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Sec-Fetch-Site") != "same-origin" {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		trackWindow(ctx, connections, w, r)
	})
	mux.HandleFunc("POST /__quit", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Origin") != "http://"+host {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		quit()
	})
	mux.Handle("GET /", http.FileServerFS(site))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Permissions-Policy", "midi=(self)")
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; img-src 'self' data: blob:; "+
				"script-src 'self' 'unsafe-inline' 'unsafe-eval'; "+
				"style-src 'self' 'unsafe-inline'; object-src 'none'; "+
				"form-action 'self'; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	})
}

func trackWindow(ctx context.Context, connections chan<- int, w http.ResponseWriter, r *http.Request) {
	select {
	case connections <- 1:
	case <-ctx.Done():
		return
	}
	defer func() {
		select {
		case connections <- -1:
		case <-ctx.Done():
		}
	}()

	w.Header().Set("Content-Type", "text/event-stream")
	controller := http.NewResponseController(w)
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		if _, err := io.WriteString(w, ": connected\n\n"); err != nil {
			return
		}
		if err := controller.Flush(); err != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
