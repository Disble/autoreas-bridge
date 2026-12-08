import { PreferencesTabs } from '../../../shared/preferences/PreferencesTabs/PreferencesTabs';
import { PageHeader } from '../../../shared/ui/PageHeader/PageHeader';
import { PREFERENCES_ROUTE_TABS } from './preferences-route.constants';

/**
 * PreferencesRoute renders the Options workspace: the page header and the
 * URL-driven settings tabs.
 */
export function PreferencesRoute() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Settings" />
      <PreferencesTabs tabs={PREFERENCES_ROUTE_TABS} />
    </div>
  );
}
