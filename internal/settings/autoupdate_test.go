package settings_test

import (
	"context"
	"testing"
)

// TestAutoUpdateCheckDefaultsEnabledAndPreservesOptOut reads the automatic update
// check enabled while unset, then persists an opt-out and an opt-in.
func TestAutoUpdateCheckDefaultsEnabledAndPreservesOptOut(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	steps := []struct {
		set  *bool
		want bool
	}{{nil, true}, {ptr(false), false}, {ptr(true), true}}
	for _, step := range steps {
		if step.set != nil {
			if err := store.SetAutoUpdateCheckEnabled(ctx, *step.set); err != nil {
				t.Fatalf("SetAutoUpdateCheckEnabled: %v", err)
			}
		}
		got, err := store.AutoUpdateCheckEnabled(ctx)
		if err != nil || got != step.want {
			t.Fatalf("AutoUpdateCheckEnabled = %v, %v; want %v", got, err, step.want)
		}
	}
}

// ptr returns a pointer to v.
func ptr(v bool) *bool { return &v }
