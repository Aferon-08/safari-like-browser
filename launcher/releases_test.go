package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

const payload = "A synthetic update for tests"

func metadata() release {
	return release{Tag: "v2.10.0", Assets: []asset{{Name: assetName, Size: int64(len(payload)), State: "uploaded", Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(payload))), URL: "https://github.com/" + repository + "/releases/download/v2.10.0/" + assetName}}}
}
func TestRelease(t *testing.T) {
	for _, tc := range []struct {
		from, to string
		want     bool
	}{
		{"2.9.9", "v2.10.0", true}, {"2.5.0", "v2.5.0", false}, {"2.5.0", "v2.4.9", false}, {"2.5.0", "v3.0.0", true},
	} {
		if got, e := newer(tc.to, tc.from); e != nil || got != tc.want {
			t.Fatal(tc)
		}
	}
	for _, bad := range []string{"v1", "2.2.1", "v2.05.0", "v2.5.1-beta", "v2.6.0/../x", "v2.6.0\n", "v2.-1.3"} {
		if _, e := newer(bad, "2.0.0"); e == nil {
			t.Fatal(bad)
		}
	}
	for i, mutate := range []func(*release){
		func(r *release) { r.Draft = true }, func(r *release) { r.Prerelease = true }, func(r *release) { r.Assets = nil },
		func(r *release) { r.Assets = append(r.Assets, r.Assets[0]) },
		func(r *release) { r.Assets[0].URL = "https://github.com/example/other" },
		func(r *release) { r.Assets[0].Size = maxSize + 1 },
		func(r *release) { r.Assets[0].Digest = "sha256:00" },
		func(r *release) { r.Assets[0].State = "new" },
	} {
		r := metadata()
		mutate(&r)
		j, _ := json.Marshal(r)
		if _, e := parseRelease(j, "2.9.9"); e == nil {
			t.Fatal(i)
		}
	}
}

type fake func(*http.Request) (*http.Response, error)

func (f fake) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestDownload(t *testing.T) {
	dir := t.TempDir()
	data := payload
	client := &http.Client{Transport: fake(func(req *http.Request) (*http.Response, error) {
		response := data
		if req.URL.String() == latestURL {
			b, _ := json.Marshal(metadata())
			response = string(b)
		} else if req.URL.String() != metadata().Assets[0].URL {
			t.Fatal(req.URL)
		}
		return &http.Response{StatusCode: 200, ContentLength: -1, Body: io.NopCloser(strings.NewReader(response))}, nil
	})}
	u, e := latest(client, "2.5.0", time.Second)
	if e != nil || u.Version != "2.10.0" {
		t.Fatal(e)
	}
	download := func() error { return u.download(context.Background(), client, dir, func(int) error { return nil }) }
	for _, bad := range []string{payload[:4], payload + "!", strings.Repeat("x", len(payload))} {
		data = bad
		if !errors.Is(download(), errHash) {
			t.Fatal("accepted altered update")
		}
		files, _ := os.ReadDir(dir)
		if len(files) > 0 {
			t.Fatal("partial files left behind")
		}
	}
	data = payload
	if download() != nil || !u.cached(dir) {
		t.Fatal("valid installer lost")
	}
	if e = os.WriteFile(u.path(dir), []byte("other"), 0600); e != nil {
		t.Fatal(e)
	}
	if u.cached(dir) {
		t.Fatal("trusted altered cache")
	}
}
func TestRedirect(t *testing.T) {
	first, _ := http.NewRequest("GET", metadata().Assets[0].URL, nil)
	for _, dest := range []string{"http://release-assets.githubusercontent.com/a", "https://example.com", "https://release-assets.githubusercontent.com.evil.example", "https://user@objects.githubusercontent.com"} {
		req, _ := http.NewRequest("GET", dest, nil)
		if redirect(req, []*http.Request{first}) == nil {
			t.Fatal(dest)
		}
	}
}
