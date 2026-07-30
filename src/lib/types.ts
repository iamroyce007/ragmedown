export interface Bot {
  id: string;
  name: string;
  system_prompt: string;
  welcome_message: string;
  primary_color: string;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  bot_id: string;
  filename: string;
  mime_type: string;
  status: "pending" | "processing" | "ready" | "error";
  char_count: number;
  chunk_count: number;
  error: string | null;
  created_at: string;
}

export interface ScoredChunk {
  id: string;
  documentId: string;
  content: string;
  score: number;
  filename?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
