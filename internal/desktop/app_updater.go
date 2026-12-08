package desktop

import (
	_ "embed"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/endpoint"
)

// updaterManifestURL is the signed manifest of the newest published release.
// GitHub redirects /releases/latest/download/<asset> to that release's asset;
// the manifest names its artifacts by the release tag's download URL.
const updaterManifestURL = "https://github.com/Disble/autoreas-bridge/releases/latest/download/manifest.json"

// updaterPublicKey is the ed25519 key every release manifest must be signed
// with. Its private half lives outside the repository and in the release
// workflow's secret store; replacing it strands every installed copy.
//
//go:embed updater_public_key.pem
var updaterPublicKey []byte

// releaseStampPattern matches the release versions build/config.yml declares:
// MAJOR.MINOR.PATCH with no prefix, prerelease or build suffix.
var releaseStampPattern = regexp.MustCompile(`^\d+\.\d+\.\d+$`)

// uninstallKeyName is the uninstall entry's key name, the UNINST_KEY_NAME that
// build/windows/nsis/project.nsi pins (TestUninstallKeyNameMatchesInstaller).
const uninstallKeyName = "autoreas-bridgeAutoreas Bridge"

// uninstallVersionValue is the uninstall-entry value Windows shows as the
// installed version in "Add or remove programs".
const uninstallVersionValue = "DisplayVersion"

// uninstallCommandValue is the uninstall-entry value holding the quoted path
// of the install's uninstall.exe.
const uninstallCommandValue = "UninstallString"

// uninstallEntry reads and writes the Bridge uninstall entry the NSIS
// installer creates.
type uninstallEntry interface {
	GetString(name string) (string, bool, error)
	SetString(name, value string) error
}

// updatesEnabled reports whether this build may update itself: only a stamped
// release build on Windows, where the per-user install folder is writable.
func updatesEnabled(stamp, goos string) bool {
	return goos == "windows" && releaseStampPattern.MatchString(stamp)
}

// newUpdaterConfig builds the updater configuration for the running version.
func newUpdaterConfig(version string) (updater.Config, error) {
	provider, err := endpoint.New(endpoint.Config{URL: updaterManifestURL})
	if err != nil {
		return updater.Config{}, fmt.Errorf("create update manifest provider: %w", err)
	}
	return updater.Config{
		CurrentVersion: version,
		Providers:      []updater.Provider{provider},
		PublicKey:      updaterPublicKey,
	}, nil
}

// singleFlight returns a call that runs fn unless an earlier call is still
// running, in which case it returns at once without running fn.
func singleFlight(fn func()) func() {
	var running atomic.Bool
	return func() {
		if !running.CompareAndSwap(false, true) {
			return
		}
		defer running.Store(false)
		fn()
	}
}

// refreshUninstallDisplayVersion rewrites the uninstall entry's version when
// the entry's uninstaller sits in the running exe's folder (compared without
// case) and the entry shows another version. An in-app update swaps the exe
// without running NSIS, so nothing else updates it.
func refreshUninstallDisplayVersion(entry uninstallEntry, exe, version string) (bool, error) {
	command, ok, err := entry.GetString(uninstallCommandValue)
	if err != nil || !ok {
		return false, err
	}
	uninstaller := strings.Trim(strings.TrimSpace(command), `"`)
	if !strings.EqualFold(filepath.Dir(uninstaller), filepath.Dir(exe)) {
		return false, nil
	}
	current, _, err := entry.GetString(uninstallVersionValue)
	if err != nil {
		return false, err
	}
	if current == version {
		return false, nil
	}
	if err := entry.SetString(uninstallVersionValue, version); err != nil {
		return false, err
	}
	return true, nil
}
