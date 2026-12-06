/** Typy odpowiedzi backendu (docs/backend/endpoints.md). */

export type Page<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

export type ServerInfo = {
  name: string;
  version: string;
};

export type UserSummary = {
  username: string;
  points: number;
  level: number;
  avatar_url?: string | null;
};

export type Me = UserSummary & {
  id: number;
  email: string;
  created_at: string;
};
