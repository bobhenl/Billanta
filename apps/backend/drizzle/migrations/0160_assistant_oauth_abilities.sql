-- AI assistants over OAuth (MCP authorization spec) and the company's opt-in
-- extended assistant abilities.
--
-- oauth_clients.dynamic: an app that registered itself (RFC 7591, POST
-- /api/v1/oauth/register), i.e. an AI assistant such as Claude or Cursor.
-- Its tokens work on the MCP endpoint only and only while the person who
-- connected it is still an owner or admin of the company
-- (find_active_oauth_access_token_by_hash in rls-policies.sql).
--
-- tenants.assistant_prefs: which extra abilities an owner or admin granted
-- to AI assistants (src/mcp/assistant-abilities.ts) and, optionally, the
-- contacts they are limited to. Empty = the default, safe set of tools.
-- A column on tenants, so the existing tenant RLS policy covers it.
ALTER TABLE "oauth_clients" ADD COLUMN IF NOT EXISTS "dynamic" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "assistant_prefs" jsonb DEFAULT '{}'::jsonb NOT NULL;
