package tray

import (
	"sync"
	"testing"
	"time"
)

func TestSystrayManagerStartConfiguresMenuAndInvokesCallbacks(t *testing.T) {
	reset := stubSystrayPrimitives()
	defer reset()

	var titles []string
	var icon []byte
	var tooltip string
	items := map[string]*fakeMenuItem{}

	addMenuItem = func(title, _ string) menuItem {
		item := newFakeMenuItem()
		titles = append(titles, title)
		items[title] = item
		return item
	}
	setIcon = func(value []byte) { icon = append([]byte(nil), value...) }
	setTooltip = func(value string) { tooltip = value }
	runWithExternalLoop = func(onReady, _ func()) { onReady() }

	manager := NewSystrayManager()

	opened := make(chan struct{}, 1)
	exited := make(chan struct{}, 1)
	err := manager.Start(Config{
		Icon:    []byte{0x01, 0x02, 0x03},
		Tooltip: "Autoreas Bridge",
		OnOpen:  func() { opened <- struct{}{} },
		OnExit:  func() { exited <- struct{}{} },
	})
	if err != nil {
		t.Fatalf("expected nil error, got %v", err)
	}

	if got, want := len(titles), 2; got != want {
		t.Fatalf("expected %d menu items, got %d", want, got)
	}

	if titles[0] != "Abrir" || titles[1] != "Salir" {
		t.Fatalf("expected menu titles [Abrir Salir], got %v", titles)
	}

	if string(icon) != string([]byte{0x01, 0x02, 0x03}) {
		t.Fatalf("expected icon bytes to be forwarded, got %v", icon)
	}

	if tooltip != "Autoreas Bridge" {
		t.Fatalf("expected tooltip %q, got %q", "Autoreas Bridge", tooltip)
	}

	items["Abrir"].click()
	assertSignal(t, opened, "open callback")

	items["Salir"].click()
	assertSignal(t, exited, "exit callback")
}

// TestSystrayManagerStartAddsUpdateCheckItemWhenConfigured proves the update
// item sits between Abrir and Salir and runs its callback on click.
func TestSystrayManagerStartAddsUpdateCheckItemWhenConfigured(t *testing.T) {
	reset := stubSystrayPrimitives()
	defer reset()

	var titles []string
	items := map[string]*fakeMenuItem{}
	addMenuItem = func(title, _ string) menuItem {
		item := newFakeMenuItem()
		titles = append(titles, title)
		items[title] = item
		return item
	}
	runWithExternalLoop = func(onReady, _ func()) { onReady() }

	checked := make(chan struct{}, 1)
	err := NewSystrayManager().Start(Config{
		Icon:           []byte{0x01},
		OnOpen:         func() {},
		OnExit:         func() {},
		OnCheckUpdates: func() { checked <- struct{}{} },
	})
	if err != nil {
		t.Fatalf("expected nil error, got %v", err)
	}

	want := []string{"Abrir", "Buscar actualizaciones", "Salir"}
	if len(titles) != len(want) {
		t.Fatalf("expected menu titles %v, got %v", want, titles)
	}
	for i := range want {
		if titles[i] != want[i] {
			t.Fatalf("expected menu titles %v, got %v", want, titles)
		}
	}

	items["Buscar actualizaciones"].click()
	assertSignal(t, checked, "update check callback")
}

func TestSystrayManagerStopIsIdempotent(t *testing.T) {
	reset := stubSystrayPrimitives()
	defer reset()

	quitCalls := 0
	quit = func() { quitCalls++ }
	runWithExternalLoop = func(onReady, _ func()) { onReady() }
	addMenuItem = func(string, string) menuItem { return newFakeMenuItem() }

	manager := NewSystrayManager()
	if err := manager.Start(Config{Icon: []byte{0x01}}); err != nil {
		t.Fatalf("expected nil start error, got %v", err)
	}

	if err := manager.Stop(); err != nil {
		t.Fatalf("expected nil first stop error, got %v", err)
	}

	if err := manager.Stop(); err != nil {
		t.Fatalf("expected nil second stop error, got %v", err)
	}

	if quitCalls != 1 {
		t.Fatalf("expected quit once, got %d", quitCalls)
	}
}

func TestRunOnLockedThreadPinsTheLoopWithoutBlockingTheCaller(t *testing.T) {
	originalLock := lockOSThread
	defer func() { lockOSThread = originalLock }()

	events := make(chan string, 2)
	release := make(chan struct{})
	defer close(release)
	lockOSThread = func() { events <- "lock" }

	returned := make(chan struct{})
	go func() {
		runOnLockedThread(func() {
			events <- "loop"
			<-release
		})
		close(returned)
	}()
	assertSignal(t, returned, "runOnLockedThread to return while the loop is still running")

	for _, want := range []string{"lock", "loop"} {
		select {
		case got := <-events:
			if got != want {
				t.Fatalf("expected %q next, got %q", want, got)
			}
		case <-time.After(200 * time.Millisecond):
			t.Fatalf("expected %q to happen", want)
		}
	}
}

// stubSystrayPrimitives replaces native tray operations with test doubles.
func stubSystrayPrimitives() func() {
	originalRun := runWithExternalLoop
	originalSetIcon := setIcon
	originalSetTooltip := setTooltip
	originalAddMenuItem := addMenuItem
	originalQuit := quit

	runWithExternalLoop = func(onReady, _ func()) { onReady() }
	setIcon = func([]byte) {}
	setTooltip = func(string) {}
	addMenuItem = func(string, string) menuItem { return nil }
	quit = func() {}

	return func() {
		runWithExternalLoop = originalRun
		setIcon = originalSetIcon
		setTooltip = originalSetTooltip
		addMenuItem = originalAddMenuItem
		quit = originalQuit
	}
}

type fakeMenuItem struct {
	clicked chan struct{}
	once    sync.Once
}

// newFakeMenuItem creates a buffered fake tray menu item.
func newFakeMenuItem() *fakeMenuItem {
	return &fakeMenuItem{clicked: make(chan struct{}, 1)}
}

func (i *fakeMenuItem) Clicked() <-chan struct{} {
	return i.clicked
}

// click signals one click on the fake menu item.
func (i *fakeMenuItem) click() {
	i.once.Do(func() {})
	i.clicked <- struct{}{}
}

// assertSignal verifies that a callback signal arrives before the timeout.
func assertSignal(t *testing.T, ch <-chan struct{}, label string) {
	t.Helper()

	select {
	case <-ch:
	case <-time.After(200 * time.Millisecond):
		t.Fatalf("expected %s to be triggered", label)
	}
}
