import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps } from 'react';

import { useTheme } from '@/theme';

/** Single outline icon family for the whole app (Ionicons; `-outline` glyphs by default). */
export type IconName = ComponentProps<typeof Ionicons>['name'];

type IconColor = ComponentProps<typeof Ionicons>['color'];

export const iconSize = { sm: 16, md: 20, lg: 24 } as const;

type IconProps = {
  name: IconName;
  size?: keyof typeof iconSize;
  color?: IconColor;
};

export function Icon({ name, size = 'md', color }: IconProps) {
  const theme = useTheme();
  return (
    <Ionicons
      name={name}
      size={iconSize[size]}
      color={color ?? theme.colors.textPrimary}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
