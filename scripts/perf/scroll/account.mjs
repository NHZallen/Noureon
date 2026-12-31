// An account of the stand-ins of the tests, as large as a used one: 172 chats, 740 messages (6 to 7 MB), two spaces, 68 notes (the sizes of a real account, counted on 2026-12-30; the words are made up).
import { randomUUID } from 'node:crypto';

export async function fillAccount(stack, person, { chats: count = 172 } = {}) {
  const as = stack.database.asUser(person.id);
  const at = (index) => new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString();
  // (Every chat of a real account has all of these: counted on the test site, 2026-12-30.)
  const metadata = (time) => ({
    genConfig: { temperature: 0.7, topP: 0.95, maxTokens: null }, imageConfig: { size: 'auto' }, isRenamed: false, astrasId: null, isWebSearchEnabled: false, isTemporary: false, isNaming: false, clientUpdatedAt: time, stateUpdatedAt: time,
    council: { enabled: false, mode: 'consensus', participantModelIds: [], synthesizerModelId: null, showRawResponses: true, showComparisonTable: true }
  });
  const chats = Array.from({ length: count }, (_, index) => ({ id: randomUUID(), title: `對話 ${index} 的標題`, model: 'test/model', provider: 'openrouter', metadata: metadata(at(index)), created_at: at(index), updated_at: at(index) }));
  await as.query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify(chats)]);
  // An answer with the record of its steps in front, as a reply with tools has it: most of what is stored of an account is that (14 KB on average, 156 KB at most).
  const answer = (index) => {
    const steps = index % 40 === 1 ? 60 : 1 + index % 9;
    const run = { v: 1, steps: Array.from({ length: steps }, (_, step) => ({ kind: 'search', title: `找資料 ${step}`, code: `const found = {"n": ${step}};\nprint("步驟 \\"${step}\\"")\n`.repeat(8), output: `第 ${step} 步的結果 "引號" https://example.org/${index}/${step}\n`.repeat(30) })), sources: Array.from({ length: 6 }, (_, n) => ({ n: n + 1, title: `來源 ${n}`, url: `https://example.org/${index}/${n}`, snippet: '一段摘要文字。'.repeat(20) })) };
    return `\`\`\`noureon-run\n${JSON.stringify(run)}\n\`\`\`\n\n## 第 ${index} 段\n\n${'這是一段說明文字，裡面有一些內容。'.repeat(40)}\n\n| a | b |\n|---|---|\n| ${index} | x |\n\n\`\`\`js\nconst n = ${index};\n\`\`\``;
  };
  const messages = Array.from({ length: 740 }, (_, index) => ({ id: randomUUID(), conversation_id: chats[index % count].id, role: Math.floor(index / count) % 2 ? 'model' : 'user', parts: [{ text: Math.floor(index / count) % 2 ? answer(index) : `問題 ${index}` }], status: 'complete', sequence: Math.floor(index / count), created_at: at(index), updated_at: at(index), metadata: {} }));
  for (let from = 0; from < messages.length; from += 100) await as.query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify(messages.slice(from, from + 100))]);
  return { chats, bytes: JSON.stringify(messages).length };
}
