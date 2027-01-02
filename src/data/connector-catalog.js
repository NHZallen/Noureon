// The official connectors (連接器, MCP: docs/superpowers/specs/2026-10-10-mcp-connectors-design.md): services a person logs in to, so that a reply may read and change
// what is theirs there. The list is the owner's (a person cannot add an address): each entry is a manifest, which the page shows (the name, the group, the
// choice of a read-only login) and the server reads (where the service is, what to ask for when logging in, which of its tools only read). Both sides read
// this one file, so it may not use the browser (the server reaches it: scripts/server-shared-modules.json). What the page says about each one (the
// description, the note, the requests to try) is in data/connector-words/<language>.js, which only the page fetches.

import { CONNECTOR_ICONS } from './connector-icons.js';

const ID = /^[a-z][a-z0-9-]{1,31}$/;

/** The groups the list is shown in, in this order (the words are in the page's texts, `connectors.category.<id>`). */
export const CONNECTOR_CATEGORIES = Object.freeze(['office', 'notes', 'design', 'dev', 'data', 'sales', 'finance', 'life']);

/**
 * One entry of the catalog. Most have only the first lines; the rest is for the few that are spoken to in their own way.
 * @typedef {object} Connector
 * @property {string} id
 * @property {string} name
 * @property {string} category
 * @property {string} endpoint
 * @property {string} icon
 * @property {{ readonly?: readonly string[], readwrite: readonly string[] }} scopes
 * @property {readonly string[]} reads
 * @property {readonly string[]} writes
 * @property {string} [registration]
 * @property {string} [login]
 * @property {boolean} [noResource]
 * @property {boolean} [readOnlyService]
 * @property {string} [native]
 * @property {{ issuer: string, authorizationEndpoint: string, tokenEndpoint: string, revocationEndpoint?: string, authParams?: Record<string, string> }} [oauth]
 * @property {string} [clientAuth]
 * @property {string} [defaultLogin]
 * @property {boolean} [waitlist]
 * @property {boolean} [pending]
 */

// A service that is spoken to as it is: it registers us (or takes our metadata document) by itself, asks for no scope of its own, and its tools are told apart by their names
// (`toolKind`). `login: 'none'`: the service asks for no login at all. `noResource`: its login refuses the `resource` field (RFC 8707).
const remote = (id, name, category, endpoint, extra = {}) => /** @type {Connector} */ (Object.freeze({ id, name, category, endpoint, icon: CONNECTOR_ICONS[id], scopes: Object.freeze({ readwrite: Object.freeze([]) }), reads: Object.freeze([]), writes: Object.freeze([]), ...extra }));

// `scopes`: what the login asks for. `readonly` and `readwrite` are the two kinds of login a person may choose when the service lets the login itself say
// it (Linear: the scope `read` alone gives a token that cannot write); a service with only `readwrite` gives one token for everything, and what a reply
// may do is then up to the person's settings for each tool (the page says so). `readOnlyService`: the service has nothing that changes anything.
// `reads`/`writes`: the tools we know (the name the service gives). Anything else is judged by `toolKind` below.
/** @type {readonly Connector[]} */
export const CONNECTORS = Object.freeze([
  Object.freeze({
    id: 'google',
    name: 'Google',
    category: 'office',
    // Native: Noureon's server speaks to Google's own APIs (Calendar, Sheets, Docs, Slides, Drive, Gmail) by itself, not through an MCP server (server/mcp/native/google/;
    // docs/superpowers/specs/2026-10-25-google-connector-design.md). The address is only the family of the service; where to log in is `oauth`.
    native: 'google',
    endpoint: 'https://www.googleapis.com/',
    icon: CONNECTOR_ICONS.google,
    // Google has no registration of its own: Noureon is an OAuth client that the owner made in the Google Cloud console (its id and secret are in the server's environment,
    // CONNECTOR_GOOGLE_CLIENT_ID and _SECRET). `authParams`: without access_type=offline Google gives no refresh token, and without prompt=consent it gives one only the first time.
    oauth: Object.freeze({
      issuer: 'https://accounts.google.com',
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
      authParams: Object.freeze({ access_type: 'offline', prompt: 'consent' })
    }),
    clientAuth: 'post',
    // The login a person gets first is the read-only one; the other is chosen on the card (a new login).
    defaultLogin: 'readonly',
    // Only some accounts may connect for now (the application of Google is in testing, 100 people at most; the server's list is CONNECTOR_GOOGLE_ALLOWED: emails or account ids): the others ask for the waitlist.
    waitlist: true,
    scopes: Object.freeze({
      readonly: Object.freeze([
        'https://www.googleapis.com/auth/calendar.readonly',
        'https://www.googleapis.com/auth/spreadsheets.readonly',
        'https://www.googleapis.com/auth/documents.readonly',
        'https://www.googleapis.com/auth/presentations.readonly',
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/gmail.readonly'
      ]),
      readwrite: Object.freeze([
        'https://www.googleapis.com/auth/calendar',
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/documents',
        'https://www.googleapis.com/auth/presentations',
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/gmail.modify',
        'https://www.googleapis.com/auth/gmail.compose'
      ])
    }),
    reads: Object.freeze(['calendar_list_calendars', 'calendar_list_events', 'calendar_get_event', 'calendar_get_free_busy', 'sheets_get_spreadsheet', 'sheets_get_values', 'docs_get_document', 'slides_get_presentation', 'drive_search_files', 'drive_get_file', 'drive_read_file', 'gmail_search_messages', 'gmail_get_message', 'gmail_get_thread', 'gmail_list_labels']),
    writes: Object.freeze(['calendar_create_event', 'calendar_update_event', 'calendar_delete_event', 'sheets_update_values', 'sheets_append_values', 'sheets_clear_values', 'sheets_add_sheet', 'sheets_create_spreadsheet', 'docs_create_document', 'docs_append_text', 'docs_replace_text', 'slides_create_presentation', 'slides_add_slide', 'slides_replace_text', 'drive_create_folder', 'drive_create_text_file', 'drive_rename_file', 'drive_move_file', 'drive_trash_file', 'drive_share_file', 'gmail_create_draft', 'gmail_send_message', 'gmail_modify_labels', 'gmail_trash_message'])
  }),
  Object.freeze({
    id: 'notion',
    name: 'Notion',
    category: 'notes',
    endpoint: 'https://mcp.notion.com/mcp',
    // The logo: the picture of the project's owner on GitHub (the CLI tools have theirs the same way); the page shows the first letter while it is not there.
    icon: CONNECTOR_ICONS.notion,
    // How a client is made known to the service when the service takes both a registration and a metadata document: Notion shows on its consent screen the
    // name and the picture that a registration gave (and only the address of the redirect for a client known by a document), so it is registered first.
    registration: 'dcr',
    // The service names no scope of its own to ask for (its login announces only "default").
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    reads: Object.freeze(['notion-search', 'notion-fetch', 'notion-get-comments', 'notion-get-teams', 'notion-get-users']),
    writes: Object.freeze(['notion-create-pages', 'notion-update-page', 'notion-move-pages', 'notion-duplicate-page', 'notion-create-database', 'notion-update-database', 'notion-create-comment'])
  }),
  Object.freeze({
    id: 'linear',
    name: 'Linear',
    category: 'notes',
    endpoint: 'https://mcp.linear.app/mcp',
    icon: CONNECTOR_ICONS.linear,
    scopes: Object.freeze({ readonly: Object.freeze(['read']), readwrite: Object.freeze(['read', 'write']) }),
    // The names of the reading tools of Linear (list_issues, get_issue, ...) are told apart by `toolKind`.
    reads: Object.freeze([]),
    writes: Object.freeze(['create_issue', 'update_issue', 'save_issue', 'create_comment', 'delete_comment', 'create_project', 'update_project', 'save_project', 'create_issue_label', 'create_document', 'update_document'])
  }),
  Object.freeze({
    id: 'context7',
    name: 'Context7',
    category: 'dev',
    endpoint: 'https://mcp.context7.com/mcp/oauth',
    icon: CONNECTOR_ICONS.context7,
    // Context7 only looks up documentation: it has nothing that changes anything and does not touch the person's data. Its login (like Upstash's) announces these standard scopes; the refresh token is the reason to ask.
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'profile', 'email', 'offline_access']) }),
    reads: Object.freeze(['resolve-library-id', 'get-library-docs', 'query-docs']),
    writes: Object.freeze([])
  }),
  Object.freeze({
    id: 'upstash',
    name: 'Upstash',
    category: 'dev',
    endpoint: 'https://mcp.upstash.com/mcp',
    icon: CONNECTOR_ICONS.upstash,
    // Upstash has its own read-only switch on its login page (the person turns it on there if they want the connection to be unable to write); we do not ask for it, so the choice is not made for them.
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'profile', 'email', 'offline_access']) }),
    reads: Object.freeze(['redis_database_list_databases', 'redis_database_get_details', 'redis_database_get_usage_last_5_days', 'redis_database_get_stats', 'redis_database_list_backups']),
    writes: Object.freeze(['redis_database_create_new', 'redis_database_delete', 'redis_database_reset_password', 'redis_database_create_backup', 'redis_database_delete_backup', 'redis_database_restore_backup', 'redis_database_update_regions', 'redis_database_run_redis_commands', 'redis_database_run_single_redis_command', 'redis_database_run_multiple_redis_commands'])
  }),
  Object.freeze({
    id: 'vercel',
    name: 'Vercel',
    category: 'dev',
    endpoint: 'https://mcp.vercel.com',
    icon: CONNECTOR_ICONS.vercel,
    // Vercel's MCP login takes a client that is the address of a metadata document (CIMD; the probe of 2026-11-14 shows it), so the "under review" mark is gone.
    // Vercel announces scopes with no difference between reading and writing, so the login is one: what a reply may do is the person's setting for each tool (some of its tools deploy or buy domains; the person decides, as for every tool).
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'email', 'profile', 'offline_access']) }),
    reads: Object.freeze(['search_vercel_documentation', 'web_fetch_vercel_url', 'check_domain_availability_and_price', 'count_events', 'count_pageviews', 'aggregate_events', 'aggregate_pageviews', 'artifact_query', 'search_domains', 'search_repo', 'filter_project_envs', 'git_namespaces']),
    writes: Object.freeze(['get_access_to_vercel_url', 'buy_domain', 'buy_domains', 'buy_single_domain', 'deploy_to_vercel', 'create_deployment'])
  }),
  Object.freeze({
    id: 'github',
    name: 'GitHub',
    category: 'dev',
    endpoint: 'https://api.githubcopilot.com/mcp/',
    icon: CONNECTOR_ICONS.github,
    // GitHub has no registration of its own: Noureon is an OAuth App that the owner made in GitHub (its id and secret are in the server's environment, CONNECTOR_GITHUB_CLIENT_ID and _SECRET).
    // GitHub documents the secret in the body of the request, not in the header; it has no revocation address and its login is one for reading and writing (repo).
    clientAuth: 'post',
    scopes: Object.freeze({ readwrite: Object.freeze(['repo', 'read:org', 'read:user']) }),
    reads: Object.freeze(['issue_read', 'pull_request_read', 'actions_get', 'actions_list']),
    writes: Object.freeze(['issue_write', 'sub_issue_write', 'pull_request_review_write', 'create_or_update_file', 'delete_file', 'push_files', 'create_pull_request', 'merge_pull_request', 'update_pull_request', 'update_pull_request_branch', 'create_branch', 'create_repository', 'fork_repository', 'add_issue_comment', 'add_comment_to_pending_review', 'add_reply_to_pull_request_comment', 'assign_copilot_to_issue', 'request_copilot_review', 'actions_run_trigger', 'enable_pr_auto_merge', 'disable_pr_auto_merge'])
  }),
  Object.freeze({
    id: 'supabase',
    name: 'Supabase',
    category: 'dev',
    endpoint: 'https://mcp.supabase.com/mcp',
    icon: CONNECTOR_ICONS.supabase,
    // Supabase takes a registration (it shows the name and the picture of the client on its consent screen) and has no scope that tells reading from writing; the whole organisation is connected (no project_ref in the address), and what a reply may do is the person's setting for each tool.
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    reads: Object.freeze(['generate_typescript_types', 'query_logs', 'get_logs', 'get_advisors', 'get_cost']),
    writes: Object.freeze(['execute_sql', 'apply_migration', 'create_project', 'pause_project', 'restore_project', 'confirm_cost', 'create_branch', 'delete_branch', 'merge_branch', 'reset_branch', 'rebase_branch', 'deploy_edge_function', 'create_edge_function_secret'])
  }),
  Object.freeze({
    id: 'huggingface',
    name: 'Hugging Face',
    category: 'dev',
    endpoint: 'https://huggingface.co/mcp',
    icon: CONNECTOR_ICONS.huggingface,
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    reads: Object.freeze(['hf_whoami', 'space_search', 'model_search', 'paper_search', 'dataset_search', 'hub_repo_details', 'hub_repo_search', 'hf_doc_search', 'hf_doc_fetch']),
    writes: Object.freeze(['dynamic_space', 'use_space'])
  }),
  Object.freeze({
    id: 'miro',
    name: 'Miro',
    category: 'design',
    endpoint: 'https://mcp.miro.com/',
    icon: CONNECTOR_ICONS.miro,
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    // What reads is told by the name (the service's tools start with the thing they act on: board_list_items, doc_get, ...), so what we know is listed; any other tool asks.
    reads: Object.freeze(['board_list_items', 'context_explore', 'context_get', 'diagram_get_dsl', 'doc_get', 'table_list_rows']),
    writes: Object.freeze(['diagram_create', 'doc_create', 'doc_update', 'table_create', 'table_sync_rows'])
  }),
  Object.freeze({
    id: 'canva',
    name: 'Canva',
    category: 'design',
    // The address for a client made in Canva's developer portal (a client approved by the waitlist uses https://mcp.canva.com/mcp instead): the login of this one is Canva Connect's, with the scopes set in the portal.
    endpoint: 'https://api.canva.com/connect/v1/mcp',
    icon: CONNECTOR_ICONS.canva,
    registration: 'dcr',
    // Canva only lets the redirect addresses it has approved log in (a registration of ours was accepted, and then its login answered "Invalid redirect URI"). Noureon is an app that the owner made in Canva's developer portal with Canva MCP on:
    // its Client ID and Secret are in the server's environment (CONNECTOR_CANVA_CLIENT_ID and _SECRET), and the redirect addresses are those the owner entered in the portal.
    // Canva's login needs the scopes named (without any it answers "Internal Server Error"); the ones it announces (/.well-known/oauth-protected-resource) are split into reading and writing, so a read-only login is offered.
    scopes: Object.freeze({
      readonly: Object.freeze(['profile:read', 'design:meta:read', 'design:content:read', 'folder:read', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'comment:read', 'asset:read']),
      readwrite: Object.freeze(['profile:read', 'design:meta:read', 'design:content:read', 'design:content:write', 'folder:read', 'folder:write', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'brandtemplate:content:write', 'comment:read', 'comment:write', 'asset:read', 'asset:write'])
    }),
    reads: Object.freeze(['search-designs', 'get-design', 'get-design-content', 'get-design-pages', 'get-assets', 'list-brand-kits', 'list-comments', 'list-replies', 'get-export-formats', 'search-folders', 'list-folder-items']),
    writes: Object.freeze(['generate-design', 'create-design-from-candidate', 'resize-design', 'export-design', 'upload-asset-from-url', 'comment-on-design', 'reply-to-comment', 'start-editing-transaction', 'perform-editing-operations', 'commit-editing-transaction', 'create-folder', 'move-item-to-folder'])
  }),
  Object.freeze({
    id: 'pally',
    name: 'Pally',
    category: 'office',
    endpoint: 'https://agent.pally.com/mcp',
    // Pally has no organisation at GitHub: its picture is the favicon of its own site, loaded by the page (the first letter of the name takes its place if it cannot be loaded).
    icon: CONNECTOR_ICONS.pally,
    // Pally's login is OAuth 2.1 with dynamic client registration and PKCE (agent.pally.com/.well-known/oauth-authorization-server); it announces no scopes to ask for.
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    reads: Object.freeze(['check_pally']),
    writes: Object.freeze(['message_pally'])
  }),
  Object.freeze({
    id: 'etherfi',
    name: 'ether.fi',
    category: 'finance',
    endpoint: 'https://mcp.ether.fi/mcp',
    icon: CONNECTOR_ICONS.etherfi,
    // Registered first (a client of its own), not by the address of our metadata document: with the document, its login page answered {"error":"invalid_client"} (no registration was ever made on either database).
    registration: 'dcr',
    // The login is the service's own (OAuth); no scopes are known to ask for, so none are asked for.
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    reads: Object.freeze([]),
    writes: Object.freeze([])
  }),
  remote('dropbox', 'Dropbox', 'office', 'https://mcp.dropbox.com/mcp', { registration: 'dcr' }),
  remote('calendly', 'Calendly', 'office', 'https://mcp.calendly.com', { registration: 'dcr' }),
  remote('typeform', 'Typeform', 'office', 'https://api.typeform.com/mcp', { registration: 'dcr' }),
  remote('calcom', 'Cal.com', 'office', 'https://mcp.cal.com/mcp', { registration: 'dcr' }),
  remote('superhuman', 'Superhuman Mail', 'office', 'https://mcp.mail.superhuman.com/mcp', { registration: 'dcr' }),
  remote('granola', 'Granola', 'office', 'https://mcp.granola.ai/mcp', { registration: 'dcr' }),
  remote('fireflies', 'Fireflies', 'office', 'https://api.fireflies.ai/mcp', { registration: 'dcr' }),
  remote('otter', 'Otter', 'office', 'https://mcp.otter.ai/mcp', { registration: 'dcr' }),
  remote('tally', 'Tally', 'office', 'https://api.tally.so/mcp', { registration: 'dcr' }),
  remote('jotform', 'Jotform', 'office', 'https://mcp.jotform.com/mcp', { registration: 'dcr' }),
  remote('egnyte', 'Egnyte', 'office', 'https://mcp-server.egnyte.com/mcp', { registration: 'dcr' }),
  remote('agentmail', 'AgentMail', 'office', 'https://mcp.agentmail.to/mcp', { registration: 'dcr' }),
  remote('atlassian', 'Atlassian', 'notes', 'https://mcp.atlassian.com/v1/mcp', { registration: 'dcr' }),
  remote('todoist', 'Todoist', 'notes', 'https://ai.todoist.net/mcp', { registration: 'dcr' }),
  remote('ticktick', 'TickTick', 'notes', 'https://mcp.ticktick.com', { registration: 'dcr' }),
  remote('monday', 'monday.com', 'notes', 'https://mcp.monday.com/mcp', { registration: 'dcr' }),
  remote('clickup', 'ClickUp', 'notes', 'https://mcp.clickup.com/mcp', { registration: 'dcr' }),
  remote('airtable', 'Airtable', 'notes', 'https://mcp.airtable.com/mcp', { registration: 'dcr' }),
  remote('evernote', 'Evernote', 'notes', 'https://mcp.evernote.com/mcp', { registration: 'dcr' }),
  remote('basecamp', 'Basecamp', 'notes', 'https://mcp.basecamp.com/mcp', { registration: 'dcr' }),
  remote('coda', 'Coda', 'notes', 'https://coda.io/apis/mcp', { registration: 'dcr' }),
  remote('readwise', 'Readwise', 'notes', 'https://mcp2.readwise.io/mcp', { registration: 'dcr' }),
  remote('gitbook', 'GitBook', 'notes', 'https://mcp.gitbook.com/mcp', { registration: 'dcr' }),
  remote('akiflow', 'Akiflow', 'notes', 'https://mcp.akiflow.com/mcp', { registration: 'dcr' }),
  remote('shortcut', 'Shortcut', 'notes', 'https://mcp.shortcut.com/mcp', { registration: 'dcr' }),
  remote('craft', 'Craft', 'notes', 'https://mcp.craft.do/my/mcp', { registration: 'dcr' }),
  remote('heygen', 'HeyGen', 'design', 'https://mcp.heygen.com/mcp/v1/', { registration: 'dcr' }),
  remote('mermaid', 'Mermaid Chart', 'design', 'https://mcp.mermaidchart.com/mcp', { registration: 'dcr' }),
  remote('lucid', 'Lucid', 'design', 'https://mcp.lucid.app/mcp', { registration: 'dcr' }),
  remote('excalidraw', 'Excalidraw', 'design', 'https://mcp.excalidraw.com', { login: 'none', reads: Object.freeze(['read_me', 'read_checkpoint']) }),
  remote('cloudinary', 'Cloudinary', 'design', 'https://asset-management.mcp.cloudinary.com/mcp', { registration: 'dcr' }),
  remote('replicate', 'Replicate', 'design', 'https://mcp.replicate.com/sse', { registration: 'dcr' }),
  remote('synthesia', 'Synthesia', 'design', 'https://mcp.synthesia.io/mcp', { registration: 'dcr' }),
  remote('invideo', 'invideo', 'design', 'https://mcp.invideo.io/mcp', { registration: 'dcr' }),
  remote('krea', 'Krea', 'design', 'https://api.krea.ai/mcp', { registration: 'dcr' }),
  remote('cloudflare', 'Cloudflare', 'dev', 'https://mcp.cloudflare.com/mcp', { registration: 'dcr' }),
  remote('wordpress', 'WordPress.com', 'dev', 'https://public-api.wordpress.com/wpcom/v2/mcp/v1', { registration: 'dcr' }),
  remote('gitlab', 'GitLab', 'dev', 'https://gitlab.com/api/v4/mcp', { registration: 'dcr' }),
  remote('netlify', 'Netlify', 'dev', 'https://netlify-mcp.netlify.app/mcp', { registration: 'dcr' }),
  remote('heroku', 'Heroku', 'dev', 'https://mcp.heroku.com/mcp', { registration: 'dcr' }),
  remote('digitalocean', 'DigitalOcean', 'dev', 'https://apps.mcp.digitalocean.com/mcp', { registration: 'dcr' }),
  remote('webflow', 'Webflow', 'dev', 'https://mcp.webflow.com/mcp', { registration: 'dcr' }),
  remote('wix', 'Wix', 'dev', 'https://mcp.wix.com/mcp', { registration: 'dcr' }),
  remote('postman', 'Postman', 'dev', 'https://mcp.postman.com/mcp', { registration: 'dcr' }),
  remote('semgrep', 'Semgrep', 'dev', 'https://mcp.semgrep.ai/mcp', { registration: 'dcr', noResource: true }),
  remote('railway', 'Railway', 'dev', 'https://mcp.railway.com', { registration: 'dcr' }),
  remote('launchdarkly', 'LaunchDarkly', 'dev', 'https://mcp.launchdarkly.com/mcp/fm', { registration: 'dcr' }),
  remote('contentful', 'Contentful', 'dev', 'https://mcp.contentful.com/mcp', { registration: 'dcr' }),
  remote('apify', 'Apify', 'dev', 'https://mcp.apify.com', { registration: 'dcr' }),
  remote('devin', 'Devin', 'dev', 'https://mcp.devin.ai/mcp'),
  remote('mongodb', 'MongoDB', 'data', 'https://mcp.mongodb.com/mcp'),
  remote('sentry', 'Sentry', 'data', 'https://mcp.sentry.dev/mcp', { registration: 'dcr' }),
  remote('grafana', 'Grafana Cloud', 'data', 'https://mcp.grafana.com/mcp', { registration: 'dcr' }),
  remote('datadog', 'Datadog', 'data', 'https://mcp.datadoghq.com/api/unstable/mcp-server/mcp', { registration: 'dcr' }),
  remote('neon', 'Neon', 'data', 'https://mcp.neon.tech/mcp', { registration: 'dcr' }),
  remote('planetscale', 'PlanetScale', 'data', 'https://mcp.pscale.dev/mcp/planetscale', { registration: 'dcr' }),
  remote('prisma', 'Prisma Postgres', 'data', 'https://mcp.prisma.io/mcp', { registration: 'dcr' }),
  remote('cockroach', 'CockroachDB', 'data', 'https://cockroachlabs.cloud/mcp', { registration: 'dcr' }),
  remote('posthog', 'PostHog', 'data', 'https://mcp.posthog.com/mcp', { registration: 'dcr' }),
  remote('amplitude', 'Amplitude', 'data', 'https://mcp.amplitude.com/mcp', { registration: 'dcr' }),
  remote('mixpanel', 'Mixpanel', 'data', 'https://mcp.mixpanel.com/mcp', { registration: 'dcr' }),
  remote('pagerduty', 'PagerDuty', 'data', 'https://mcp.pagerduty.com/mcp'),
  remote('zendesk', 'Zendesk', 'sales', 'https://mcp.zendesk.com/mcp'),
  remote('mailchimp', 'Mailchimp', 'sales', 'https://mcp.mailchimp.com/mcp', { registration: 'dcr' }),
  remote('bitly', 'Bitly', 'sales', 'https://api-ssl.bitly.com/v4/mcp', { registration: 'dcr' }),
  remote('apollo', 'Apollo', 'sales', 'https://mcp.apollo.io/mcp', { registration: 'dcr' }),
  remote('clay', 'Clay', 'sales', 'https://api.clay.com/v3/mcp', { registration: 'dcr' }),
  remote('gong', 'Gong', 'sales', 'https://mcp.gong.io/mcp', { registration: 'dcr', scopes: Object.freeze({ readonly: Object.freeze(['mcp:read']), readwrite: Object.freeze(['mcp:read', 'mcp:write', 'mcp:destructive']) }) }),
  remote('klaviyo', 'Klaviyo', 'sales', 'https://mcp.klaviyo.com/mcp', { registration: 'dcr' }),
  remote('mailerlite', 'MailerLite', 'sales', 'https://mcp.mailerlite.com/mcp', { registration: 'dcr' }),
  remote('resend', 'Resend', 'sales', 'https://mcp.resend.com/mcp', { registration: 'dcr' }),
  remote('paypal', 'PayPal', 'finance', 'https://mcp.paypal.com/mcp', { registration: 'dcr' }),
  remote('wise', 'Wise', 'finance', 'https://mcp.wise.com/mcp'),
  remote('coingecko', 'CoinGecko', 'finance', 'https://mcp.api.coingecko.com/mcp', { login: 'none', reads: Object.freeze(['search_docs']) }),
  remote('indeed', 'Indeed', 'life', 'https://mcp.indeed.com/claude/mcp', { registration: 'dcr' }),
  remote('godaddy', 'GoDaddy', 'life', 'https://api.godaddy.com/v1/domains/mcp', { login: 'none', reads: Object.freeze(['domains_suggest', 'domains_check_availability']) }),
  remote('trivago', 'trivago', 'life', 'https://mcp.trivago.com/mcp', { login: 'none', reads: Object.freeze(['trivago-accommodation-radius-search', 'trivago-accommodation-search', 'trivago-destination-price-trends']) }),
  remote('audible', 'Audible', 'life', 'https://mcp.audible.com/mcp', { login: 'none', reads: Object.freeze(['recommend', 'generateconversationid']) }),
  remote('alltrails', 'AllTrails', 'life', 'https://www.alltrails.com/mcp', { login: 'none' }),
  remote('instacart', 'Instacart', 'life', 'https://mcp.instacart.com/mcp', { login: 'none' }),
  remote('consensus', 'Consensus', 'life', 'https://mcp.consensus.app/mcp', { registration: 'dcr' }),
  remote('firecrawl', 'Firecrawl', 'life', 'https://mcp.firecrawl.dev/v2/mcp-oauth', { registration: 'dcr' }),
  remote('kiwi', 'Kiwi.com', 'life', 'https://mcp.kiwi.com', { login: 'none', reads: Object.freeze(['search-flight']) }),
  remote('lastminute', 'lastminute.com', 'life', 'https://mcp.lastminute.com/mcp', { login: 'none', reads: Object.freeze(['search_only_hotel', 'get_alternative_flights', 'get_cabin_bag_options']) })
]);

export const getConnector = (id) => CONNECTORS.find((connector) => connector.id === id) || null;
/** Whether a service lets the login choose a read-only token (the page then offers the two kinds of login). */
export const hasReadonlyLogin = (connector) => Boolean(connector?.scopes?.readonly);
/** The scopes to ask for: `mode` is 'readonly' or 'readwrite' (a service with no read-only login always gets the second). */
export const loginScopes = (connector, mode) => [...(mode === 'readonly' && connector?.scopes?.readonly ? connector.scopes.readonly : connector?.scopes?.readwrite || [])];
/** The login a person is offered first: the read-only one for a service that says so (`defaultLogin`), otherwise the one that reads and writes. */
export const defaultLoginMode = (connector) => (connector?.defaultLogin === 'readonly' && hasReadonlyLogin(connector) ? 'readonly' : 'readwrite');
/** Whether a connector is spoken to by our own code (not an MCP server): its tools are ours, and what a login for reading only allows is known to us. */
export const isNativeConnector = (connector) => typeof connector?.native === 'string' && connector.native !== '';

// A tool is a "read" only when it is one we know reads or its name is one that a reading tool of the services has (get, list, search, fetch, read, find ...).
// A service may mark its own tools read only, but it can be wrong, so that mark is never trusted: what is not known to read is a "write", which by default asks.
const READING_WORDS = '(?:get|list|search|fetch|read|find|query|view|describe|lookup)(?:[-_]|$)';

/** 'read' or 'write' for a tool of a connector (by the tool's name only). */
export function toolKind(connector, toolName) {
  const name = String(toolName || '').toLowerCase();
  if (connector?.reads?.includes(name)) return 'read';
  if (connector?.writes?.includes(name)) return 'write';
  // The service's own name may come first (notion-search); no other word may, so `update-view` is a write.
  const own = String(connector?.id || '').replace(/[^a-z0-9]/g, '');
  return new RegExp(`^(?:${own}[-_])?${READING_WORDS}`).test(name) ? 'read' : 'write';
}

/** The states a tool may be in, and the one each kind starts with. */
export const TOOL_STATES = Object.freeze(['allow', 'ask', 'deny']);
export const DEFAULT_TOOL_STATE = Object.freeze({ read: 'allow', write: 'ask' });
export const defaultToolState = (connector, toolName) => DEFAULT_TOOL_STATE[toolKind(connector, toolName)];

/** Problems in an entry (the names of what is wrong); empty when it is right. Used by the tests. */
export function connectorProblems(connector) {
  const problems = [];
  if (!ID.test(String(connector?.id || ''))) problems.push('id');
  if (!String(connector?.name || '').trim()) problems.push('name');
  if (!CONNECTOR_CATEGORIES.includes(connector?.category)) problems.push('category');
  if (!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(String(connector?.endpoint || ''))) problems.push('endpoint');
  // The picture is a file of our own (public/connectors/<id>.png), the avatar of the service's organisation at GitHub, or the favicon of the service's own site; without one, or when it cannot be loaded, the page draws the first letter of the name.
  if (connector?.icon !== undefined && connector.icon !== `/connectors/${connector.id}.png` && !/^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\.png\?size=\d{2,3}$|^https:\/\/[a-z0-9][a-z0-9.-]{1,80}\.[a-z]{2,}\/favicon\.ico$/.test(String(connector.icon))) problems.push('icon');
  if (connector?.login !== undefined && connector.login !== 'none') problems.push('login');
  if (connector?.noResource !== undefined && connector.noResource !== true) problems.push('noResource');
  if (connector?.registration !== undefined && connector.registration !== 'dcr') problems.push('registration');
  if (connector?.clientAuth !== undefined && connector.clientAuth !== 'post') problems.push('clientAuth');
  if (!connector?.scopes?.readwrite) problems.push('scopes');
  if (connector?.waitlist !== undefined && connector.waitlist !== true) problems.push('waitlist');
  if (connector?.defaultLogin !== undefined && (connector.defaultLogin !== 'readonly' || !connector.scopes?.readonly)) problems.push('defaultLogin');
  // A native connector says where its login is (https, public), and every tool it has is known to read or to write.
  if (connector?.native !== undefined) {
    const oauth = connector.oauth || {};
    if (!/^[a-z][a-z0-9]{1,31}$/.test(String(connector.native))) problems.push('native');
    if (!['issuer', 'authorizationEndpoint', 'tokenEndpoint'].every((key) => /^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(String(oauth[key] || '')))) problems.push('oauth');
    if (!Array.isArray(connector.reads) || !connector.reads.length || !Array.isArray(connector.writes) || !connector.writes.length) problems.push('reads and writes');
  }
  return problems;
}
