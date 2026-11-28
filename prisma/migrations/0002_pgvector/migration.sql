-- ScholarLens pgvector extension, HNSW index, and Row-Level Security (RLS)
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE paper_chunks
  ADD COLUMN IF NOT EXISTS embedding vector(768);

-- HNSW cosine distance index for low-latency semantic retrieval
CREATE INDEX IF NOT EXISTS paper_chunks_embedding_hnsw
  ON paper_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS paper_chunks_ws_paper_idx
  ON paper_chunks (workspace_id, paper_id);

-- Defence-in-depth Row-Level Security (activated when app.workspace_id is set)
ALTER TABLE papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE chats ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'papers_ws_isolation') THEN
    CREATE POLICY papers_ws_isolation ON papers
      USING (
        current_setting('app.workspace_id', true) IS NULL
        OR current_setting('app.workspace_id', true) = ''
        OR workspace_id = current_setting('app.workspace_id', true)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'chunks_ws_isolation') THEN
    CREATE POLICY chunks_ws_isolation ON paper_chunks
      USING (
        current_setting('app.workspace_id', true) IS NULL
        OR current_setting('app.workspace_id', true) = ''
        OR workspace_id = current_setting('app.workspace_id', true)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'chats_ws_isolation') THEN
    CREATE POLICY chats_ws_isolation ON chats
      USING (
        current_setting('app.workspace_id', true) IS NULL
        OR current_setting('app.workspace_id', true) = ''
        OR workspace_id = current_setting('app.workspace_id', true)
      );
  END IF;
END $$;
