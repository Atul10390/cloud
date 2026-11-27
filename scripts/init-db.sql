-- Commonboard Database Schema
-- Compatible with PostgreSQL 13+ (Render PostgreSQL)

CREATE TABLE IF NOT EXISTS boards (
  board_id VARCHAR(64) PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  epoch VARCHAR(64) NOT NULL,
  elements JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_clear_id VARCHAR(64),
  summary_after BIGINT DEFAULT 0,
  summary TEXT,
  summary_revision INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for ordering / querying boards by last modification time
CREATE INDEX IF NOT EXISTS idx_boards_updated_at ON boards (updated_at);
