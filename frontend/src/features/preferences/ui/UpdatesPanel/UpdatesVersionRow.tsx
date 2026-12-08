import { Button, Chip, Typography } from '@heroui/react';
import type { UpdatesButton } from './updates-panel.types';

/** Props of the version row. */
interface UpdatesVersionRowProps {
  /** Text of the version chip. */
  readonly version: string;
  /** The muted last-check line. */
  readonly checkedLine: string;
  /** The primary button. */
  readonly button: UpdatesButton;
  /** Runs the button's command. */
  readonly onPress: () => void;
}

/** Renders the installed version, the last-check line and the one primary update button. */
export function UpdatesVersionRow({ version, checkedLine, button, onPress }: Readonly<UpdatesVersionRowProps>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Chip size="sm" variant="soft">{version}</Chip>
        <Typography color="muted" type="body-sm">{checkedLine}</Typography>
      </div>
      <Button isDisabled={button.isDisabled} isPending={button.isPending} variant="primary" onPress={onPress}>
        {button.label}
      </Button>
    </div>
  );
}
