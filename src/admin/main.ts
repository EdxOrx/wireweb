import { MockAdminTransport } from './index.js';

// Demo page: runs on the in-memory transport. In your app, assign your own
// AdminTransport implementation instead.
const app = document.querySelector('admin-app')!;
app.transport = new MockAdminTransport();

const hint = document.createElement('div');
hint.slot = 'login-hint';
hint.textContent = 'Demo: sample chats, no backend. Any name and key work.';
app.append(hint);

// Show the unread count in the browser tab.
const title = document.title;
app.addEventListener('admin-unread-change', ((e: CustomEvent<{ count: number }>) => {
  document.title = e.detail.count ? `(${e.detail.count}) ${title}` : title;
}) as EventListener);
