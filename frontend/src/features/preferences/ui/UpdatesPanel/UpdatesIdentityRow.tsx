import { Button, Chip, Typography } from '@heroui/react';
import { BrandMark } from '../../../../shared/ui/BrandMark';
import type { UpdatesButton } from './updates-panel.types';

/** Props of the identity row. */
interface UpdatesIdentityRowProps {
  /** Text of the version chip. */
  readonly version: string;
  /** The muted last-check line. */
  readonly checkedLine: string;
  /** The primary button. */
  readonly button: UpdatesButton;
  /** Runs the button's command. */
  readonly onPress: () => void;
}

/** Renders the Bridge identity, installed version, last-check line and the one primary update button. */
export function UpdatesIdentityRow({ version, checkedLine, button, onPress }: Readonly<UpdatesIdentityRowProps>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
          <BrandMark className="size-6" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <Typography type="h4">Autoreas Bridge</Typography>
          <div className="flex flex-wrap items-center gap-2">
            <Chip size="sm" variant="soft">{version}</Chip>
            <Typography color="muted" type="body-sm">{checkedLine}</Typography>
          </div>
        </div>
      </div>
      <Button isDisabled={button.isDisabled} isPending={button.isPending} variant="primary" onPress={onPress}>
        {button.label}
      </Button>
    </div>
  );
}
