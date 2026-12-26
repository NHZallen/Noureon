// The icons one can choose for a scheduled task. A phone cannot be told to open its keyboard of emoji for a field (it came up with letters: Allen, 2026-12-26), so they are shown: in a sheet from below on a
// phone, in a small box at the button on a computer.

import { leaving } from '../motion/leave-ghost.js';
import { isWide, make } from '../projects/project-parts.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';

// What tasks are about comes first: time, work, news and money, home and health, food, learning, weather and nature, travel, hobbies, animals, faces, signs.
export const TASK_EMOJI = Object.freeze(`🗓️ ⏰ 🔔 📌 ✅ 📝 📋 📅 ⏳ 🕗 📬 📧 💬 📞 📣 🗂️
💼 📊 📈 📉 💹 💰 💳 🧾 🏦 🖥️ 💻 📱 🖨️ 📎 🔍 🔒
📰 🌐 📡 🗳️ ⚖️ 🏛️ 🚨 🛒 🎁 📦 🏷️ 🏠 🧹 🧺 🔧 💡
💊 💧 🩺 ❤️ 🧘 💪 🏃 🚴 🏊 ⚽ 🏀 🎾 🏸 🥇 😴 🛁
🍎 🥗 🍳 🍞 🍜 🍣 🍕 🍔 🎂 🍰 ☕ 🍵 🥤 🍷 🍽️ 🥦
📚 📖 🎓 ✏️ 🧠 🔬 🧪 🧮 🗣️ 🌍 🎨 🎵 🎧 🎹 🎸 🎤
🌤️ ☀️ 🌧️ ⛈️ ❄️ 🌈 🌙 ⭐ 🌊 🔥 🌱 🪴 🌳 🌸 🌻 🍁
✈️ 🚄 🚗 🚌 🚲 ⛰️ 🏕️ 🏖️ 🗺️ 🧳 📷 🎬 🎮 🎲 🧩 🎯
🐶 🐱 🐰 🐻 🐼 🦊 🐦 🐟 🐢 🦋 👶 👨‍👩‍👧 🤝 🙏 👏 👍
😀 😊 😎 🤔 😍 🥳 🤖 👻 🚀 ⚡ ✨ 🎉 ♻️ ❓ ❗ 💯`.split(/\s+/));

/** Shows them; `onPick(emoji)` is told the one that is pressed, and they go. `anchor`: the button they belong to. Returns { close }. */
export function openEmojiPicker({ document, anchor, current = '', label, onPick, onClose = () => {} }) {
  const win = document.defaultView;
  const grid = make(document, 'div', 'sch-emoji-grid');
  let shown = null;
  const all = current && !TASK_EMOJI.includes(current) ? [current, ...TASK_EMOJI] : TASK_EMOJI;
  for (const emoji of all) {
    const button = make(document, 'button', `sch-emoji-choice${emoji === current ? ' is-on' : ''}`, emoji);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(emoji === current));
    button.addEventListener('click', () => { onPick(emoji); shown.close(); });
    grid.append(button);
  }
  if (!isWide(document)) {
    const grip = make(document, 'div', 'pj-action-grip');
    const title = make(document, 'div', 'sch-share-title', label);
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    shown = createBottomSheet({ document, parts: [grip, title, grid], handles: [grip, title], body: grid, label, zIndex: 1300, onClose });
    shown.card.classList.add('pj-action-sheet', 'sch-emoji-sheet');
    shown.refit();
    return shown;
  }
  // (Named as a menu too: the dialog under it leaves the key Escape to a menu that is open.)
  const box = make(document, 'div', 'pj-menu sch-emoji-box');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', label);
  box.append(grid);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    win.removeEventListener('pointerdown', onOutside, true);
    win.removeEventListener('keydown', onKey, true);
    leaving.menu(box);
    box.remove();
    anchor.focus({ preventScroll: true });
    onClose();
  };
  const onOutside = (event) => { if (!box.contains(event.target) && !anchor.contains(event.target)) close(); };
  const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); close(); } };
  document.body.append(box);
  const at = anchor.getBoundingClientRect();
  box.style.left = `${Math.round(Math.max(8, Math.min(at.left, win.innerWidth - box.offsetWidth - 8)))}px`;
  box.style.top = `${Math.round(Math.max(8, Math.min(at.bottom + 6, win.innerHeight - box.offsetHeight - 8)))}px`;
  box.style.transformOrigin = 'left top';
  win.addEventListener('pointerdown', onOutside, true);
  win.addEventListener('keydown', onKey, true);
  shown = { close };
  return shown;
}
