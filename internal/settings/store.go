// Package settings is a thin accessor over the generic app_settings key/value
// table (bootstrapped by internal/sync). It holds user-facing global
// preferences that are not owned by any single bounded context, such as the
// library root: the one folder on this computer where the anime library lives
// (ADR 027).
package settings

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// keyLibraryRoot is the app_settings key holding the library root (ADR 027):
// the one folder on this computer where the anime library lives, joined with
// a sanitized anime name to form a new anime's default folder. Databases
// written before ADR 027 hold it under "downloads.root"; internal/sync
// migrates that key on bootstrap.
const (
	keyLibraryRoot   = "library.root"
	keyAutoStart     = "system.auto_start"
	keyAutoUpdate    = "system.auto_update_check"
	keyEpisodeRename = "downloads.rename_episodes"
	keyAPIAddr       = "api.addr"
	keyKeymap        = "keyboard.keymap"
	keyCheckTime     = "season.availability_check_time"
)

// ErrDatabaseUnavailable reports that the settings accessor has no database.
var ErrDatabaseUnavailable = errors.New("settings database unavailable")

// SQLiteStore reads and writes app_settings rows on the shared bridge DB.
type SQLiteStore struct {
	db *sql.DB
}

// NewSQLiteStore builds the accessor over an already-bootstrapped bridge DB (the
// app_settings table is created by internal/sync at startup).
func NewSQLiteStore(db *sql.DB) *SQLiteStore {
	return &SQLiteStore{db: db}
}

// Get returns the stored value for key, or "" when the key has never been set
// (a missing row is the canonical unset state — never an error).
func (s *SQLiteStore) Get(ctx context.Context, key string) (string, error) {
	if s == nil || s.db == nil {
		return "", ErrDatabaseUnavailable
	}
	var value string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM app_settings WHERE key = ?`, key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("get app setting %q: %w", key, err)
	}
	return value, nil
}

// Set upserts key=value, overwriting any existing value for that key.
func (s *SQLiteStore) Set(ctx context.Context, key, value string) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO app_settings (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value
	`, key, value)
	if err != nil {
		return fmt.Errorf("set app setting %q: %w", key, err)
	}
	return nil
}

// LibraryRoot returns the configured library root, or "" when unset.
func (s *SQLiteStore) LibraryRoot(ctx context.Context) (string, error) {
	return s.Get(ctx, keyLibraryRoot)
}

// SetLibraryRoot persists the library root.
func (s *SQLiteStore) SetLibraryRoot(ctx context.Context, path string) error {
	return s.Set(ctx, keyLibraryRoot, path)
}

// AutoStartEnabled returns the login-launch preference. Missing settings default
// to enabled so a first run registers Bridge for the current Windows user.
func (s *SQLiteStore) AutoStartEnabled(ctx context.Context) (bool, error) {
	value, err := s.Get(ctx, keyAutoStart)
	if err != nil {
		return false, err
	}
	return value != "false", nil
}

// SetAutoStartEnabled persists the user's login-launch preference.
func (s *SQLiteStore) SetAutoStartEnabled(ctx context.Context, enabled bool) error {
	return s.Set(ctx, keyAutoStart, formatBool(enabled))
}

// AutoUpdateCheckEnabled returns the automatic update check preference. Missing
// settings default to enabled; a check only looks for a version and never
// downloads or installs one.
func (s *SQLiteStore) AutoUpdateCheckEnabled(ctx context.Context) (bool, error) {
	value, err := s.Get(ctx, keyAutoUpdate)
	if err != nil {
		return false, err
	}
	return value != "false", nil
}

// SetAutoUpdateCheckEnabled persists the user's automatic update check preference.
func (s *SQLiteStore) SetAutoUpdateCheckEnabled(ctx context.Context, enabled bool) error {
	return s.Set(ctx, keyAutoUpdate, formatBool(enabled))
}

// EpisodeRenameEnabled reports whether a downloaded episode should be renamed to
// "<canonical anime name> - <NN>.<ext>". Missing settings default to DISABLED --
// the opposite of auto-start -- because renaming rewrites files the user already
// owns, and no Bridge upgrade should silently start reorganising a library.
func (s *SQLiteStore) EpisodeRenameEnabled(ctx context.Context) (bool, error) {
	value, err := s.Get(ctx, keyEpisodeRename)
	if err != nil {
		return false, err
	}
	return value == "true", nil
}

// SetEpisodeRenameEnabled persists the user's episode-renaming preference.
func (s *SQLiteStore) SetEpisodeRenameEnabled(ctx context.Context, enabled bool) error {
	return s.Set(ctx, keyEpisodeRename, formatBool(enabled))
}

// APIAddr returns the configured HTTP listen address, or empty when nobody has
// set one. Empty means "use the shipped default" rather than a stored address:
// materialising the default here would copy it into the database on first read
// and freeze it, so a later change to the shipped default would never reach an
// install that had already started once.
func (s *SQLiteStore) APIAddr(ctx context.Context) (string, error) {
	return s.Get(ctx, keyAPIAddr)
}

// SetAPIAddr persists the HTTP listen address. An empty value clears it, which
// is the only way back to the shipped default once one has been chosen.
func (s *SQLiteStore) SetAPIAddr(ctx context.Context, addr string) error {
	return s.Set(ctx, keyAPIAddr, strings.TrimSpace(addr))
}

// Keymap returns the persisted keymap document, or "" when nothing has been
// rebound yet. The value is an opaque string: this package never parses,
// validates, or normalizes its contents (design.md D5).
func (s *SQLiteStore) Keymap(ctx context.Context) (string, error) {
	return s.Get(ctx, keyKeymap)
}

// SetKeymap persists the keymap document verbatim -- no TrimSpace, no parsing,
// no validation. normalizeChord (TypeScript,
// frontend/src/shared/keyboard/keymap.helpers.ts) is the sole authority on
// chord grammar; adding any Go-side interpretation of this document here is
// prohibited (design.md D5.2). An empty document clears the setting back to
// the shipped defaults. internal/settings/keymap_test.go's opaque-bytes case
// is the deterministic guard against this prohibition drifting.
func (s *SQLiteStore) SetKeymap(ctx context.Context, document string) error {
	return s.Set(ctx, keyKeymap, document)
}

// SeasonCheckTime returns the stored local HH:MM of the daily season
// availability check, or "" when nobody has chosen one. Like APIAddr, empty
// means "use the shipped default", so the default is never frozen into the
// database; the caller owns validation and the fallback.
func (s *SQLiteStore) SeasonCheckTime(ctx context.Context) (string, error) {
	return s.Get(ctx, keyCheckTime)
}

// SetSeasonCheckTime persists the daily season availability check time.
func (s *SQLiteStore) SetSeasonCheckTime(ctx context.Context, hhmm string) error {
	return s.Set(ctx, keyCheckTime, hhmm)
}

// formatBool renders a preference as the canonical "true"/"false" text stored in
// app_settings.
func formatBool(enabled bool) string {
	if enabled {
		return "true"
	}
	return "false"
}
