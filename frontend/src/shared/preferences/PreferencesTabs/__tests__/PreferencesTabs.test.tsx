import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PreferencesTabs } from '../PreferencesTabs';
import type { PreferencesTab } from '../preferences-tabs.types';

/** Stub tabs, so the test needs no runtime behind the real panels. */
const TABS: readonly PreferencesTab[] = [
  { id: 'library', label: 'Library', description: 'Library card', Panel: () => <p>library panel</p> },
  { id: 'updates', label: 'Updates', description: 'Updates card', Panel: () => <p>updates panel</p> },
];

/** Prints the current search string so a test can assert the URL. */
function LocationProbe() {
  return <output data-testid="search">{useLocation().search}</output>;
}

/**
 * Renders the tabs at `url`.
 * @param url The initial route.
 * @returns The render result.
 */
function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <PreferencesTabs tabs={TABS} />
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe('PreferencesTabs', () => {
  it.each([
    ['/settings?tab=updates', 'updates'],
    ['/settings', 'library'],
    ['/settings?tab=nope', 'library'],
  ])('selects the tab %s names', (url, selected) => {
    renderAt(url);

    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(selected === 'updates' ? 'Updates' : 'Library');
    expect(screen.getByText(`${selected} panel`)).toBeInTheDocument();
  });

  it('keeps the URL truthful when the user changes tab', () => {
    renderAt('/settings');

    fireEvent.click(screen.getByRole('tab', { name: 'Updates' }));

    expect(screen.getByTestId('search')).toHaveTextContent('?tab=updates');
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Updates');
  });
});
