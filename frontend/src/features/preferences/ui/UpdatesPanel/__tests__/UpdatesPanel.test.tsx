import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from '@heroui/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState, UpdateStatus, UpdatesSource } from '../../../../../shared/contracts/updates.types';
import { createBridgeError } from '../../../../../shared/query/bridge-error/bridge-error.helpers';
import { createModulesTestWrapper } from '../../../../../shared/query/test-support/bridge-modules.test-support';
import { status } from '../../../../../shared/query/test-support/readiness-source.test-support';
import { UpdatesPanel } from '../UpdatesPanel';
import { UPDATES_LOADING_LABEL, UPDATES_UNAVAILABLE_TITLE } from '../updates-panel.constants';
import type { UpdatesSettingsSource } from '../updates-panel.types';

/**
 * Builds a snapshot of a release copy that found 2.13.0 unless overridden.
 * @param overrides The fields a test spells out.
 * @returns The snapshot.
 */
function snapshot(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    enabled: true,
    currentVersion: '2.12.0',
    state: 'idle',
    lastCheckedAt: '',
    release: { version: '2.13.0', notes: '### Added\n- Updates tab', publishedAt: '2027-01-02T12:00:00Z', size: 52_428_800 },
    progress: null,
    failure: null,
    ...overrides,
  };
}

/**
 * Builds the update commands port answering `current`.
 * @param current The snapshot every read and command answers.
 * @returns The port.
 */
function createSource(current: UpdateStatus): UpdatesSource {
  return {
    getStatus: vi.fn().mockResolvedValue(current),
    check: vi.fn().mockResolvedValue({ ...current, state: 'checking' }),
    download: vi.fn().mockResolvedValue({ ...current, state: 'downloading' }),
    restart: vi.fn().mockResolvedValue(undefined),
  };
}

/**
 * Builds the Settings port double: automatic check on unless overridden.
 * @param overrides The calls a test spells out.
 * @returns The port.
 */
function createSettings(overrides: Partial<UpdatesSettingsSource> = {}): UpdatesSettingsSource {
  return {
    getAutoUpdateCheckEnabled: vi.fn().mockResolvedValue(true),
    setAutoUpdateCheckEnabled: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/**
 * Renders the panel with a ready `settings` module.
 * @param source The update commands port.
 * @param settingsSource The Settings port.
 * @returns The render result.
 */
function renderPanel(source: UpdatesSource, settingsSource: UpdatesSettingsSource = createSettings()) {
  const { wrapper } = createModulesTestWrapper(status('settings', 'ready'));
  return render(<UpdatesPanel settingsSource={settingsSource} source={source} />, { wrapper });
}

describe('UpdatesPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[UpdateState, string, RegExp | null]>([
    ['available', 'Version 2.13.0 is available', /Download and install/],
    ['downloading', 'Downloading 2.13.0', /Downloading…/],
    ['verifying', 'Verifying 2.13.0', /Verifying…/],
    ['ready', 'Version 2.13.0 is ready', /Restart now/],
    ['up-to-date', 'You’re on the latest version', /Check for updates/],
    ['idle', '', /Check for updates/],
    ['checking', '', /Checking…/],
  ])('renders the %s step', async (state, title, button) => {
    renderPanel(createSource(snapshot({ state, progress: { written: 1_048_576, total: 2_097_152 } })));

    expect(await screen.findByRole('button', { name: button as RegExp })).toBeInTheDocument();
    expect(screen.getByText('2.12.0')).toBeInTheDocument();
    expect(screen.queryByText('Autoreas Bridge')).not.toBeInTheDocument();
    if (title === '') {
      expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    } else {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
  });

  it('shows real progress in the bar while downloading', async () => {
    renderPanel(createSource(snapshot({ state: 'downloading', progress: { written: 1_048_576, total: 2_097_152 } })));

    expect(await screen.findByText('1.0 of 2.0 MB')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Download progress' })).toHaveAttribute('aria-valuenow', '50');
  });

  it.each([
    ['available', true],
    ['up-to-date', false],
    ['idle', false],
  ] as const)('shows the release notes in the %s step: %s', async (state, shown) => {
    renderPanel(createSource(snapshot({ state })));

    await screen.findByRole('button');
    expect(screen.queryByText('Updates tab') !== null).toBe(shown);
  });

  it('omits the notes block when the release has no notes', async () => {
    const release = { version: '2.13.0', notes: '', publishedAt: '', size: 0 };
    renderPanel(createSource(snapshot({ state: 'available', release })));

    await screen.findByRole('button', { name: /Download and install/ });
    expect(screen.queryByText('What’s new')).not.toBeInTheDocument();
  });

  it.each([
    ['idle', 'check', /Check for updates/],
    ['available', 'download', /Download and install/],
    ['ready', 'restart', /Restart now/],
  ] as const)('pressing the %s button runs %s', async (state, method, name) => {
    const source = createSource(snapshot({ state }));
    renderPanel(source);

    fireEvent.click(await screen.findByRole('button', { name }));

    await waitFor(() => expect(source[method]).toHaveBeenCalledTimes(1));
  });

  it('re-reads the status after a command without waiting for an event', async () => {
    const getStatus = vi.fn().mockResolvedValueOnce(snapshot({ state: 'available' })).mockResolvedValue(snapshot({ state: 'downloading' }));
    const source = { ...createSource(snapshot({ state: 'available' })), getStatus };
    renderPanel(source);

    fireEvent.click(await screen.findByRole('button', { name: /Download and install/ }));

    expect(await screen.findByRole('heading', { name: 'Downloading 2.13.0' })).toBeInTheDocument();
  });

  it('disables the button, shows the neutral section and hides the switch on a development build', async () => {
    const settings = createSettings();
    renderPanel(createSource(snapshot({ enabled: false, currentVersion: 'dev', state: 'idle', release: null })), settings);

    expect(await screen.findByRole('button', { name: 'Check for updates' })).toBeDisabled();
    expect(screen.getByText('dev')).toBeInTheDocument();
    expect(screen.getByText('Development build')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Updates are off in development builds' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('saves the automatic check preference from its switch', async () => {
    const settings = createSettings();
    renderPanel(createSource(snapshot()), settings);

    const toggle = await screen.findByRole('switch', { name: 'Check for updates automatically' });
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);

    await waitFor(() => expect(settings.setAutoUpdateCheckEnabled).toHaveBeenCalledWith(false));
    expect(screen.getByText('Bridge checks when it starts and once a day. It never downloads or installs without you.')).toBeInTheDocument();
  });

  it('toasts a rejected command', async () => {
    const danger = vi.spyOn(toast, 'danger').mockReturnValue('toast-key');
    const source = { ...createSource(snapshot()), check: vi.fn().mockRejectedValue(createBridgeError('internal', 'boom')) };
    renderPanel(source);

    fireEvent.click(await screen.findByRole('button', { name: /Check for updates/ }));

    await waitFor(() => expect(danger).toHaveBeenCalled());
  });

  it('shows a labelled skeleton and no content while the status loads', () => {
    const source = { ...createSource(snapshot()), getStatus: vi.fn().mockReturnValue(new Promise(() => undefined)) };
    renderPanel(source);

    expect(screen.getByRole('status', { name: UPDATES_LOADING_LABEL })).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the read failure instead of any content', async () => {
    const source = { ...createSource(snapshot()), getStatus: vi.fn().mockRejectedValue(createBridgeError('internal', 'no updater')) };
    renderPanel(source);

    expect(await screen.findByText(UPDATES_UNAVAILABLE_TITLE)).toBeInTheDocument();
    expect(screen.getByText('no updater')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
