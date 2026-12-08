import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createModulesTestWrapper } from '../../../shared/query/test-support/bridge-modules.test-support';
import { AppLayout } from '../AppLayout';
import { BRIDGE_READINESS_GATE } from '../../../shared/query/bridge-runtime/bridge-runtime.constants';
import { installWailsHost, resetWailsHost } from '../../../test/wails-host.test-support';

afterEach(cleanup);

beforeEach(() => {
  vi.spyOn(BRIDGE_READINESS_GATE, 'whenReady').mockResolvedValue();
  installWailsHost({ GetKeymap: () => Promise.resolve('') });
});
afterEach(() => {
  resetWailsHost();
});

vi.mock('../../NotificationToasts', () => ({
  NotificationToasts: () => <div data-testid="notification-toasts" />,
}));

// Stubs the chip's own hook (the app layer must not import infrastructure);
// the real chip component and the real rail markup stay in the render, which
// is what this test is about: WHERE the chip appears.
vi.mock('../../../features/navigation/UpdateNavBadge/use-update-nav-badge', () => ({
  useUpdateNavBadge: () => true,
}));

/** Renders the layout with the rail present. */
function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/today']}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/today" element={<div>Today outlet</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
    { wrapper: createModulesTestWrapper({ module: 'backup', state: 'starting' }).wrapper },
  );
}

describe('AppLayout update chip', () => {
  it('renders the Update chip inside the Settings item and in no other item', async () => {
    renderLayout();

    const chips = await screen.findAllByText('Update');
    const owners = chips.map((chip) => chip.closest('a')?.getAttribute('href'));

    expect(owners.length).toBeGreaterThan(0);
    expect(new Set(owners)).toEqual(new Set(['/settings']));
    expect(within(chips[0]!.closest('a')!).getByText('Settings')).toBeTruthy();
  });
});
