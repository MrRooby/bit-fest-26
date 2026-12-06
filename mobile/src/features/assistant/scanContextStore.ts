/**
 * Lekki bufor w pamięci do przekazania pełnego kontekstu skanu VLM ze skanera do czatu AI Kaczki
 * (zarówno mobilnego `/duck-chat`, jak i PC `DeskState`), bez ucinania długich list w parametrach URL.
 */
import type { DuckChatContext } from './types';

let pendingScanContext: DuckChatContext | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribePendingScanContext(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPendingScanContext(ctx: DuckChatContext | null): void {
  pendingScanContext = ctx;
  notify();
}

export function getPendingScanContext(): DuckChatContext | null {
  return pendingScanContext;
}

export function consumePendingScanContext(): DuckChatContext | null {
  const ctx = pendingScanContext;
  pendingScanContext = null;
  notify();
  return ctx;
}

export function clearPendingScanContext(): void {
  if (pendingScanContext === null) return;
  pendingScanContext = null;
  notify();
}
