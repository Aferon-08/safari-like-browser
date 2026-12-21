package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

type message struct {
	Status    string `json:"status"`
	Version   string `json:"version,omitempty"`
	Percent   int    `json:"percent,omitempty"`
	Installed bool   `json:"installed"`
}

func installed(dir string) bool {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" || !strings.EqualFold(filepath.Clean(dir), filepath.Join(base, "Programs", "Lume")) {
		return false
	}
	_, e := os.Stat(filepath.Join(dir, "Uninstall.exe"))
	return e == nil
}

// Cache and pending approval are per user. Never use these files as an
// authority for a URL, digest or a path. Verify again on every cold launch.
func updatesDir() string { return filepath.Join(os.Getenv("LOCALAPPDATA"), "Lume", "Updates") }
func pending(dir string) string {
	b, _ := os.ReadFile(filepath.Join(dir, "pending"))
	return string(b)
}
func reportError(e error) string {
	switch {
	case errors.Is(e, errHash), errors.Is(e, errInvalid):
		return "invalid"
	case errors.Is(e, errRate):
		return "limited"
	case errors.Is(e, os.ErrPermission):
		return "storage"
	}
	var pe *os.PathError
	if errors.As(e, &pe) {
		return "storage"
	}
	return "offline"
}
func runUpdateCommand(app string, args []string) {
	dir := updatesDir()
	can := installed(app)
	out := json.NewEncoder(os.Stdout)
	send := func(status, v string, n int) error { return out.Encode(message{status, v, n, can}) }
	if len(args) == 1 && args[0] == "--update-cancel" && can {
		if e := os.Remove(filepath.Join(dir, "pending")); e != nil && !os.IsNotExist(e) {
			send("storage", "", 0)
			return
		}
		send("idle", "", 0)
		return
	}
	u, e := latest(github, version, 12*time.Second)
	if e != nil {
		send(reportError(e), "", 0)
		return
	}
	if u.Version == "" {
		send("current", "", 0)
		return
	}
	if can && pending(dir) == u.Version && u.cached(dir) {
		send("ready", u.Version, 100)
		return
	}
	if !can || len(args) != 2 || args[0] != "--update-download" || args[1] != u.Version {
		send("available", u.Version, 0)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	e = u.download(ctx, github, dir, func(n int) error { return send("downloading", u.Version, n) })
	if e == nil {
		e = os.WriteFile(filepath.Join(dir, "pending"), []byte(u.Version), 0600)
	}
	if e != nil {
		send(reportError(e), u.Version, 0)
		return
	}
	send("ready", u.Version, 100)
}
func idle(app string) bool {
	f, e := os.OpenFile(filepath.Join(app, "engine", "Lume.exe"), os.O_WRONLY, 0)
	if e != nil {
		return false
	}
	f.Close()
	return true
}
func autoEnabled(profile string) bool {
	var settings struct{ Prefs struct{ AutoUpdate bool } }
	b, e := os.ReadFile(filepath.Join(profile, "lume.json"))
	return e == nil && json.Unmarshal(b, &settings) == nil && settings.Prefs.AutoUpdate
}

// Deny writes and deletion between validation and CreateProcess.
func startInstaller(u update, dir string) error {
	name := u.path(dir)
	p, e := syscall.UTF16PtrFromString(name)
	if e != nil {
		return e
	}
	h, e := syscall.CreateFile(p, syscall.GENERIC_READ, syscall.FILE_SHARE_READ, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if e != nil {
		return e
	}
	f := os.NewFile(uintptr(h), name)
	defer f.Close()
	if e = u.verify(f); e != nil {
		return e
	}
	cmd := exec.Command(name, "/LUMEUPDATE")
	cmd.Dir = dir
	return cmd.Start()
}
func cleanup(dir string) {
	files, _ := os.ReadDir(dir)
	for _, entry := range files {
		n := entry.Name()
		if strings.HasPrefix(n, "Lume-") && strings.HasSuffix(n, ".exe") {
			v := strings.TrimSuffix(strings.TrimPrefix(n, "Lume-"), ".exe")
			if more, e := newer("v"+v, version); e == nil && !more {
				_ = os.Remove(filepath.Join(dir, n))
			}
		} else if strings.HasPrefix(n, "download-") && strings.HasSuffix(n, ".part") {
			if st, e := entry.Info(); e == nil && time.Since(st.ModTime()) > 24*time.Hour {
				_ = os.Remove(filepath.Join(dir, n))
			}
		}
	}
	if more, e := newer("v"+pending(dir), version); e == nil && !more {
		_ = os.Remove(filepath.Join(dir, "pending"))
	}
}
func onLaunch(app, profile string, args []string) bool {
	if !installed(app) {
		return false
	}
	dir := updatesDir()
	cleanup(dir)
	restart := len(args) == 1 && args[0] == "--update-restart"
	// A second window or an external URL must never interrupt a running browser.
	if !restart && len(args) > 0 {
		return false
	}
	if restart {
		for i := 0; i < 160 && !idle(app); i++ {
			time.Sleep(200 * time.Millisecond)
		}
		if !idle(app) {
			return true
		}
	}
	approved := pending(dir)
	auto := autoEnabled(profile)
	if (!auto && approved == "") || !idle(app) {
		return false
	}
	if os.MkdirAll(dir, 0700) != nil {
		return false
	}
	lock, _ := syscall.UTF16PtrFromString(filepath.Join(dir, "busy"))
	h, e := syscall.CreateFile(lock, syscall.GENERIC_WRITE, 0, nil, syscall.OPEN_ALWAYS, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if e != nil {
		return e == syscall.Errno(32)
	}
	defer syscall.CloseHandle(h)
	u, e := latest(github, version, 3500*time.Millisecond)
	if e != nil || u.Version == "" || (approved != u.Version && !auto) {
		return false
	}
	if !u.cached(dir) {
		if !auto {
			return false
		}
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		stop, report := progressDialog(u.Version)
		progress := make(chan int, 1)
		result := make(chan error, 1)
		go func() {
			result <- u.download(ctx, github, dir, func(n int) error {
				select {
				case progress <- n:
					return nil
				case <-ctx.Done():
					return ctx.Err()
				}
			})
		}()
		// Poll the Cancel button even when the server isn't sending data.
		tick := time.NewTicker(150 * time.Millisecond)
		value := 0
	wait:
		for {
			select {
			case value = <-progress:
			case <-tick.C:
			case e = <-result:
				break wait
			}
			if report(value) != nil {
				cancel()
			}
		}
		tick.Stop()
		stop()
		cancel()
		if e != nil {
			return false
		}
	}
	if !idle(app) {
		return false
	}
	// NSIS waits for this launcher to exit, then relaunches the installed copy.
	return startInstaller(u, dir) == nil
}

// IProgressDialog runs its own UI thread and exposes the native Cancel button.
func progressDialog(ver string) (func(), func(int) error) {
	runtime.LockOSThread()
	ole := syscall.NewLazyDLL("ole32.dll")
	init, _, _ := ole.NewProc("CoInitializeEx").Call(0, 2)
	done := func() {
		if int32(init) >= 0 {
			ole.NewProc("CoUninitialize").Call()
		}
		runtime.UnlockOSThread()
	}
	cls := [16]byte{0x52, 0x38, 0x38, 0xf8, 0xd3, 0xfc, 0xd1, 0x11, 0xa6, 0xb9, 0, 0x60, 0x97, 0xdf, 0x5b, 0xd4}
	iid := [16]byte{0x04, 0x7c, 0xbc, 0xeb, 0x5e, 0x31, 0xd2, 0x11, 0xb6, 0x2f, 0, 0x60, 0x97, 0xdf, 0x5b, 0xd4}
	var ptr *struct{ v *[13]uintptr }
	hr, _, _ := ole.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&cls)), 0, 1, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&ptr)))
	if int32(hr) < 0 || ptr == nil {
		done()
		return func() {}, func(int) error { return context.Canceled }
	}
	call := func(i int, args ...uintptr) uintptr {
		r, _, _ := syscall.SyscallN(ptr.v[i], append([]uintptr{uintptr(unsafe.Pointer(ptr))}, args...)...)
		return r
	}
	title, _ := syscall.UTF16PtrFromString("Обновление Lume")
	line, _ := syscall.UTF16PtrFromString("Загрузка Lume " + ver + "  ·  Отмена откроет текущую версию")
	call(5, uintptr(unsafe.Pointer(title)))
	call(10, 1, uintptr(unsafe.Pointer(line)), 0, 0)
	call(3, 0, 0, 4, 0)
	runtime.KeepAlive(title)
	runtime.KeepAlive(line)
	return func() { call(4); call(2); done() }, func(n int) error {
		if call(7) != 0 {
			return context.Canceled
		}
		call(8, uintptr(n), 100)
		return nil
	}
}
