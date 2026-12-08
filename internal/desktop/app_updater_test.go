package desktop

import (
	"bytes"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"testing"
	"time"
)

// TestUpdatesEnabledOnlyForWindowsReleaseStamps proves dev and malformed
// stamps, and every non-Windows platform, never turn the updater on.
func TestUpdatesEnabledOnlyForWindowsReleaseStamps(t *testing.T) {
	cases := []struct {
		stamp string
		goos  string
		want  bool
	}{
		{"2.11.0", "windows", true},
		{"10.0.12", "windows", true},
		{"dev", "windows", false},
		{"2.11.0-dev", "windows", false},
		{"2.11.0+build.1", "windows", false},
		{"v2.11.0", "windows", false},
		{"2.11", "windows", false},
		{"", "windows", false},
		{"2.11.0", "linux", false},
	}
	for _, c := range cases {
		if got := updatesEnabled(c.stamp, c.goos); got != c.want {
			t.Errorf("updatesEnabled(%q, %q) = %v, want %v", c.stamp, c.goos, got, c.want)
		}
	}
}

// TestEnableUpdatesLeavesDisabledBuildsUntouched proves a closed gate returns
// no tray action before touching the Wails app (nil here would panic).
func TestEnableUpdatesLeavesDisabledBuildsUntouched(t *testing.T) {
	if action := enableUpdates(nil, "dev", "windows"); action != nil {
		t.Fatalf("dev build got an update action")
	}
	if action := enableUpdates(nil, "2.11.0", "linux"); action != nil {
		t.Fatalf("linux build got an update action")
	}
}

// TestNewUpdaterConfigPinsEmbeddedKeyAndEndpointProvider proves the config
// carries the running version, the embedded key and the manifest provider.
func TestNewUpdaterConfigPinsEmbeddedKeyAndEndpointProvider(t *testing.T) {
	cfg, err := newUpdaterConfig("2.12.0")
	if err != nil {
		t.Fatalf("newUpdaterConfig: %v", err)
	}
	if cfg.CurrentVersion != "2.12.0" {
		t.Fatalf("CurrentVersion = %q, want 2.12.0", cfg.CurrentVersion)
	}
	if len(cfg.PublicKey) == 0 || !bytes.Equal(cfg.PublicKey, updaterPublicKey) {
		t.Fatalf("PublicKey is not the embedded updater key")
	}
	if len(cfg.Providers) != 1 || cfg.Providers[0].Name() != "endpoint" {
		t.Fatalf("expected one endpoint provider, got %v", cfg.Providers)
	}
}

// TestEmbeddedUpdaterPublicKeyIsEd25519 proves the pinned key parses as the
// ed25519 key `wails3 updater genkey` writes; any other key rejects every
// signed release.
func TestEmbeddedUpdaterPublicKeyIsEd25519(t *testing.T) {
	block, _ := pem.Decode(updaterPublicKey)
	if block == nil || block.Type != "PUBLIC KEY" {
		t.Fatalf("embedded updater key is not a PEM PUBLIC KEY block")
	}
	key, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		t.Fatalf("parse embedded updater key: %v", err)
	}
	if _, ok := key.(ed25519.PublicKey); !ok {
		t.Fatalf("embedded updater key is %T, want ed25519.PublicKey", key)
	}
}

// TestSingleFlightIgnoresCallsWhileRunning proves a second tray click during a
// running update check starts nothing, and a click after it finishes runs again.
func TestSingleFlightIgnoresCallsWhileRunning(t *testing.T) {
	release := make(chan struct{})
	started := make(chan struct{}, 3)
	run := singleFlight(func() {
		started <- struct{}{}
		<-release
	})

	done := make(chan struct{})
	go func() { run(); close(done) }()
	<-started
	overlapped := make(chan struct{})
	go func() { run(); close(overlapped) }()
	select {
	case <-overlapped:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatalf("overlapping call blocked instead of returning at once")
	}
	close(release)
	<-done

	if got := len(started); got != 0 {
		t.Fatalf("expected the overlapping call to be ignored, %d extra runs started", got)
	}
	release = make(chan struct{})
	close(release)
	run()
	if got := len(started); got != 1 {
		t.Fatalf("expected a call after the first finished to run, got %d runs", got)
	}
}

// TestUninstallKeyNameMatchesInstaller proves the key the app refreshes is the
// one build/windows/nsis/project.nsi pins; a drift would leave the old version
// in "Add or remove programs" without any error.
func TestUninstallKeyNameMatchesInstaller(t *testing.T) {
	script, err := os.ReadFile(filepath.Join("..", "..", "build", "windows", "nsis", "project.nsi"))
	if err != nil {
		t.Fatalf("read project.nsi: %v", err)
	}
	match := regexp.MustCompile(`(?m)^!define UNINST_KEY_NAME "([^"]+)"`).FindSubmatch(script)
	if match == nil {
		t.Fatalf("project.nsi defines no UNINST_KEY_NAME")
	}
	if got := string(match[1]); got != uninstallKeyName {
		t.Fatalf("uninstallKeyName = %q, project.nsi pins %q", uninstallKeyName, got)
	}
}

// fakeUninstallEntry is an in-memory uninstall registry entry.
type fakeUninstallEntry struct {
	values map[string]string
	getErr error
	writes map[string]string
}

// GetString returns a stored value and whether the entry holds it.
func (f *fakeUninstallEntry) GetString(name string) (string, bool, error) {
	if f.getErr != nil {
		return "", false, f.getErr
	}
	value, ok := f.values[name]
	return value, ok, nil
}

// SetString records a write.
func (f *fakeUninstallEntry) SetString(name, value string) error {
	if f.writes == nil {
		f.writes = map[string]string{}
	}
	f.writes[name] = value
	return nil
}

// TestRefreshUninstallDisplayVersion proves the entry is rewritten only when it
// belongs to the running install and shows another version.
func TestRefreshUninstallDisplayVersion(t *testing.T) {
	const exe = `C:\Users\u\AppData\Local\Programs\Autoreas Bridge\autoreas-bridge.exe`
	const ownUninstaller = `"C:\Users\u\AppData\Local\Programs\Autoreas Bridge\uninstall.exe"`
	cases := []struct {
		name      string
		values    map[string]string
		wantWrite bool
	}{
		{"stale version of this install", map[string]string{"UninstallString": ownUninstaller, "DisplayVersion": "2.11.0"}, true},
		{"unquoted path in another case", map[string]string{"UninstallString": `c:\users\U\appdata\local\programs\autoreas bridge\uninstall.exe`, "DisplayVersion": "2.11.0"}, true},
		{"already current", map[string]string{"UninstallString": ownUninstaller, "DisplayVersion": "2.12.0"}, false},
		{"entry of another install", map[string]string{"UninstallString": `"D:\Elsewhere\uninstall.exe"`, "DisplayVersion": "2.11.0"}, false},
		{"no uninstall entry", map[string]string{}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			entry := &fakeUninstallEntry{values: c.values}
			changed, err := refreshUninstallDisplayVersion(entry, exe, "2.12.0")
			wantWrites := map[string]string{}
			if c.wantWrite {
				wantWrites["DisplayVersion"] = "2.12.0"
			}
			if err != nil || changed != c.wantWrite || !maps.Equal(entry.writes, wantWrites) {
				t.Fatalf("got changed=%v writes=%v err=%v, want changed=%v writes=%v", changed, entry.writes, err, c.wantWrite, wantWrites)
			}
		})
	}
}

// TestRefreshUninstallDisplayVersionReturnsReadErrors proves a failed read
// reaches the caller instead of passing as "nothing to refresh".
func TestRefreshUninstallDisplayVersionReturnsReadErrors(t *testing.T) {
	const exe = `C:\Users\u\AppData\Local\Programs\Autoreas Bridge\autoreas-bridge.exe`
	readErr := errors.New("access denied")
	if _, err := refreshUninstallDisplayVersion(&fakeUninstallEntry{getErr: readErr}, exe, "2.12.0"); !errors.Is(err, readErr) {
		t.Fatalf("expected the read error, got %v", err)
	}
}
