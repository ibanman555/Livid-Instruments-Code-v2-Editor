package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

const (
	startupTimeout = 60 * time.Second
	reloadGrace    = 4 * time.Second
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := runEditor(ctx); err != nil {
		fmt.Fprintln(os.Stderr, err)
		showAlert(err.Error())
		os.Exit(1)
	}
}

// Use a dedicated Chromium process and profile so quitting never closes the
// user's other browser windows or changes their MIDI permissions.
func findBrowser() (string, error) {
	roots := []string{"/Applications"}
	if home, err := os.UserHomeDir(); err == nil {
		roots = append(roots, filepath.Join(home, "Applications"))
	}
	for _, app := range []string{"Google Chrome", "Microsoft Edge"} {
		for _, root := range roots {
			path := filepath.Join(root, app+".app", "Contents", "MacOS", app)
			if browser, err := exec.LookPath(path); err == nil {
				return browser, nil
			}
		}
	}
	return "", errors.New("Install Google Chrome or Microsoft Edge in Applications, then open the editor again.")
}

func runEditor(ctx context.Context) error {
	browser, err := findBrowser()
	if err != nil {
		return err
	}
	return openEditor(ctx, browser)
}

func openEditor(ctx context.Context, browser string) error {
	ctx, stop := context.WithCancel(ctx)
	defer stop()

	profile, err := os.MkdirTemp("", "code2-offline-")
	if err != nil {
		return fmt.Errorf("create temporary browser profile: %w", err)
	}
	defer os.RemoveAll(profile)

	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return fmt.Errorf("start local editor: %w", err)
	}
	defer listener.Close()

	host := listener.Addr().String()
	origin := "http://" + host
	connections := make(chan int, 8)
	server := &http.Server{
		Handler:           editorHandler(ctx, host, connections, stop),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	defer server.Close()

	serveErr := make(chan error, 1)
	go func() {
		serveErr <- server.Serve(listener)
	}()

	cmd := exec.CommandContext(ctx, browser,
		"--app="+origin+"/",
		"--user-data-dir="+profile,
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-background-mode",
		"--disable-background-networking",
		"--no-proxy-server",
		"--start-maximized",
	)
	cmd.Stderr = os.Stderr
	cmd.Cancel = func() error { return cmd.Process.Signal(syscall.SIGTERM) }
	cmd.WaitDelay = 4 * time.Second
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("open browser window: %w", err)
	}
	browserDone := make(chan error, 1)
	go func() {
		browserDone <- cmd.Wait()
	}()

	return waitForWindow(ctx, stop, connections, browserDone, serveErr)
}

func waitForWindow(ctx context.Context, stop context.CancelFunc, connections <-chan int, browserDone <-chan error, serveErr <-chan error) error {
	timer := time.NewTimer(startupTimeout)
	defer timer.Stop()

	var active int
	var opened bool
	for {
		select {
		case change := <-connections:
			active += change
			opened = true
			if active > 0 {
				timer.Stop()
			} else {
				timer.Reset(reloadGrace)
			}
		case <-timer.C:
			stop()
			<-browserDone
			if !opened {
				return errors.New("The editor window did not load. Open the editor again with Chrome or Edge installed in Applications.")
			}
			return nil
		case err := <-serveErr:
			stop()
			<-browserDone
			return fmt.Errorf("serve local editor: %w", err)
		case err := <-browserDone:
			if ctx.Err() == nil && !opened {
				if err != nil {
					return fmt.Errorf("the browser exited before the editor loaded: %w", err)
				}
				return errors.New("The browser exited before the editor loaded.")
			}
			return nil
		case <-ctx.Done():
			<-browserDone
			return nil
		}
	}
}

func showAlert(message string) {
	_ = exec.Command("/usr/bin/osascript", "-e", `on run argv
	display alert "Code 2 Offline Editor" message (item 1 of argv)
end run`, message).Run()
}
