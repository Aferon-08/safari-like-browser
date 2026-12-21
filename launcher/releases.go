// The launcher is the only component that can choose an update executable.
// Neither content, the UI nor the on-disk pending marker supplies a URL or a hash.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	repository = "Aferon-08/safari-like-browser"
	latestURL  = "https://api.github.com/repos/" + repository + "/releases/latest"
	assetName  = "Lume-Setup-x64.exe"
	maxSize    = 1024 * 1024 * 1024
)

var (
	tagPattern = regexp.MustCompile(`^v(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$`)
	errInvalid = errors.New("invalid release")
	errHash    = errors.New("installer integrity check failed")
	errRate    = errors.New("GitHub request limit")
)

func newer(tag, current string) (bool, error) {
	a, b := tagPattern.FindStringSubmatch(tag), tagPattern.FindStringSubmatch("v"+current)
	if a == nil || b == nil {
		return false, errInvalid
	}
	for i := 1; i <= 3; i++ {
		x, _ := strconv.Atoi(a[i])
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y, nil
		}
	}
	return false, nil
}

type asset struct {
	Name   string
	Size   int64
	State  string
	Digest string
	URL    string `json:"browser_download_url"`
}
type release struct {
	Tag               string `json:"tag_name"`
	Draft, Prerelease bool
	Assets            []asset
}
type update struct {
	Version string
	File    asset
}

func parseRelease(data []byte, current string) (update, error) {
	var r release
	if json.Unmarshal(data, &r) != nil || r.Draft || r.Prerelease {
		return update{}, errInvalid
	}
	ok, err := newer(r.Tag, current)
	if err != nil || !ok {
		return update{}, err
	}
	expected := "https://github.com/" + repository + "/releases/download/" + r.Tag + "/" + assetName
	var result update
	for _, a := range r.Assets {
		if a.Name != assetName {
			continue
		}
		digest, e := hex.DecodeString(strings.TrimPrefix(a.Digest, "sha256:"))
		if result.Version != "" || a.State != "uploaded" || a.URL != expected || a.Size <= 0 || a.Size > maxSize || !strings.HasPrefix(a.Digest, "sha256:") || e != nil || len(digest) != sha256.Size {
			return update{}, errInvalid
		}
		result = update{r.Tag[1:], a}
	}
	if result.Version == "" {
		return update{}, errInvalid
	}
	return result, nil
}
func redirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	if len(via) > 3 || u.Scheme != "https" || u.User != nil || len(via) == 0 || via[0].URL.Host != "github.com" {
		return errInvalid
	}
	switch u.Host {
	case "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com":
		return nil
	}
	return errInvalid
}

var github = &http.Client{CheckRedirect: redirect}

func get(ctx context.Context, client *http.Client, target string) (*http.Response, error) {
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if e != nil {
		return nil, e
	}
	req.Header.Set("User-Agent", "Lume-Updater/Windows")
	req.Header.Set("Cache-Control", "no-cache")
	req.Header.Set("Accept-Encoding", "identity")
	if target == latestURL {
		req.Header.Set("Accept", "application/vnd.github+json")
	}
	resp, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		if resp.StatusCode == 429 || resp.StatusCode == 403 {
			return nil, errRate
		}
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return resp, nil
}
func latest(client *http.Client, current string, timeout time.Duration) (update, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	resp, e := get(ctx, client, latestURL)
	if e != nil {
		return update{}, e
	}
	defer resp.Body.Close()
	data, e := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if e != nil {
		return update{}, e
	}
	return parseRelease(data, current)
}
func (u update) path(dir string) string { return filepath.Join(dir, "Lume-"+u.Version+".exe") }
func (u update) verify(r io.Reader) error {
	h := sha256.New()
	n, e := io.Copy(h, io.LimitReader(r, u.File.Size+1))
	if e != nil {
		return e
	}
	if n != u.File.Size || !strings.EqualFold(u.File.Digest, "sha256:"+hex.EncodeToString(h.Sum(nil))) {
		return errHash
	}
	return nil
}
func (u update) cached(dir string) bool {
	f, e := os.Open(u.path(dir))
	if e != nil {
		return false
	}
	defer f.Close()
	return u.verify(f) == nil
}

type meter struct {
	total, n int64
	last     int
	report   func(int) error
}

func (m *meter) Write(p []byte) (int, error) {
	m.n += int64(len(p))
	percent := int(m.n * 100 / m.total)
	if percent > m.last {
		m.last = percent
		if e := m.report(min(percent, 100)); e != nil {
			return 0, e
		}
	}
	return len(p), nil
}
func (u update) download(ctx context.Context, client *http.Client, dir string, report func(int) error) error {
	if u.cached(dir) {
		return nil
	}
	if e := os.MkdirAll(dir, 0700); e != nil {
		return e
	}
	resp, e := get(ctx, client, u.File.URL)
	if e != nil {
		return e
	}
	defer resp.Body.Close()
	if resp.ContentLength >= 0 && resp.ContentLength != u.File.Size {
		return errHash
	}
	f, e := os.CreateTemp(dir, "download-*.part")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	w := io.MultiWriter(f, &meter{total: u.File.Size, report: report})
	e = u.verify(io.TeeReader(resp.Body, w))
	closed := f.Close()
	if e != nil {
		return e
	}
	if closed != nil {
		return closed
	}
	return os.Rename(f.Name(), u.path(dir))
}
