//go:build !windows

package desktop

// absentUninstallEntry stands in for the Windows uninstall entry elsewhere.
type absentUninstallEntry struct{}

// newUninstallEntry returns an entry that holds no values.
func newUninstallEntry() uninstallEntry {
	return absentUninstallEntry{}
}

// GetString reports every value absent.
func (absentUninstallEntry) GetString(string) (string, bool, error) { return "", false, nil }

// SetString accepts and drops the write.
func (absentUninstallEntry) SetString(string, string) error { return nil }
