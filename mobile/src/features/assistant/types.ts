/** Typy asystenta Q&A (docs/llm/api_contract.md, backend/app/modules/assistant/schemas.py). */

export type AssistantStatus = {
  enabled: boolean;
  provider_type: 'cloud' | 'local';
  max_question_chars: number;
  knowledge_index?: Record<string, unknown> | null;
};

export type ScanContext = {
  device_id?: number | null;
  device_name?: string | null;
  part_numbers?: string[];
  summary?: string | null;
};

export type ChatRole = 'user' | 'assistant';

export type HistoryTurn = { role: ChatRole; content: string };

export type SourceType = 'component' | 'device' | 'instruction' | 'inventory_item';

export type AssistantSource = {
  type: SourceType;
  id: number;
  title: string;
  url: string | null;
};

export type AskRequest = {
  question: string;
  component_id?: number | null;
  device_id?: number | null;
  scan_context?: ScanContext | null;
  include_inventory?: boolean;
  history: HistoryTurn[];
};

export type AskResponse = {
  answer: string;
  sources: AssistantSource[];
  warnings: string[];
  model: string;
};

/** Wiadomość w pamięci ekranu (bez zapisu na serwerze). */
export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  /** Powitanie kaczki: tylko lokalne, nie trafia do historii dla modelu. */
  welcome?: boolean;
  /** Pytanie, na które nie przyszła odpowiedź. */
  failed?: boolean;
  sources?: AssistantSource[];
  warnings?: string[];
};
