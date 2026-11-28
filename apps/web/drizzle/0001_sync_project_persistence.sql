-- The database was originally introspected and later updated with `drizzle-kit push`,
-- so deployed environments may contain only part of this schema. Keep this
-- migration additive and repeatable to repair those partially-pushed databases.
CREATE TABLE IF NOT EXISTS "allowlist" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"notes" text,
	"addedBy" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "allowlist_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"name" text NOT NULL,
	"keyPrefix" text NOT NULL,
	"keyHash" text NOT NULL,
	"scopes" jsonb DEFAULT '["read","propose"]'::jsonb NOT NULL,
	"projectIds" jsonb DEFAULT 'null'::jsonb,
	"lastUsedAt" timestamp,
	"expiresAt" timestamp,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_keyHash_unique" UNIQUE("keyHash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_auth_codes" (
	"codeHash" text PRIMARY KEY NOT NULL,
	"clientId" text NOT NULL,
	"userId" text NOT NULL,
	"redirectUri" text NOT NULL,
	"scopes" jsonb NOT NULL,
	"projectIds" jsonb DEFAULT 'null'::jsonb,
	"codeChallenge" text NOT NULL,
	"codeChallengeMethod" text DEFAULT 'S256' NOT NULL,
	"resource" text,
	"expiresAt" timestamp NOT NULL,
	"usedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_clients" (
	"id" text PRIMARY KEY NOT NULL,
	"clientName" text NOT NULL,
	"clientUri" text,
	"redirectUris" jsonb NOT NULL,
	"grantTypes" jsonb DEFAULT '["authorization_code","refresh_token"]'::jsonb NOT NULL,
	"responseTypes" jsonb DEFAULT '["code"]'::jsonb NOT NULL,
	"tokenEndpointAuthMethod" text DEFAULT 'none' NOT NULL,
	"clientSecretHash" text,
	"scope" text DEFAULT 'read propose' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"clientId" text NOT NULL,
	"clientName" text NOT NULL,
	"userId" text NOT NULL,
	"accessTokenHash" text NOT NULL,
	"refreshTokenHash" text,
	"scopes" jsonb NOT NULL,
	"projectIds" jsonb DEFAULT 'null'::jsonb,
	"resource" text,
	"expiresAt" timestamp NOT NULL,
	"refreshExpiresAt" timestamp,
	"lastUsedAt" timestamp,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_tokens_accessTokenHash_unique" UNIQUE("accessTokenHash"),
	CONSTRAINT "oauth_tokens_refreshTokenHash_unique" UNIQUE("refreshTokenHash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_commits" (
	"id" text PRIMARY KEY NOT NULL,
	"projectId" text NOT NULL,
	"parentCommitId" text,
	"authorId" text,
	"authorName" text NOT NULL,
	"message" text NOT NULL,
	"slides" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transitions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prototypeLayout" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"createdAt" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_suggestions" (
	"id" text PRIMARY KEY NOT NULL,
	"projectId" text NOT NULL,
	"authorId" text,
	"authorName" text DEFAULT 'Collaborator' NOT NULL,
	"slides" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transitions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prototypeLayout" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"parentUpdatedAt" bigint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"createdAt" bigint NOT NULL,
	"updatedAt" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pull_request_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"prId" text NOT NULL,
	"slideId" text NOT NULL,
	"elementId" text,
	"x" double precision,
	"y" double precision,
	"authorId" text,
	"authorName" text NOT NULL,
	"content" text NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"createdAt" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pull_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"sourceProjectId" text NOT NULL,
	"targetProjectId" text NOT NULL,
	"sourceCommitId" text NOT NULL,
	"targetCommitId" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"createdAt" bigint NOT NULL,
	"updatedAt" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "tokenQuota" bigint DEFAULT 100000 NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "tokenBalance" bigint DEFAULT 100000 NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "encryptedOpenAIKey" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "encryptedAnthropicKey" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "encryptedElevenLabsKey" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "playbackSettings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "captions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "revision" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "forkedFromId" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "headCommitId" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oauth_auth_codes" ADD CONSTRAINT "oauth_auth_codes_clientId_oauth_clients_id_fk" FOREIGN KEY ("clientId") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oauth_auth_codes" ADD CONSTRAINT "oauth_auth_codes_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_clientId_oauth_clients_id_fk" FOREIGN KEY ("clientId") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_commits" ADD CONSTRAINT "project_commits_projectId_projects_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_commits" ADD CONSTRAINT "project_commits_authorId_user_id_fk" FOREIGN KEY ("authorId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "project_suggestions" ADD CONSTRAINT "project_suggestions_projectId_projects_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_request_comments" ADD CONSTRAINT "pull_request_comments_prId_pull_requests_id_fk" FOREIGN KEY ("prId") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_request_comments" ADD CONSTRAINT "pull_request_comments_authorId_user_id_fk" FOREIGN KEY ("authorId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_requests" ADD CONSTRAINT "pull_requests_sourceProjectId_projects_id_fk" FOREIGN KEY ("sourceProjectId") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_requests" ADD CONSTRAINT "pull_requests_targetProjectId_projects_id_fk" FOREIGN KEY ("targetProjectId") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_requests" ADD CONSTRAINT "pull_requests_sourceCommitId_project_commits_id_fk" FOREIGN KEY ("sourceCommitId") REFERENCES "public"."project_commits"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pull_requests" ADD CONSTRAINT "pull_requests_targetCommitId_project_commits_id_fk" FOREIGN KEY ("targetCommitId") REFERENCES "public"."project_commits"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
