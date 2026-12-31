import { createToastCenter } from '../../ui/notifications/toast-center.js';
import { SERVICES, provideService } from '../services.js';

export function createDialogNotificationLifecycle({
  document,
  elements,
  setTimeout,
  clearTimeout,
  requestAnimationFrame,
  getText = (_key, fallback) => fallback
}) {
  const modalCloseStates = new WeakMap();

  const cancelPendingModalClose = (modalElement) => {
    const closeState = modalCloseStates.get(modalElement);
    if (!closeState) return;
    clearTimeout(closeState.timer);
    modalElement.removeEventListener('transitionend', closeState.onTransitionEnd);
    modalCloseStates.delete(modalElement);
  };

  // Pop-up notices in the top right; `options.action` is `{ label, onClick }` for a notice with one button.
  const toasts = createToastCenter({
    document,
    getContainer: () => elements.notificationContainer,
    setTimeout,
    clearTimeout,
    requestAnimationFrame,
    getText
  });
  const showNotification = (message, type = 'success', options = {}) => {
    toasts.show(message, type, options);
  };

  const toggleModal = (modalElement, show) => {
    if (!modalElement) return;
    cancelPendingModalClose(modalElement);
    if (show) {
      document.body.classList.add('modal-open');
      if (modalElement.id === 'search-modal') {
        document.body.classList.add('search-modal-open');
      }
      modalElement.classList.remove('hidden');
      requestAnimationFrame(() => {
        modalElement.classList.add('visible');
      });
    } else {
      document.body.classList.remove('modal-open');
      if (modalElement.id === 'search-modal') {
        document.body.classList.remove('search-modal-open');
      }
      modalElement.classList.remove('visible');
      const closeState = {};
      const onTransitionEnd = (event) => {
        if (modalCloseStates.get(modalElement) !== closeState) return;
        // (The end of the dialog's own way out: the button that was pressed ends its press sooner, and cut the slide of the settings short.)
        if (event && event.target !== modalElement) return;
        modalElement.classList.add('hidden');
        cancelPendingModalClose(modalElement);
      };
      closeState.onTransitionEnd = onTransitionEnd;
      modalElement.addEventListener('transitionend', onTransitionEnd);
      closeState.timer = setTimeout(() => onTransitionEnd(), 450);
      modalCloseStates.set(modalElement, closeState);
    }
  };

  const showCustomDialog = (options) => {
    return new Promise((resolve) => {
      const { title, message, messageParts = null, input = null, checkbox = null, checklist = null, preformatted = false, buttons, dialogClass = '' } = options;
      const dialogBox = elements.customDialogModal.querySelector('.bg-\\[var\\(--modal-bg\\)\\]');
      if (dialogClass) {
        dialogBox.classList.add(dialogClass);
      }
      elements.customDialogTitle.textContent = title;
      elements.customDialogMessage.textContent = '';
      if (Array.isArray(messageParts)) {
        messageParts.forEach((part) => {
          if (typeof part === 'string') {
            elements.customDialogMessage.appendChild(document.createTextNode(part));
            return;
          }
          if (!part?.href) return;
          const link = document.createElement('a');
          link.textContent = part.text || part.href;
          link.href = part.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.className = 'text-blue-600 underline';
          elements.customDialogMessage.appendChild(link);
        });
      } else {
        elements.customDialogMessage.textContent = message || '';
      }
      // A message of several lines (a list of what happened) keeps its line breaks.
      elements.customDialogMessage.style.whiteSpace = preformatted ? 'pre-wrap' : '';
      // An optional tick box under the message ("don't ask again"); its state goes to the button's `value`.
      let checkboxInput = null;
      if (checkbox) {
        const label = document.createElement('label');
        label.className = 'mt-4 flex cursor-pointer select-none items-center gap-2 text-sm';
        checkboxInput = document.createElement('input');
        checkboxInput.type = 'checkbox';
        checkboxInput.className = 'h-4 w-4 cursor-pointer';
        label.append(checkboxInput, document.createTextNode(checkbox.label));
        elements.customDialogMessage.appendChild(label);
      }
      // An optional list of tick boxes ([{ id, label, checked }]): the ids that are ticked go to the button's `value` as its third argument.
      const checklistInputs = [];
      for (const item of Array.isArray(checklist) ? checklist : []) {
        const label = document.createElement('label');
        label.className = 'mt-3 flex cursor-pointer select-none items-center gap-2 text-sm';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'h-4 w-4 cursor-pointer';
        box.checked = item.checked !== false;
        label.append(box, document.createTextNode(item.label));
        elements.customDialogMessage.appendChild(label);
        checklistInputs.push({ id: item.id, box });
      }
      if (input) {
        elements.customDialogInput.type = input.type || 'text';
        elements.customDialogInput.value = input.value || '';
        elements.customDialogInput.placeholder = input.placeholder || '';
        elements.customDialogInputContainer.classList.remove('hidden');
      } else {
        elements.customDialogInputContainer.classList.add('hidden');
      }
      elements.customDialogButtons.innerHTML = '';
      buttons.forEach(btnInfo => {
        const button = document.createElement('button');
        button.textContent = btnInfo.text;
        button.className = btnInfo.class;
        button.onclick = () => {
          toggleModal(elements.customDialogModal, false);
          if (dialogClass) {
            dialogBox.classList.remove(dialogClass);
          }
          const inputValue = input ? elements.customDialogInput.value : null;
          resolve(btnInfo.value(inputValue, Boolean(checkboxInput?.checked), checklistInputs.filter((entry) => entry.box.checked).map((entry) => entry.id)));
        };
        elements.customDialogButtons.appendChild(button);
      });
      toggleModal(elements.customDialogModal, true);
      if (input) { elements.customDialogInput.focus(); }
    });
  };

  // With `remember` (the label of a tick box) it answers `{ accepted, remember }` instead of a plain true or false.
  // With `checklist` ([{ id, label, checked }]) it answers `{ accepted, selected: [ids] }`; with `okOnly` it has no Cancel (a message to read); `preformatted` keeps the line breaks.
  const showCustomConfirm = (message, title = null, { remember = null, checklist = null, preformatted = false, okOnly = false } = {}) => showCustomDialog({
    title: title || getText('pleaseConfirm', '請確認'),
    message,
    preformatted,
    ...(remember ? { checkbox: { label: remember } } : {}),
    ...(checklist ? { checklist } : {}),
    buttons: [
      ...(okOnly ? [] : [{ text: getText('cancel', '取消'), class: 'bg-[var(--hover-bg)] px-4 py-2 rounded-md hover:bg-[var(--active-bg)]', value: () => (remember || checklist ? { accepted: false, remember: false, ...(checklist ? { selected: [] } : {}) } : false) }]),
      { text: getText('confirm', '確定'), class: 'px-4 py-2 rounded-md btn-primary', value: (_input, checked, selected) => (remember || checklist ? { accepted: true, remember: checked, ...(checklist ? { selected } : {}) } : true) }
    ]
  });
  provideService(SERVICES.confirmDialog, (message, title) => showCustomConfirm(message, title));
  const showCustomPrompt = (message, title = null, inputType = 'text') => showCustomDialog({ title: title || getText('dialogPromptTitle', '請輸入'), message, input: { type: inputType, placeholder: getText('dialogInputPlaceholder', '請在此輸入…') }, buttons: [{ text: getText('cancel', '取消'), class: 'bg-[var(--hover-bg)] px-4 py-2 rounded-md hover:bg-[var(--active-bg)]', value: () => null }, { text: getText('confirm', '確定'), class: 'px-4 py-2 rounded-md btn-primary', value: (val) => val }] });
  provideService(SERVICES.promptDialog, showCustomPrompt);

  return {
    showNotification,
    toggleModal,
    showCustomDialog,
    showCustomConfirm,
    showCustomPrompt
  };
}
