package desktop

import (
	"embed"
	"errors"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestBuildAppOptionsLocksToASingleInstance(t *testing.T) {
	t.Parallel()

	shell := buildAppOptions(NewApp(), embed.FS{})

	if !shell.Window.Hidden {
		t.Fatal("expected the main window to stay hidden at startup")
	}
	if shell.App.SingleInstance == nil {
		t.Fatal("expected app options to declare a single-instance lock")
	}
	// Asserted against the literal, not the constant: the lock id is the
	// load-bearing value, and a silently changed or colliding id disables
	// the guard without breaking anything else.
	if got := shell.App.SingleInstance.UniqueID; got != "autoreas-bridge-single-instance" {
		t.Fatalf("expected single-instance lock id %q, got %q", "autoreas-bridge-single-instance", got)
	}
	if shell.App.SingleInstance.OnSecondInstanceLaunch == nil {
		t.Fatal("expected app options to wire the second-instance launch handler")
	}
}

func TestBuildAppOptionsBindsTheAppAndRunsItsLifecycle(t *testing.T) {
	t.Parallel()

	app := NewApp()
	shell := buildAppOptions(app, embed.FS{})

	if len(shell.App.Services) != 2 {
		t.Fatalf("expected the App and its lifecycle as services, got %d", len(shell.App.Services))
	}
	if got := shell.App.Services[0].Instance(); got != app {
		t.Fatalf("expected the first service to be the App, got %T", got)
	}
	if lifecycle, ok := shell.App.Services[1].Instance().(*appLifecycle); !ok || lifecycle.app != app {
		t.Fatalf("expected the second service to run this App's lifecycle, got %#v", shell.App.Services[1].Instance())
	}
	if shell.Window.Name != mainWindowName {
		t.Fatalf("expected the window to be named %q so runtime seams can find it, got %q", mainWindowName, shell.Window.Name)
	}
}

func TestHideOnCloseHidesTheWindowAndCancelsTheClose(t *testing.T) {
	t.Parallel()

	hidden := 0
	event := application.NewWindowEvent()

	hideOnClose(func() { hidden++ })(event)

	if hidden != 1 {
		t.Fatalf("expected the close to hide the window once, got %d", hidden)
	}
	if !event.IsCancelled() {
		t.Fatal("expected the close to be cancelled so the app keeps running in the tray")
	}
}

func TestDialogSelectionTreatsACancelAsNoSelection(t *testing.T) {
	t.Parallel()

	failure := errors.New("access denied")
	cases := []struct {
		name     string
		path     string
		err      error
		wantPath string
		wantErr  error
	}{
		{"cancel is no selection", "", errors.New("cancelled by user"), "", nil},
		{"selection passes through", `C:\covers\a.png`, nil, `C:\covers\a.png`, nil},
		{"other failures stay failures", "", failure, "", failure},
	}
	for _, tc := range cases {
		path, err := dialogSelection(tc.path, tc.err)
		if path != tc.wantPath || !errors.Is(err, tc.wantErr) {
			t.Errorf("%s: dialogSelection() = (%q, %v), want (%q, %v)", tc.name, path, err, tc.wantPath, tc.wantErr)
		}
	}
}
