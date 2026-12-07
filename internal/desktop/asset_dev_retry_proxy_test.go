package desktop

import (
	"embed"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// viteStartsAfterProxyRetries outlasts the Wails dev proxy's own retry of a refused dial (50 tries
// 50 ms apart, about 2.5 s), so only the bridge's middleware can still deliver the module.
const viteStartsAfterProxyRetries = 3 * time.Second

// TestDevAssetRetryServesAModuleThroughWailsProxyOnceViteListens runs the retry over the real Wails
// proxy: the module is requested while nothing listens on the dev-server port (the proxy's dial is
// refused, as in the "actively refused" log), the dev server starts listening only after the proxy
// has given up with a 502, and the window still receives the module.
func TestDevAssetRetryServesAModuleThroughWailsProxyOnceViteListens(t *testing.T) {
	// Not parallel: the Wails proxy reads FRONTEND_DEVSERVER_URL from the process environment.
	reserved, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := reserved.Addr().String()
	_ = reserved.Close()
	devServerURL := "http://" + addr + "/"
	t.Setenv(frontendDevServerURLEnv, devServerURL)

	middleware := buildAppOptions(devApp(devServerURL, 10*time.Millisecond), embed.FS{}).App.Assets.Middleware
	proxy := middleware(application.AssetFileServerFS(embed.FS{}))

	served := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		rec := httptest.NewRecorder()
		proxy.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/src/main.tsx", nil))
		served <- rec
	}()

	time.Sleep(viteStartsAfterProxyRetries)
	listener, err := net.Listen("tcp4", addr)
	if err != nil {
		t.Fatalf("reopen dev-server port: %v", err)
	}
	vite := &http.Server{Handler: http.HandlerFunc(func(rw http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(rw, "export default 1")
	}), ReadHeaderTimeout: time.Second}
	go func() { _ = vite.Serve(listener) }()
	defer func() { _ = vite.Close() }()

	select {
	case rec := <-served:
		if rec.Code != http.StatusOK || rec.Body.String() != "export default 1" {
			t.Fatalf("expected the module once the dev server listens, got status=%d body=%q", rec.Code, rec.Body.String())
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the request never completed")
	}
}
