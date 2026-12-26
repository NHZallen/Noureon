// What the Extensions page adds to the description of an official skill when its details are opened: a few requests to try (`examples`), in the app's five languages. Kept apart from skill-catalog.js like the texts of the skills (skill-catalog-bodies.js), so the page that
// shows the list does not carry them: the page loads this file when the details of a skill are opened. Only the page reads it (the model is given the text of the skill,
// not this). A skill of the list has its guide here under its name.

export const OFFICIAL_SKILL_GUIDES = Object.freeze({
  'skill-creator': {
    'zh-TW': {
      examples: ['幫我把剛才整理週報的做法做成技能', '我想要一個固定用來回覆客戶抱怨信的技能', '我加的這個技能很少被用到，幫我改好']
    },
    en: {
      examples: ['Turn the way I just put together my weekly report into a skill', 'I want a skill I can always use to reply to customer complaints', 'This skill I added is rarely used, please fix it']
    },
    fr: {
      examples: ['Transforme en compétence ma façon de préparer mon rapport hebdomadaire', 'Je voudrais une compétence pour répondre aux réclamations de clients', 'Cette compétence que j’ai ajoutée est rarement utilisée, corrige-la']
    },
    ru: {
      examples: ['Сделай навык из того, как я только что собрал еженедельный отчёт', 'Мне нужен навык для ответов на жалобы клиентов', 'Этот навык, который я добавил, почти не срабатывает, исправь его']
    },
    es: {
      examples: ['Convierte en habilidad la forma en que acabo de preparar mi informe semanal', 'Quiero una habilidad para responder a quejas de clientes', 'Esta habilidad que añadí casi no se usa, arréglala']
    }
  },
  'meeting-notes': {
    'zh-TW': {
      examples: ['把這份會議逐字稿整理成會議記錄，我要待辦清單', '這是今天客戶電話的筆記，幫我列出決議和誰要做什麼', '整理成完整會議紀錄，最後附一則給大家的跟進訊息']
    },
    en: {
      examples: ['Turn this meeting transcript into meeting notes, I want the action items', 'These are my notes from today’s client call, list the decisions and who does what', 'Write full minutes and add a follow-up message for everyone at the end']
    },
    fr: {
      examples: ['Transforme cette transcription en compte rendu, je veux la liste des actions', 'Voici mes notes de l’appel client d’aujourd’hui, liste les décisions et qui fait quoi', 'Rédige un procès-verbal complet et ajoute à la fin un message de suivi pour tous']
    },
    ru: {
      examples: ['Преврати эту расшифровку встречи в протокол, мне нужен список задач', 'Это мои заметки с сегодняшнего звонка с клиентом: перечисли решения и кто что делает', 'Составь полный протокол и добавь в конце сообщение для всех с дальнейшими шагами']
    },
    es: {
      examples: ['Convierte esta transcripción de la reunión en un acta, quiero la lista de tareas', 'Estas son mis notas de la llamada de hoy con el cliente: lista las decisiones y quién hace qué', 'Redacta un acta completa y añade al final un mensaje de seguimiento para todos']
    }
  },
  proofread: {
    'zh-TW': {
      examples: ['幫我校對這封要寄給客戶的信', '這段英文文法有沒有錯？只改錯的，不要重寫', '幫我潤飾這段自我介紹，保留我的語氣']
    },
    en: {
      examples: ['Proofread this email I am about to send to a customer', 'Is the grammar of this paragraph right? Fix only what is wrong, do not rewrite it', 'Polish this self-introduction and keep my voice']
    },
    fr: {
      examples: ['Relis cet e-mail que je vais envoyer à un client', 'La grammaire de ce paragraphe est-elle correcte ? Corrige seulement les erreurs, sans réécrire', 'Peaufine cette présentation de moi en gardant mon ton']
    },
    ru: {
      examples: ['Вычитай это письмо, которое я собираюсь отправить клиенту', 'Правильна ли грамматика в этом абзаце? Исправь только ошибки, не переписывай', 'Отшлифуй этот рассказ о себе, сохранив мой стиль']
    },
    es: {
      examples: ['Corrige este correo que voy a enviar a un cliente', '¿Está bien la gramática de este párrafo? Corrige solo lo que esté mal, sin reescribir', 'Pule esta presentación personal y mantén mi tono']
    }
  },
  'fact-check': {
    'zh-TW': {
      examples: ['幫我查核這篇文章裡的數字和日期', '「長城從太空看得見」這是真的嗎？', '這段新聞稿的說法哪些有根據、哪些查不到？']
    },
    en: {
      examples: ['Fact-check the numbers and dates in this article', 'Is it true that the Great Wall is visible from space?', 'Which claims in this press release are supported and which cannot be found?']
    },
    fr: {
      examples: ['Vérifie les chiffres et les dates de cet article', 'Est-il vrai que la Grande Muraille est visible depuis l’espace ?', 'Quelles affirmations de ce communiqué sont étayées et lesquelles restent introuvables ?']
    },
    ru: {
      examples: ['Проверь цифры и даты в этой статье', 'Правда ли, что Великую Китайскую стену видно из космоса?', 'Какие утверждения в этом пресс-релизе подтверждены, а какие найти не удаётся?']
    },
    es: {
      examples: ['Verifica las cifras y las fechas de este artículo', '¿Es cierto que la Gran Muralla se ve desde el espacio?', '¿Qué afirmaciones de este comunicado están respaldadas y cuáles no se encuentran?']
    }
  },
  storyline: {
    'zh-TW': {
      examples: ['我要向主管提案導入新的客服系統，幫我排簡報大綱', '10 分鐘的專題報告，主題是校園節電，幫我想故事線', '我有一份季度數據，要向董事會報告，怎麼安排？']
    },
    en: {
      examples: ['I need to propose a new customer-service system to my manager, plan the deck outline', 'A 10-minute project talk on saving energy on campus, help me find the storyline', 'I have quarterly figures to present to the board, how should I structure it?']
    },
    fr: {
      examples: ['Je dois proposer un nouveau système de service client à mon responsable, prépare le plan de la présentation', 'Un exposé de 10 minutes sur les économies d’énergie sur le campus, aide-moi à trouver le fil conducteur', 'J’ai des chiffres trimestriels à présenter au conseil, comment les structurer ?']
    },
    ru: {
      examples: ['Мне нужно предложить руководителю новую систему поддержки клиентов, составь план презентации', 'Доклад на 10 минут об экономии энергии в кампусе, помоги найти сюжет', 'У меня квартальные цифры для совета директоров, как их выстроить?']
    },
    es: {
      examples: ['Tengo que proponer a mi jefe un nuevo sistema de atención al cliente, prepara el esquema de la presentación', 'Una charla de 10 minutos sobre ahorro de energía en el campus, ayúdame a encontrar la historia', 'Tengo cifras trimestrales para presentar al consejo, ¿cómo las estructuro?']
    }
  },
  'email-writer': {
    'zh-TW': {
      examples: ['幫我回這封客戶來信，語氣禮貌但要堅定拒絕延期', '寫一則 LINE 訊息向同事道歉，我昨天忘了回覆', '把這封信縮短一半，語氣再溫和一點']
    },
    en: {
      examples: ['Reply to this customer email, politely but firmly refusing the extension', 'Write a LINE message apologizing to a colleague, I forgot to reply yesterday', 'Make this email half as long and a bit softer']
    },
    fr: {
      examples: ['Réponds à cet e-mail de client, poliment mais en refusant fermement le délai supplémentaire', 'Écris un message WhatsApp pour m’excuser auprès d’un collègue, j’ai oublié de répondre hier', 'Raccourcis cet e-mail de moitié et adoucis un peu le ton']
    },
    ru: {
      examples: ['Ответь на это письмо клиента: вежливо, но твёрдо откажи в переносе срока', 'Напиши сообщение в мессенджере с извинениями коллеге: я вчера забыл ответить', 'Сократи это письмо вдвое и сделай тон мягче']
    },
    es: {
      examples: ['Responde a este correo de un cliente, con cortesía pero rechazando con firmeza la prórroga', 'Escribe un mensaje de WhatsApp para disculparme con un compañero, ayer olvidé responder', 'Acorta este correo a la mitad y suaviza un poco el tono']
    }
  },
  'research-brief': {
    'zh-TW': {
      examples: ['幫我研究固態電池目前的商業化進度', '想了解台灣寵物食品市場的現況，要附來源', '整理 WebGPU 和 WebGL 的差異與各自適用的情況']
    },
    en: {
      examples: ['Research how far solid-state batteries have come toward being sold', 'I want to understand the pet food market in Taiwan, with sources', 'Summarize the differences between WebGPU and WebGL and when each is used']
    },
    fr: {
      examples: ['Recherche où en est la commercialisation des batteries à électrolyte solide', 'Je veux comprendre le marché de la nourriture pour animaux à Taïwan, avec les sources', 'Résume les différences entre WebGPU et WebGL et quand utiliser chacun']
    },
    ru: {
      examples: ['Исследуй, как далеко продвинулась коммерциализация твердотельных аккумуляторов', 'Хочу разобраться в рынке кормов для животных на Тайване, с источниками', 'Сформулируй различия между WebGPU и WebGL и когда что применяют']
    },
    es: {
      examples: ['Investiga cuánto han avanzado las baterías de estado sólido hacia su comercialización', 'Quiero entender el mercado de comida para mascotas en Taiwán, con fuentes', 'Resume las diferencias entre WebGPU y WebGL y cuándo se usa cada uno']
    }
  },
  'source-compare': {
    'zh-TW': {
      examples: ['比較這三篇關於遠距工作生產力的研究，哪個比較可信？', '這兩份報告的結論互相矛盾，幫我找出原因', '我貼了兩則報導同一件事的新聞，幫我交叉比對']
    },
    en: {
      examples: ['Compare these three studies on remote-work productivity, which is more trustworthy?', 'These two reports contradict each other, help me find out why', 'I pasted two news stories about the same event, cross-check them']
    },
    fr: {
      examples: ['Compare ces trois études sur la productivité en télétravail, laquelle est la plus fiable ?', 'Ces deux rapports se contredisent, aide-moi à comprendre pourquoi', 'J’ai collé deux articles sur le même événement, recoupe-les']
    },
    ru: {
      examples: ['Сравни эти три исследования о продуктивности на удалёнке: какому можно верить больше?', 'Эти два отчёта противоречат друг другу, помоги понять почему', 'Я вставил две новости об одном событии, сопоставь их']
    },
    es: {
      examples: ['Compara estos tres estudios sobre productividad en teletrabajo, ¿cuál es más fiable?', 'Estos dos informes se contradicen, ayúdame a averiguar por qué', 'Pegué dos noticias sobre el mismo suceso, contrástalas']
    }
  },
  'concept-explainer': {
    'zh-TW': {
      examples: ['用國中生聽得懂的方式解釋什麼是複利', 'Supabase 的 row-level security 到底怎麼運作？', '我是工程師，快速講一下貝氏定理的直覺']
    },
    en: {
      examples: ['Explain compound interest the way a middle-school student would understand', 'How does Supabase row-level security actually work?', 'I am an engineer, give me the intuition for Bayes’ theorem quickly']
    },
    fr: {
      examples: ['Explique les intérêts composés comme à un collégien', 'Comment fonctionne vraiment la sécurité au niveau des lignes de Supabase ?', 'Je suis ingénieur, donne-moi vite l’intuition du théorème de Bayes']
    },
    ru: {
      examples: ['Объясни сложный процент так, чтобы понял школьник', 'Как на самом деле работает row-level security в Supabase?', 'Я инженер, быстро дай интуицию теоремы Байеса']
    },
    es: {
      examples: ['Explica el interés compuesto de forma que lo entienda un estudiante de secundaria', '¿Cómo funciona realmente el row-level security de Supabase?', 'Soy ingeniero, dame rápido la intuición del teorema de Bayes']
    }
  },
  'document-qa': {
    'zh-TW': {
      examples: ['這份合約要提前幾天書面通知才能解約？', '報告第三章的結論是什麼？請附出處', '這份條款有沒有提到退款？沒有就直接告訴我']
    },
    en: {
      examples: ['How many days of written notice does this contract need to cancel?', 'What does chapter 3 of the report conclude? Show me where', 'Do these terms mention refunds? If not, just say so']
    },
    fr: {
      examples: ['Quel préavis écrit ce contrat exige-t-il pour résilier ?', 'Que conclut le chapitre 3 du rapport ? Indique-moi où', 'Ces conditions mentionnent-elles les remboursements ? Sinon, dis-le simplement']
    },
    ru: {
      examples: ['За сколько дней нужно письменно предупредить, чтобы расторгнуть этот договор?', 'К какому выводу приходит глава 3 отчёта? Покажи, где это', 'Упоминаются ли в этих условиях возвраты? Если нет, так и скажи']
    },
    es: {
      examples: ['¿Cuántos días de preaviso por escrito exige este contrato para cancelar?', '¿Qué concluye el capítulo 3 del informe? Muéstrame dónde', '¿Mencionan estas condiciones los reembolsos? Si no, dilo sin más']
    }
  },
  summarize: {
    'zh-TW': {
      examples: ['用三個重點摘要這篇文章', '這份 40 頁的報告，給我一段 100 字的結論和各章重點', '整理這串郵件：誰要求了什麼、現在卡在哪']
    },
    en: {
      examples: ['Summarize this article in three bullets', 'This 40-page report: give me a 100-word conclusion and the key points of each chapter', 'Sum up this email thread: who asked for what, and where it is stuck now']
    },
    fr: {
      examples: ['Résume cet article en trois points', 'Ce rapport de 40 pages : donne-moi une conclusion de 100 mots et les points clés de chaque chapitre', 'Résume ce fil d’e-mails : qui a demandé quoi et où ça bloque']
    },
    ru: {
      examples: ['Перескажи эту статью в трёх пунктах', 'Этот отчёт на 40 страниц: дай вывод в 100 слов и главное по каждой главе', 'Подведи итог этой переписки: кто что просил и на чём всё застряло']
    },
    es: {
      examples: ['Resume este artículo en tres puntos', 'Este informe de 40 páginas: dame una conclusión de 100 palabras y los puntos clave de cada capítulo', 'Resume este hilo de correos: quién pidió qué y dónde está atascado']
    }
  }
});
