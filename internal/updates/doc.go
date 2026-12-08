// Package updates owns the in-app update flow: one mutex-guarded snapshot of
// where an update stands (checking, available, downloading, ready), the
// commands that move it, and the automatic check schedule. The desktop shell
// adapts the Wails updater to the Updater port and publishes the snapshot.
package updates
