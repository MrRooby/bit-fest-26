/**
 * Zapytania do `/api/assistant/*`. Status przez wspólny klient i TanStack Query;
 * `/ask` przez własny `fetch`, bo potrzebny jest nagłówek `Retry-After` (429, 503).
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { ApiError, buildUrl, errorMessage } from '@/api/client';
import { useApi } from '@/api/useApi';
import { parseRetryAfter } from '@/modules/camera/upload';
import { useSettings } from '@/settings/SettingsProvider';

import { ASK_TIMEOUT_MS, classifyAskError, type AskFailure } from './logic';
import type { AskRequest, AskResponse, AssistantStatus } from './types';

export const assistantKeys = {
  all: ['assistant'] as const,
  status: (serverUrl: string | null) => ['assistant', 'status', serverUrl] as const,
};

/** Status asystenta. Serwer bez routera asystenta (404) = asystent wyłączony. */
export function useAssistantStatus() {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: assistantKeys.status(settings.serverUrl),
    queryFn: async (): Promise<AssistantStatus> => {
      try {
        return await api<AssistantStatus>('/api/assistant/status');
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { enabled: false, provider_type: 'cloud', max_question_chars: 0 };
        }
        throw error;
      }
    },
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 60_000,
    retry: 1,
  });
}

/** Błąd `/ask` z gotową reakcją dla GUI. */
export class AskError extends Error {
  readonly failure: AskFailure;

  constructor(failure: AskFailure) {
    super(failure.text);
    this.name = 'AskError';
    this.failure = failure;
  }
}

export async function askAssistant(
  serverUrl: string,
  username: string | null,
  body: AskRequest,
  signal?: AbortSignal,
): Promise<AskResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ASK_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', onAbort);

  const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
  if (username) headers['X-User'] = username;

  let response: Response;
  try {
    response = await fetch(buildUrl(serverUrl, '/api/assistant/ask'), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new AskError(classifyAskError({ status: null, code: null, message: null, retryAfterSec: null, timedOut }));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const { message, code } = errorMessage(data);
    throw new AskError(
      classifyAskError({
        status: response.status,
        code,
        message,
        retryAfterSec: parseRetryAfter(response.headers.get('Retry-After')) ?? null,
      }),
    );
  }
  const answer = data as Partial<AskResponse> | null;
  return {
    answer: typeof answer?.answer === 'string' ? answer.answer : '',
    sources: Array.isArray(answer?.sources) ? answer.sources : [],
    warnings: Array.isArray(answer?.warnings) ? answer.warnings : [],
    model: typeof answer?.model === 'string' ? answer.model : '',
  };
}

type AskVariables = { request: AskRequest; signal: AbortSignal };

export function useAskAssistant() {
  const { settings } = useSettings();
  const { serverUrl, username } = settings;
  const mutationFn = useCallback(
    ({ request, signal }: AskVariables) => {
      if (!serverUrl) return Promise.reject(new Error('Nie wybrano serwera.'));
      return askAssistant(serverUrl, username, request, signal);
    },
    [serverUrl, username],
  );
  return useMutation({ mutationKey: ['assistant', 'ask'], mutationFn });
}
