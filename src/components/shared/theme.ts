import { css, unsafeCSS } from 'lit';

/**
 * Text color with at least 4.5:1 contrast on `background` (a CSS color).
 *
 * In `xyz-d65` the y channel is the WCAG relative luminance. White reaches
 * 4.5:1 up to y = 0.183; above that, the ink is the background itself scaled
 * down: near black for mid tones, a deep tint of the same hue for light ones.
 */
export const readableOn = (background: string) => {
  const white = 'clamp(0, (0.18 - y) * 100000, 1)';
  const ink = 'clamp(0, (y - 0.18) * 0.5, 0.06)';
  const channel = (name: string, whitePoint: number) =>
    `calc(${white} * ${whitePoint} + (1 - ${white}) * ${ink} * ${name})`;
  return unsafeCSS(
    `color(from ${background} xyz-d65 ${channel('x', 0.95046)} ${channel('y', 1)} ${channel('z', 1.08906)})`,
  );
};

/**
 * Design tokens shared by every chat component.
 *
 * Public theming API: set these on any ancestor (usually `chat-widget`) or on
 * `:root`. Custom properties inherit through shadow DOM, so every nested
 * component picks them up.
 *
 *   --chat-primary          brand color in light mode            (default #630ed4)
 *   --chat-primary-dark     brand color in dark mode             (default #c4b5fd)
 *   --chat-on-primary       text/icons on the brand color, light (default: derived)
 *   --chat-on-primary-dark  text/icons on the brand color, dark  (default: derived)
 *   --chat-font-body, --chat-font-display, --chat-font-mono
 *   --chat-radius           base corner radius                   (default 10px)
 *
 * Light vs dark is decided by the inherited `color-scheme` via light-dark(),
 * so a single `color-scheme: dark` on an ancestor flips every component.
 *
 * Tokens prefixed with `--_` are private: they are recomputed on every
 * component host from the public ones and should not be set from outside.
 */
export const tokens = css`
  :host {
    --_primary-light: var(--chat-primary, #630ed4);
    --_primary-dark: var(--chat-primary-dark, #c4b5fd);
    --_accent: light-dark(var(--_primary-light), var(--_primary-dark));

    /*
     * Readable ink on the brand color: white on dark brands, a very dark tint
     * on lighter ones. Override with --chat-on-primary(-dark) if needed.
     */
    --_on-accent: light-dark(
      var(
        --chat-on-primary,
        ${readableOn('var(--_primary-light)')}
      ),
      var(
        --chat-on-primary-dark,
        ${readableOn('var(--_primary-dark)')}
      )
    );
    /* The brand color, adjusted if needed to stand out on the surfaces: focus rings. */
    --_accent-ink: light-dark(
      oklch(from var(--_primary-light) min(l, 0.55) c h),
      oklch(from var(--_primary-dark) max(l, 0.7) c h)
    );
    --_accent-ring: light-dark(
      color-mix(in oklab, var(--_primary-light) 24%, transparent),
      color-mix(in oklab, var(--_primary-dark) 32%, transparent)
    );

    --_bg: light-dark(#f5f4f8, #111015);
    --_surface: light-dark(#ffffff, #1b1a21);
    --_surface-2: light-dark(#ebe9f1, #26242d);
    --_ink: light-dark(#1a1823, #ecebf2);
    --_ink-soft: light-dark(#5e5b6b, #a3a0b0);
    --_line: light-dark(#dad7e3, #34313d);
    /* Borders of inputs: 3:1 against the surfaces, unlike the decorative --_line. */
    --_control-line: light-dark(#827e90, #7a7689);
    --_danger: light-dark(#b3261e, #ff8a80);
    --_on-danger: light-dark(#ffffff, #3b0906);
    --_success: light-dark(#1a7f4b, #4ade80);
    --_unread: light-dark(#c2410c, #fb923c);
    --_warn: light-dark(#8f5a00, #f0b44c);
    --_shadow-color: light-dark(rgb(26 16 52 / 0.22), rgb(0 0 0 / 0.55));
    --_shadow-color-near: light-dark(rgb(26 16 52 / 0.12), rgb(0 0 0 / 0.4));
    --_shadow: 0 18px 50px var(--_shadow-color), 0 2px 8px var(--_shadow-color-near);

    --_font-body: var(--chat-font-body, 'Figtree', system-ui, -apple-system, 'Segoe UI', sans-serif);
    --_font-display: var(--chat-font-display, 'Bricolage Grotesque', 'Segoe UI', system-ui, sans-serif);
    --_font-mono: var(--chat-font-mono, 'JetBrains Mono', ui-monospace, Menlo, monospace);
    --_radius: var(--chat-radius, 10px);
  }
`;

/** Tokens plus the small reset every component needs. */
export const base = [
  tokens,
  css`
    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }
    :host([hidden]),
    [hidden] {
      display: none !important;
    }
    button,
    input,
    textarea {
      font: inherit;
      color: inherit;
    }
    :focus-visible {
      /* Containers with a colored background set --_focus-ring to stay visible. */
      outline: 2px solid var(--_focus-ring, var(--_accent-ink));
      outline-offset: 2px;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
  `,
];
