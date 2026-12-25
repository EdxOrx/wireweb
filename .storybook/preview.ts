import type { Preview } from '@storybook/web-components-vite';
import { html } from 'lit';

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Color scheme for the components',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: 'light',
  },
  // Components pick light or dark through the inherited `color-scheme`.
  // Set `parameters.bare` to drop the padding (used by the floating widget).
  decorators: [
    (story, { globals, parameters, viewMode }) => html`
      <div
        style="
          color-scheme: ${globals.theme};
          background: light-dark(#f5f4f8, #111015);
          color: light-dark(#1a1823, #ecebf2);
          font: 14px/1.5 'Figtree', system-ui, sans-serif;
          padding: ${parameters.bare ? '0' : '24px'};
          min-height: ${viewMode === 'story' || parameters.bare ? '100vh' : 'auto'};
        "
      >
        ${story()}
      </div>
    `,
  ],
  parameters: {
    layout: 'fullscreen',
    controls: {
      matchers: {
        color: /(background|color|primary)$/i,
        date: /Date$/i,
      },
    },

    a11y: {
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: 'error',
    },
  },
};

export default preview;
