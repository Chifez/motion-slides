import { pgTable, text, timestamp, boolean, jsonb, bigint, doublePrecision, index } from 'drizzle-orm/pg-core'
import type { DesignDirection } from '../agent/design/directions'
import type { PreferenceSignal } from '../agent/design/preference-signals'

// ─────────────────────────────────────────────
// Authentication Tables (Better-auth)
// ─────────────────────────────────────────────

export const DEFAULT_TOKEN_QUOTA = Number(process.env.DEFAULT_TOKEN_QUOTA || 100000)

export const user = pgTable('user', {
  id:            text('id').primaryKey(),
  name:          text('name').notNull(),
  email:         text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull(),
  image:         text('image'),
  tokenQuota:    bigint('tokenQuota', { mode: 'number' }).notNull().default(DEFAULT_TOKEN_QUOTA),
  tokenBalance:  bigint('tokenBalance', { mode: 'number' }).notNull().default(DEFAULT_TOKEN_QUOTA),
  encryptedOpenAIKey: text('encryptedOpenAIKey'),
  encryptedAnthropicKey: text('encryptedAnthropicKey'),
  encryptedElevenLabsKey: text('encryptedElevenLabsKey'),
  createdAt:     timestamp('createdAt').notNull(),
  updatedAt:     timestamp('updatedAt').notNull(),
})

export const session = pgTable('session', {
  id:        text('id').primaryKey(),
  expiresAt: timestamp('expiresAt').notNull(),
  token:     text('token').notNull().unique(),
  createdAt: timestamp('createdAt').notNull(),
  updatedAt: timestamp('updatedAt').notNull(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId:    text('userId').notNull().references(() => user.id),
})

export const account = pgTable('account', {
  id:                    text('id').primaryKey(),
  accountId:             text('accountId').notNull(),
  providerId:            text('providerId').notNull(),
  userId:                text('userId').notNull().references(() => user.id),
  accessToken:           text('accessToken'),
  refreshToken:          text('refreshToken'),
  idToken:               text('idToken'),
  accessTokenExpiresAt:  timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
  scope:                 text('scope'),
  password:              text('password'),
  createdAt:             timestamp('createdAt').notNull(),
  updatedAt:             timestamp('updatedAt').notNull(),
})

export const verification = pgTable('verification', {
  id:        text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value:     text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').notNull(),
  updatedAt: timestamp('updatedAt').notNull(),
})

// ─────────────────────────────────────────────
// Project Persistence
// ─────────────────────────────────────────────

export const projects = pgTable('projects', {
  id:              text('id').primaryKey(), // UUID
  ownerId:         text('ownerId').notNull().references(() => user.id),
  name:            text('name').notNull(),
  description:     text('description').notNull().default(''),
  slides:          jsonb('slides').notNull().default([]),
  transitions:     jsonb('transitions').notNull().default([]),
  prototypeLayout: jsonb('prototypeLayout').notNull().default({}),
  playbackSettings: jsonb('playbackSettings').notNull().default({}),
  captions:        jsonb('captions').notNull().default([]),
  shareKey:        text('shareKey').notNull(),
  visibility:      text('visibility').notNull().default('private'), // 'private' | 'link-shared' | 'collaborative' | 'public'
  createdAt:       bigint('createdAt', { mode: 'number' }).notNull(), // Epoch ms
  updatedAt:       bigint('updatedAt', { mode: 'number' }).notNull(), // Epoch ms
  revision:        bigint('revision', { mode: 'number' }).notNull().default(1),
  forkedFromId:    text('forkedFromId'), // Parent project if this is a fork/branch
  headCommitId:    text('headCommitId'), // Active head commit hash
})

export const brandKits = pgTable('brand_kits', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  primaryHex: text('primaryHex').notNull(),
  secondaryHex: text('secondaryHex'),
  canvasHex: text('canvasHex'),
  mode: text('mode').notNull().default('light'),
  headingFont: text('headingFont').notNull().default('Inter'),
  bodyFont: text('bodyFont').notNull().default('Inter'),
  logoAssetId: text('logoAssetId'),
  tokensJson: jsonb('tokensJson').$type<DesignDirection>().notNull(),
  createdAt: bigint('createdAt', { mode: 'number' }).notNull(),
  updatedAt: bigint('updatedAt', { mode: 'number' }).notNull(),
}, table => [index('brand_kits_owner_idx').on(table.ownerId)])

export const tasteProfiles = pgTable('taste_profiles', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sourceKind: text('sourceKind').notNull(),
  isDefault: boolean('isDefault').notNull().default(false),
  profileJson: jsonb('profileJson').$type<Record<string, unknown>>().notNull(),
  createdAt: bigint('createdAt', { mode: 'number' }).notNull(),
  updatedAt: bigint('updatedAt', { mode: 'number' }).notNull(),
}, table => [index('taste_profiles_owner_idx').on(table.ownerId)])

export const userDesignPreferences = pgTable('user_design_preferences', {
  userId: text('userId').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  defaultProfileId: text('defaultProfileId').references(() => tasteProfiles.id, { onDelete: 'set null' }),
  confirmedRules: jsonb('confirmedRules').$type<string[]>().notNull().default([]),
  pendingSignals: jsonb('pendingSignals').$type<PreferenceSignal[]>().notNull().default([]),
  projectProfiles: jsonb('projectProfiles').$type<Record<string, string>>().notNull().default({}),
  updatedAt: bigint('updatedAt', { mode: 'number' }).notNull(),
})

export type PatScope = 'read' | 'propose' | 'write'

export const apiKeys = pgTable('api_keys', {
  id:         text('id').primaryKey(),
  userId:     text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name:       text('name').notNull(),
  keyPrefix:  text('keyPrefix').notNull(),
  keyHash:    text('keyHash').notNull().unique(),
  scopes:     jsonb('scopes').$type<PatScope[]>().notNull().default(['read', 'propose']),
  projectIds: jsonb('projectIds').$type<string[] | null>().default(null),
  lastUsedAt: timestamp('lastUsedAt'),
  expiresAt:  timestamp('expiresAt'),
  revokedAt:  timestamp('revokedAt'),
  createdAt:  timestamp('createdAt').notNull().defaultNow(),
})

export const oauthClients = pgTable('oauth_clients', {
  id:                      text('id').primaryKey(),
  clientName:              text('clientName').notNull(),
  clientUri:               text('clientUri'),
  redirectUris:            jsonb('redirectUris').$type<string[]>().notNull(),
  grantTypes:              jsonb('grantTypes').$type<string[]>().notNull().default(['authorization_code', 'refresh_token']),
  responseTypes:           jsonb('responseTypes').$type<string[]>().notNull().default(['code']),
  tokenEndpointAuthMethod: text('tokenEndpointAuthMethod').notNull().default('none'),
  clientSecretHash:        text('clientSecretHash'),
  scope:                   text('scope').notNull().default('read propose'),
  createdAt:               timestamp('createdAt').notNull().defaultNow(),
})

export const oauthAuthCodes = pgTable('oauth_auth_codes', {
  codeHash:            text('codeHash').primaryKey(),
  clientId:            text('clientId').notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  userId:              text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  redirectUri:         text('redirectUri').notNull(),
  scopes:              jsonb('scopes').$type<PatScope[]>().notNull(),
  projectIds:          jsonb('projectIds').$type<string[] | null>().default(null),
  codeChallenge:       text('codeChallenge').notNull(),
  codeChallengeMethod: text('codeChallengeMethod').notNull().default('S256'),
  resource:            text('resource'),
  expiresAt:           timestamp('expiresAt').notNull(),
  usedAt:              timestamp('usedAt'),
  createdAt:           timestamp('createdAt').notNull().defaultNow(),
})

export const oauthTokens = pgTable('oauth_tokens', {
  id:               text('id').primaryKey(),
  clientId:         text('clientId').notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  clientName:       text('clientName').notNull(),
  userId:           text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessTokenHash:  text('accessTokenHash').notNull().unique(),
  refreshTokenHash: text('refreshTokenHash').unique(),
  scopes:           jsonb('scopes').$type<PatScope[]>().notNull(),
  projectIds:       jsonb('projectIds').$type<string[] | null>().default(null),
  resource:         text('resource'),
  expiresAt:        timestamp('expiresAt').notNull(),
  refreshExpiresAt: timestamp('refreshExpiresAt'),
  lastUsedAt:       timestamp('lastUsedAt'),
  revokedAt:        timestamp('revokedAt'),
  createdAt:        timestamp('createdAt').notNull().defaultNow(),
})

export const projectCommits = pgTable('project_commits', {
  id:              text('id').primaryKey(), // Commit Hash (UUID)
  projectId:       text('projectId').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  parentCommitId:  text('parentCommitId'), // Nullable parent commit
  authorId:        text('authorId').references(() => user.id, { onDelete: 'set null' }),
  authorName:      text('authorName').notNull(),
  message:         text('message').notNull(),
  slides:          jsonb('slides').notNull().default([]),
  transitions:     jsonb('transitions').notNull().default([]),
  prototypeLayout: jsonb('prototypeLayout').notNull().default({}),
  createdAt:       bigint('createdAt', { mode: 'number' }).notNull(),
})

export const pullRequests = pgTable('pull_requests', {
  id:              text('id').primaryKey(), // UUID
  sourceProjectId: text('sourceProjectId').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  targetProjectId: text('targetProjectId').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  sourceCommitId:  text('sourceCommitId').notNull().references(() => projectCommits.id, { onDelete: 'cascade' }),
  targetCommitId:  text('targetCommitId').notNull().references(() => projectCommits.id, { onDelete: 'cascade' }),
  title:           text('title').notNull(),
  description:     text('description').notNull().default(''),
  status:          text('status').notNull().default('open'), // 'open' | 'merged' | 'closed'
  createdAt:       bigint('createdAt', { mode: 'number' }).notNull(),
  updatedAt:       bigint('updatedAt', { mode: 'number' }).notNull(),
})

export const projectSuggestions = pgTable('project_suggestions', {
  id:              text('id').primaryKey(), // UUID
  projectId:       text('projectId').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  authorId:        text('authorId'), // Nullable for guest/incognito collaborators
  authorName:      text('authorName').notNull().default('Collaborator'),
  slides:          jsonb('slides').notNull().default([]),
  transitions:     jsonb('transitions').notNull().default([]),
  prototypeLayout: jsonb('prototypeLayout').notNull().default({}),
  parentUpdatedAt: bigint('parentUpdatedAt', { mode: 'number' }).notNull(), // Master project updatedAt at start of edit
  status:          text('status').notNull().default('pending'), // 'pending' | 'merged' | 'rejected'
  createdAt:       bigint('createdAt', { mode: 'number' }).notNull(),
  updatedAt:       bigint('updatedAt', { mode: 'number' }).notNull(),
})

export const pullRequestComments = pgTable('pull_request_comments', {
  id:          text('id').primaryKey(),
  prId:        text('prId').notNull().references(() => pullRequests.id, { onDelete: 'cascade' }),
  slideId:     text('slideId').notNull(),
  elementId:   text('elementId'), // Nullable
  x:           doublePrecision('x'),
  y:           doublePrecision('y'),
  authorId:    text('authorId').references(() => user.id, { onDelete: 'set null' }),
  authorName:  text('authorName').notNull(),
  content:     text('content').notNull(),
  resolved:    boolean('resolved').notNull().default(false),
  createdAt:   bigint('createdAt', { mode: 'number' }).notNull(),
})

// ─────────────────────────────────────────────
// Early Access / Private Beta Allowlist
// ─────────────────────────────────────────────

export const allowlist = pgTable('allowlist', {
  id:        text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  email:     text('email').notNull().unique(), // exact email or domain pattern like '@company.com'
  notes:     text('notes'),
  addedBy:   text('addedBy'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})


