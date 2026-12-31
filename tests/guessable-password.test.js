import assert from 'node:assert/strict';
import test from 'node:test';

import { isGuessablePassword } from '../src/app/sync/guessable-password.js';

const about = ['allen.niu@example.com', 'Allen'];

test('passwords that stand at the front of every list are not taken', () => {
  for (const password of ['password123', 'Password2024!', 'P@ssw0rd!!', 'qwertyuiop', '1qaz2wsx3edc', '1q2w3e4r5t', 'aaaaaaaaaa', 'abababababab', 'abcabcabcabc', '1234567890', '0912345678', '19870512', '1987-05-12-22',
    'iloveyou1314', 'woaini5201314', 'ji32k7au4a83', 'hunter2hunter2', 'Summer2026!!', 'asdfghjkl;', 'йцукенгшщз', 'Noureon2026', 'dragonmonkey99', '1111122222', 'xk7xk7xk7xk7']) {
    assert.equal(isGuessablePassword(password, { about }), true, password);
  }
});

test('the name and the Email of the person count as known', () => {
  assert.equal(isGuessablePassword('allen19850312', { about }), true);
  assert.equal(isGuessablePassword('niu-example-88', { about }), true);
});

test('passwords that take many guesses are taken', () => {
  for (const password of ['k3Vq9-tLmz', 'Tr0ub4dor&3', 'correct horse battery staple', '我家的貓叫做阿橘今年三歲', 'mz7!pPq2wL', 'four grey pianos', '8241970365528193', 'xk7mq2vb9t', 'река тихо поёт ночью', 'three-password-lamps',
    '早上七點喝熱豆漿配油條']) {
    assert.equal(isGuessablePassword(password, { about }), false, password);
  }
});

test('a very long password is looked at at once', () => {
  const started = performance.now();
  isGuessablePassword(`${'kq7'.repeat(3000)}z`);
  assert.ok(performance.now() - started < 1000);
});
