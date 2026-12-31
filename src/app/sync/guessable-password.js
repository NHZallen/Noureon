// Whether a new sync password is easy to guess. The record that it locks can be copied by whoever gets into the cloud and tried on for years, so a password that is at the front of every list of guesses is not
// taken. It is looked at here, on the device: nothing about it is sent anywhere. The password is cut into what a guesser would take in one step (a common word, a run of the keyboard or the alphabet, a year,
// the person's own name) and single characters; too few pieces are too few guesses.

const LEAST_PIECES = 7;
const LEAST_DIGITS = 16; // a password of digits only: a phone number and a birthday are shorter

// The words at the front of the public lists of leaked passwords, without what is only a run or a repetition of itself. "ji32k7au4a83" and the like are Chinese typed with the wrong keyboard.
const WORDS = `password passwort motdepasse contrasena parol qwerty azerty admin administrator login welcome bienvenue letmein iloveyou loveyou lovely monkey dragon master shadow sunshine princess football
baseball basketball soccer hockey superman batman spiderman pokemon naruto minecraft starwars trustno hello world secret freedom whatever charlie michael jordan jessica ashley daniel jennifer thomas robert andrew
joshua matthew hunter killer ranger buster george harley summer winter spring autumn flower cookie cheese banana orange chocolate computer internet samsung iphone android google facebook instagram twitter
youtube microsoft windows apple changeme default guest user root test testing temp access server system pass love baby angel lucky money happy smile family mother father sister brother friend forever
woaini aini wangyut taiwan taipei china beijing hongkong nihao zhang ji32k7au4a83 su3cl3 5201314 1314520 aa123456 qazwsx qweasd zaqxsw
noureon astrachat openai chatgpt claude gemini sync vault synchronize cloud backup privet lyubov natasha marina hola amor teamo jesus maria soleil doudou chouchou loulou january february march april june july
august september october november december monday tuesday wednesday thursday friday saturday sunday`.split(/\s+/).sort((one, two) => two.length - one.length);

const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'azertyuiop', 'qsdfghjklm', 'wxcvbn', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p', '1q2w3e4r5t6y7u8i9o0p', 'q1w2e3r4t5y6u7i8o9p0',
  '!@#$%^&*()', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
const RUNS = ROWS.flatMap((row) => [row, [...row].reverse().join('')]);
const LOOKS_LIKE = { '@': 'a', 4: 'a', 3: 'e', 0: 'o', 1: 'i', '!': 'i', $: 's', 5: 's', 7: 't' };
const asLetters = (text) => [...text].map((sign) => LOOKS_LIKE[sign] || sign).join('');

function runLength(text, from) {
  let same = 1;
  while (text[from + same] === text[from]) same += 1;
  let longest = same >= 3 ? same : 1;
  for (let length = longest + 1; from + length <= text.length; length += 1) {
    if (length < 3) continue;
    if (!RUNS.some((run) => run.includes(text.slice(from, from + length)))) break;
    longest = length;
  }
  return longest;
}

/** `about`: words of this person that a guesser knows (the name, the Email). */
export function isGuessablePassword(password, { about = [] } = {}) {
  let text = String(password || '').normalize('NFKC').toLowerCase();
  if (new Set(text).size < 4) return true;
  if (/^[\d\s.\-/]*$/.test(text) && text.replace(/\D/g, '').length < LEAST_DIGITS) return true;
  // The same piece again and again is that piece once.
  const once = /^(.+?)\1+$/.exec(text);
  if (once) text = once[1];
  const own = about.flatMap((word) => String(word || '').normalize('NFKC').toLowerCase().split(/[@.\s_\-+]+/)).filter((word) => word.length >= 3);
  const words = [...own, ...WORDS];
  const letters = asLetters(text);
  let pieces = 0;
  for (let at = 0; at < text.length; pieces += 1) {
    const word = words.find((entry) => text.startsWith(entry, at) || letters.startsWith(entry, at));
    const year = /^(?:19|20)\d\d/.test(text.slice(at)) ? 4 : 0;
    at += Math.max(word?.length || 0, runLength(text, at), year);
  }
  return pieces < LEAST_PIECES;
}
