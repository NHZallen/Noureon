// The closed room of the small apps as the tests use it: the same engine as in the worker, without a worker.
import { readFileSync, readdirSync } from 'node:fs';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { compileApp } from '../../src/app/ui/apps/room/app-compiler.js';
import { createAppEngine } from '../../src/app/ui/apps/room/app-engine.js';

let engine = null;
export const loadEngine = () => (engine ||= createAppEngine({ variant: variant.default || variant }));

/** A room with an app in it. */
export async function openApp(code, options = { language: 'en' }) {
  return (await loadEngine())(compileApp(code), options);
}

/** The first element of a kind in a picture. */
export function find(tree, type, index = 0) {
  const found = [];
  const walk = (nodes) => (nodes || []).forEach((node) => { if (typeof node === 'object') { if (node.t === type) found.push(node); walk(node.c); } });
  walk(tree);
  return found[index];
}

/** What models really wrote: a seat picker, a budget, games, quizzes, in several languages (kept from the tries of NOU-257). */
export const samples = () => {
  const folder = new URL('./samples/', import.meta.url);
  return readdirSync(folder).map((name) => ({ name, code: readFileSync(new URL(name, folder), 'utf8') }));
};
