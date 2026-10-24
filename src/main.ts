import './components/index.js';
import type { ChatMessageData } from './components/index.js';

// Demo wiring: replace with your real transport (WebSocket, REST, etc.).
const widget = document.querySelector('chat-widget')!;

widget.addEventListener('chat-send', (e) => {
  const message = (e as CustomEvent<ChatMessageData>).detail;
  setTimeout(() => widget.updateMessage(message.id, { status: 'sent' }), 400);
  setTimeout(
    () =>
      widget.addMessage({
        id: crypto.randomUUID(),
        authorId: 'agent-1',
        author: 'Ana Torres',
        text: 'Thanks! An agent will be with you shortly.',
        ts: Date.now(),
      }),
    1500,
  );
});
