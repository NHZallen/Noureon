import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Window } from 'happy-dom';

import { mountCardPages } from '../src/app/runtime/settings/settings-card-pages.js';
import { tryHandleSettingsBack } from '../src/app/runtime/settings/settings-section-back.js';

const cardsMarkup = '<div class="pz"><section class="pz-card"><div class="pz-head"><h3>One</h3></div></section><section class="pz-card"><div class="pz-head"><h3>Two</h3></div></section></div>';

function fixture(id = 'privacy-section') {
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = `<h2 id="settings-mobile-title">Privacy</h2><div id="${id}" class="settings-section active">${cardsMarkup}</div>`;
  const section = document.getElementById(id);
  mountCardPages({ document, window, section });
  return { window, document, section, wait: () => new Promise((resolve) => setTimeout(resolve, 20)) };
}

test('a card opens as a page when its title is pressed; the back arrow goes to the list and then leaves', () => {
  const { document, section } = fixture();
  assert.equal(section.dataset.cp, 'on');
  section.querySelectorAll('.pz-head')[1].click();
  assert.equal(section.dataset.cpPage, 'open');
  assert.equal(section.querySelectorAll('.pz-card')[1].classList.contains('cp-open'), true);
  assert.equal(document.getElementById('settings-mobile-title').textContent, 'Two');
  assert.equal(tryHandleSettingsBack('privacy-section'), true);
  assert.equal(section.dataset.cpPage, '');
  assert.equal(document.getElementById('settings-mobile-title').textContent, 'Privacy');
  assert.equal(tryHandleSettingsBack('privacy-section'), false);
});

test('a page that is drawn again keeps its open card, and a section that is not listed is left alone', async () => {
  const { section, wait } = fixture();
  section.querySelectorAll('.pz-head')[0].click();
  section.innerHTML = cardsMarkup;
  await wait();
  assert.equal(section.dataset.cpPage, 'open');
  assert.equal(section.querySelectorAll('.pz-card')[0].classList.contains('cp-open'), true);
  const other = fixture('about-section');
  assert.equal(other.section.dataset.cp, undefined);
});

test('a card drawn again inside the page (a tap in the speech card) keeps the page open instead of leaving it blank', async () => {
  const { section, wait } = fixture('model-management-section');
  const pz = section.querySelector('.pz');
  const fresh = (title) => {
    const card = section.ownerDocument.createElement('section');
    card.className = 'pz-card';
    card.innerHTML = `<div class="pz-head"><h3>${title}</h3></div><div>body</div>`;
    return card;
  };
  // A card appended after the page was mounted (the speech card is added by its own module), then opened.
  pz.append(fresh('Speech'));
  await wait();
  section.querySelectorAll('.pz-head')[2].click();
  assert.equal(section.querySelectorAll('.pz-card')[2].classList.contains('cp-open'), true);
  // Its content is drawn again (the card is replaced by a new one): the new card must be the open one.
  section.querySelectorAll('.pz-card')[2].replaceWith(fresh('Speech'));
  await wait();
  assert.equal(section.dataset.cpPage, 'open');
  assert.equal(section.querySelectorAll('.pz-card')[2].classList.contains('cp-open'), true);
});

test('a card without a title (the way to the privacy policy) keeps its row in the list on a phone, and goes while another card is open', () => {
  const window = new Window({ innerWidth: 390, innerHeight: 844 });
  const { document } = window;
  const style = document.createElement('style');
  style.textContent = readFileSync(new URL('../src/styles/settings-card-pages.css', import.meta.url), 'utf8');
  document.head.append(style);
  document.body.innerHTML = '<div id="settings-modal"><h2 id="settings-mobile-title">Privacy</h2><div id="privacy-section" class="settings-section active"><div class="pz"><section class="pz-card"><div class="pz-head"><h3>One</h3></div><p id="inside">text</p></section><section class="pz-card" id="last"><a class="pz-nav" id="policy" href="/privacy"><span>Policy</span></a></section></div></div></div>';
  const section = document.getElementById('privacy-section');
  mountCardPages({ document, window, section });
  const shown = (id) => window.getComputedStyle(document.getElementById(id)).display !== 'none';
  assert.equal(shown('inside'), false, 'the text of a card with a title is on its own page');
  assert.equal(shown('policy'), true);
  section.querySelector('.pz-head').click();
  assert.equal(shown('inside'), true);
  assert.equal(shown('last'), false);
});
