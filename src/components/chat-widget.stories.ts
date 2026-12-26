import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { demoMessages, demoUser } from './shared/fixtures.js';
import type { ChatMessageData, ChatUser } from './shared/types.js';
import type { ChatStrings } from './shared/strings.js';
import type { ChatWidget } from './chat-widget.js';
import './chat-widget.js';

type Args = {
  heading: string;
  subtitle: string;
  status: '' | 'online' | 'away' | 'offline';
  notice: string;
  position: 'left' | 'right';
  theme: 'auto' | 'light' | 'dark' | undefined;
  open: boolean;
  skipRegistration: boolean;
  primary: string;
  primaryDark: string;
  onPrimary: string;
  onPrimaryDark: string;
  user: ChatUser | null;
  messages: ChatMessageData[];
  /** Fakes a backend: marks messages sent and replies as an agent. */
  simulateAgent: boolean;
  onSend: (e: CustomEvent<ChatMessageData>) => void;
  onRegister: (e: CustomEvent<ChatUser>) => void;
  onOpenChange: (e: CustomEvent<{ open: boolean }>) => void;
};

const fakeBackend = (e: CustomEvent<ChatMessageData>) => {
  const widget = e.target as ChatWidget;
  const message = e.detail;
  setTimeout(() => widget.updateMessage(message.id, { status: 'sent' }), 400);
  setTimeout(
    () =>
      widget.addMessage({
        id: `reply-${message.id}`,
        authorId: 'agent-1',
        author: 'Ana Torres',
        text: `Got it: "${message.text}". Give me a moment to check.`,
        ts: Date.now(),
      }),
    1400,
  );
};

const meta = {
  title: 'Chat/Widget',
  component: 'chat-widget',
  tags: ['autodocs'],
  parameters: {
    bare: true,
    // The widget is position: fixed, so give each docs example its own frame.
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
  argTypes: {
    status: { control: 'inline-radio', options: ['', 'online', 'away', 'offline'] },
    position: { control: 'inline-radio', options: ['left', 'right'] },
    theme: {
      control: 'inline-radio',
      options: ['auto', 'light', 'dark'],
      description: 'Leave unset to follow the Storybook toolbar.',
    },
    primary: { control: 'color' },
    primaryDark: { control: 'color' },
    onPrimary: { control: 'color' },
    onPrimaryDark: { control: 'color' },
  },
  args: {
    heading: 'Hilo Support',
    subtitle: 'We usually reply in a few minutes',
    status: 'online',
    notice: '',
    position: 'left',
    theme: undefined,
    open: true,
    skipRegistration: false,
    primary: '',
    primaryDark: '',
    onPrimary: '',
    onPrimaryDark: '',
    user: null,
    messages: [],
    simulateAgent: true,
    onSend: fn(),
    onRegister: fn(),
    onOpenChange: fn(),
  },
  render: (args, { globals }) => html`
    <chat-widget
      heading=${args.heading}
      subtitle=${args.subtitle}
      status=${args.status}
      notice=${args.notice}
      position=${args.position}
      theme=${args.theme ?? globals.theme}
      ?open=${args.open}
      ?skip-registration=${args.skipRegistration}
      primary=${args.primary}
      primary-dark=${args.primaryDark}
      on-primary=${args.onPrimary}
      on-primary-dark=${args.onPrimaryDark}
      .user=${args.user}
      .messages=${args.messages}
      @chat-send=${(e: CustomEvent<ChatMessageData>) => {
        args.onSend(e);
        if (args.simulateAgent) fakeBackend(e);
      }}
      @chat-register=${args.onRegister}
      @chat-open-change=${args.onOpenChange}
    ></chat-widget>
  `,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** First visit: the visitor registers, then chats. */
export const Registration: Story = {};

/** A returning visitor with history. Type a message to see the simulated agent reply. */
export const Conversation: Story = {
  args: { user: demoUser, messages: demoMessages, notice: 'Chat started today' },
};

export const Closed: Story = {
  args: { open: false, user: demoUser, messages: demoMessages },
};

/** Messages that arrive while the panel is closed are announced to screen readers. */
export const AnnouncesWhileClosed: Story = {
  args: { ...Closed.args },
  play: async ({ canvasElement }) => {
    const widget = canvasElement.querySelector('chat-widget')!;
    const status = widget.shadowRoot!.querySelector('[role="status"]')!;
    await expect(status.textContent).toBe('');
    widget.addMessage({ id: 'n1', authorId: 'agent-1', author: 'Ana Torres', text: 'Hi', ts: Date.now() });
    await waitFor(() => expect(status.textContent).toBe('New message from Ana Torres. 1 unread.'));
    widget.show();
    await waitFor(() => expect(status.textContent).toBe(''));
  },
};

/** The focus ring of the header buttons contrasts with the brand-colored header. */
export const HeaderFocusRing: Story = {
  args: { ...Conversation.args },
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector('chat-widget')!.shadowRoot!.querySelector('chat-header')!;
    const button = header.querySelector('chat-button')!.shadowRoot!.querySelector('button')!;
    await userEvent.tab();
    button.focus();
    const ring = getComputedStyle(button);
    await expect(ring.outlineStyle).toBe('solid');
    await expect(ring.outlineColor).toBe(getComputedStyle(header).color);
    await expect(ring.outlineColor).not.toBe(getComputedStyle(header).backgroundColor);
  },
};

export const RightSide: Story = {
  args: { position: 'right', user: demoUser, messages: demoMessages },
};

export const NoRegistration: Story = {
  args: { skipRegistration: true, subtitle: 'Ask us anything' },
};

/**
 * Enterprise branding through props. Text on the brand color is derived
 * automatically: white on dark brands, a deep tint on light ones.
 */
export const BrandGreen: Story = {
  args: {
    ...Conversation.args,
    heading: 'Verde Bank',
    primary: '#0b6b4d',
    primaryDark: '#3fbf8f',
  },
};

export const BrandOrange: Story = {
  args: {
    ...Conversation.args,
    heading: 'Naranja Travel',
    primary: '#c2410c',
    primaryDark: '#fdba74',
  },
};

/** A light brand color in light mode gets dark text automatically. */
export const BrandLightColor: Story = {
  args: {
    ...Conversation.args,
    heading: 'Sol Energy',
    primary: '#facc15',
    primaryDark: '#facc15',
  },
};

/** The same branding with plain CSS custom properties instead of props. */
export const BrandWithCss: Story = {
  args: { ...Conversation.args, heading: 'Azul Telecom' },
  render: (args, { globals }) => html`
    <style>
      .azul {
        --chat-primary: #1d4ed8;
        --chat-primary-dark: #93c5fd;
        --chat-radius: 4px;
      }
    </style>
    <chat-widget
      class="azul"
      open
      theme=${args.theme ?? globals.theme}
      heading=${args.heading}
      notice="Styled from a stylesheet, no props"
      .user=${args.user}
      .messages=${args.messages}
      @chat-send=${fakeBackend}
    ></chat-widget>
  `,
};

/** Opens the widget, registers and sends a message, then waits for the agent reply. */
export const EndToEnd: Story = {
  args: { open: false },
  play: async ({ canvasElement, args }) => {
    const widget = canvasElement.querySelector('chat-widget')!;
    const root = widget.shadowRoot!;
    const launcherButton = root.querySelector('chat-launcher')!.shadowRoot!.querySelector('button')!;

    await userEvent.click(launcherButton);
    await expect(widget.open).toBe(true);
    await expect(args.onOpenChange).toHaveBeenCalledOnce();

    const form = root.querySelector('chat-register-form')!;
    const input = (name: string) =>
      form.shadowRoot!.querySelector(`chat-text-field[name="${name}"]`)!.shadowRoot!.querySelector('input')!;
    await userEvent.type(input('name'), 'John Doe');
    await userEvent.type(input('email'), 'john@example.com');
    await userEvent.type(input('phone'), '+1 (555) 123-4567{Enter}');
    await expect(args.onRegister).toHaveBeenCalledOnce();

    const composer = await waitFor(() => {
      const el = root.querySelector('chat-composer');
      expect(el).not.toBeNull();
      return el!;
    });
    await userEvent.type(composer.shadowRoot!.querySelector('textarea')!, 'Where is my order?{Enter}');
    await expect(args.onSend).toHaveBeenCalledOnce();

    await waitFor(() => expect(widget.messages).toHaveLength(2), { timeout: 3000 });
    await expect(widget.messages[0].status).toBe('sent');
    await expect(widget.messages[1].author).toBe('Ana Torres');
  },
};

/** Placeholders and labels can be passed as JSON attributes in plain HTML. */
export const CustomFieldText: Story = {
  render: (args, { globals }) => html`
    <chat-widget
      open
      theme=${args.theme ?? globals.theme}
      heading="Acme Support"
      placeholders='{"name": "Jane Smith", "email": "jane@acme.com", "phone": "+1 (555) 987-6543"}'
      labels='{"phone": "Mobile number"}'
      @chat-register=${args.onRegister}
    ></chat-widget>
  `,
  play: async ({ canvasElement }) => {
    const form = canvasElement.querySelector('chat-widget')!.shadowRoot!.querySelector('chat-register-form')!;
    const field = (name: string) => form.shadowRoot!.querySelector(`chat-text-field[name="${name}"]`)!;
    await waitFor(() =>
      expect(field('name').shadowRoot!.querySelector('input')!.placeholder).toBe('Jane Smith'),
    );
    await expect(field('phone').shadowRoot!.querySelector('label')!.textContent).toBe('Mobile number');
  },
};

/**
 * `registerHandler` lets your server create the session first. The form shows
 * "Starting…" while it runs, and any thrown error is shown on the form.
 * This one rejects the email `taken@example.com`.
 */
export const AsyncRegistration: Story = {
  render: (args, { globals }) => html`
    <chat-widget
      open
      theme=${args.theme ?? globals.theme}
      heading=${args.heading}
      .registerHandler=${async (values: { name: string; email: string; phone: string }) => {
        await new Promise((r) => setTimeout(r, 600));
        if (values.email === 'taken@example.com') throw new Error('That email already has an open chat.');
        return { id: 'server-assigned-id', ...values };
      }}
      @chat-register=${args.onRegister}
    ></chat-widget>
  `,
  play: async ({ canvasElement, args }) => {
    const widget = canvasElement.querySelector('chat-widget')!;
    const form = widget.shadowRoot!.querySelector('chat-register-form')!;
    const input = (name: string) =>
      form.shadowRoot!.querySelector(`chat-text-field[name="${name}"]`)!.shadowRoot!.querySelector('input')!;
    await userEvent.type(input('name'), 'John Doe');
    await userEvent.type(input('email'), 'taken@example.com');
    await userEvent.type(input('phone'), '+1 (555) 123-4567{Enter}');
    await waitFor(() => expect(form.error).toBe('That email already has an open chat.'), { timeout: 3000 });
    await expect(args.onRegister).not.toHaveBeenCalled();

    await userEvent.type(input('email'), '{Control>}a{/Control}john@example.com{Enter}');
    await waitFor(() => expect(widget.user?.id).toBe('server-assigned-id'), { timeout: 3000 });
    await expect(args.onRegister).toHaveBeenCalledOnce();
  },
};

/** Set `typing` to show who is typing on the other side. */
export const AgentTyping: Story = {
  args: { ...Conversation.args },
  render: (args, { globals }) => html`
    <chat-widget
      open
      theme=${args.theme ?? globals.theme}
      heading=${args.heading}
      typing="Ana"
      .user=${args.user}
      .messages=${args.messages}
    ></chat-widget>
  `,
};

/** Every text, so TypeScript flags this story when a new one is added. */
const spanish: ChatStrings = {
  heading: 'Soporte',
  subtitle: 'Solemos responder en unos minutos',
  online: 'En línea',
  away: 'Ausente',
  offline: 'Desconectado',
  registerHeading: '¡Hola! Cuéntanos quién eres',
  registerLede: 'Usaremos estos datos para responderte.',
  registerSubmit: 'Empezar a chatear',
  registerBusy: 'Iniciando…',
  registerFailed: 'No se pudo iniciar el chat.',
  nameLabel: 'Nombre',
  namePlaceholder: 'Juan Pérez',
  nameTooShort: 'Escribe tu nombre (al menos 2 caracteres).',
  emailLabel: 'Correo electrónico',
  emailPlaceholder: 'juan@example.com',
  emailInvalid: 'Escribe un correo válido, como nombre@example.com.',
  phoneLabel: 'Teléfono',
  phonePlaceholder: '+34 612 345 678',
  phoneRequired: 'Escribe tu teléfono.',
  phoneCharacters: 'Usa dígitos, espacios y un + inicial opcional.',
  phoneLength: 'Los teléfonos tienen entre 7 y 15 dígitos.',
  placeholder: 'Escribe un mensaje…',
  sending: 'enviando',
  sent: 'enviado',
  seen: 'visto',
  failed: 'no enviado',
  typing: (name) => (name ? `${name} está escribiendo` : 'Escribiendo'),
  today: 'Hoy',
  yesterday: 'Ayer',
  openChat: 'Abrir chat',
  openChatUnread: (unread, shown) => `Abrir chat, ${shown} ${unread === 1 ? 'mensaje' : 'mensajes'} sin leer`,
  closeChat: 'Cerrar chat',
  minimizeChat: 'Minimizar chat',
  editDetails: 'Cambiar tus datos',
  messages: 'Mensajes',
  message: 'Mensaje',
  send: 'Enviar',
  you: 'Tú:',
  newMessage: (author, unread) => `Nuevo mensaje de ${author}. ${unread} sin leer.`,
};

/** Set `strings` to translate the chat, and `locale` for the times. */
export const Translated: Story = {
  render: (args, { globals }) => html`
    <chat-widget
      open
      theme=${args.theme ?? globals.theme}
      locale="es-ES"
      .strings=${spanish}
      @chat-register=${args.onRegister}
    ></chat-widget>
  `,
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector('chat-widget')!.shadowRoot!;
    const form = root.querySelector('chat-register-form')!.shadowRoot!;
    await expect(form.querySelector('h2')!.textContent).toBe(spanish.registerHeading);
    await userEvent.click(form.querySelector('chat-button')!.shadowRoot!.querySelector('button')!);
    const name = form.querySelector('chat-text-field[name="name"]')!.shadowRoot!;
    await waitFor(() => expect(name.textContent).toContain(spanish.nameTooShort));
    await expect(name.querySelector('label')!.textContent).toBe(spanish.nameLabel);
    await expect(root.querySelector('chat-header')!.shadowRoot!.textContent).toContain(spanish.online);
  },
};

export const TranslatedConversation: Story = {
  render: (args, { globals }) => html`
    <chat-widget
      open
      theme=${args.theme ?? globals.theme}
      locale="es-ES"
      typing="Ana"
      .strings=${spanish}
      .user=${demoUser}
      .messages=${[
        { id: 'm1', authorId: demoUser.id, author: demoUser.name, text: 'Hola', ts: new Date(2026, 9, 5, 15, 30).getTime(), status: 'seen' },
      ]}
    ></chat-widget>
  `,
  play: async ({ canvasElement }) => {
    const widget = canvasElement.querySelector('chat-widget')!;
    const root = widget.shadowRoot!;
    const message = root.querySelector('chat-thread')!.shadowRoot!.querySelector('chat-message')!.shadowRoot!;
    await expect(message.querySelector('.sr')!.textContent).toBe('Tú:');
    await expect(message.querySelector('.meta')!.textContent!.trim()).toBe('15:30 · visto');
    await expect(root.querySelector('chat-typing-indicator')!.shadowRoot!.textContent).toContain('Ana está escribiendo');
    const composer = root.querySelector('chat-composer')!.shadowRoot!;
    await expect(composer.querySelector('textarea')!.placeholder).toBe(spanish.placeholder);

    widget.hide();
    await widget.updateComplete;
    widget.addMessage({ id: 'n1', authorId: 'agent-1', author: 'Ana', text: 'Hola', ts: Date.now() });
    const launcher = root.querySelector('chat-launcher')!.shadowRoot!.querySelector('button')!;
    await waitFor(() => expect(launcher.getAttribute('aria-label')).toBe('Abrir chat, 1 mensaje sin leer'));
    await expect(root.querySelector('[role="status"]')!.textContent).toBe('Nuevo mensaje de Ana. 1 sin leer.');
    widget.show();
  },
};
