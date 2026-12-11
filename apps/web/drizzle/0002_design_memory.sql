CREATE TABLE IF NOT EXISTS "brand_kits" (
  "id" text PRIMARY KEY NOT NULL,
  "ownerId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "primaryHex" text NOT NULL,
  "secondaryHex" text,
  "canvasHex" text,
  "mode" text DEFAULT 'light' NOT NULL,
  "headingFont" text DEFAULT 'Inter' NOT NULL,
  "bodyFont" text DEFAULT 'Inter' NOT NULL,
  "logoAssetId" text,
  "tokensJson" jsonb NOT NULL,
  "createdAt" bigint NOT NULL,
  "updatedAt" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "brand_kits_owner_idx" ON "brand_kits" ("ownerId");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "taste_profiles" (
  "id" text PRIMARY KEY NOT NULL,
  "ownerId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "sourceKind" text NOT NULL,
  "isDefault" boolean DEFAULT false NOT NULL,
  "profileJson" jsonb NOT NULL,
  "createdAt" bigint NOT NULL,
  "updatedAt" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "taste_profiles_owner_idx" ON "taste_profiles" ("ownerId");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_design_preferences" (
  "userId" text PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "defaultProfileId" text REFERENCES "taste_profiles"("id") ON DELETE SET NULL,
  "confirmedRules" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "pendingSignals" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "projectProfiles" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updatedAt" bigint NOT NULL
);
