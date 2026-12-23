import { BadBackupError, keepSettings, readBackupFile, replaceOrUndo, restoreBackupFiles } from './backup-restore.js';
import { setButtonBusy } from '../../ui/motion/busy-button.js';
import { getRuntimeText } from '../i18n/runtime-texts.js';

const getText = (i18n, language, key, fallback) => i18n?.[language]?.[key] || fallback;

export function createAuthImportLifecycle({
  elements,
  loadArchiveVendor,
  JSZip,
  getConfig,
  mutateConfig,
  mergeSensitiveApiKeys = (apiKeys) => {
    if (!apiKeys) return;
    mutateConfig((config) => {
      config.apiKeys = { ...config.apiKeys, ...apiKeys };
      return config;
    });
  },
  setCurrentUser,
  createPasswordRecord,
  getUserKey,
  setItem,
  getConversations = () => [],
  getFolders = () => [],
  getAstras = () => [],
  getPersonalMemories = () => [],
  replaceAllAppData,
  saveAppData,
  saveConfig,
  saveSensitiveConfig = async () => {},
  saveGeneratedImageBlob = async () => {},
  processInChunks,
  getBackupUsername,
  hashString,
  constantTimeEqual,
  showNotification,
  toggleModal,
  resolveImportedApiKeys = async (data) => data?.apiKeys || null,
  requestAnimationFrame,
  scheduleTimeout,
  delay,
  initChatApp,
  i18n,
  logger = console
} = {}) {
  const language = () => getConfig().uiLanguage;
  const text = (key, fallback) => getText(i18n, language(), key, fallback);
  const resolveArchiveVendor = typeof loadArchiveVendor === 'function'
    ? loadArchiveVendor
    : () => Promise.resolve(JSZip);
  const requireArchiveVendor = async () => {
    const loadedVendor = await resolveArchiveVendor();
    const JSZipCtor = loadedVendor?.JSZip || loadedVendor?.default || loadedVendor;
    if (typeof JSZipCtor !== 'function') {
      throw new TypeError('JSZip did not expose a usable constructor.');
    }
    return JSZipCtor;
  };

  function handleImportOnAuth() {
    toggleModal(elements.importDataModalAuth, true);
  }

  async function processAuthImport() {
    const username = elements.usernameInput.value.trim();
    const password = elements.passwordInput.value;
    const file = elements.importFileInputAuth.files[0];

    if (!file) {
      showNotification(text('selectFileError', 'Select a file.'), 'error');
      return;
    }

    const {
      importProgressContainerAuth,
      importProgressBarAuth,
      importStatusTextAuth,
      importPercentageAuth,
      confirmImportBtnAuth
    } = elements;

    importProgressContainerAuth.classList.remove('hidden');
    confirmImportBtnAuth.disabled = true;
    setButtonBusy(confirmImportBtnAuth, true);
    confirmImportBtnAuth.textContent = getRuntimeText(getConfig().uiLanguage, 'processing');

    const updateProgress = (percent, statusText) => {
      importProgressBarAuth.style.width = `${percent}%`;
      importPercentageAuth.textContent = `${Math.round(percent)}%`;
      if (statusText) importStatusTextAuth.textContent = statusText;
    };

    try {
      updateProgress(5, text('importReadingFile', 'Reading the file...'));

      const { data: rawData, zip } = await readBackupFile(file, {
        requireArchive: requireArchiveVendor,
        onStep: (step) => updateProgress(step === 'structure' ? 15 : 10, step === 'unzip'
          ? text('importUnzipping', 'Unzipping...')
          : text('importParsingJson', 'Reading the JSON...'))
      });

      updateProgress(20);

      const backupUsername = getBackupUsername(rawData);
      if (!backupUsername) {
        throw new Error(text('importInvalidFile', 'Invalid import file.'));
      }

      if (backupUsername !== username) {
        throw new Error(text('importAuthMismatch', 'Account or password does not match the import file.'));
      }

      if (rawData.user_credentials?.passwordHash) {
        const legacyHash = await hashString(password);
        if (!constantTimeEqual(rawData.user_credentials.passwordHash, legacyHash)) {
          throw new Error(text('importAuthMismatch', 'Account or password does not match the import file.'));
        }
      }

      const importedApiKeys = await resolveImportedApiKeys(rawData);

      updateProgress(30, text('importPreparing', 'Getting ready to import...'));

      // The account is made only when the backup has been read; a generated picture is saved under the name of the account, so it comes after.
      const targetUserJson = elements.authForm?.dataset?.importTargetUser;
      const nextUser = targetUserJson ? JSON.parse(targetUserJson) : await createPasswordRecord(username, password);

      const user = setCurrentUser(nextUser);
      const missing = await restoreBackupFiles({
        astras: rawData.astras,
        conversations: rawData.conversations,
        zip,
        processInChunks,
        saveGeneratedImageBlob,
        onAstras: (current, total) => updateProgress(30 + (current / total) * 10, text('importingNouras', 'Importing Nouras ({current}/{total})...').replace('{current}', current).replace('{total}', total)),
        onConversations: (current, total) => updateProgress(40 + (current / total) * 50, text('importingChats', 'Restoring chats ({current}/{total})...').replace('{current}', current).replace('{total}', total)),
        logger
      });

      updateProgress(95, text('importWriting', 'Saving to the database...'));

      const before = { conversations: getConversations(), folders: getFolders(), astras: getAstras(), personalMemories: getPersonalMemories() };
      const settings = keepSettings(getConfig, mutateConfig);
      await replaceOrUndo(async () => {
        replaceAllAppData({
          conversations: rawData.conversations || [],
          folders: rawData.folders || [],
          astras: rawData.astras || [],
          personalMemories: rawData.personalMemories || []
        });
        await saveAppData();
        if (rawData.settings) {
          const { theme: _retiredTheme, ...safeSettings } = rawData.settings;
          mutateConfig((config) => Object.assign(config, safeSettings));
        }
        if (importedApiKeys) {
          mergeSensitiveApiKeys(importedApiKeys);
          await saveSensitiveConfig();
        }
        await saveConfig();
        await setItem(getUserKey(user.username), JSON.stringify(user));
        await setItem('chat_lastUser', user.username);
      }, () => {
        // Nobody is signed in on this page: what is put back is what the page holds, and the account is not written until the end.
        replaceAllAppData(before);
        settings.undo();
        setCurrentUser(null);
      }, logger);
      if (elements.authForm?.dataset?.importTargetUser) delete elements.authForm.dataset.importTargetUser;

      updateProgress(100, text('importDone', 'Import complete!'));
      await delay(500);

      toggleModal(elements.importDataModalAuth, false);

      elements.authContainer.classList.add('fade-out');
      elements.appContainer.classList.remove('hidden');
      requestAnimationFrame(() => {
        elements.appContainer.classList.add('visible');
      });

      const hideAuthContainer = () => {
        elements.authContainer.style.display = 'none';
        elements.authContainer.classList.remove('visible');
      };
      elements.authContainer.addEventListener('transitionend', hideAuthContainer, { once: true });
      scheduleTimeout(hideAuthContainer, 500);

      initChatApp();
      showNotification(text('importSuccess', 'Import success.'), 'success');
      if (missing) showNotification(text('importMissingFiles', '{n} files of the backup could not be read; everything else was imported.').replace('{n}', missing), 'warning');
    } catch (error) {
      logger.error(error);
      const why = error instanceof BadBackupError ? text('importBadBackup', 'This file is not a Noureon backup, or it is damaged.') : error.message;
      showNotification(`${text('importFailed', 'Import failed')}: ${why}`, 'error');
      updateProgress(0, text('importFailed', 'Import failed'));
      importProgressBarAuth.classList.add('bg-red-500');
      importStatusTextAuth.classList.add('text-red-500');
    } finally {
      confirmImportBtnAuth.disabled = false;
      setButtonBusy(confirmImportBtnAuth, false);
      confirmImportBtnAuth.textContent = text('confirmAndImport', 'Confirm and import');
    }
  }

  return {
    handleImportOnAuth,
    processAuthImport
  };
}
