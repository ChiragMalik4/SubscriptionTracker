import { View } from 'react-native';

import { Badge } from './Badge';

type ChangeBadgeProps = {
  /** Whole-percent change, e.g. -12. */
  change: number;
  /** What the change is measured against, for screen readers, e.g. "last month". */
  comparedWith: string;
  /** Whether a rise is good (success tone). For spending a fall is good, so this defaults to false. */
  increaseIsGood?: boolean;
};

/** Trend pill: "↑ 12%" / "↓ 12%" / "0%", toned by whether the direction is good. */
export function ChangeBadge({ change, comparedWith, increaseIsGood = false }: ChangeBadgeProps) {
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  const good = direction !== 'flat' && (direction === 'up') === increaseIsGood;
  const percent = `${Math.abs(change)}%`;
  const spoken =
    direction === 'flat'
      ? `No change from ${comparedWith}`
      : `${direction === 'up' ? 'Up' : 'Down'} ${percent} from ${comparedWith}`;

  return (
    <View accessible accessibilityLabel={spoken}>
      <Badge
        tone={good ? 'success' : 'accent'}
        label={percent}
        {...(direction === 'flat' ? {} : { icon: direction === 'up' ? 'arrow-up' : 'arrow-down' })}
      />
    </View>
  );
}
