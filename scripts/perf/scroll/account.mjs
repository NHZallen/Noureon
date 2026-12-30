// An account of the stand-ins of the tests, as large as a used one: 172 chats, 740 messages (6 to 7 MB), two spaces, 68 notes (the sizes of a real account, counted on 2026-12-30; the words are made up).
import { randomUUID } from 'node:crypto';

export async function fillAccount(stack, person, { chats: count = 172 } = {}) {
  const as = stack.database.asUser(person.id);
  const at = (index) => new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString();
  const chats = Array.from({ length: count }, (_, index) => ({ id: randomUUID(), title: `對話 ${index} 的標題`, model: 'test/model', provider: 'openrouter', metadata: {}, created_at: at(index), updated_at: at(index) }));
  await as.query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify(chats)]);
  const answer = (index) => `## 第 ${index} 段\n\n${'這是一段說明文字，裡面有一些內容。'.repeat(120)}\n\n| a | b |\n|---|---|\n| ${index} | x |\n\n\`\`\`js\nconst n = ${index};\n\`\`\``;
  const messages = Array.from({ length: 740 }, (_, index) => ({ id: randomUUID(), conversation_id: chats[index % count].id, role: Math.floor(index / count) % 2 ? 'model' : 'user', parts: [{ text: Math.floor(index / count) % 2 ? answer(index).repeat(index % 40 ? 1 : 12) : `問題 ${index}` }], status: 'complete', sequence: Math.floor(index / count), created_at: at(index), updated_at: at(index), metadata: {} }));
  for (let from = 0; from < messages.length; from += 100) await as.query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify(messages.slice(from, from + 100))]);
  return { chats, bytes: JSON.stringify(messages).length };
}
