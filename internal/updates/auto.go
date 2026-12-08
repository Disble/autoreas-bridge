package updates

import (
	"context"
	"time"
)

const (
	// firstAutoCheckDelay is the wait between Bridge starting and its first automatic check.
	firstAutoCheckDelay = time.Minute
	// autoCheckInterval is the wait between two automatic checks.
	autoCheckInterval = 24 * time.Hour
)

// RunAutoCheck checks for updates one minute after it starts and then every 24
// hours until ctx ends. A tick is skipped while enabled reports false; the
// check itself is ignored while another step runs or an update is ready. An
// automatic check that fails records no Failure. It returns at once when the
// Center is disabled.
func (c *Center) RunAutoCheck(ctx context.Context, enabled func() bool) {
	if !c.Status().Enabled {
		return
	}
	delay := firstAutoCheckDelay
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.cfg.Clock.After(delay):
		}
		if enabled() {
			c.check(true)
		}
		delay = autoCheckInterval
	}
}
