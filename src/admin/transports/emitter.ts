import type { TransportEvents } from '../types.js';

/** Tiny typed event emitter shared by transports. */
export class Emitter {
  private listeners = new Map<keyof TransportEvents, Set<(...args: any[]) => void>>();

  on<K extends keyof TransportEvents>(type: K, listener: TransportEvents[K]) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
    return () => void this.listeners.get(type)!.delete(listener);
  }

  emit<K extends keyof TransportEvents>(type: K, ...args: Parameters<TransportEvents[K]>) {
    this.listeners.get(type)?.forEach((listener) => listener(...args));
  }
}
