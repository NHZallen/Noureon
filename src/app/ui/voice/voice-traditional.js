// Simplified Chinese to the Traditional characters of Taiwan (OpenCC's dictionary; the words themselves are not changed). About 1 MB, so it is its own piece of the build,
// fetched the first time a dictation comes out in Simplified characters (voice-text.js).

import { ConverterFactory } from 'opencc-js/core';
import fromSimplified from 'opencc-js/from/cn';
import toTaiwan from 'opencc-js/to/tw';

const convert = ConverterFactory(fromSimplified, toTaiwan);

// (台 is how Taiwan is usually written; the dictionary gives 臺.)
export const toTraditional = (text) => convert(text).replaceAll('臺', '台');
