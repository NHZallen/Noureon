// The official connectors (連接器, MCP: docs/superpowers/specs/2026-10-10-mcp-connectors-design.md): services a person logs in to, so that a reply may read and change
// what is theirs there. The list is the owner's (a person cannot add an address): each entry is a manifest, which the page shows (the names, the
// descriptions, the choice of a read-only login) and the server reads (where the service is, what to ask for when logging in, which of its tools
// only read). Both sides read this one file, so it may not use the browser (the server reaches it: scripts/server-shared-modules.json).

import { CONNECTOR_ICONS } from './connector-icons.js';

const LANGUAGES = Object.freeze(['zh-TW', 'en', 'fr', 'ru', 'es']);
const ID = /^[a-z][a-z0-9-]{1,31}$/;

/** The groups the list is shown in, in this order (the words are in the page's texts, `connectors.category.<id>`). */
export const CONNECTOR_CATEGORIES = Object.freeze(['office', 'notes', 'design', 'dev', 'finance']);

// `scopes`: what the login asks for. `readonly` and `readwrite` are the two kinds of login a person may choose when the service lets the login itself say
// it (Linear: the scope `read` alone gives a token that cannot write); a service with only `readwrite` gives one token for everything, and what a reply
// may do is then up to the person's settings for each tool (the page says so). `readOnlyService`: the service has nothing that changes anything.
// `reads`/`writes`: the tools we know (the name the service gives). Anything else is judged by `toolKind` below.
export const CONNECTORS = Object.freeze([
  Object.freeze({
    id: 'google',
    name: 'Google',
    category: 'office',
    // Native: Noureon's server speaks to Google's own APIs (Calendar, Sheets, Docs, Slides, Drive, Gmail) by itself, not through an MCP server (server/mcp/native/google/;
    // docs/superpowers/specs/2026-10-25-google-connector-design.md). The address is only the family of the service; where to log in is `oauth`.
    native: 'google',
    endpoint: 'https://www.googleapis.com/',
    icon: CONNECTOR_ICONS.google,
    // Google has no registration of its own: Noureon is an OAuth client that the owner made in the Google Cloud console (its id and secret are in the server's environment,
    // CONNECTOR_GOOGLE_CLIENT_ID and _SECRET). `authParams`: without access_type=offline Google gives no refresh token, and without prompt=consent it gives one only the first time.
    oauth: Object.freeze({
      issuer: 'https://accounts.google.com',
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
      authParams: Object.freeze({ access_type: 'offline', prompt: 'consent' })
    }),
    clientAuth: 'post',
    // The login a person gets first is the read-only one; the other is chosen on the card (a new login).
    defaultLogin: 'readonly',
    // Only some accounts may connect for now (the application of Google is in testing, 100 people at most; the server's list is CONNECTOR_GOOGLE_ALLOWED: emails or account ids): the others ask for the waitlist.
    waitlist: true,
    scopes: Object.freeze({
      readonly: Object.freeze([
        'https://www.googleapis.com/auth/calendar.readonly',
        'https://www.googleapis.com/auth/spreadsheets.readonly',
        'https://www.googleapis.com/auth/documents.readonly',
        'https://www.googleapis.com/auth/presentations.readonly',
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/gmail.readonly'
      ]),
      readwrite: Object.freeze([
        'https://www.googleapis.com/auth/calendar',
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/documents',
        'https://www.googleapis.com/auth/presentations',
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/gmail.modify',
        'https://www.googleapis.com/auth/gmail.compose'
      ])
    }),
    description: Object.freeze({
      'zh-TW': '讀取與管理你的 Google 行事曆、試算表、文件、簡報、雲端硬碟與 Gmail。',
      en: 'Read and manage your Google Calendar, Sheets, Docs, Slides, Drive and Gmail.',
      fr: 'Lire et gérer votre Google Agenda, Sheets, Docs, Slides, Drive et Gmail.',
      ru: 'Чтение и управление вашими Google Календарём, Таблицами, Документами, Презентациями, Диском и Gmail.',
      es: 'Lee y gestiona tu Google Calendar, Hojas de cálculo, Documentos, Presentaciones, Drive y Gmail.'
    }),
    note: Object.freeze({
      'zh-TW': '預設唯讀。要讓模型修改內容，選「可讀寫連線」重新登入。',
      en: 'Read-only at first. To let the model change things, choose “Read and write” and sign in again.',
      fr: 'En lecture seule au départ. Pour laisser le modèle modifier, choisissez « Lecture et écriture » et reconnectez-vous.',
      ru: 'Сначала только чтение. Чтобы модель могла изменять, выберите «Чтение и запись» и войдите снова.',
      es: 'Al principio solo lectura. Para que el modelo pueda modificar, elige «Lectura y escritura» y vuelve a iniciar sesión.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['我明天和這週有什麼行程？有空檔的話幫我排出三個適合開一小時會議的時段', '讀一下雲端硬碟裡「預算」那份試算表，算出每個月的總支出', '找出上週還沒讀、寄件人是客戶的郵件，整理成我還需要回覆的清單']),
      en: Object.freeze(['What is on my calendar tomorrow and this week? Suggest three free slots for a one-hour meeting', 'Read the "Budget" spreadsheet in my Drive and add up the spending of each month', 'Find last week\'s unread mail from clients and make a list of the ones I still need to answer']),
      fr: Object.freeze(['Qu’y a-t-il dans mon agenda demain et cette semaine ? Propose trois créneaux libres pour une réunion d’une heure', 'Lis la feuille de calcul « Budget » dans mon Drive et additionne les dépenses de chaque mois', 'Trouve les e-mails non lus de la semaine dernière envoyés par des clients et fais la liste de ceux auxquels je dois encore répondre']),
      ru: Object.freeze(['Что у меня в календаре завтра и на этой неделе? Предложи три свободных окна для часовой встречи', 'Прочитай таблицу «Бюджет» на моём Диске и сложи расходы по каждому месяцу', 'Найди непрочитанные письма клиентов за прошлую неделю и составь список тех, на которые мне ещё нужно ответить']),
      es: Object.freeze(['¿Qué tengo en el calendario mañana y esta semana? Propón tres huecos libres para una reunión de una hora', 'Lee la hoja de cálculo «Presupuesto» de mi Drive y suma los gastos de cada mes', 'Busca los correos de clientes sin leer de la semana pasada y haz una lista de los que aún tengo que responder'])
    }),
    reads: Object.freeze(['calendar_list_calendars', 'calendar_list_events', 'calendar_get_event', 'calendar_get_free_busy', 'sheets_get_spreadsheet', 'sheets_get_values', 'docs_get_document', 'slides_get_presentation', 'drive_search_files', 'drive_get_file', 'drive_read_file', 'gmail_search_messages', 'gmail_get_message', 'gmail_get_thread', 'gmail_list_labels']),
    writes: Object.freeze(['calendar_create_event', 'calendar_update_event', 'calendar_delete_event', 'sheets_update_values', 'sheets_append_values', 'sheets_clear_values', 'sheets_add_sheet', 'sheets_create_spreadsheet', 'docs_create_document', 'docs_append_text', 'docs_replace_text', 'slides_create_presentation', 'slides_add_slide', 'slides_replace_text', 'drive_create_folder', 'drive_create_text_file', 'drive_rename_file', 'drive_move_file', 'drive_trash_file', 'drive_share_file', 'gmail_create_draft', 'gmail_send_message', 'gmail_modify_labels', 'gmail_trash_message'])
  }),
  Object.freeze({
    id: 'notion',
    name: 'Notion',
    category: 'notes',
    endpoint: 'https://mcp.notion.com/mcp',
    // The logo: the picture of the project's owner on GitHub (the CLI tools have theirs the same way); the page shows the first letter while it is not there.
    icon: CONNECTOR_ICONS.notion,
    // How a client is made known to the service when the service takes both a registration and a metadata document: Notion shows on its consent screen the
    // name and the picture that a registration gave (and only the address of the redirect for a client known by a document), so it is registered first.
    registration: 'dcr',
    // The service names no scope of its own to ask for (its login announces only "default").
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '搜尋、讀取、建立與更新你的 Notion 頁面與資料庫。',
      en: 'Search, read, create and update your Notion pages and databases.',
      fr: 'Rechercher, lire, créer et modifier vos pages et bases de données Notion.',
      ru: 'Поиск, чтение, создание и изменение ваших страниц и баз данных Notion.',
      es: 'Busca, lee, crea y actualiza tus páginas y bases de datos de Notion.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['在 Notion 搜尋上週的會議記錄，幫我整理成待辦清單', '把這段內容整理成一頁新的 Notion 頁面', '找出專案資料庫裡狀態是「進行中」的項目']),
      en: Object.freeze(['Search Notion for last week\'s meeting notes and turn them into a to-do list', 'Make a new Notion page from this text', 'Find the items in the project database whose status is "In progress"']),
      fr: Object.freeze(['Cherche dans Notion les notes de la réunion de la semaine dernière et transforme-les en liste de tâches', 'Crée une nouvelle page Notion à partir de ce texte', 'Trouve les éléments de la base de projets dont le statut est « En cours »']),
      ru: Object.freeze(['Найди в Notion заметки с прошлой встречи и преврати их в список дел', 'Создай новую страницу Notion из этого текста', 'Найди в базе проектов элементы со статусом «В работе»']),
      es: Object.freeze(['Busca en Notion las notas de la reunión de la semana pasada y conviértelas en una lista de tareas', 'Crea una página nueva de Notion con este texto', 'Encuentra los elementos de la base de proyectos cuyo estado es «En curso»'])
    }),
    reads: Object.freeze(['notion-search', 'notion-fetch', 'notion-get-comments', 'notion-get-teams', 'notion-get-users']),
    writes: Object.freeze(['notion-create-pages', 'notion-update-page', 'notion-move-pages', 'notion-duplicate-page', 'notion-create-database', 'notion-update-database', 'notion-create-comment'])
  }),
  Object.freeze({
    id: 'linear',
    name: 'Linear',
    category: 'notes',
    endpoint: 'https://mcp.linear.app/mcp',
    icon: CONNECTOR_ICONS.linear,
    scopes: Object.freeze({ readonly: Object.freeze(['read']), readwrite: Object.freeze(['read', 'write']) }),
    description: Object.freeze({
      'zh-TW': '查詢議題、專案與週期；建立與更新議題、留言。',
      en: 'Look up issues, projects and cycles; create and update issues and comments.',
      fr: 'Consulter tickets, projets et cycles ; créer et modifier des tickets et des commentaires.',
      ru: 'Просмотр задач, проектов и циклов; создание и изменение задач и комментариев.',
      es: 'Consulta incidencias, proyectos y ciclos; crea y actualiza incidencias y comentarios.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['列出指派給我、還沒完成的議題', '幫我建立一個議題：登入頁面在 Safari 壞掉，優先度高', '這個週期還有哪些議題沒有負責人？']),
      en: Object.freeze(['List the unfinished issues assigned to me', 'Create an issue: the login page is broken in Safari, high priority', 'Which issues in this cycle have no assignee?']),
      fr: Object.freeze(['Liste les tickets non terminés qui me sont assignés', 'Crée un ticket : la page de connexion est cassée dans Safari, priorité haute', 'Quels tickets de ce cycle n’ont pas de responsable ?']),
      ru: Object.freeze(['Покажи незавершённые задачи, назначенные на меня', 'Создай задачу: страница входа не работает в Safari, высокий приоритет', 'Какие задачи этого цикла без исполнителя?']),
      es: Object.freeze(['Lista las incidencias sin terminar que tengo asignadas', 'Crea una incidencia: la página de inicio de sesión falla en Safari, prioridad alta', '¿Qué incidencias de este ciclo no tienen responsable?'])
    }),
    // The names of the reading tools of Linear (list_issues, get_issue, ...) are told apart by `toolKind`.
    reads: Object.freeze([]),
    writes: Object.freeze(['create_issue', 'update_issue', 'save_issue', 'create_comment', 'delete_comment', 'create_project', 'update_project', 'save_project', 'create_issue_label', 'create_document', 'update_document'])
  }),
  Object.freeze({
    id: 'context7',
    name: 'Context7',
    category: 'dev',
    endpoint: 'https://mcp.context7.com/mcp/oauth',
    icon: CONNECTOR_ICONS.context7,
    // Context7 only looks up documentation: it has nothing that changes anything and does not touch the person's data. Its login (like Upstash's) announces these standard scopes; the refresh token is the reason to ask.
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'profile', 'email', 'offline_access']) }),
    description: Object.freeze({
      'zh-TW': '查詢程式套件與框架的最新官方文件和範例程式碼。',
      en: 'Look up the current official documentation and code examples of libraries and frameworks.',
      fr: 'Consulter la documentation officielle à jour et des exemples de code de bibliothèques et de frameworks.',
      ru: 'Поиск актуальной официальной документации и примеров кода библиотек и фреймворков.',
      es: 'Consulta la documentación oficial actual y ejemplos de código de bibliotecas y frameworks.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['用最新版 Next.js 的寫法，幫我做一個有登入保護的頁面', 'React 19 的 use 這個 hook 怎麼用？給我官方範例', 'Tailwind 4 的設定方式跟 3 差在哪？']),
      en: Object.freeze(['Write a page with login protection in the current Next.js way', 'How does the use hook of React 19 work? Show the official example', 'How does configuring Tailwind 4 differ from 3?']),
      fr: Object.freeze(['Écris une page protégée par connexion à la façon actuelle de Next.js', 'Comment fonctionne le hook use de React 19 ? Montre l’exemple officiel', 'En quoi la configuration de Tailwind 4 diffère-t-elle de la 3 ?']),
      ru: Object.freeze(['Напиши страницу с защитой входом так, как это делается в текущем Next.js', 'Как работает хук use в React 19? Покажи официальный пример', 'Чем настройка Tailwind 4 отличается от 3?']),
      es: Object.freeze(['Escribe una página con protección de acceso a la manera actual de Next.js', '¿Cómo funciona el hook use de React 19? Muestra el ejemplo oficial', '¿En qué se diferencia configurar Tailwind 4 de la 3?'])
    }),
    reads: Object.freeze(['resolve-library-id', 'get-library-docs', 'query-docs']),
    writes: Object.freeze([])
  }),
  Object.freeze({
    id: 'upstash',
    name: 'Upstash',
    category: 'dev',
    endpoint: 'https://mcp.upstash.com/mcp',
    icon: CONNECTOR_ICONS.upstash,
    // Upstash has its own read-only switch on its login page (the person turns it on there if they want the connection to be unable to write); we do not ask for it, so the choice is not made for them.
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'profile', 'email', 'offline_access']) }),
    description: Object.freeze({
      'zh-TW': '管理你的 Upstash Redis 資料庫：查看、查詢、備份與操作。',
      en: 'Manage your Upstash Redis databases: look, query, back up and operate.',
      fr: 'Gérer vos bases Redis Upstash : consulter, interroger, sauvegarder et exploiter.',
      ru: 'Управление вашими базами Redis в Upstash: просмотр, запросы, резервные копии и операции.',
      es: 'Gestiona tus bases de datos Redis de Upstash: consultar, ejecutar comandos, hacer copias y operar.'
    }),
    note: Object.freeze({
      'zh-TW': '登入頁可以選唯讀。',
      en: 'You can choose read-only on the sign-in page.',
      fr: 'La page de connexion propose la lecture seule.',
      ru: 'На странице входа можно выбрать только чтение.',
      es: 'En la página de acceso puedes elegir solo lectura.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['列出我所有的 Redis 資料庫，並告訴我各自的用量', '幫我在東京區域建一個新的 Redis 資料庫', '查一下 user:42 這個 key 的內容']),
      en: Object.freeze(['List all my Redis databases and tell me how much each one is used', 'Create a new Redis database in the Tokyo region', 'Look up the value of the key user:42']),
      fr: Object.freeze(['Liste toutes mes bases Redis et indique l’utilisation de chacune', 'Crée une nouvelle base Redis dans la région de Tokyo', 'Cherche la valeur de la clé user:42']),
      ru: Object.freeze(['Покажи все мои базы Redis и использование каждой', 'Создай новую базу Redis в регионе Токио', 'Найди значение ключа user:42']),
      es: Object.freeze(['Lista todas mis bases Redis e indica cuánto se usa cada una', 'Crea una base Redis nueva en la región de Tokio', 'Busca el valor de la clave user:42'])
    }),
    reads: Object.freeze(['redis_database_list_databases', 'redis_database_get_details', 'redis_database_get_usage_last_5_days', 'redis_database_get_stats', 'redis_database_list_backups']),
    writes: Object.freeze(['redis_database_create_new', 'redis_database_delete', 'redis_database_reset_password', 'redis_database_create_backup', 'redis_database_delete_backup', 'redis_database_restore_backup', 'redis_database_update_regions', 'redis_database_run_redis_commands', 'redis_database_run_single_redis_command', 'redis_database_run_multiple_redis_commands'])
  }),
  Object.freeze({
    id: 'vercel',
    name: 'Vercel',
    category: 'dev',
    endpoint: 'https://mcp.vercel.com',
    icon: CONNECTOR_ICONS.vercel,
    // Vercel's MCP login takes a client that is the address of a metadata document (CIMD; the probe of 2026-11-14 shows it), so the "under review" mark is gone.
    // Vercel announces scopes with no difference between reading and writing, so the login is one: what a reply may do is the person's setting for each tool (some of its tools deploy or buy domains; the person decides, as for every tool).
    scopes: Object.freeze({ readwrite: Object.freeze(['openid', 'email', 'profile', 'offline_access']) }),
    description: Object.freeze({
      'zh-TW': '查看你的專案、部署與日誌，並部署專案、管理網域。',
      en: 'Look at your projects, deployments and logs, and deploy projects and manage domains.',
      fr: 'Consulter vos projets, déploiements et journaux, déployer des projets et gérer des domaines.',
      ru: 'Просмотр ваших проектов, развёртываний и журналов, развёртывание проектов и управление доменами.',
      es: 'Consulta tus proyectos, despliegues y registros, y despliega proyectos y gestiona dominios.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['列出我的專案，並告訴我最近一次部署的狀態', '最近的生產環境部署為什麼失敗？看建置日誌', '這個網域可以買嗎？價格多少？']),
      en: Object.freeze(['List my projects and tell me the status of the latest deployment', 'Why did the latest production deployment fail? Look at the build logs', 'Can this domain be bought, and at what price?']),
      fr: Object.freeze(['Liste mes projets et indique l’état du dernier déploiement', 'Pourquoi le dernier déploiement en production a-t-il échoué ? Regarde les journaux de build', 'Ce domaine peut-il être acheté, et à quel prix ?']),
      ru: Object.freeze(['Покажи мои проекты и состояние последнего развёртывания', 'Почему не удалось последнее развёртывание в продакшене? Посмотри журналы сборки', 'Можно ли купить этот домен и за сколько?']),
      es: Object.freeze(['Lista mis proyectos e indica el estado del último despliegue', '¿Por qué falló el último despliegue en producción? Mira los registros de compilación', '¿Se puede comprar este dominio y a qué precio?'])
    }),
    reads: Object.freeze(['search_vercel_documentation', 'web_fetch_vercel_url', 'check_domain_availability_and_price', 'count_events', 'count_pageviews', 'aggregate_events', 'aggregate_pageviews', 'artifact_query', 'search_domains', 'search_repo', 'filter_project_envs', 'git_namespaces']),
    writes: Object.freeze(['get_access_to_vercel_url', 'buy_domain', 'buy_domains', 'buy_single_domain', 'deploy_to_vercel', 'create_deployment'])
  }),
  Object.freeze({
    id: 'github',
    name: 'GitHub',
    category: 'dev',
    endpoint: 'https://api.githubcopilot.com/mcp/',
    icon: CONNECTOR_ICONS.github,
    // GitHub has no registration of its own: Noureon is an OAuth App that the owner made in GitHub (its id and secret are in the server's environment, CONNECTOR_GITHUB_CLIENT_ID and _SECRET).
    // GitHub documents the secret in the body of the request, not in the header; it has no revocation address and its login is one for reading and writing (repo).
    clientAuth: 'post',
    scopes: Object.freeze({ readwrite: Object.freeze(['repo', 'read:org', 'read:user']) }),
    description: Object.freeze({
      'zh-TW': '搜尋與讀取你的倉庫、程式碼、議題與 Pull Request；建立議題、留言、提交與 Pull Request。',
      en: 'Search and read your repositories, code, issues and pull requests; create issues, comments, commits and pull requests.',
      fr: 'Rechercher et lire vos dépôts, votre code, vos tickets et pull requests ; créer tickets, commentaires, commits et pull requests.',
      ru: 'Поиск и чтение ваших репозиториев, кода, задач и pull request; создание задач, комментариев, коммитов и pull request.',
      es: 'Busca y lee tus repositorios, código, incidencias y pull requests; crea incidencias, comentarios, commits y pull requests.'
    }),
    note: Object.freeze({
      'zh-TW': '要完全取消授權，請到 GitHub 的 Settings → Applications 移除 Noureon。',
      en: 'To withdraw access fully, remove Noureon in GitHub under Settings → Applications.',
      fr: 'Pour retirer tout accès, supprimez Noureon dans GitHub, sous Settings → Applications.',
      ru: 'Чтобы полностью отозвать доступ, удалите Noureon в GitHub: Settings → Applications.',
      es: 'Para retirar el acceso por completo, elimina Noureon en GitHub, en Settings → Applications.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['列出我的倉庫裡還沒關閉的議題，按優先度整理', '看一下 noureon 這個倉庫最近的 Pull Request，哪些還沒有人審查？', '幫我在這個倉庫開一個議題：登入頁面在 Safari 壞掉']),
      en: Object.freeze(['List the open issues in my repositories, ordered by priority', 'Look at the latest pull requests of the noureon repository: which ones have no reviewer yet?', 'Open an issue in this repository: the login page is broken in Safari']),
      fr: Object.freeze(['Liste les tickets ouverts de mes dépôts, classés par priorité', 'Regarde les dernières pull requests du dépôt noureon : lesquelles n’ont pas encore de relecteur ?', 'Ouvre un ticket dans ce dépôt : la page de connexion est cassée dans Safari']),
      ru: Object.freeze(['Покажи открытые задачи в моих репозиториях по приоритету', 'Посмотри последние pull request репозитория noureon: у каких ещё нет ревьюера?', 'Создай задачу в этом репозитории: страница входа не работает в Safari']),
      es: Object.freeze(['Lista las incidencias abiertas de mis repositorios, por prioridad', 'Mira los últimos pull requests del repositorio noureon: ¿cuáles aún no tienen revisor?', 'Abre una incidencia en este repositorio: la página de inicio de sesión falla en Safari'])
    }),
    reads: Object.freeze(['issue_read', 'pull_request_read', 'actions_get', 'actions_list']),
    writes: Object.freeze(['issue_write', 'sub_issue_write', 'pull_request_review_write', 'create_or_update_file', 'delete_file', 'push_files', 'create_pull_request', 'merge_pull_request', 'update_pull_request', 'update_pull_request_branch', 'create_branch', 'create_repository', 'fork_repository', 'add_issue_comment', 'add_comment_to_pending_review', 'add_reply_to_pull_request_comment', 'assign_copilot_to_issue', 'request_copilot_review', 'actions_run_trigger', 'enable_pr_auto_merge', 'disable_pr_auto_merge'])
  }),
  Object.freeze({
    id: 'supabase',
    name: 'Supabase',
    category: 'dev',
    endpoint: 'https://mcp.supabase.com/mcp',
    icon: CONNECTOR_ICONS.supabase,
    // Supabase takes a registration (it shows the name and the picture of the client on its consent screen) and has no scope that tells reading from writing; the whole organisation is connected (no project_ref in the address), and what a reply may do is the person's setting for each tool.
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '查看與管理你的 Supabase 組織與專案：資料表、SQL、日誌、Edge Functions。',
      en: 'Look at and manage your Supabase organisations and projects: tables, SQL, logs, Edge Functions.',
      fr: 'Consulter et gérer vos organisations et projets Supabase : tables, SQL, journaux, Edge Functions.',
      ru: 'Просмотр и управление вашими организациями и проектами Supabase: таблицы, SQL, журналы, Edge Functions.',
      es: 'Consulta y gestiona tus organizaciones y proyectos de Supabase: tablas, SQL, registros, Edge Functions.'
    }),
    note: Object.freeze({
      'zh-TW': '連線涵蓋整個組織，包含正式環境。',
      en: 'The connection covers the whole organization, production included.',
      fr: 'La connexion couvre toute l’organisation, production comprise.',
      ru: 'Подключение охватывает всю организацию, включая рабочую среду.',
      es: 'La conexión abarca toda la organización, producción incluida.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['列出我組織裡的專案，並告訴我各自的狀態', '看一下 my-app 專案有哪些資料表，哪些還沒開 RLS？', '查最近一小時 API 的錯誤日誌']),
      en: Object.freeze(['List the projects in my organisation and tell me the status of each', 'Look at the tables of the my-app project: which ones have no RLS yet?', 'Look at the API error logs of the last hour']),
      fr: Object.freeze(['Liste les projets de mon organisation et indique l’état de chacun', 'Regarde les tables du projet my-app : lesquelles n’ont pas encore de RLS ?', 'Regarde les journaux d’erreurs de l’API de la dernière heure']),
      ru: Object.freeze(['Покажи проекты моей организации и состояние каждого', 'Посмотри таблицы проекта my-app: у каких ещё нет RLS?', 'Посмотри журналы ошибок API за последний час']),
      es: Object.freeze(['Lista los proyectos de mi organización e indica el estado de cada uno', 'Mira las tablas del proyecto my-app: ¿cuáles aún no tienen RLS?', 'Mira los registros de errores de la API de la última hora'])
    }),
    reads: Object.freeze(['generate_typescript_types', 'query_logs', 'get_logs', 'get_advisors', 'get_cost']),
    writes: Object.freeze(['execute_sql', 'apply_migration', 'create_project', 'pause_project', 'restore_project', 'confirm_cost', 'create_branch', 'delete_branch', 'merge_branch', 'reset_branch', 'rebase_branch', 'deploy_edge_function', 'create_edge_function_secret'])
  }),
  Object.freeze({
    id: 'huggingface',
    name: 'Hugging Face',
    category: 'dev',
    endpoint: 'https://huggingface.co/mcp',
    icon: CONNECTOR_ICONS.huggingface,
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '搜尋 Hugging Face 的模型、資料集、Spaces 與論文，並使用社群的 AI 應用。',
      en: 'Search Hugging Face models, datasets, Spaces and papers, and use the community\'s AI apps.',
      fr: 'Rechercher modèles, jeux de données, Spaces et articles sur Hugging Face, et utiliser les applications d’IA de la communauté.',
      ru: 'Поиск моделей, датасетов, Spaces и статей на Hugging Face и использование ИИ-приложений сообщества.',
      es: 'Busca modelos, conjuntos de datos, Spaces y artículos en Hugging Face, y usa las aplicaciones de IA de la comunidad.'
    }),
    note: Object.freeze({
      'zh-TW': '使用 Space 時，輸入會送到那個 Space。',
      en: 'What is given to a Space is sent to that Space.',
      fr: 'Ce qui est donné à un Space est envoyé à ce Space.',
      ru: 'Данные для Space отправляются в этот Space.',
      es: 'Lo que se da a un Space se envía a ese Space.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['找幾個適合做中文語音辨識的模型，比較它們的大小與下載量', '搜尋最近一個月關於 RAG 的熱門論文', 'Hugging Face 的 Transformers 怎麼載入量化模型？查官方文件']),
      en: Object.freeze(['Find a few models suited to Chinese speech recognition and compare their size and downloads', 'Search for the popular papers on RAG of the last month', 'How does Transformers load a quantised model? Check the official documentation']),
      fr: Object.freeze(['Trouve quelques modèles adaptés à la reconnaissance vocale du chinois et compare leur taille et leurs téléchargements', 'Cherche les articles populaires sur le RAG du dernier mois', 'Comment Transformers charge-t-il un modèle quantifié ? Consulte la documentation officielle']),
      ru: Object.freeze(['Найди несколько моделей для распознавания китайской речи и сравни размер и число загрузок', 'Найди популярные статьи о RAG за последний месяц', 'Как Transformers загружает квантованную модель? Посмотри официальную документацию']),
      es: Object.freeze(['Encuentra algunos modelos para reconocimiento de voz en chino y compara su tamaño y descargas', 'Busca los artículos populares sobre RAG del último mes', '¿Cómo carga Transformers un modelo cuantizado? Mira la documentación oficial'])
    }),
    reads: Object.freeze(['hf_whoami', 'space_search', 'model_search', 'paper_search', 'dataset_search', 'hub_repo_details', 'hub_repo_search', 'hf_doc_search', 'hf_doc_fetch']),
    writes: Object.freeze(['dynamic_space', 'use_space'])
  }),
  Object.freeze({
    id: 'miro',
    name: 'Miro',
    category: 'design',
    endpoint: 'https://mcp.miro.com/',
    icon: CONNECTOR_ICONS.miro,
    registration: 'dcr',
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '讀取你的 Miro 白板內容，並建立圖表、文件與表格。',
      en: 'Read the content of your Miro boards, and create diagrams, documents and tables.',
      fr: 'Lire le contenu de vos tableaux Miro, et créer des diagrammes, des documents et des tableaux.',
      ru: 'Чтение содержимого ваших досок Miro и создание диаграмм, документов и таблиц.',
      es: 'Lee el contenido de tus tableros de Miro y crea diagramas, documentos y tablas.'
    }),
    note: Object.freeze({
      'zh-TW': '登入時選白板所在的團隊。企業方案要由管理員先啟用。',
      en: 'Choose the team of your board when you sign in. On an Enterprise plan an admin has to enable it first.',
      fr: 'À la connexion, choisissez l’équipe du tableau. Avec une offre Enterprise, un administrateur doit d’abord l’activer.',
      ru: 'При входе выберите команду доски. На тарифе Enterprise сначала должен включить администратор.',
      es: 'Al iniciar sesión, elige el equipo del tablero. En un plan Enterprise, un administrador debe activarlo antes.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['讀一下「產品路線圖」這塊白板，幫我整理成一頁摘要', '根據這份需求，在白板上畫一張登入流程圖', '把白板上的便利貼依主題分類，列成表格']),
      en: Object.freeze(['Read the "Product roadmap" board and make a one-page summary of it', 'Draw a login flow diagram on the board from this requirement', 'Sort the sticky notes on the board by theme and list them in a table']),
      fr: Object.freeze(['Lis le tableau « Feuille de route produit » et fais-en un résumé d’une page', 'Dessine sur le tableau un diagramme du parcours de connexion d’après cette exigence', 'Classe par thème les notes du tableau et présente-les dans un tableau']),
      ru: Object.freeze(['Прочитай доску «Дорожная карта продукта» и сделай по ней резюме на одну страницу', 'Нарисуй на доске схему процесса входа по этому требованию', 'Разбери стикеры на доске по темам и сведи их в таблицу']),
      es: Object.freeze(['Lee el tablero «Hoja de ruta del producto» y haz un resumen de una página', 'Dibuja en el tablero un diagrama del flujo de inicio de sesión según este requisito', 'Clasifica las notas del tablero por tema y ponlas en una tabla'])
    }),
    // What reads is told by the name (the service's tools start with the thing they act on: board_list_items, doc_get, ...), so what we know is listed; any other tool asks.
    reads: Object.freeze(['board_list_items', 'context_explore', 'context_get', 'diagram_get_dsl', 'doc_get', 'table_list_rows']),
    writes: Object.freeze(['diagram_create', 'doc_create', 'doc_update', 'table_create', 'table_sync_rows'])
  }),
  Object.freeze({
    id: 'canva',
    name: 'Canva',
    category: 'design',
    // The address for a client made in Canva's developer portal (a client approved by the waitlist uses https://mcp.canva.com/mcp instead): the login of this one is Canva Connect's, with the scopes set in the portal.
    endpoint: 'https://api.canva.com/connect/v1/mcp',
    icon: CONNECTOR_ICONS.canva,
    registration: 'dcr',
    // Canva only lets the redirect addresses it has approved log in (a registration of ours was accepted, and then its login answered "Invalid redirect URI"). Noureon is an app that the owner made in Canva's developer portal with Canva MCP on:
    // its Client ID and Secret are in the server's environment (CONNECTOR_CANVA_CLIENT_ID and _SECRET), and the redirect addresses are those the owner entered in the portal.
    // Canva's login needs the scopes named (without any it answers "Internal Server Error"); the ones it announces (/.well-known/oauth-protected-resource) are split into reading and writing, so a read-only login is offered.
    scopes: Object.freeze({
      readonly: Object.freeze(['profile:read', 'design:meta:read', 'design:content:read', 'folder:read', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'comment:read', 'asset:read']),
      readwrite: Object.freeze(['profile:read', 'design:meta:read', 'design:content:read', 'design:content:write', 'folder:read', 'folder:write', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'brandtemplate:content:write', 'comment:read', 'comment:write', 'asset:read', 'asset:write'])
    }),
    description: Object.freeze({
      'zh-TW': '搜尋、讀取與生成你的 Canva 設計，並匯出成檔案。',
      en: 'Search, read and generate your Canva designs, and export them as files.',
      fr: 'Rechercher, lire et générer vos designs Canva, et les exporter en fichiers.',
      ru: 'Поиск, чтение и создание ваших дизайнов Canva и экспорт их в файлы.',
      es: 'Busca, lee y genera tus diseños de Canva, y expórtalos como archivos.'
    }),
    note: Object.freeze({
      'zh-TW': '部分功能需要特定的 Canva 方案。',
      en: 'Some features need a certain Canva plan.',
      fr: 'Certaines fonctions demandent une offre Canva particulière.',
      ru: 'Для некоторых функций нужен определённый тариф Canva.',
      es: 'Algunas funciones necesitan un plan concreto de Canva.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['找出我上個月做的簡報設計，列出每一頁的標題', '幫我做一張活動海報：10 月 25 日，社區市集，風格溫暖簡約', '把這份設計匯出成 PDF']),
      en: Object.freeze(['Find the presentation I made last month and list the title of each page', 'Make an event poster: 25 October, neighbourhood market, warm and minimal', 'Export this design as a PDF']),
      fr: Object.freeze(['Trouve la présentation que j’ai faite le mois dernier et liste le titre de chaque page', 'Fais une affiche d’événement : 25 octobre, marché de quartier, style chaleureux et minimaliste', 'Exporte ce design en PDF']),
      ru: Object.freeze(['Найди презентацию, которую я делал в прошлом месяце, и перечисли заголовок каждой страницы', 'Сделай афишу мероприятия: 25 октября, районный рынок, тёплый минималистичный стиль', 'Экспортируй этот дизайн в PDF']),
      es: Object.freeze(['Encuentra la presentación que hice el mes pasado y lista el título de cada página', 'Haz un cartel de evento: 25 de octubre, mercadillo del barrio, estilo cálido y minimalista', 'Exporta este diseño como PDF'])
    }),
    reads: Object.freeze(['search-designs', 'get-design', 'get-design-content', 'get-design-pages', 'get-assets', 'list-brand-kits', 'list-comments', 'list-replies', 'get-export-formats', 'search-folders', 'list-folder-items']),
    writes: Object.freeze(['generate-design', 'create-design-from-candidate', 'resize-design', 'export-design', 'upload-asset-from-url', 'comment-on-design', 'reply-to-comment', 'start-editing-transaction', 'perform-editing-operations', 'commit-editing-transaction', 'create-folder', 'move-item-to-folder'])
  }),
  Object.freeze({
    id: 'pally',
    name: 'Pally',
    category: 'office',
    endpoint: 'https://agent.pally.com/mcp',
    // Pally has no organisation at GitHub: its picture is the favicon of its own site, loaded by the page (the first letter of the name takes its place if it cannot be loaded).
    icon: CONNECTOR_ICONS.pally,
    // Pally's login is OAuth 2.1 with dynamic client registration and PKCE (agent.pally.com/.well-known/oauth-authorization-server); it announces no scopes to ask for.
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '和你的 Pally 個人助理對話：把訊息交給它，取得它的回覆。',
      en: 'Talk to your Pally personal assistant: hand it a message and get its reply.',
      fr: 'Parler à votre assistant personnel Pally : lui transmettre un message et recevoir sa réponse.',
      ru: 'Разговор с вашим личным помощником Pally: передайте ему сообщение и получите ответ.',
      es: 'Habla con tu asistente personal Pally: pásale un mensaje y recibe su respuesta.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['請 Pally 提醒我明天下午三點要交報告', '問問我的 Pally 這週有哪些待辦', '把這段會議重點傳給我的 Pally 存起來']),
      en: Object.freeze(['Ask Pally to remind me to hand in the report tomorrow at 3 pm', 'Ask my Pally what is on my to-do list this week', 'Send these meeting notes to my Pally to keep']),
      fr: Object.freeze(['Demande à Pally de me rappeler de rendre le rapport demain à 15 h', 'Demande à mon Pally ce qu’il y a sur ma liste de tâches cette semaine', 'Envoie ces notes de réunion à mon Pally pour qu’il les garde']),
      ru: Object.freeze(['Попроси Pally напомнить мне сдать отчёт завтра в 15:00', 'Спроси мой Pally, какие у меня дела на этой неделе', 'Отправь эти заметки со встречи моему Pally на хранение']),
      es: Object.freeze(['Pídele a Pally que me recuerde entregar el informe mañana a las 15:00', 'Pregunta a mi Pally qué tengo pendiente esta semana', 'Envía estas notas de la reunión a mi Pally para que las guarde'])
    }),
    reads: Object.freeze(['check_pally']),
    writes: Object.freeze(['message_pally'])
  }),
  Object.freeze({
    id: 'etherfi',
    name: 'ether.fi',
    category: 'finance',
    endpoint: 'https://mcp.ether.fi/mcp',
    icon: CONNECTOR_ICONS.etherfi,
    // Registered first (a client of its own), not by the address of our metadata document: with the document, its login page answered {"error":"invalid_client"} (no registration was ever made on either database).
    registration: 'dcr',
    // The login is the service's own (OAuth); no scopes are known to ask for, so none are asked for.
    scopes: Object.freeze({ readwrite: Object.freeze([]) }),
    description: Object.freeze({
      'zh-TW': '查詢 ether.fi（以太坊流動性質押與再質押協議）的資料與你的質押情況。',
      en: 'Look up ether.fi (the Ethereum liquid staking and restaking protocol) and your staking.',
      fr: 'Consulter ether.fi (le protocole de staking liquide et de restaking d’Ethereum) et votre staking.',
      ru: 'Данные ether.fi (протокола ликвидного стейкинга и рестейкинга Ethereum) и вашего стейкинга.',
      es: 'Consulta ether.fi (el protocolo de staking líquido y restaking de Ethereum) y tu staking.'
    }),
    note: Object.freeze({
      'zh-TW': '不是投資建議。涉及資金的動作，請在錢包裡確認。',
      en: 'Not investment advice. Check anything that moves funds in your wallet.',
      fr: 'Ceci n’est pas un conseil en investissement. Vérifiez dans votre portefeuille tout ce qui touche aux fonds.',
      ru: 'Это не инвестиционный совет. Всё, что касается средств, проверяйте в кошельке.',
      es: 'No es asesoramiento de inversión. Comprueba en tu cartera todo lo que mueva fondos.'
    }),
    examples: Object.freeze({
      'zh-TW': Object.freeze(['ether.fi 現在的質押年化報酬大概是多少？', '幫我看一下我的 eETH 持倉與最近的收益', '把 ETH 質押到 ether.fi 要經過哪些步驟？先不要執行']),
      en: Object.freeze(['What is the staking yield on ether.fi right now?', 'Show my eETH position and my recent rewards', 'What steps does staking ETH on ether.fi take? Do not execute anything yet']),
      fr: Object.freeze(['Quel est le rendement du staking sur ether.fi en ce moment ?', 'Montre ma position eETH et mes gains récents', 'Quelles sont les étapes pour staker de l’ETH sur ether.fi ? N’exécute rien pour l’instant']),
      ru: Object.freeze(['Какая сейчас доходность стейкинга на ether.fi?', 'Покажи мою позицию eETH и недавние награды', 'Какие шаги нужны, чтобы застейкать ETH на ether.fi? Пока ничего не выполняй']),
      es: Object.freeze(['¿Cuál es ahora el rendimiento del staking en ether.fi?', 'Muéstrame mi posición de eETH y mis recompensas recientes', '¿Qué pasos hay que seguir para hacer staking de ETH en ether.fi? No ejecutes nada todavía'])
    }),
    reads: Object.freeze([]),
    writes: Object.freeze([])
  })
]);

export const getConnector = (id) => CONNECTORS.find((connector) => connector.id === id) || null;
export const connectorDescription = (connector, language) => String(connector?.description?.[language] || connector?.description?.en || '');
/** The longer words about what a connector does, and a few requests to try: shown when its row is opened. */
/** What the open row says: the description, and the one thing to know before connecting (`note`), when there is one. */
export const connectorDetails = (connector, language) => [connectorDescription(connector, language), connector?.note?.[language] || connector?.note?.en || ''].filter(Boolean).join(language === 'zh-TW' ? '' : ' ');
export const connectorExamples = (connector, language) => [...(connector?.examples?.[language] || connector?.examples?.en || [])];
/** Whether a service lets the login choose a read-only token (the page then offers the two kinds of login). */
export const hasReadonlyLogin = (connector) => Boolean(connector?.scopes?.readonly);
/** The scopes to ask for: `mode` is 'readonly' or 'readwrite' (a service with no read-only login always gets the second). */
export const loginScopes = (connector, mode) => [...(mode === 'readonly' && connector?.scopes?.readonly ? connector.scopes.readonly : connector?.scopes?.readwrite || [])];
/** The login a person is offered first: the read-only one for a service that says so (`defaultLogin`), otherwise the one that reads and writes. */
export const defaultLoginMode = (connector) => (connector?.defaultLogin === 'readonly' && hasReadonlyLogin(connector) ? 'readonly' : 'readwrite');
/** Whether a connector is spoken to by our own code (not an MCP server): its tools are ours, and what a login for reading only allows is known to us. */
export const isNativeConnector = (connector) => typeof connector?.native === 'string' && connector.native !== '';

// A tool is a "read" only when it is one we know reads or its name is one that a reading tool of the services has (get, list, search, fetch, read, find ...).
// A service may mark its own tools read only, but it can be wrong, so that mark is never trusted: what is not known to read is a "write", which by default asks.
const READING_WORDS = '(?:get|list|search|fetch|read|find|query|view|describe|lookup)(?:[-_]|$)';

/** 'read' or 'write' for a tool of a connector (by the tool's name only). */
export function toolKind(connector, toolName) {
  const name = String(toolName || '').toLowerCase();
  if (connector?.reads?.includes(name)) return 'read';
  if (connector?.writes?.includes(name)) return 'write';
  // The service's own name may come first (notion-search); no other word may, so `update-view` is a write.
  const own = String(connector?.id || '').replace(/[^a-z0-9]/g, '');
  return new RegExp(`^(?:${own}[-_])?${READING_WORDS}`).test(name) ? 'read' : 'write';
}

/** The states a tool may be in, and the one each kind starts with. */
export const TOOL_STATES = Object.freeze(['allow', 'ask', 'deny']);
export const DEFAULT_TOOL_STATE = Object.freeze({ read: 'allow', write: 'ask' });
export const defaultToolState = (connector, toolName) => DEFAULT_TOOL_STATE[toolKind(connector, toolName)];

/** Problems in an entry (the names of what is wrong); empty when it is right. Used by the tests. */
export function connectorProblems(connector) {
  const problems = [];
  if (!ID.test(String(connector?.id || ''))) problems.push('id');
  if (!String(connector?.name || '').trim()) problems.push('name');
  if (!CONNECTOR_CATEGORIES.includes(connector?.category)) problems.push('category');
  if (!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(String(connector?.endpoint || ''))) problems.push('endpoint');
  // The picture is the avatar of the service's organisation at GitHub, or the favicon of the service's own site (the page loads it itself); without one, or when it cannot be loaded, the page draws the first letter of the name.
  if (connector?.icon !== undefined && !/^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\.png\?size=\d{2,3}$|^https:\/\/[a-z0-9][a-z0-9.-]{1,80}\.[a-z]{2,}\/favicon\.ico$/.test(String(connector.icon))) problems.push('icon');
  if (connector?.registration !== undefined && connector.registration !== 'dcr') problems.push('registration');
  if (connector?.clientAuth !== undefined && connector.clientAuth !== 'post') problems.push('clientAuth');
  if (!connector?.scopes?.readwrite) problems.push('scopes');
  if (connector?.waitlist !== undefined && connector.waitlist !== true) problems.push('waitlist');
  if (connector?.defaultLogin !== undefined && (connector.defaultLogin !== 'readonly' || !connector.scopes?.readonly)) problems.push('defaultLogin');
  // A native connector says where its login is (https, public), and every tool it has is known to read or to write.
  if (connector?.native !== undefined) {
    const oauth = connector.oauth || {};
    if (!/^[a-z][a-z0-9]{1,31}$/.test(String(connector.native))) problems.push('native');
    if (!['issuer', 'authorizationEndpoint', 'tokenEndpoint'].every((key) => /^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(String(oauth[key] || '')))) problems.push('oauth');
    if (!Array.isArray(connector.reads) || !connector.reads.length || !Array.isArray(connector.writes) || !connector.writes.length) problems.push('reads and writes');
  }
  if (!connector?.description || !LANGUAGES.every((language) => String(connector.description[language] || '').trim())) problems.push('description in the five languages');
  if (connector?.note && !LANGUAGES.every((language) => String(connector.note[language] || '').trim())) problems.push('note in the five languages');
  if (!connector?.examples || !LANGUAGES.every((language) => Array.isArray(connector.examples[language]) && connector.examples[language].length === 3 && connector.examples[language].every((example) => String(example || '').trim()))) problems.push('three examples in the five languages');
  return problems;
}
