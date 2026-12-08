//go:build windows

package desktop

import (
	"errors"

	"golang.org/x/sys/windows/registry"
)

// uninstallKeyPath is the per-user uninstall entry the NSIS installer writes:
// UNINST_KEY with the UNINST_KEY_NAME pinned in build/windows/nsis/project.nsi.
const uninstallKeyPath = `Software\Microsoft\Windows\CurrentVersion\Uninstall\autoreas-bridgeAutoreas Bridge`

// windowsUninstallEntry is the HKCU uninstall entry of the per-user install.
type windowsUninstallEntry struct{}

// newUninstallEntry returns the production uninstall-entry adapter.
func newUninstallEntry() uninstallEntry {
	return windowsUninstallEntry{}
}

// GetString reads one value; a missing key or value reports absent.
func (windowsUninstallEntry) GetString(name string) (string, bool, error) {
	key, err := registry.OpenKey(registry.CURRENT_USER, uninstallKeyPath, registry.QUERY_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	defer func() { _ = key.Close() }()

	value, _, err := key.GetStringValue(name)
	if errors.Is(err, registry.ErrNotExist) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return value, true, nil
}

// SetString writes one value into the existing entry.
func (windowsUninstallEntry) SetString(name, value string) error {
	key, err := registry.OpenKey(registry.CURRENT_USER, uninstallKeyPath, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer func() { _ = key.Close() }()
	return key.SetStringValue(name, value)
}
