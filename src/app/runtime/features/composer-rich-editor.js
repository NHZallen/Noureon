import { createLinkChipElement, splitAtAddresses } from '../../ui/links/link-chip.js';
import { isTouched } from '../../ui/motion/phone-slide.js';
import { findAddresses } from '../reply/linked-pages.js';
import { keepCaretPlace, withoutPlace } from './composer-caret-place.js';

const LINK_SELECTOR = '.composer-link-token';
const TOKEN_SELECTOR = '.composer-inline-mode-token';
const SEPARATOR_SELECTOR = '.composer-inline-mode-separator';
const BLOCK_ELEMENTS = new Set(['DIV', 'P', 'LI']);

const isElement = (node) => node?.nodeType === 1;
const isToken = (node) => isElement(node) && node.matches(TOKEN_SELECTOR);
const isLink = (node) => isElement(node) && node.matches(LINK_SELECTOR);
const isSeparator = (node) => isElement(node) && node.matches(SEPARATOR_SELECTOR);
/** A text with nothing in it, or with the place of the caret only. */
const isNothing = (node) => node?.nodeType === 3 && !withoutPlace(node.data);
const containsNode = (editor, node) => node === editor || Boolean(node && editor.contains(node));
const getTokenLabel = (token) => {
    const content = token.querySelector('.input-indicator-content')?.cloneNode(true);
    content?.querySelector('.input-indicator-leading')?.remove();
    return content?.textContent?.replace(/\s+/g, ' ').trim()
        || token.textContent?.replace(/\s+/g, ' ').trim()
        || '';
};
const dispatchComposerInput = (editor) => editor.dispatchEvent(
    new editor.ownerDocument.defaultView.Event('input', { bubbles: true })
);

function serializeComposerNode(node) {
    if (node?.nodeType === 3) return withoutPlace(node.data);
    if (isLink(node)) return node.dataset.url || '';
    if (!isElement(node) || isToken(node)) return '';
    if (isSeparator(node)) return ' ';
    if (node.tagName === 'BR') return '\n';

    let value = '';
    Array.from(node.childNodes).forEach((child, index, children) => {
        const isBlock = isElement(child) && BLOCK_ELEMENTS.has(child.tagName);
        if (isBlock && value && !value.endsWith('\n')) value += '\n';
        value += serializeComposerNode(child);
        if (isBlock && index < children.length - 1 && !value.endsWith('\n')) value += '\n';
    });
    return value.replace(/\u00a0/g, ' ');
}

function serializeComposerDisplaySegments(node, segments = []) {
    const appendText = (text) => {
        if (!text) return;
        const previous = segments.at(-1);
        if (previous?.type === 'text') previous.text += text;
        else segments.push({ type: 'text', text });
    };
    if (isLink(node)) {
        segments.push({ type: 'link', url: node.dataset.url || '' });
        return segments;
    }
    if (isToken(node)) {
        if (node.dataset.indicatorId !== 'model-council-indicator') {
            segments.push({
                type: 'mode',
                indicatorId: node.dataset.indicatorId,
                label: getTokenLabel(node)
            });
        }
        return segments;
    }
    if (isSeparator(node)) {
        appendText(' ');
        return segments;
    }
    if (node?.nodeType === 3) {
        appendText(withoutPlace(node.data).replace(/\u00a0/g, ' '));
        return segments;
    }
    if (!isElement(node)) return segments;
    if (node.tagName === 'BR') {
        appendText('\n');
        return segments;
    }
    Array.from(node.childNodes).forEach((child, index, children) => {
        const isBlock = isElement(child) && BLOCK_ELEMENTS.has(child.tagName);
        const previousText = segments.at(-1)?.text || '';
        if (isBlock && segments.length && !previousText.endsWith('\n')) appendText('\n');
        serializeComposerDisplaySegments(child, segments);
        const lastText = segments.at(-1)?.text || '';
        if (isBlock && index < children.length - 1 && !lastText.endsWith('\n')) appendText('\n');
    });
    return segments;
}

const MODE_SIGNS = { 'search-indicator': '🌐 ', 'learning-mode-indicator': '📖 ', 'astras-input-indicator': '✦ ' };
/** The same as one text, with a sign before the name of a function that has one. */
const displayText = (editor) => serializeComposerDisplaySegments(editor)
    .map((segment) => (segment.type === 'mode' ? `${MODE_SIGNS[segment.indicatorId] || ''}${segment.label}` : segment.url ?? segment.text)).join('');

function setCaret(editor, document, node, offset) {
    const selection = document.getSelection?.();
    if (!selection) return;
    // (Before the place of the caret is in it: WebKit draws none between a tag and that.)
    const place = node === editor ? editor.childNodes[offset] : null;
    if (isNothing(place) && place.data) [node, offset] = [place, place.data.length];
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    editor.__composerSavedRange = range.cloneRange();
}

function saveSelection(editor, document) {
    const selection = document.getSelection?.();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (containsNode(editor, range.startContainer) && containsNode(editor, range.endContainer)) {
        editor.__composerSavedRange = range.cloneRange();
    }
}

/** Where the next thing goes: at the caret, or where it was last when the box is not typed in (the selection of the page stays where it was then, whatever was put in since), or at the end. */
function getInsertionRange(editor, document) {
    const selection = document.getSelection?.();
    const now = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const last = editor.__composerSavedRange;
    const found = (document.activeElement === editor ? [now, last] : [last, now])
        .find((range) => range && containsNode(editor, range.startContainer) && containsNode(editor, range.endContainer));
    if (found) return found.cloneRange();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    return range;
}

function insertTokenAtCaret(editor, document, token, separator) {
    const range = getInsertionRange(editor, document);
    if (range.collapsed && range.startContainer.nodeType === 3) {
        const text = range.startContainer.data || '';
        if (/\s/.test(text.charAt(range.startOffset))) {
            range.setEnd(range.startContainer, range.startOffset + 1);
        }
    } else if (range.collapsed) {
        const nextNode = range.startContainer.childNodes?.[range.startOffset];
        if (nextNode?.nodeType === 3 && /^\s/.test(nextNode.data || '')) {
            range.setEnd(nextNode, 1);
        }
    }
    range.deleteContents();
    range.insertNode(separator);
    range.insertNode(token);
    // (Put into a text they leave empty pieces of it around them, and nothing that looks beside a tag for its space, or before the caret for a tag, found them there.)
    Array.from(editor.childNodes).forEach((node) => { if (node.nodeType === 3 && !node.data) node.remove(); });
    const place = keepCaretPlace(editor, document);
    const parent = place || separator.parentNode;
    const after = place ? place.data.length : Array.prototype.indexOf.call(parent.childNodes, separator) + 1;
    if (document.activeElement === editor || !isTouched(document.defaultView)) {
        setCaret(editor, document, parent, after);
        return;
    }
    // (A caret that is set gives the box the focus: on a phone that is not typed in it is only noted, for the next time.)
    range.setStart(parent, after);
    range.collapse(true);
    editor.__composerSavedRange = range;
}

// Text with web addresses in it as nodes: the text, and a link chip (icon and short link) for each address. A chip is
// followed by a space, so the next word does not run into the address.
function nodesWithLinkChips(document, text, { closeWithSpace = false } = {}) {
    const pieces = splitAtAddresses(text);
    const nodes = [];
    pieces.forEach((piece, index) => {
        if (piece.url) {
            nodes.push(createLinkChipElement(document, piece.url));
            const next = pieces[index + 1];
            if (closeWithSpace && !(next?.text && /^\s/.test(next.text))) nodes.push(document.createTextNode(' '));
        } else {
            nodes.push(document.createTextNode(piece.text));
        }
    });
    return nodes;
}

// A web address typed (not pasted) becomes a chip when the space after it is typed.
function chipTypedAddress(editor, document) {
    const selection = document.getSelection?.();
    if (!selection?.rangeCount || !selection.isCollapsed) return false;
    const { startContainer: node, startOffset: offset } = selection.getRangeAt(0);
    if (node?.nodeType !== 3 || !containsNode(editor, node) || node.parentNode?.closest?.(LINK_SELECTOR)) return false;
    const before = node.data.slice(0, offset);
    const word = /([^\s\u200b]+)\s$/.exec(before)?.[1];
    if (!word) return false;
    const [found] = findAddresses(word);
    if (!found || found.start !== 0 || found.end !== word.length) return false;
    const range = document.createRange();
    range.setStart(node, offset - 1 - word.length);
    range.setEnd(node, offset - 1);
    range.deleteContents();
    const chip = createLinkChipElement(document, found.url);
    range.insertNode(chip);
    const rest = chip.nextSibling;
    if (rest?.nodeType === 3) setCaret(editor, document, rest, Math.min(1, rest.data.length));
    return true;
}

function updateEditableState(editor, disabled) {
    if (editor.getAttribute('aria-disabled') === String(disabled) && editor.getAttribute('contenteditable') === (disabled ? 'false' : 'plaintext-only')) return;
    editor.setAttribute('aria-disabled', String(disabled));
    editor.setAttribute('contenteditable', disabled ? 'false' : 'plaintext-only');
    editor.classList.toggle('is-disabled', disabled);
}

/**
 * Puts words into the box where the caret is (at the end when it never had one): voice input (ui/voice). `spaced(before)` gives the words as they follow what is before them.
 * A box that does not have the focus does not take it, so a phone's keyboard stays down.
 */
export function insertComposerText(editor, document, spaced) {
    if (!editor?.matches?.('[data-composer-editor]')) return false;
    const range = getInsertionRange(editor, document);
    range.deleteContents();
    const before = document.createRange();
    before.selectNodeContents(editor);
    before.setEnd(range.startContainer, range.startOffset);
    const words = document.createTextNode(spaced(withoutPlace(before.toString())));
    range.insertNode(words);
    if (document.activeElement === editor) {
        setCaret(editor, document, words, words.data.length);
    } else {
        range.setStart(words, words.data.length);
        range.collapse(true);
        editor.__composerSavedRange = range;
    }
    dispatchComposerInput(editor);
    return true;
}

export function initializeComposerRichEditor({
    editor,
    inputIndicatorContainer,
    document = editor?.ownerDocument
} = {}) {
    if (!editor?.matches?.('[data-composer-editor]') || editor.dataset.composerReady === 'true') return false;

    const initialPlaceholder = String(editor.placeholder || editor.dataset.placeholder || '');
    let disabled = editor.getAttribute('aria-disabled') === 'true';
    // Where the caret was after the last tag, it is in the place that is made there.
    const caretAfterTags = () => {
        const place = keepCaretPlace(editor, document);
        const selection = place && document.activeElement === editor && document.getSelection?.();
        if (selection?.isCollapsed && selection.anchorNode === editor && editor.childNodes[selection.anchorOffset - 1] === place.previousSibling) setCaret(editor, document, place, place.data.length);
    };
    // The words that ask stand beside the editor on a phone (mobile-composer-layout.css), and the box is told when they are to be seen. (Told, not left to the styles: WebKit goes on showing what a
    // `:has(:empty)` put there when the box has got its first word.) They are an element, so that the words that are seen are the ones that move (ui/composer/box-lines.js).
    const form = editor.closest?.('#chat-form');
    const asking = editor.closest?.('.input-wrapper') || form;
    const ask = form && Object.assign(document.createElement('span'), { className: 'composer-ask' });
    ask?.setAttribute('aria-hidden', 'true');
    ask && form.prepend(ask);
    // On the one-line box of a phone they take the finger (mobile-composer-layout.css): pressed, they are no field, so an iPhone raises no magnifying glass while the box is held to speak
    // (ui/voice/voice-hold.js). A tap on them types in the box, in the press itself.
    ask?.addEventListener('click', () => { if (editor.getAttribute('aria-disabled') !== 'true') editor.focus(); });
    const askOnForm = () => {
        if (!form) return;
        const words = editor.dataset.placeholder || '';
        if (ask.textContent !== words) ask.textContent = words;
        asking.toggleAttribute('data-asks', !editor.firstChild && !disabled);
    };
    Object.defineProperties(editor, {
        value: {
            configurable: true,
            get: () => serializeComposerNode(editor),
            set: (nextValue) => {
                const inlineNodes = Array.from(editor.querySelectorAll(`${TOKEN_SELECTOR}, ${SEPARATOR_SELECTOR}`));
                editor.replaceChildren(...inlineNodes);
                const text = String(nextValue ?? '');
                if (text) editor.append(...nodesWithLinkChips(document, text));
                caretAfterTags();
            }
        },
        displayValue: {
            configurable: true,
            get: () => displayText(editor)
        },
        displaySegments: {
            configurable: true,
            get: () => serializeComposerDisplaySegments(editor)
        },
        placeholder: {
            configurable: true,
            get: () => editor.dataset.placeholder || '',
            set: (value) => {
                const next = String(value ?? '');
                if (editor.dataset.placeholder === next) return;
                editor.dataset.placeholder = next;
                askOnForm();
                // A long notice wraps: the box is sized again for it, as it is for what is typed.
                editor.dispatchEvent(new editor.ownerDocument.defaultView.Event('composerplaceholderchange'));
            }
        },
        disabled: {
            configurable: true,
            get: () => disabled,
            set: (value) => {
                disabled = Boolean(value);
                updateEditableState(editor, disabled);
                askOnForm();
            }
        }
    });
    const { MutationObserver } = editor.ownerDocument.defaultView;
    if (form && MutationObserver) new MutationObserver(askOnForm).observe(editor, { childList: true });

    editor.placeholder = initialPlaceholder;
    askOnForm();
    editor.disabled = disabled;
    editor.dataset.composerReady = 'true';
    ['focus', 'keyup', 'mouseup'].forEach((eventName) => {
        editor.addEventListener(eventName, () => saveSelection(editor, document));
    });
    editor.addEventListener('input', (event) => {
        if (event?.inputType === 'insertText' && event.data === ' ') chipTypedAddress(editor, document);
        const onlyPlaceholderBreak = editor.childNodes.length === 1 && editor.firstChild?.tagName === 'BR';
        if (onlyPlaceholderBreak && !editor.querySelector(TOKEN_SELECTOR)) {
            editor.replaceChildren();
            setCaret(editor, document, editor, 0);
        } else {
            // (`inputType`: done by the person, not told by the page.)
            if (event?.inputType && !event.isComposing) switchOffWhatWent(editor, inputIndicatorContainer);
            if (!event?.isComposing) caretAfterTags();
            if (document.activeElement === editor) saveSelection(editor, document);
        }
    });
    editor.addEventListener('compositionend', caretAfterTags);
    // (A keyboard that does not say which key it was, as those of Android: the same steps, and not the character of the caret's place, which nobody sees go.)
    editor.addEventListener('beforeinput', (event) => {
        if (event.inputType === 'deleteContentBackward') removeInlineComposerTokenOnDelete({ event: { key: 'Backspace', isComposing: event.isComposing, preventDefault: () => event.preventDefault() }, editor, inputIndicatorContainer });
    });
    editor.addEventListener('paste', (event) => {
        const plainText = event.clipboardData?.getData('text/plain');
        if (plainText == null) return;
        event.preventDefault();
        const range = getInsertionRange(editor, document);
        range.deleteContents();
        const nodes = nodesWithLinkChips(document, plainText, { closeWithSpace: true });
        if (nodes.length === 0) nodes.push(document.createTextNode(''));
        const last = nodes.at(-1);
        for (let index = nodes.length - 1; index >= 0; index -= 1) range.insertNode(nodes[index]);
        if (last.nodeType === 3) setCaret(editor, document, last, last.data.length);
        else setCaret(editor, document, last.parentNode, Array.prototype.indexOf.call(last.parentNode.childNodes, last) + 1);
        dispatchComposerInput(editor);
    });

    if (inputIndicatorContainer) {
        const syncFromIndicators = () => syncComposerInlineModeTokens({
            editor,
            inputIndicatorContainer,
            activeIndicatorIds: Array.from(inputIndicatorContainer.children)
                .filter((indicator) => indicator.matches('.input-indicator-item:not(.exit)'))
                .map((indicator) => indicator.id),
            document
        });
        editor.syncInlineModeTokens = syncFromIndicators;
        if (editor.ownerDocument.defaultView.MutationObserver) {
            const indicatorObserver = new editor.ownerDocument.defaultView.MutationObserver(syncFromIndicators);
            indicatorObserver.observe(
                inputIndicatorContainer,
                { attributes: true, attributeFilter: ['class'], childList: true, subtree: true }
            );
        }
        syncFromIndicators();
    }
    return true;
}

export function syncComposerInlineModeTokens({
    editor,
    inputIndicatorContainer,
    activeIndicatorIds = [],
    document = editor?.ownerDocument
} = {}) {
    if (!editor?.matches?.('[data-composer-editor]')) return false;
    const activeIds = new Set(activeIndicatorIds);
    let changed = false;

    editor.__placedModes = activeIds;
    editor.querySelectorAll(TOKEN_SELECTOR).forEach((token) => {
        if (activeIds.has(token.dataset.indicatorId)) return;
        const separator = token.nextSibling?.matches?.(SEPARATOR_SELECTOR) ? token.nextSibling : null;
        separator?.remove();
        token.remove();
        changed = true;
    });

    activeIndicatorIds.forEach((indicatorId) => {
        const source = inputIndicatorContainer?.querySelector(`#${indicatorId} .input-indicator-content`);
        if (!source) return;
        const sourceHtml = source.innerHTML;
        const existingToken = editor.querySelector(`${TOKEN_SELECTOR}[data-indicator-id="${indicatorId}"]`);
        if (existingToken) {
            if (existingToken.dataset.sourceHtml !== sourceHtml) {
                existingToken.replaceChildren(source.cloneNode(true));
                existingToken.dataset.sourceHtml = sourceHtml;
                changed = true;
            }
            return;
        }

        const token = document.createElement('span');
        token.className = 'composer-inline-mode-token';
        token.dataset.indicatorId = indicatorId;
        token.dataset.sourceHtml = sourceHtml;
        token.contentEditable = 'false';
        token.appendChild(source.cloneNode(true));

        const separator = document.createElement('span');
        separator.className = 'composer-inline-mode-separator';
        separator.contentEditable = 'false';
        separator.textContent = ' ';
        insertTokenAtCaret(editor, document, token, separator);
        changed = true;
    });

    if (changed) {
        dispatchComposerInput(editor);
    }
    return changed;
}

/** The function of a tag that was taken out of the box is switched off (by the button of the row the tags are made from), once. */
const switchOff = (editor, inputIndicatorContainer, indicatorId) => {
    if (editor.__placedModes && !editor.__placedModes.delete(indicatorId)) return;
    inputIndicatorContainer?.querySelector(`#${indicatorId} button[id^="close-"]`)?.click();
};

/** After something was deleted by the phone itself: a tag that went with it is a function that is not wanted any more. (It came back with the next one that was chosen: Allen, 2026-12-26.) */
function switchOffWhatWent(editor, inputIndicatorContainer) {
    const there = new Set(Array.from(editor.querySelectorAll(TOKEN_SELECTOR), (token) => token.dataset.indicatorId));
    for (const id of [...(editor.__placedModes || [])]) if (!there.has(id)) switchOff(editor, inputIndicatorContainer, id);
}

function adjacentNode(editor, range, direction) {
    let node = range.startContainer;
    let offset = range.startOffset;
    if (node.nodeType === 3) {
        // (The place of the caret is nothing to delete.)
        if (withoutPlace(direction < 0 ? node.data.slice(0, offset) : node.data.slice(offset))) return null;
    } else {
        const childIndex = direction < 0 ? offset - 1 : offset;
        let child = node.childNodes[childIndex];
        while (isNothing(child)) child = direction < 0 ? child.previousSibling : child.nextSibling;
        if (child) return child;
    }

    while (node && node !== editor) {
        let sibling = direction < 0 ? node.previousSibling : node.nextSibling;
        while (isNothing(sibling)) sibling = direction < 0 ? sibling.previousSibling : sibling.nextSibling;
        if (sibling) return sibling;
        node = node.parentNode;
    }
    return null;
}

export function removeInlineComposerTokenOnDelete({ event, editor, inputIndicatorContainer } = {}) {
    if (!event || !['Backspace', 'Delete'].includes(event.key)) return false;
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
    if (!editor?.matches?.('[data-composer-editor]')) return false;

    const selection = editor.ownerDocument.getSelection?.();
    if (!selection?.rangeCount) return false;
    const range = selection.getRangeAt(0);
    if (!containsNode(editor, range.startContainer)) return false;

    if (!selection.isCollapsed) {
        const selectedTokens = Array.from(editor.querySelectorAll(TOKEN_SELECTOR))
            .filter((token) => range.intersectsNode?.(token));
        if (selectedTokens.length === 0) return false;
        event.preventDefault();
        const indicatorIds = selectedTokens.map((token) => token.dataset.indicatorId);
        range.deleteContents();
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        indicatorIds.forEach((indicatorId) => switchOff(editor, inputIndicatorContainer, indicatorId));
        dispatchComposerInput(editor);
        return true;
    }

    const direction = event.key === 'Backspace' ? -1 : 1;
    const adjacent = adjacentNode(editor, range, direction);
    // (The first press takes the space after a tag, the next one the tag: one press too many while words are deleted does not take the function with them. Allen, 2026-12-26.)
    if (isSeparator(adjacent)) {
        event.preventDefault();
        const parent = adjacent.parentNode;
        const offset = Array.prototype.indexOf.call(parent.childNodes, adjacent);
        adjacent.remove();
        setCaret(editor, editor.ownerDocument, parent, Math.max(0, offset));
        dispatchComposerInput(editor);
        return true;
    }

    if (isLink(adjacent)) {
        event.preventDefault();
        const parent = adjacent.parentNode;
        const offset = Array.prototype.indexOf.call(parent.childNodes, adjacent);
        adjacent.remove();
        setCaret(editor, editor.ownerDocument, parent, Math.max(0, offset));
        dispatchComposerInput(editor);
        return true;
    }

    if (!isToken(adjacent)) return false;
    event.preventDefault();
    const indicatorId = adjacent.dataset.indicatorId;
    const parent = adjacent.parentNode;
    const offset = Array.prototype.indexOf.call(parent.childNodes, adjacent);
    if (direction > 0 && adjacent.nextSibling?.matches?.(SEPARATOR_SELECTOR)) {
        adjacent.nextSibling.remove();
    }
    adjacent.remove();
    setCaret(editor, editor.ownerDocument, parent, Math.max(0, offset));
    switchOff(editor, inputIndicatorContainer, indicatorId);
    dispatchComposerInput(editor);
    return true;
}
