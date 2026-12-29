import type { Db } from './index.js'

export async function migrate(db: Db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      id int PRIMARY KEY DEFAULT 1 CHECK (id=1), open_registration boolean NOT NULL DEFAULT true,
      signup_bonus_credits int NOT NULL DEFAULT 200 CHECK (signup_bonus_credits>=0),
      ttl_days int NOT NULL DEFAULT 30 CHECK (ttl_days>=1), mask_private_prompts boolean NOT NULL DEFAULT true,
      storage_driver text NOT NULL DEFAULT 'local' CHECK (storage_driver IN ('local','s3')),
      local_storage_path text NOT NULL DEFAULT './data/storage', s3_endpoint text NOT NULL DEFAULT '',
      s3_region text NOT NULL DEFAULT 'us-east-1', s3_bucket text NOT NULL DEFAULT '',
      s3_access_key_id text NOT NULL DEFAULT '', s3_secret_encrypted text, s3_public_base_url text NOT NULL DEFAULT '',
      s3_force_path_style boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS users (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL CHECK (email=lower(email)),
      password_hash text NOT NULL, display_name text NOT NULL, role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
      credits int NOT NULL DEFAULT 0 CHECK (credits>=0), mcp_default_model text NOT NULL DEFAULT 'gpt-image-2',
      mcp_return_mode text NOT NULL DEFAULT 'url' CHECK (mcp_return_mode IN ('url','preview')),
      disabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
      expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), ip text, user_agent text
    );
    CREATE TABLE IF NOT EXISTS system_channels (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, family text NOT NULL CHECK (family IN ('gemini','openai')),
      kind text NOT NULL, base_url text NOT NULL, api_key_encrypted text, masked_key text NOT NULL DEFAULT '',
      is_demo boolean NOT NULL DEFAULT false, enabled boolean NOT NULL DEFAULT true, models jsonb NOT NULL,
      auth_mode text NOT NULL DEFAULT 'api_key', vertex_project text NOT NULL DEFAULT '',
      vertex_location text NOT NULL DEFAULT 'global', latency_ms int, last_tested_at timestamptz,
      last_used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS model_pricing (
      model_id text PRIMARY KEY, family text NOT NULL, name text NOT NULL, price int NOT NULL CHECK (price>=0),
      enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS user_channels (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
      name text NOT NULL, kind text NOT NULL, base_url text NOT NULL, api_key_encrypted text NOT NULL,
      masked_key text NOT NULL, families jsonb NOT NULL, custom_models jsonb NOT NULL DEFAULT '[]',
      auth_mode text NOT NULL DEFAULT 'api_key', vertex_project text NOT NULL DEFAULT '',
      vertex_location text NOT NULL DEFAULT 'global', latency_ms int, last_tested_at timestamptz,
      last_used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS assets (
      id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, root_id text NOT NULL, parent_id text,
      title text NOT NULL, op text NOT NULL, source text NOT NULL, agent_name text, family text NOT NULL,
      model text NOT NULL, storage_driver text NOT NULL, orig_key text UNIQUE NOT NULL, thumb_key text UNIQUE NOT NULL,
      mime_type text NOT NULL, ratio text NOT NULL, favorite boolean NOT NULL DEFAULT false,
      channel_tier text NOT NULL, channel_id text, cost int NOT NULL, params_summary text NOT NULL,
      params_json jsonb NOT NULL DEFAULT '{}', prompt text NOT NULL, thought_signature text,
      is_demo boolean NOT NULL DEFAULT false, deleted_at timestamptz, expires_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX IF NOT EXISTS gallery ON assets(user_id,root_id,created_at) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS ttl ON assets(expires_at) WHERE deleted_at IS NULL AND NOT favorite;
    CREATE TABLE IF NOT EXISTS personal_access_tokens (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
      name text NOT NULL, token_prefix text NOT NULL, token_hash text UNIQUE NOT NULL, expires_at timestamptz,
      last_used_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS credit_ledger (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES users, label text NOT NULL,
      model text, via text NOT NULL, channel text NOT NULL, delta int NOT NULL, balance_after int NOT NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE TABLE IF NOT EXISTS redeem_codes (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE NOT NULL CHECK (code=upper(code)),
      credits int NOT NULL CHECK (credits>0), max_uses int NOT NULL DEFAULT 1 CHECK (max_uses>0),
      used_count int NOT NULL DEFAULT 0 CHECK (used_count BETWEEN 0 AND max_uses), note text,
      expires_at timestamptz, created_by text REFERENCES users, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS redeem_code_usages (
      code_id text REFERENCES redeem_codes, user_id text REFERENCES users, used_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(code_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS generation_logs (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES users, source text NOT NULL,
      agent_name text, op text NOT NULL, family text NOT NULL, model text NOT NULL, channel_tier text NOT NULL,
      latency_ms int NOT NULL, status text NOT NULL, credits_charged int NOT NULL, prompt text NOT NULL,
      error_message text, asset_id text REFERENCES assets, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id text PRIMARY KEY DEFAULT gen_random_uuid(), user_id text REFERENCES users, action text NOT NULL,
      target text, detail text NOT NULL DEFAULT '', ip text, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX IF NOT EXISTS generation_history ON generation_logs(user_id,created_at);
    CREATE INDEX IF NOT EXISTS audit_history ON audit_logs(user_id,created_at);
    CREATE INDEX IF NOT EXISTS ledger_history ON credit_ledger(user_id,created_at);
    ALTER TABLE system_channels ADD COLUMN IF NOT EXISTS auth_mode text NOT NULL DEFAULT 'api_key';
    ALTER TABLE system_channels ADD COLUMN IF NOT EXISTS vertex_project text NOT NULL DEFAULT '';
    ALTER TABLE system_channels ADD COLUMN IF NOT EXISTS vertex_location text NOT NULL DEFAULT 'global';
    ALTER TABLE system_channels ADD COLUMN IF NOT EXISTS last_used_at timestamptz;
    ALTER TABLE user_channels ADD COLUMN IF NOT EXISTS auth_mode text NOT NULL DEFAULT 'api_key';
    ALTER TABLE user_channels ADD COLUMN IF NOT EXISTS vertex_project text NOT NULL DEFAULT '';
    ALTER TABLE user_channels ADD COLUMN IF NOT EXISTS vertex_location text NOT NULL DEFAULT 'global';
    ALTER TABLE user_channels ADD COLUMN IF NOT EXISTS last_used_at timestamptz;
    INSERT INTO model_pricing(model_id,family,name,price) VALUES
      ('gemini-3-pro-image-preview','gemini','Gemini 3 Pro Image',14),
      ('gemini-nano-banana-3','gemini','Nano Banana 3',10),
      ('gemini-3.1-flash-image','gemini','Gemini 3.1 Flash Image',8),
      ('gemini-2.5-flash-image','gemini','Gemini 2.5 Flash Image',6),
      ('gpt-image-2.6','openai','GPT Image 2.6',22),
      ('gpt-image-2.5','openai','GPT Image 2.5',20),
      ('gpt-image-2','openai','GPT Image 2',18)
      ON CONFLICT (model_id) DO NOTHING;
    DELETE FROM model_pricing WHERE model_id IN ('gpt-image-1','gpt-image-1.5');
    UPDATE system_channels SET models = COALESCE((SELECT jsonb_agg(value ORDER BY ord) FROM jsonb_array_elements_text(models) WITH ORDINALITY AS item(value,ord) WHERE value NOT IN ('gpt-image-1','gpt-image-1.5')), '[]'::jsonb) WHERE family='openai';
    UPDATE system_channels SET models = (SELECT jsonb_agg(DISTINCT value ORDER BY value) FROM jsonb_array_elements_text(COALESCE(models,'[]'::jsonb) || '["gpt-image-2","gpt-image-2.5","gpt-image-2.6"]'::jsonb) AS item(value)) WHERE id='sys_openai';
    UPDATE users SET mcp_default_model='gpt-image-2' WHERE mcp_default_model IN ('gpt-image-1','gpt-image-1.5');
  `)
}
