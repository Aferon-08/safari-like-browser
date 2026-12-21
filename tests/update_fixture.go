//go:build windows && lume_fixture

// Compiled only for the disposable installer test. Replace HTTPS transport
// with the just-built release. Exercise the production decisions, byte stream,
// file locks, hash checks, NSIS command and restart without publishing first.
package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
)

type localRelease struct{}

func (localRelease) RoundTrip(req *http.Request) (*http.Response, error) {
	tag := "v" + os.Getenv("LUME_TEST_VERSION")
	filename := os.Getenv("LUME_TEST_SETUP")
	info, err := os.Stat(filename)
	if err != nil {
		return nil, err
	}
	installer := asset{Name: assetName, Size: info.Size(), State: "uploaded", Digest: "sha256:" + os.Getenv("LUME_TEST_SHA"), URL: "https://github.com/" + repository + "/releases/download/" + tag + "/" + assetName}
	if req.URL.String() == latestURL {
		b, _ := json.Marshal(release{Tag: tag, Assets: []asset{installer}})
		return &http.Response{StatusCode: 200, ContentLength: int64(len(b)), Body: io.NopCloser(strings.NewReader(string(b)))}, nil
	}
	if req.URL.String() != installer.URL {
		return nil, errInvalid
	}
	in, err := os.Open(filename)
	if err != nil {
		return nil, err
	}
	return &http.Response{StatusCode: 200, ContentLength: info.Size(), Body: in}, nil
}
func init() { github.Transport = localRelease{} }
