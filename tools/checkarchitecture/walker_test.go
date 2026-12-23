package main

import (
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRunWithArchitectureFSRejectsViolationInsideDirectorySymlink(t *testing.T) {
	root := filepath.Clean("repo")
	target := filepath.Clean("outside/legacy-copy")
	fake := fakeArchitectureFS{
		directories: map[string][]fs.DirEntry{
			root: {fakeDirEntry{name: "linked", mode: fs.ModeSymlink}},
			target: {
				fakeDirEntry{name: "leak.go"},
				fakeDirEntry{name: "loop", mode: fs.ModeSymlink},
			},
		},
		targets: map[string]string{
			filepath.Join(root, "linked"): target,
			filepath.Join(target, "loop"): target,
		},
		directoryTargets: map[string]bool{
			filepath.Join(root, "linked"): true,
			filepath.Join(target, "loop"): true,
		},
		files: map[string][]byte{
			filepath.Join(target, "leak.go"): []byte("package copied\nconst query = \"INSERT INTO activity_log DEFAULT VALUES\"\n"),
		},
	}

	err := runWithArchitectureFS(root, fake)
	if err == nil {
		t.Fatal("runWithArchitectureFS error = nil, want directory-symlink violation")
	}
	if got := err.Error(); !strings.Contains(got, "linked/leak.go") || !strings.Contains(got, "activity_log") {
		t.Fatalf("runWithArchitectureFS error = %q, want logical symlink path and activity_log violation", got)
	}
}

// TestRunWithArchitectureFSSkipsNestedWorktrees proves a git worktree checked out under
// .worktrees/ (another checkout, gitignored) is not scanned as this repository's code,
// while a violation beside it still fails.
func TestRunWithArchitectureFSSkipsNestedWorktrees(t *testing.T) {
	for _, test := range []struct {
		name    string
		dir     string
		wantErr bool
	}{
		{"nested worktree", ".worktrees", false},
		{"ordinary directory", "internal", true},
	} {
		root := filepath.Clean(".")
		fake := fakeTreeWithViolation(root, filepath.Join(test.dir, "leak.go"))

		err := runWithArchitectureFS(root, fake)
		if gotErr := err != nil; gotErr != test.wantErr {
			t.Errorf("%s: runWithArchitectureFS error = %v, want error %v", test.name, err, test.wantErr)
		}
	}
}

// TestRunWithArchitectureFSSkipsRepositoryGitDirectory proves a review tool's
// frozen copy under the repository's own .git directory (the candidate view
// that blocked a merge) is not scanned as this repository's code, while a
// violation beside it still fails.
func TestRunWithArchitectureFSSkipsRepositoryGitDirectory(t *testing.T) {
	for _, test := range []struct {
		name    string
		path    string
		wantErr bool
	}{
		{"candidate view under the repository .git directory", ".git/gentle-ai/candidate-views/e0297532/internal/x/store.go", false},
		{"ordinary path", "internal/x/store.go", true},
	} {
		root := filepath.Clean(".")
		fake := fakeTreeWithViolation(root, filepath.FromSlash(test.path))

		err := runWithArchitectureFS(root, fake)
		if gotErr := err != nil; gotErr != test.wantErr {
			t.Errorf("%s: runWithArchitectureFS error = %v, want error %v", test.name, err, test.wantErr)
		}
	}
}

// fakeTreeWithViolation builds a fake tree holding one owned-table violation
// at path under root, registering the directory chain the walker descends.
func fakeTreeWithViolation(root, path string) fakeArchitectureFS {
	fake := fakeArchitectureFS{
		directories: map[string][]fs.DirEntry{},
		files:       map[string][]byte{},
	}
	dir := root
	parts := strings.Split(filepath.ToSlash(path), "/")
	for _, name := range parts[:len(parts)-1] {
		fake.directories[dir] = append(fake.directories[dir], fakeDirEntry{name: name, mode: fs.ModeDir})
		dir = filepath.Join(dir, name)
	}
	name := parts[len(parts)-1]
	fake.directories[dir] = append(fake.directories[dir], fakeDirEntry{name: name})
	fake.files[filepath.Join(dir, name)] = []byte("package copied\nconst query = \"INSERT INTO activity_log DEFAULT VALUES\"\n")
	return fake
}

type fakeArchitectureFS struct {
	directories      map[string][]fs.DirEntry
	targets          map[string]string
	directoryTargets map[string]bool
	files            map[string][]byte
}

func (f fakeArchitectureFS) ReadDir(path string) ([]fs.DirEntry, error) {
	return f.directories[filepath.Clean(path)], nil
}

func (f fakeArchitectureFS) ReadFile(path string) ([]byte, error) {
	return f.files[filepath.Clean(path)], nil
}

func (f fakeArchitectureFS) Stat(path string) (fs.FileInfo, error) {
	clean := filepath.Clean(path)
	return fakeFileInfo{name: filepath.Base(clean), directory: f.directoryTargets[clean]}, nil
}

func (f fakeArchitectureFS) EvalSymlinks(path string) (string, error) {
	clean := filepath.Clean(path)
	if target, ok := f.targets[clean]; ok {
		return target, nil
	}
	return clean, nil
}

type fakeDirEntry struct {
	name string
	mode fs.FileMode
}

func (e fakeDirEntry) Name() string      { return e.name }
func (e fakeDirEntry) IsDir() bool       { return e.mode.IsDir() }
func (e fakeDirEntry) Type() fs.FileMode { return e.mode }
func (e fakeDirEntry) Info() (fs.FileInfo, error) {
	return fakeFileInfo{name: e.name, directory: e.IsDir()}, nil
}

type fakeFileInfo struct {
	name      string
	directory bool
}

func (i fakeFileInfo) Name() string       { return i.name }
func (i fakeFileInfo) Size() int64        { return 0 }
func (i fakeFileInfo) Mode() fs.FileMode  { return 0 }
func (i fakeFileInfo) ModTime() time.Time { return time.Time{} }
func (i fakeFileInfo) IsDir() bool        { return i.directory }
func (i fakeFileInfo) Sys() any           { return nil }
