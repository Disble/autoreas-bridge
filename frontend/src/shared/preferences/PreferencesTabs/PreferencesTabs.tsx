import { Card, Tabs } from '@heroui/react';
import type { PreferencesTabsProps } from './preferences-tabs.types';
import { usePreferencesTabs } from './use-preferences-tabs';

/**
 * Renders the Settings tabs and their panels. The selected tab follows the
 * `?tab=` URL parameter (unknown or missing means Library).
 */
export function PreferencesTabs({ tabs }: Readonly<PreferencesTabsProps>) {
  const { selectedId, onSelectionChange } = usePreferencesTabs(tabs.map((tab) => tab.id));

  return (
    <Tabs selectedKey={selectedId} onSelectionChange={onSelectionChange}>
      <Tabs.ListContainer className="w-fit max-w-full whitespace-nowrap">
        <Tabs.List aria-label="Options categories">
          {tabs.map((tab) => (
            <Tabs.Tab key={tab.id} id={tab.id}>
              {tab.label}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>

      {tabs.map(({ id, label, description, Panel }) => (
        <Tabs.Panel key={id} id={id}>
          <Card>
            <Card.Header>
              <Card.Title>{label}</Card.Title>
              <Card.Description>{description}</Card.Description>
            </Card.Header>
            <Card.Content>
              <Panel />
            </Card.Content>
          </Card>
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}
