import type { PropertyValues, ReactiveElement } from 'lit';

/** Brand color props mapped to the public CSS custom properties they set. */
export const BRAND_COLOR_PROPS = [
  ['primary', '--chat-primary'],
  ['primaryDark', '--chat-primary-dark'],
  ['onPrimary', '--chat-on-primary'],
  ['onPrimaryDark', '--chat-on-primary-dark'],
] as const;

export type BrandColors = Record<(typeof BRAND_COLOR_PROPS)[number][0], string>;

/** Writes changed brand color props to the host's inline custom properties. */
export function syncBrandColors(host: ReactiveElement & BrandColors, changed: PropertyValues) {
  for (const [prop, cssVar] of BRAND_COLOR_PROPS) {
    if (!changed.has(prop)) continue;
    const value = host[prop];
    if (value) host.style.setProperty(cssVar, value);
    else host.style.removeProperty(cssVar);
  }
}
