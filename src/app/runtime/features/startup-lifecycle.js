import { getRuntimeText } from '../i18n/runtime-texts.js';
import { installStaleChunkRecovery } from '../../../pwa/stale-chunk-recovery.js';
import { detectSystemLanguage, readLastUiLanguage, readLoginLanguage, rememberLoginLanguage } from './login-language.js';
import { languageOfPath } from '../../../data/language-addresses.js';
import { SERVICES, provideService } from '../services.js';

export function createStartupLifecycle({
    window,
    document,
    globalObject = globalThis,
    elements,
    getConfig,
    setCurrentUser,
    getItem,
    getUserKey,
    loadConfig,
    loadAppData,
    applyLanguage,
    getText = () => '',
    applyUiTheme,
    initChatApp,
    handleLogin,
    handleImportOnAuth,
    processAuthImport,
    toggleModal,
    installTouchGuards,
    registerServiceWorker,
    showCustomDialog,
    getComputedStyle
} = {}) {
    const enhanceLocalizedFileInput = (input) => {
        if (!input || input.dataset?.localizedFileInput === 'true') return;
        if (
            typeof document?.createElement !== 'function' ||
            typeof input.insertAdjacentElement !== 'function' ||
            !input.classList
        ) return;
        input.dataset.localizedFileInput = 'true';
        input.classList.add('sr-only');

        const wrapper = document.createElement('div');
        wrapper.className = 'localized-file-input flex flex-wrap items-center gap-3';

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'px-4 py-2 rounded-full border-0 text-sm font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100';
        button.dataset.langKey = 'selectFile';
        button.textContent = getRuntimeText(getConfig().uiLanguage, 'chooseFile');
        button.addEventListener('click', () => input.click());

        const fileName = document.createElement('span');
        fileName.className = 'localized-file-input-name text-sm text-[var(--text-secondary)] truncate';
        fileName.dataset.langKey = 'noFileSelected';
        fileName.textContent = getRuntimeText(getConfig().uiLanguage, 'noFileSelected');

        input.addEventListener('change', () => {
            const selectedFile = input.files?.[0];
            if (selectedFile) {
                delete fileName.dataset.langKey;
                fileName.textContent = selectedFile.name;
            } else {
                fileName.dataset.langKey = 'noFileSelected';
                fileName.textContent = getRuntimeText(getConfig().uiLanguage, 'noFileSelected');
                applyLanguage(getConfig().uiLanguage);
            }
        });

        wrapper.appendChild(button);
        wrapper.appendChild(fileName);
        input.insertAdjacentElement('afterend', wrapper);
    };

    function bindAuthStartupListeners() {
        elements.authForm.addEventListener('submit', handleLogin);
        enhanceLocalizedFileInput(elements.importFileInputAuth);

        const toggleAuthImportButton = () => {
            const username = elements.usernameInput.value.trim();
            const password = elements.passwordInput.value;
            elements.importBtnAuth.disabled = !(username && password);
        };

        elements.usernameInput.addEventListener('input', toggleAuthImportButton);
        elements.passwordInput.addEventListener('input', toggleAuthImportButton);
        elements.importBtnAuth.addEventListener('click', handleImportOnAuth);
        elements.confirmImportBtnAuth.addEventListener('click', processAuthImport);
        elements.cancelImportBtnAuth.addEventListener('click', () => toggleModal(elements.importDataModalAuth, false));
    }

    async function initializeApp() {
        // The language picked on the sign-in page before the page was reloaded (signing in reloads it) is kept; so is the one the app was last in
        // (a person who signed out sees the home page in it, not in Chinese again). A first visit, with neither, follows the language of the system.
        // The home page of a language (noureon.com/fr) comes in that language for a visitor who never picked one, so that a search engine reads it in it too.
        const addressLanguage = languageOfPath(window?.location?.pathname);
        const pickedLanguage = readLoginLanguage() || readLastUiLanguage() || addressLanguage || detectSystemLanguage();
        if (pickedLanguage) {
            const config = getConfig();
            config.uiLanguage = pickedLanguage;
            config.aiDefaultLanguage = pickedLanguage;
        }
        applyLanguage(pickedLanguage || 'zh-TW');

        const lastUsername = await getItem('chat_lastUser');
        if (lastUsername) {
            const userKey = getUserKey(lastUsername);
            const savedUser = await getItem(userKey);

            if (savedUser) {
                setCurrentUser(JSON.parse(savedUser));
                // Someone already signed in is in the application, not on the home page of a language: the address is the application's own.
                if (addressLanguage) window.history?.replaceState?.(null, '', '/');
                await loadConfig();
                await loadAppData();
                applyUiTheme();
                elements.authContainer.style.display = 'none';
                elements.appContainer.classList.remove('hidden');
                elements.appContainer.classList.add('visible');
                await initChatApp();
                return;
            }
        }

        if (lastUsername) {
            elements.usernameInput.value = lastUsername;
        }
        document.getElementById('auth-container').classList.add('visible');
        // The home page between the first screen and the form is built once the sign-in page shows (ui/home/home-page.js).
        import('../../ui/home/home-page.js')
            .then(({ mountHomePage }) => mountHomePage({ document, window }))
            .catch((error) => console.warn('The home page could not be built', error));
    }

    function measureTextareaHeight() {
        const textarea = elements.messageInput;
        if (!textarea) return;

        textarea.style.height = 'auto';

        const computedStyle = getComputedStyle(textarea);
        const fontSize = parseFloat(computedStyle.fontSize) || 16;
        const lineHeight = parseFloat(computedStyle.lineHeight) || fontSize * 1.5;
        const paddingTop = parseFloat(computedStyle.paddingTop) || 0;
        const paddingBottom = parseFloat(computedStyle.paddingBottom) || 0;
        const paddingLeft = parseFloat(computedStyle.paddingLeft) || 0;
        const paddingRight = parseFloat(computedStyle.paddingRight) || 0;
        const wrapper = textarea.closest('.input-wrapper');
        const singleLineHeight = lineHeight + paddingTop + paddingBottom;
        const collapsedMaxHeight = (lineHeight * 10) + paddingTop + paddingBottom;
        const initialScrollHeight = textarea.scrollHeight;
        const hasInputText = textarea.value.length > 0;
        const wasMultilineLayout = wrapper?.classList.contains('has-multiline-input') || false;
        const isDesktopInput = window.matchMedia('(min-width: 769px)').matches;
        const firstLineWouldWrap = hasInputText && isDesktopInput && !wasMultilineLayout && (() => {
            const contentWidth = textarea.clientWidth - paddingLeft - paddingRight;
            if (contentWidth <= 0) return false;

            const measurementCanvas = measureTextareaHeight.measurementCanvas
                || (measureTextareaHeight.measurementCanvas = document.createElement('canvas'));
            const measurementContext = measurementCanvas.getContext('2d');
            measurementContext.font = [
                computedStyle.fontStyle,
                computedStyle.fontVariant,
                computedStyle.fontWeight,
                computedStyle.fontSize,
                computedStyle.fontFamily
            ].join(' ');
            const letterSpacing = parseFloat(computedStyle.letterSpacing) || 0;

            return textarea.value.split('\n').some(line => {
                if (!line) return false;
                const spacingWidth = Math.max(0, line.length - 1) * letterSpacing;
                return measurementContext.measureText(line).width + spacingWidth >= contentWidth - 1;
            });
        })();
        const useMultilineLayout = isDesktopInput && hasInputText && (
            wasMultilineLayout
            || textarea.value.includes('\n')
            || initialScrollHeight > singleLineHeight + 2
            || firstLineWouldWrap
        );
        if (wrapper && isDesktopInput) {
            wrapper.classList.toggle('has-multiline-input', useMultilineLayout);
        } else if (wrapper) {
            wrapper.classList.remove('has-multiline-input');
        }

        const expandButton = elements.expandInputButton || document.getElementById('expand-input-btn');
        const canExpand = isDesktopInput && initialScrollHeight > collapsedMaxHeight + 1;
        if (!canExpand) wrapper?.classList.remove('is-composer-expanded');
        wrapper?.classList.toggle('has-overflowing-input', canExpand);

        const isExpanded = canExpand && wrapper?.classList.contains('is-composer-expanded');
        const viewportHeight = Number(window.innerHeight) || 800;
        const expandedMaxHeight = Math.max(collapsedMaxHeight, Math.floor(viewportHeight * 0.56));
        const heightLimit = isExpanded ? expandedMaxHeight : collapsedMaxHeight;

        if (expandButton) {
            expandButton.classList.toggle('hidden', !canExpand);
            expandButton.setAttribute('aria-expanded', String(Boolean(isExpanded)));
            const expandLabel = getText(isExpanded ? 'collapseInput' : 'expandInput');
            if (expandLabel) {
                expandButton.setAttribute('aria-label', expandLabel);
                expandButton.setAttribute('title', expandLabel);
            }
        }

        textarea.style.maxHeight = `${heightLimit}px`;
        textarea.style.height = `${Math.min(initialScrollHeight, heightLimit)}px`;
        textarea.style.overflowY = canExpand ? 'auto' : 'hidden';
    }

    // The box is measured when the text changes, but the page around it can still be moving (the first message of a chat takes the box down to the bottom, a keyboard goes away, a
    // card comes in above it): a height taken in the middle of that stayed, one line too tall, until the next key. So it is measured again once the page has settled.
    let settleTimers = [];
    function adjustTextareaHeight() {
        measureTextareaHeight();
        const later = globalObject.setTimeout;
        if (typeof later !== 'function') return;
        settleTimers.forEach((timer) => globalObject.clearTimeout?.(timer));
        settleTimers = [120, 450].map((ms) => later(measureTextareaHeight, ms));
    }

    function bindLoginLanguageSwitcher() {
        elements.loginLangBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            elements.loginLangMenu.classList.toggle('visible');
        });
        document.addEventListener('click', (event) => {
            if (!elements.loginLanguageSwitcher.contains(event.target)) {
                elements.loginLangMenu.classList.remove('visible');
            }
        });
        elements.loginLangMenu.addEventListener('click', (event) => {
            event.preventDefault();
            const lang = event.target.dataset.lang;
            if (lang) {
                const config = getConfig();
                config.uiLanguage = lang;
                config.aiDefaultLanguage = lang;
                rememberLoginLanguage(lang);
                applyLanguage(lang);
                elements.loginLangMenu.classList.remove('visible');
            }
        });
    }

    function runStartupPostlude() {
        provideService(SERVICES.showUpdateDialog, typeof showCustomDialog === 'function' ? showCustomDialog : null);
        installTouchGuards();
        registerServiceWorker();
        // A page left open across a deployment offers a reload when it cannot load a new piece of the app.
        installStaleChunkRecovery();
    }

    return {
        bindAuthStartupListeners,
        initializeApp,
        bindLoginLanguageSwitcher,
        adjustTextareaHeight,
        runStartupPostlude
    };
}
