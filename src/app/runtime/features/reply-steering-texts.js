// The words of the choice "what Send does while a reply is running" and of the line that says a message waits (docs/superpowers/specs/2026-10-26-reply-steering-design.md), in the five languages.

const TEXTS = Object.freeze({
  'zh-TW': Object.freeze({
    setting: '回覆進行中按「傳送」時',
    hint: '引導：模型下一步就看到。排隊：回覆結束再送',
    steer: '引導',
    queue: '排隊',
    sendNow: '立刻送出',
    queued: '回覆結束後送出',
    cancelQueue: '取消排隊',
    sendThisNow: '立即傳送'
  }),
  en: Object.freeze({
    setting: 'When you press Send while a reply is running',
    hint: 'Steer: the model sees it at its next step. Queue: sent after the reply',
    steer: 'Steer',
    queue: 'Queue',
    sendNow: 'Send now',
    queued: 'Sends when the reply ends',
    cancelQueue: 'Cancel',
    sendThisNow: 'Send now'
  }),
  fr: Object.freeze({
    setting: 'Quand vous appuyez sur Envoyer pendant une réponse',
    hint: 'Guider : vu à la prochaine étape. File : envoyé après la réponse',
    steer: 'Guider',
    queue: 'File d’attente',
    sendNow: 'Envoyer maintenant',
    queued: 'Envoi à la fin de la réponse',
    cancelQueue: 'Annuler',
    sendThisNow: 'Envoyer'
  }),
  ru: Object.freeze({
    setting: 'Когда вы нажимаете «Отправить» во время ответа',
    hint: 'Направить: модель увидит на следующем шаге. В очередь: после ответа',
    steer: 'Направить',
    queue: 'В очередь',
    sendNow: 'Отправить сейчас',
    queued: 'Отправится после ответа',
    cancelQueue: 'Отменить',
    sendThisNow: 'Отправить'
  }),
  es: Object.freeze({
    setting: 'Al pulsar Enviar mientras responde',
    hint: 'Guiar: el modelo lo ve en el siguiente paso. En cola: tras la respuesta',
    steer: 'Guiar',
    queue: 'En cola',
    sendNow: 'Enviar ya',
    queued: 'Se enviará al terminar la respuesta',
    cancelQueue: 'Cancelar',
    sendThisNow: 'Enviar ya'
  })
});

export const replySteeringText = (language, key) => (TEXTS[language] || TEXTS.en)[key] ?? TEXTS.en[key] ?? key;
