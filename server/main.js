// Starts the server: `node server/main.js`. The settings come from the environment (see server/README.md).

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createAssetSweeper } from './asset-sweeper.js';
import { createAvatarFileStore } from './avatar-files.js';
import { createCredentialStore } from './cli-credentials.js';
import { createConnectorService, createDbClientStore } from './mcp/connections.js';
import { createSchedules } from './schedules/service.js';
import { createAbilities } from './spaces/abilities.js';
import { createSpaces } from './spaces/service.js';
import { createSpaceSharing } from './spaces/share.js';
import { createSpaceStore } from './spaces/store.js';
import { createMailer } from './mailer.js';
import { createBrowserProfileStore } from './browser-profile-store.js';
import { createKeyReseal } from './key-reseal.js';
import { createKeyVault } from './key-vault.js';
import { createPictureLinkKeys } from './picture-link-keys.js';
import { createLogger } from './log.js';
import { createMetrics } from './metrics.js';
import { LIMITS } from './protocol.js';
import { createRunManager } from './runs.js';
import { createRunStore } from './run-store.js';
import { createFileStore } from './file-store.js';
import { createSandboxHost } from './sandbox-client.js';
import { createServerSkills } from './skills.js';
import { createMemoryRecords } from './memory-records.js';
import { createHistorySearch } from './memory-history.js';
import { createProjectVectorSearch } from './project-vectors.js';
import { createRebuildJobs } from './memory-rebuild.js';
import { createSkillBundleStore } from './skill-bundles.js';
import { createDerivedPdfStore } from './derived-pdf-store.js';
import { createOfficePdfConverter, setOfficePdfConverter } from './office-pdf.js';
import { createServiceClient } from './supabase-rest.js';
import { createSessionKeys } from './session-keys.js';
import { createBrowserService } from './browser-service.js';
import { createShares } from './shares.js';
import { createProjectReader } from './project-reader.js';
import { createProjectInvites } from './project-invites.js';
import { createSecurityNotices } from './security-notices.js';
import { createShareReportMailer } from './share-reports.js';
import { createShareStore } from './share-store.js';
import { createTurns } from './turns.js';
import { canDrawSlides } from './slides/available.js';
import { getFontKit } from './slides/font-kit.js';
import { executeVisionCheck } from './vision-check.js';

const log = createLogger();
const metrics = createMetrics();
// Which process this is (a few letters and digits made at the start): in /healthz and in the log, so that a line or an answer can be told from the one of another instance (or of the process before a restart).
const instance = randomBytes(4).toString('hex');
// A rejection or an exception that nothing caught is counted and said (the name and the code, never the message: it may hold what a request held), and the process goes on:
// one broken request must not take the replies of everybody else with it. An exception that is not a rejection leaves the process in an unknown state, so that one is said and the process ends
// (the host starts it again, and the replies that were running are taken up).
process.on('unhandledRejection', (reason) => {
  metrics.recordError('unhandled_rejection');
  log('unhandled_rejection', { name: reason?.name || 'Error', code: reason?.code || '' });
});
process.on('uncaughtException', (error) => {
  metrics.recordError('uncaught_exception');
  log('uncaught_exception', { name: error?.name || 'Error', code: error?.code || '' });
  process.exit(1);
});
let config;
try {
  config = loadConfig();
} catch (error) {
  log('config_error', { message: error.message });
  process.exit(1);
}

let runs = null;
let credentials = null;
let connectors = null;
let browser = null;
let schedules = null;
let spaceParts = {};
let memoryRebuild = null;
let shares = null;
let projectReader = null;
let projectInvites = null;
let securityNotices = null;
let files = null;
let sweeper = null;
let pictureKeys; // (without a database: the ones made from the settings alone, app.js)
let keyReseal = null;
let checkRunsStore = async () => {};
let checkSandbox = async () => {};
const SANDBOX_CHECK_MS = 10 * 60 * 1000;
let checkSlides = async () => {};
if (config.runsConfigured) {
  try {
    const db = createServiceClient({ url: config.supabaseUrl, serviceKey: config.serviceKey });
    // Said once at the start, so a missing privilege shows in the log at once and not as replies that end in errors.
    checkRunsStore = () => db.select('server_runs', { select: 'id', limit: 1 })
      .then(() => log('runs_store_ok'))
      .catch((error) => log('runs_store_failed', { code: error?.code || '', status: error?.status || 0, message: String(error?.message || '').slice(0, 160) }));
    // Python runs on the sandbox host when it is set; the files it makes are kept in the person's storage.
    const host = config.sandboxUrl ? createSandboxHost({ url: config.sandboxUrl, token: config.sandboxToken }) : null;
    files = createFileStore({ url: config.supabaseUrl, serviceKey: config.serviceKey, db });
    const skillBundles = createSkillBundleStore({ url: config.supabaseUrl, serviceKey: config.serviceKey });
    const sandbox = host ? { host, files } : null;
    // Word and PowerPoint files are turned into PDFs for the models that read those better (in the sandbox, kept as a cache that is cleared with the original).
    const derived = createDerivedPdfStore({ url: config.supabaseUrl, serviceKey: config.serviceKey });
    if (host) setOfficePdfConverter(createOfficePdfConverter({ host, derived, log }));
    sweeper = createAssetSweeper({ db, files, bundles: skillBundles, derived, avatars: createAvatarFileStore({ url: config.supabaseUrl, serviceKey: config.serviceKey }), log, mode: process.env.ASSET_SWEEP === 'delete' ? 'delete' : 'report' });
    checkSlides = () => canDrawSlides().then((ok) => log(ok ? 'slides_ok' : 'slides_unavailable'));
    // Asked at the start and every 10 minutes after (through `ready`, so /healthz shows what was found): a host that stops working, or whose image a
    // clean-up deleted, shows in the log without waiting for a reply with Python to find it.
    // (Said once at the start, then only when it changes.)
    let said = null;
    if (host) checkSandbox = () => host.ready({ fresh: true }).then((state) => {
      const event = state.ok ? 'sandbox_ok' : 'sandbox_failed';
      if (event !== said) log(event, { reason: state.reason });
      said = event;
    });
    const vault = createKeyVault(config.encryptionKeys);
    // What is kept sealed is sealed again when the master key was replaced (server/README.md, 更換主金鑰).
    pictureKeys = createPictureLinkKeys({ secrets: config.encryptionKeys.map((one) => one.key), db, vault });
    keyReseal = createKeyReseal({ db, vault, links: pictureKeys, profiles: createBrowserProfileStore({ db, vault, url: config.supabaseUrl, serviceKey: config.serviceKey, log }), log, ...(config.keyResealAfterMs ? { firstAfterMs: config.keyResealAfterMs } : {}) });
    credentials = createCredentialStore({ db, vault });
    connectors = createConnectorService({ db, vault, log, config: { allowed: config.connectorAllowed, mailer: createMailer({ apiKey: config.mailKey, from: config.mailFrom }), waitlistTo: config.waitlistTo, preregistered: config.connectorPreregistered, redirectUri: config.connectorRedirectUri, cimdUrl: config.connectorClientId, identity: { clientUri: config.siteUrl, logoUri: `${config.siteUrl}/logo-small.png`, tosUri: `${config.siteUrl}/terms`, policyUri: `${config.siteUrl}/privacy` }, clientStore: createDbClientStore(db, vault) } });
    browser = createBrowserService({ config: config.browser, db, vault, url: config.supabaseUrl, serviceKey: config.serviceKey, log, mailer: createMailer({ apiKey: config.mailKey, from: config.mailFrom }), alertTo: config.reportTo });
    // The scheduled tasks (server/schedules/): their runs are ordinary replies, so the manager of the replies is given them and they are given it.
    schedules = createSchedules({ db, vault, log });
    // The spaces (server/spaces/): what one can ask for is the same for its page and for its background program.
    const spaceStore = createSpaceStore({ db, vault });
    const inTurn = createTurns();
    const abilities = createAbilities({ store: spaceStore, db, files, connectors, memory: createMemoryRecords({ db }), history: createHistorySearch({ db }), schedules });
    spaceParts = { spaces: createSpaces({ store: spaceStore, abilities, log }), abilities, sharing: createSpaceSharing({ store: spaceStore, abilities, shareStore: createShareStore({ url: config.supabaseUrl, serviceKey: config.serviceKey }), files, inTurn, log }) };
    runs = createRunManager({ schedules, spaces: spaceParts.spaces, store: createRunStore({ db, limits: LIMITS }), db, vault, sandbox, files, credentials, connectors, browser, skills: createServerSkills({ db, bundles: skillBundles }), memory: Object.assign(createMemoryRecords({ db }), { history: createHistorySearch({ db }), projectVectors: createProjectVectorSearch({ db }) }), vision: { available: canDrawSlides, execute: executeVisionCheck, getKit: getFontKit }, limits: LIMITS, log });
    schedules.attach(runs);
    // The rebuild of the memory from the past conversations, which goes on when the page is closed (server/memory-rebuild.js).
    memoryRebuild = createRebuildJobs({ memory: createMemoryRecords({ db }), db, log });
    projectReader = createProjectReader({ db, files });
    projectInvites = createProjectInvites({ db, mailer: createMailer({ apiKey: config.mailKey, from: config.mailFrom }), appUrl: config.appUrl, log });
    securityNotices = createSecurityNotices({ mailer: createMailer({ apiKey: config.mailKey, from: config.mailFrom }), appUrl: config.appUrl, log });
    shares = createShares({ db, store: createShareStore({ url: config.supabaseUrl, serviceKey: config.serviceKey }), files, inTurn, log, reportMail: createShareReportMailer({ db, mailer: createMailer({ apiKey: config.mailKey, from: config.mailFrom }), to: config.reportTo, appUrl: config.appUrl, log }) });
  } catch (error) {
    log('config_error', { message: error.message });
    process.exit(1);
  }
}

const sessionKeys = createSessionKeys({ supabaseUrl: config.supabaseUrl, log });
const server = createServer(createApp({ sessionKeys, config, log, metrics, instance, runs, credentials, files, connectors, memoryRebuild, shares, projectReader, projectInvites, securityNotices, browser, schedules, spaceParts, pictureKeys, keyReseal }));
// A long request (a reply that streams) is never cut by these; the replies themselves run apart from the request.
server.requestTimeout = 60_000;
server.headersTimeout = 30_000;
server.listen(config.port, () => {
  log('listening', { instance, port: config.port, build: config.build, runs: Boolean(runs), sandbox: Boolean(config.sandboxUrl) });
  sessionKeys.start();
  void checkRunsStore();
  void checkSandbox();
  setInterval(() => { void checkSandbox(); }, SANDBOX_CHECK_MS).unref();
  void checkSlides();
  browser?.start();
  void browser?.check();
  runs?.startSweeping();
  schedules?.start();
  spaceParts.spaces?.start();
  sweeper?.start();
  keyReseal?.start();
  shares?.start();
});

const stop = async (signal) => {
  log('stopping', { signal });
  server.close();
  sessionKeys.stop();
  sweeper?.stop();
  keyReseal?.stop();
  schedules?.stop();
  spaceParts.spaces?.stop();
  shares?.stop();
  // The replies that are running are put down where they are and handed over for the next process to take up.
  await browser?.stop().catch(() => {});
  const handedOver = await runs?.shutdown().catch(() => 0);
  log('stopped', { handedOver: handedOver || 0 });
  process.exit(0);
};
process.on('SIGTERM', () => { void stop('SIGTERM'); });
process.on('SIGINT', () => { void stop('SIGINT'); });
