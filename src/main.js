import { preloadRail, waitForRail } from './app/ui/rail/rail-ready.js';
import './styles/main.css';

import {
  dismissStartupSkeleton,
  mountAppShell,
  showStartupFailure,
  watchStartup
} from './app/bootstrap/mount-shell.js';
import { STARTUP_STEPS, setStartupProgress } from './app/bootstrap/startup-progress.js';
import { rememberWorkspaceHint } from './app/bootstrap/startup-hint.js';
import { retryAsync } from './app/bootstrap/retry-async.js';
import {
  STARTUP_MARKS,
  STARTUP_MEASURES,
  markStartup,
  measureStartup
} from './app/bootstrap/startup-performance.js';
import appShell from './templates/app-shell.js';
import {
  initializeLocalAuthBridgeInBackground,
  initializeStartupAuthBridge
} from './app/auth/startup-auth-bridge.js';
import { resolveStartupIdentity, settleStartupSession } from './app/auth/startup-identity.js';
import { ensureLanguage, setStartupLanguage } from './app/i18n/language-packs.js';
import { detectSystemLanguage, readLastUiLanguage, readLoginLanguage } from './app/runtime/features/login-language.js';
import { isPasswordRecoveryRoute } from './app/auth/password-recovery-route.js';
import { panelLoginDevice } from './app/auth/panel-login-route.js';
import { handShareToApp, isAdminRoute, isShareRoute } from './app/share-page/share-route.js';
import { sharedTaskCodeOf } from './app/ui/schedule/schedule-path.js';
import { sharedSpaceCodeOf } from './app/ui/spaces/space-events.js';
import { isChatLinkRoute, isJoinRoute, rememberChatLink, rememberJoinCode } from './app/runtime/project-sharing/join-route.js';
import { rememberInviteCode } from './app/runtime/browser-agent/browser-invite-link.js';
import { loadArchiveVendor } from './app/vendors/archive-vendor.js';
import { scheduleArchiveVendorPrewarm } from './app/vendors/archive-vendor-prewarm.js';
import { installCloudSyncBootstrapQueue } from './app/sync/cloud-sync-bootstrap-queue.js';
import { keepChatOffItsEdges } from './app/runtime/features/chat-scroll-edges.js';
import { easeSavedDetails } from './app/ui/motion/collapse-motion.js';
import { watchSourceIcons } from './shared/run-record/run-sources.js';
import { keepScrollBoxesOffTheirEdges, settleScrollBoxesOffTheirEdges } from './app/ui/motion/reader-scroll-guard.js';
import { installPressFeedback } from './app/ui/motion/press-feedback.js';
import { installSelectBlur } from './app/ui/forms/select-blur.js';
import { installIconTooltips } from './app/ui/tooltips/icon-tooltips.js';
import { installViewportLock } from './app/runtime/features/viewport-lock.js';
import { watchPageStill } from './app/ui/page-still.js';
import { SERVICES, getService, provideService } from './app/runtime/services.js';
import { keysCloudAnswered } from './app/runtime/security/keys-settled.js';

preloadRail(document);

// The app follows what is seen on a phone (the keyboard, the browser's bars): see viewport-lock.js.
installViewportLock(window, document);
// (Numbers of a real phone for a list that does not follow the finger, on the screen: only with `?meter=1` in the address.)
if (/[?&]meter=1\b/.test(window.location.search)) void import('./app/runtime/diagnostics/touch-meter.js').then(({ startTouchMeter }) => startTouchMeter());
watchPageStill(document);

const recordBootstrapMilestone = (markName, measureName) => {
  markStartup(markName);
  measureStartup(
    measureName,
    STARTUP_MARKS.BOOTSTRAP_START,
    markName
  );
};

async function bootstrap() {
  markStartup(STARTUP_MARKS.BOOTSTRAP_START);
  // The typesetter of formulas (app/vendors/katex-vendor.js) and the other libraries are loaded by the modules that use them, when they are first used.
  if (isPasswordRecoveryRoute(window.location.pathname)) {
    await import('./styles/password-recovery.css');
    const { initializePasswordRecoveryPage } = await import(
      './app/auth/password-recovery-page.js'
    );
    await initializePasswordRecoveryPage({ window, document });
    recordBootstrapMilestone(
      STARTUP_MARKS.PASSWORD_RECOVERY_INTERACTIVE,
      STARTUP_MEASURES.TO_PASSWORD_RECOVERY_INTERACTIVE
    );
    return;
  }

  // The sign-in of the browser extension, in a tab of its own (before anything of the app, which would take the answer of Google for its own).
  const signsInFor = panelLoginDevice(window);
  if (signsInFor) {
    await import('./styles/password-recovery.css');
    const { initializePanelLoginPage } = await import('./app/auth/panel-login-page.js');
    await initializePanelLoginPage({ window, document, device: signsInFor });
    return;
  }

  // A link someone shared (noureon.com/s/<code>) opens the page that reads it; for someone signed in, the app, which shows it there.
  if (isShareRoute(window.location.pathname) && !(await handShareToApp(window, { resolveIdentity: resolveStartupIdentity }))) {
    await import('./app/share-page/share-page-styles.js');
    const { initializeSharePage } = await import('./app/share-page/share-page.js');
    await initializeSharePage({ window, document });
    return;
  }

  // A scheduled task someone shared (noureon.com/schedules/<code>): a page of its own for everyone, so that it is there at once. The app would have to read the whole workspace first, which on an iPhone with
  // the app open in another tab may not answer at all (Allen's recording of 21:01, 2026-12-26).
  if (sharedTaskCodeOf(window.location.pathname)) {
    await import('./styles/schedule-share.css');
    const { initializeScheduleSharePage } = await import('./app/share-page/schedule-share-page.js');
    await initializeScheduleSharePage({ window, document });
    return;
  }

  // A space someone shared (noureon.com/spaces/<code>): the same way, a page of its own.
  if (sharedSpaceCodeOf(window.location.pathname)) {
    await Promise.all([import('./styles/schedule-share.css'), import('./styles/space-share.css')]);
    const { initializeSpaceSharePage } = await import('./app/share-page/space-share-page.js');
    await initializeSpaceSharePage({ window, document });
    return;
  }

  // Where the owner of the service looks after the service (the reports of shared conversations, the browser agent); only an account that is allowed to gets anything.
  if (isAdminRoute(window.location.pathname)) {
    await import('./app/share-page/share-page-styles.js');
    const { initializeAdminPage } = await import('./app/admin-page/admin-page.js');
    await initializeAdminPage({ window, document });
    return;
  }

  // An invitation to a project (noureon.com/join/<code>): the code waits for the app, which asks about it once there is a signed-in cloud account.
  if (isJoinRoute(window.location.pathname)) rememberJoinCode(window);
  if (isChatLinkRoute(window.location.pathname)) rememberChatLink(window);
  rememberInviteCode(window); // a link to an invite code of the browser agent (#browser-invite=...)

  mountAppShell(appShell);
  setStartupProgress(STARTUP_STEPS.script);
  recordBootstrapMilestone(
    STARTUP_MARKS.SHELL_MOUNTED,
    STARTUP_MEASURES.TO_SHELL
  );
  const startupLanguage = readLoginLanguage() || readLastUiLanguage() || detectSystemLanguage() || 'zh-TW';
  setStartupLanguage(startupLanguage);
  const startupDataReady = Promise.all([
    import('./data/i18n.js'),
    // The words of the language the page starts in (the one startup-lifecycle picks): only that language is loaded (NOU-17).
    ensureLanguage(startupLanguage),
    import('./data/astras-data.js'),
    import('./data/version.js')
  ]).then(() => {
    recordBootstrapMilestone(
      STARTUP_MARKS.STARTUP_DATA_READY,
      STARTUP_MEASURES.TO_STARTUP_DATA
    );
    setStartupProgress(STARTUP_STEPS.data);
  });
  const identityAndRequiredAuthReady = resolveStartupIdentity().then(async (resolvedIdentity) => {
    let startupIdentity = resolvedIdentity;
    recordBootstrapMilestone(
      STARTUP_MARKS.IDENTITY_RESOLVED,
      STARTUP_MEASURES.TO_IDENTITY
    );
    setStartupProgress(STARTUP_STEPS.identity);
    // The page that shows while the app loads is for the ones who come back to a workspace (public/startup-language.js).
    rememberWorkspaceHint(startupIdentity.mode);
    const auth = startupIdentity.mode === 'local'
      ? null
      : await initializeStartupAuthBridge({ window, document, startupIdentity });
    if (!startupIdentity.safeToReadWorkspace) {
      startupIdentity = await resolveStartupIdentity();
    }
    if (!startupIdentity.safeToReadWorkspace) {
      throw new Error('Noureon cannot verify the cached cloud workspace owner. Sign in again before loading this workspace.');
    }
    return { auth, startupIdentity };
  });
  const [{ auth, startupIdentity }] = await Promise.all([
    identityAndRequiredAuthReady,
    startupDataReady
  ]);

  const cloudSyncBootstrapQueue = startupIdentity.mode !== 'local' && auth?.session?.user
    ? installCloudSyncBootstrapQueue({
        window,
        username: `supabase:${auth.session.user.id}`
      })
    : null;
  const chatApp = await import('./app/chat-app.js');
  setStartupProgress(STARTUP_STEPS.app);
  await chatApp.chatAppReady;
  setStartupProgress(STARTUP_STEPS.workspace);
  await waitForRail(document);
  dismissStartupSkeleton(document);
  keepChatOffItsEdges(document.getElementById('chat-container'));
  keepScrollBoxesOffTheirEdges(document);
  settleScrollBoxesOffTheirEdges(document);
  easeSavedDetails(document);
  watchSourceIcons(document);
  installPressFeedback(document);
  installSelectBlur(document);
  void import('./styles/select-arrow.css').catch(() => {});
  installIconTooltips(document);
  recordBootstrapMilestone(
    STARTUP_MARKS.RUNTIME_INTERACTIVE,
    STARTUP_MEASURES.TO_RUNTIME_INTERACTIVE
  );
  measureStartup(
    STARTUP_MEASURES.NAVIGATION_TO_RUNTIME_INTERACTIVE,
    STARTUP_MARKS.NAVIGATION_START,
    STARTUP_MARKS.RUNTIME_INTERACTIVE
  );
  void scheduleArchiveVendorPrewarm({
    windowTarget: window,
    navigatorTarget: navigator,
    loadArchiveVendor
  });

  if (startupIdentity.mode === 'local') {
    void initializeLocalAuthBridgeInBackground({ window, document, startupIdentity });
  }

  markStartup(STARTUP_MARKS.CLOUD_SYNC_START);
  // (The token of someone who comes back after an hour is renewed while the page opens; an account that was signed out in the meantime goes to the sign-in page, as at any start.)
  const settledSession = settleStartupSession(startupIdentity).then(({ session, signedOut }) => {
    if (signedOut) { window.location.reload(); return new Promise(() => {}); }
    return startupIdentity.renewal ? session : auth?.session;
  });
  const cloudSyncReady = startupIdentity.mode !== 'local' && auth?.session?.user
    ? retryAsync(async () => {
        const { initializeCloudWorkspaceSync } = await import('./app/sync/cloud-workspace-sync.js');
        return initializeCloudWorkspaceSync({
          window,
          session: await settledSession,
          bootstrapQueue: cloudSyncBootstrapQueue
        });
      }, {
        maxAttempts: 4,
        delays: [300, 1200, 4000],
        shouldRetry: () => getService(SERVICES.workspaceSync) === cloudSyncBootstrapQueue?.stub,
        onRetry: (error, attempt) => {
          console.warn(`Noureon cloud sync initialization attempt ${attempt} failed; retrying:`, error);
        }
      })
    : Promise.resolve({
        enabled: false,
        reason: startupIdentity.mode === 'local' ? 'local-identity' : 'no-session'
      });
  provideService(SERVICES.workspaceSyncReady, cloudSyncReady);
  // The keys the sync brings are in the page a moment after it is ready (the unlock that is remembered reads them): the header waits for that, then tells whether a key is missing.
  const keysAnswered = () => setTimeout(keysCloudAnswered, 300);
  void cloudSyncReady.then(keysAnswered, keysAnswered);
  void cloudSyncReady.then(() => {
    markStartup(STARTUP_MARKS.CLOUD_SYNC_READY);
    measureStartup(
      STARTUP_MEASURES.CLOUD_SYNC,
      STARTUP_MARKS.CLOUD_SYNC_START,
      STARTUP_MARKS.CLOUD_SYNC_READY
    );
    measureStartup(
      STARTUP_MEASURES.TO_CLOUD_SYNC_READY,
      STARTUP_MARKS.BOOTSTRAP_START,
      STARTUP_MARKS.CLOUD_SYNC_READY
    );
  }).catch((error) => {
    console.warn('Noureon cloud sync could not initialize after retrying; local changes remain queued for the next reload:', error);
  });
}

const endWatch = watchStartup(document);
bootstrap().finally(endWatch).catch((error) => {
  recordBootstrapMilestone(
    STARTUP_MARKS.BOOTSTRAP_FAILED,
    STARTUP_MEASURES.TO_FAILURE
  );
  console.error('Noureon failed to bootstrap:', error);
  if (!showStartupFailure(error, document)) {
    document.body.innerHTML = '<main style="padding:2rem;font-family:system-ui,sans-serif"><h1>Noureon failed to start</h1></main>';
  }
  // The storage of this device is not there for this tab: the page starts over when it is.
  if (/^storage-/.test(error?.code || '')) {
    void Promise.all([import('./app/bootstrap/storage-comes-back.js'), import('./app/runtime/kernel/storage-adapter.js')])
      .then(([{ startOverWhenStorageAnswers }, { createRuntimeStorageAdapter }]) => startOverWhenStorageAnswers({ makeStorage: createRuntimeStorageAdapter, reload: () => window.location.reload() }));
  }
});
