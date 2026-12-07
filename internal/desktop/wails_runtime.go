package desktop

import (
	"context"
	"errors"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// dialogCancelledMessage is the error a Windows file dialog returns when the
// user dismisses it. Wails defines it in an internal package
// (internal/go-common-file-dialog/cfd.ErrorCancelled), so it is matched by
// message.
const dialogCancelledMessage = "cancelled by user"

// errClipboardUnavailable reports that the clipboard did not take the text.
var errClipboardUnavailable = errors.New("clipboard unavailable")

// defaultObservabilityEmit forwards an observability event to the Wails runtime.
func defaultObservabilityEmit(ctx context.Context, eventName string, optionalData ...any) {
	// This compares against the background context, it does not create one. An emit
	// belongs to a started app, which carries the context Wails handed to
	// ServiceStartup; a bare background or TODO context is the signal to stay quiet.
	if ctx == nil || ctx == context.Background() || ctx == context.TODO() { // NOSONAR godre:S8239
		return
	}
	if wailsApp := application.Get(); wailsApp != nil {
		wailsApp.Event.Emit(eventName, optionalData...)
	}
}

// mainWindow returns the bridge's main window once Wails has created it.
func mainWindow() (application.Window, bool) {
	wailsApp := application.Get()
	if wailsApp == nil {
		return nil, false
	}
	return wailsApp.Window.GetByName(mainWindowName)
}

// withMainWindow runs fn on the main window, or does nothing before it exists.
func withMainWindow(fn func(application.Window)) {
	if window, ok := mainWindow(); ok {
		fn(window)
	}
}

// hideMainWindow hides the main window.
func hideMainWindow(context.Context) { withMainWindow(func(w application.Window) { w.Hide() }) }

// showMainWindow shows the main window.
func showMainWindow(context.Context) { withMainWindow(func(w application.Window) { w.Show() }) }

// unminimiseMainWindow restores the main window from the taskbar.
func unminimiseMainWindow(context.Context) {
	withMainWindow(func(w application.Window) { w.UnMinimise() })
}

// quitWails quits the Wails application.
func quitWails(context.Context) {
	if wailsApp := application.Get(); wailsApp != nil {
		wailsApp.Quit()
	}
}

// openInBrowser opens url in the user's default browser.
func openInBrowser(_ context.Context, url string) {
	if wailsApp := application.Get(); wailsApp != nil {
		_ = wailsApp.Browser.OpenURL(url)
	}
}

// copyToClipboard puts value on the system clipboard.
func copyToClipboard(_ context.Context, value string) error {
	wailsApp := application.Get()
	if wailsApp == nil || !wailsApp.Clipboard.SetText(value) {
		return errClipboardUnavailable
	}
	return nil
}

// pickFolderDialog asks for one folder.
func pickFolderDialog(_ context.Context, title string) (string, error) {
	return openFileDialog(func(d *application.OpenFileDialogStruct) {
		d.SetTitle(title).CanChooseDirectories(true).CanChooseFiles(false)
	})
}

// pickImageDialog asks for one cover image.
func pickImageDialog(_ context.Context, title string) (string, error) {
	return openFileDialog(func(d *application.OpenFileDialogStruct) {
		d.SetTitle(title).CanChooseFiles(true).AddFilter("Images (*.jpg;*.jpeg;*.png;*.webp;*.gif)", "*.jpg;*.jpeg;*.png;*.webp;*.gif")
	})
}

// pickBundleDialog asks for one backup bundle to import.
func pickBundleDialog(_ context.Context, title string) (string, error) {
	return openFileDialog(func(d *application.OpenFileDialogStruct) {
		d.SetTitle(title).CanChooseFiles(true).AddFilter("Backup bundle (*.zip)", "*.zip")
	})
}

// saveBundleDialog asks where to save a backup bundle.
func saveBundleDialog(_ context.Context, title, defaultFilename string) (string, error) {
	wailsApp := application.Get()
	if wailsApp == nil {
		return "", nil
	}
	options := &application.SaveFileDialogOptions{
		Title:    title,
		Filename: defaultFilename,
		Filters:  []application.FileFilter{{DisplayName: "Backup bundle (*.zip)", Pattern: "*.zip"}},
	}
	if window, ok := mainWindow(); ok {
		options.Window = window
	}
	return dialogSelection(wailsApp.Dialog.SaveFileWithOptions(options).PromptForSingleSelection())
}

// openFileDialog shows a single-selection open dialog configured by configure,
// or selects nothing before Wails exists. The dialog is owned by the main
// window, so on Windows it stays modal over the app instead of opening behind it.
func openFileDialog(configure func(*application.OpenFileDialogStruct)) (string, error) {
	wailsApp := application.Get()
	if wailsApp == nil {
		return "", nil
	}
	dialog := wailsApp.Dialog.OpenFile()
	configure(dialog)
	if window, ok := mainWindow(); ok {
		dialog.AttachToWindow(window)
	}
	return dialogSelection(dialog.PromptForSingleSelection())
}

// dialogSelection turns a dismissed dialog into an empty selection, the way the
// pickers' callers expect a cancel; every other failure stays a failure.
func dialogSelection(path string, err error) (string, error) {
	if err != nil && err.Error() == dialogCancelledMessage {
		return "", nil
	}
	return path, err
}
