// The mail that says a scheduled task ran (or could not), when the person wants it (the switch "Notify me when it is done"). It holds the name of the task and a link to the chat, never what the task
// found: that may be the person's own mail or calendar, and it is in the chat. In the language of the person.

import { renderMail } from '../mail-layout.js';

const TEXTS = Object.freeze({
  'zh-TW': { done: '「{title}」完成了', doneBody: '你的定時任務「{title}」剛剛跑完，結果在對話裡。', failed: '「{title}」這次沒有完成', failedBody: '你的定時任務「{title}」這次沒有跑完，下次時間到了會再試。', paused: '「{title}」已暫停', pausedBody: '你的定時任務「{title}」連續幾次沒有完成，已經先暫停。看過原因後可以按「繼續」。', open: '開啟對話', manage: '不想收到這封信？在「已排程」裡打開這個任務，關掉「完成時通知」。' },
  en: { done: '“{title}” is done', doneBody: 'Your scheduled task “{title}” has just finished. The result is in the chat.', failed: '“{title}” was not finished', failedBody: 'Your scheduled task “{title}” could not be finished this time. It will be tried again at its next time.', paused: '“{title}” is paused', pausedBody: 'Your scheduled task “{title}” could not be finished several times in a row, so it is paused. Look at the reason, then press “Resume”.', open: 'Open the chat', manage: 'Do not want this mail? Open the task in “Scheduled” and switch off “Notify me when it is done”.' },
  fr: { done: '« {title} » est terminée', doneBody: 'Votre tâche programmée « {title} » vient de se terminer. Le résultat est dans la conversation.', failed: '« {title} » n’a pas abouti', failedBody: 'Votre tâche programmée « {title} » n’a pas pu aboutir cette fois. Elle sera relancée à la prochaine échéance.', paused: '« {title} » est en pause', pausedBody: 'Votre tâche programmée « {title} » a échoué plusieurs fois de suite, elle est donc en pause. Regardez la raison, puis appuyez sur « Reprendre ».', open: 'Ouvrir la conversation', manage: 'Vous ne voulez plus de cet e-mail ? Ouvrez la tâche dans « Programmées » et désactivez « M’avertir à la fin ».' },
  ru: { done: 'Задача «{title}» выполнена', doneBody: 'Запланированная задача «{title}» только что выполнена. Результат — в чате.', failed: 'Задача «{title}» не выполнена', failedBody: 'Запланированную задачу «{title}» в этот раз выполнить не удалось. Она запустится снова в следующий раз.', paused: 'Задача «{title}» приостановлена', pausedBody: 'Запланированную задачу «{title}» не удалось выполнить несколько раз подряд, поэтому она приостановлена. Посмотрите причину и нажмите «Возобновить».', open: 'Открыть чат', manage: 'Не хотите получать это письмо? Откройте задачу в разделе «Запланированные» и выключите «Уведомить по завершении».' },
  es: { done: '«{title}» ha terminado', doneBody: 'Tu tarea programada «{title}» acaba de terminar. El resultado está en el chat.', failed: '«{title}» no se completó', failedBody: 'Tu tarea programada «{title}» no se pudo completar esta vez. Se volverá a intentar cuando toque.', paused: '«{title}» está en pausa', pausedBody: 'Tu tarea programada «{title}» falló varias veces seguidas, así que está en pausa. Mira el motivo y pulsa «Reanudar».', open: 'Abrir el chat', manage: '¿No quieres este correo? Abre la tarea en «Programadas» y desactiva «Avisarme al terminar».' }
});

/** { subject, text, html } of the mail for one run. `task`: the row of the task (title, language, conversation_id); `status`: 'done' or 'failed'. */
export function mailForRun({ task, status, givenUp = false, appUrl }) {
  const words = TEXTS[task.language] || TEXTS.en;
  const title = String(task.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const say = (key) => words[key].replace('{title}', () => title);
  const kind = givenUp ? 'paused' : status === 'failed' ? 'failed' : 'done';
  const link = task.conversation_id ? `${appUrl}/schedules/chat/${task.conversation_id}` : `${appUrl}/schedules`;
  return {
    subject: say(kind).slice(0, 150),
    text: [say(`${kind}Body`), '', link, '', words.manage].join('\n'),
    html: renderMail({ subject: say(kind), preheader: say(`${kind}Body`), title: say(kind), blocks: [{ kind: 'p', parts: [say(`${kind}Body`)] }, { kind: 'button', label: words.open, href: link }, { kind: 'rule' }, { kind: 'muted', parts: [words.manage] }] })
  };
}
