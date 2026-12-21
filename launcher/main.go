//go:build windows

// Lume starts the native Gecko desktop application with its own profile.
// Never pass arbitrary shell arguments or an installed Firefox profile through.
package main

import (
	"encoding/json"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"syscall"
	"unsafe"
)

type profile struct {
	ID string `json:"id"`
}
type index struct {
	Last     string    `json:"last"`
	Profiles []profile `json:"profiles"`
}

var allowed = regexp.MustCompile("^(home|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$")

// A Lume update can keep the same Gecko build ID. The script preloader
// can reuse compiled browser chrome before -purgecaches takes effect,
// especially if the first launch of an updated executable exits early.
// Invalidate only generated code in this profile, before starting Gecko.
var compiled = regexp.MustCompile(`^((scriptCache|urlCache)(-child)?(-current)?\.bin|startupCache\.[0-9]+\.(little|big))$`)

func invalidateCode(profile string) bool {
	dir := filepath.Join(profile, "startupCache")
	info, err := os.Lstat(dir)
	if os.IsNotExist(err) {
		return true
	}
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return false
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		return false
	}
	ok := true
	for _, file := range files {
		if file.Type().IsRegular() && compiled.MatchString(file.Name()) {
			err := os.Remove(filepath.Join(dir, file.Name()))
			if err != nil && !os.IsNotExist(err) {
				ok = false
			}
		}
	}
	return ok
}

var version = "dev"

func fail() {
	message, _ := syscall.UTF16PtrFromString("Не удалось запустить Lume. Проверьте папку программы и доступ к профилю.")
	caption, _ := syscall.UTF16PtrFromString("Lume")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(caption)), 16)
	os.Exit(1)
}
func main() {
	file, err := os.Executable()
	if err != nil {
		fail()
	}
	appdata, err := os.UserConfigDir()
	if err != nil {
		fail()
	}
	engine := filepath.Join(filepath.Dir(file), "engine")
	root := filepath.Join(appdata, "Lume")
	id := "home"
	var idx index
	for _, name := range []string{"lume-profiles.json", "browser.json"} {
		if b, err := os.ReadFile(filepath.Join(root, name)); err == nil && json.Unmarshal(b, &idx) == nil {
			break
		}
	}
	if allowed.MatchString(idx.Last) {
		id = idx.Last
	}
	args := os.Args[1:]
	if len(args) > 0 && (args[0] == "--update-check" || args[0] == "--update-download" || args[0] == "--update-cancel") {
		runUpdateCommand(filepath.Dir(file), args)
		return
	}
	if len(args) == 2 && args[0] == "--profile" && allowed.MatchString(args[1]) {
		for _, p := range idx.Profiles {
			if p.ID == args[1] {
				id = p.ID
			}
		}
	}
	dir := filepath.Join(root, "Gecko", id)
	if os.MkdirAll(dir, 0700) != nil {
		fail()
	}
	if len(args) == 1 && args[0] == "--defaults" {
		verb, _ := syscall.UTF16PtrFromString("open")
		dest, _ := syscall.UTF16PtrFromString("ms-settings:defaultapps?registeredAppUser=Lume")
		syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(dest)), 0, 0, 1)
		return
	}
	if onLaunch(filepath.Dir(file), dir, args) {
		return
	}
	// XRE only consumes -app in the first position. Otherwise the browser
	// can treat application.ini itself as a navigation target.
	params := []string{"-app", filepath.Join(engine, "browser", "application.ini"), "-wait-for-browser", "-profile", dir}
	if len(args) == 3 && args[0] == "--open-url" && args[1] == "--" {
		if u, err := url.Parse(args[2]); err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.User == nil && u.Hostname() != "" {
			params = append(params, "-url", u.String())
		}
	}
	// Gecko can keep compiled browser scripts over a Lume-only upgrade.
	info, err := os.Stat(filepath.Join(engine, "browser", "omni.ja"))
	stamp := filepath.Join(dir, "lume-build")
	var revision string
	if err == nil {
		revision = version + " " + info.ModTime().UTC().String()
		last, _ := os.ReadFile(stamp)
		if string(last) != revision {
			params = append(params, "-purgecaches")
			if !invalidateCode(dir) {
				// Retry after a running instance releases its cache files.
				revision = ""
			}
		} else {
			revision = ""
		}
	}
	cmd := exec.Command(filepath.Join(engine, "Lume.exe"), params...)
	cmd.Dir = engine
	if err := cmd.Start(); err != nil {
		fail()
	}
	if revision != "" {
		_ = os.WriteFile(stamp, []byte(revision), 0600)
	}
}
