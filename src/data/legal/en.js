// Help Center, Terms of Use and Privacy Policy (English). Same structure as zh-TW.js: sections with the same ids, in the same order, with the same number of blocks.

export default {
  help: {
    title: 'Help Center',
    updated: 'Last updated: December 27, 2026 (applies from Noureon 20.4.0)',
    intro: [
      'Noureon is a web app that puts AI models from many vendors in one workspace: multi-model chat, the Model Council, deep research, files and decks, image generation, extensions (skills, command tools and connectors), memory and cloud sync, all in the browser, and it can be installed as an app. This page explains how each feature works, where your data goes, and what to do when something goes wrong.',
      'If you cannot find an answer, write to support@noureon.com (what to include is listed under "Contact us and report a problem" at the end). The Terms of Use and the Privacy Policy are separate documents; read them before you use the cloud features.'
    ],
    sections: [
      {
        id: 'start',
        h: '1. Getting started',
        blocks: [
          'Noureon does not provide model credit and does not resell model usage: you bring an API key from each provider you want to use, and you settle the cost with the provider directly. The shortest way to start:',
          [
            'On the sign-in page, enter a name and a password to create a "local account": its data stays in this browser. You can also bind an Email or a Google account in Settings → User to use a cloud account and cloud sync.',
            'Go to Settings → Model management, find API key management, and enter a key for at least one provider: Google Gemini, OpenRouter (one key opens every model it routes to), NVIDIA (free models) or OpenCode Go (a subscription whose key opens its models). Set up only the ones you will use.',
            'Back in the chat, pick a model next to the message box, type a message and send it. With no key, the message box reminds you to add one in Settings first.'
          ],
          'Keys stay in your browser by default and are not uploaded. Only when you choose to have replies made by the server are they sent, encrypted and temporarily, to Noureon\'s server (see "Server-side running" and the Privacy Policy). Never send a key, a sync password or recovery data to anyone, support included.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Accounts, signing in and recovery',
        blocks: [
          [
            'Local account: created on the sign-in page with a name and a password; its data lives only in this browser. If you clear browser data or change browser or device, you will not see it, so export a backup from time to time.',
            'Cloud account: bind an Email (password of at least 8 characters, verified from your inbox) or a Google account; you can bind both. You need a cloud account for cloud sync, server-side running, cloud storage of skills and secure credentials.',
            'Registration, sign-in and password recovery show a Cloudflare Turnstile bot check, which keeps automated abuse out.',
            'Security and sign-in (Settings → Security and sign-in): the sign-in password, the sync password, passkeys, an authenticator app, "Protect the keys on this device" and the signed-in devices are on this one page. A passkey recovers a forgotten sync password and can also unlock your keys day to day; an authenticator app asks for six digits before an important change; the list of signed-in devices shows where you are signed in and signs one device, or all of them, out. An important change to the sync password or to the passkeys asks you to confirm once (with the six digits when an authenticator is set, otherwise with your passkey), and you are not asked again for 10 minutes; signing a device out needs no extra confirmation, but each sign-out is mailed to you.'
          ],
          'Forgot the sign-in password: choose "forgot password" on the sign-in screen; an 8-digit code is sent to your inbox, and you enter it to set a new password. Forgot the sync password: choose "forgot sync password" in Settings → Security and sign-in and recover with a passkey. Nothing is sent by Email. With no passkey, the only way left is to start over: the API keys saved in the cloud are cleared and you enter them again. You also get an email when a new sign-in method is added (for example Google) or when the password is changed; if it was not you, change the password at once and tell us.',
          'To delete a cloud account and everything in it, write to support@noureon.com from the Email you registered with; we handle it under the keeping and deletion rules of the Privacy Policy.'
        ]
      },
      {
        id: 'chat',
        h: '3. Chat and organizing',
        blocks: [
          [
            'Choosing a model: the model picker next to the message box lists every available model (currently 75 options from 18 vendors), with search and grouping by vendor; models that support thinking levels show a thinking-level slider. On a phone the model and its level are one button: it raises a large slider, and the name above the slider opens the list of models. Hold the send button to send with another thinking level: slide up to it and let go (the chat keeps that level); beside the column nothing is chosen, and you close it with ✕ or touch a level to send.',
            'The message box: paste text, attach files, take a photo, choose a skill with /, and with @ an add-on (search, deep research…), a connector you are logged in to or a command tool. The box can be expanded into a large window. Press the microphone to speak instead: ■ puts what you said into the box as text, ↑ sends it, ✕ cancels.',
            'Sending while a reply is running: with text in the message box, Send does what you chose in Settings → Accessibility (steer by default). Steer hands your message to the reply that is running: it first shows as a faded bubble, and the model sees it the next time it has finished using a tool. The reply is then split there: what it did so far (searches, thinking, steps) becomes a reply message of its own, your message follows it as an ordinary message (you can edit it), and the model goes on in a new reply message. The message may come with pictures, videos, other files or a quote, as many as you like; the model is given them as with any message. A message to a reply that uses no tools or is made on this device, or whose files are too large in all, is sent at once instead, which stops the reply (what was written stays). Queue sends it when the reply ends, and send now stops the reply and sends at once. With nothing in the box, the button is "Stop". Under a message that is still waiting (for a queued one, on its label above the box) there is Send now: it stops the reply (what was written stays) and sends what waits at once. A message you steered that the model never got the chance to see is sent as the next message when the reply ends.',
            'Charts and interactive panels: besides text, an answer can hold charts, cards and panels you can use, for example to split a bill, compare things, plan a trip, take a quiz or try out a simulation. The model decides from your question whether to make one and what it looks like; you can also just ask for "a panel I can adjust". The numbers and options you set stay with the conversation, on your other devices too, and when you go on asking, the model knows what the panel shows now. If a panel does not work, the model is asked once to put it right; if that does not help, press "Try again". If you prefer mostly text, choose "Concise" in Settings → Personalization → Visual replies.',
            'Photos in interactive panels: with a Tavily or TinyFish key set, a panel can show photos from the web. Tap a photo to enlarge it and swipe between photos, also where you choose something: the photo enlarges, the words beside it choose; the name of the site at the top opens the page it comes from, the button at the upper right downloads it, and the box below lets you ask about the photo in the current conversation. Photos are looked at before they are shown: the judgement model does it when its key is set, otherwise the model of the answer if it can see pictures; when none is right, none is shown. Photos that were found stay with the conversation and are not searched for again. With Tavily each photo uses one search of your quota, up to 6 per answer; with TinyFish up to 12. Without a key, or when nothing is found, there is simply no photo.',
            'Nouras: reusable AI assistants with their own name, description, instructions and avatar. Pick official Nouras in the Nouras store, create your own, propose a new Noura, or share one with someone by peer-to-peer transfer.',
            'Projects, archive and trash: conversations can go into projects (with your own color and icon, and instructions that every conversation in the project follows, and sources: texts and files (a file is kept as it is, in your browser and, when sync is on, in your cloud storage; a text file is kept as text; and the files of Google Drive that you choose with Google\'s own file picker, which the page can read only for the files you pick), that every conversation in the project can use), be archived, or be moved to the trash; select and move several at once; the trash can restore or delete for good.',
            'Temporary chat: use it and go; no record is kept, and the reply is made on your own device, never on the server.',
            'Searching history: search conversations by title keyword, content keyword or natural language; a timeline lets you jump to a message in a long conversation.',
            'Personal dashboard: total conversations, number of projects, most used model, share of use by model and the time distribution of messages, all counted on your device.',
            'Smart features: in Settings you can switch "automatic conversation naming" and "smart search" on or off.',
            'Sharing a conversation: in a conversation\'s menu choose "Share conversation", pick "Read only" or "Can continue" (people signed in with a cloud account can carry on with their own keys; the conversation becomes theirs when they send their first message), tick "Show my name" if you want it, and copy the link. Someone who is not signed in reads it on a page of its own; someone signed in sees it in their own app; opening your own link takes you back to the conversation. The link shows the conversation as it was when you pressed the button; "Update link" makes it again from the current content and "Stop sharing" makes the link stop working at once. Memory, a Noura\'s instructions and your keys are never shared. Up to 30 shares can be active at once, and they need a cloud account. The conversations you share are not marked in the sidebar; a conversation you carried on from someone else\'s share has a small link icon before its title, for good. A share reported by several readers is paused: Shared items lists it as paused until it has been reviewed and restored or removed. Interactive panels appear as you set them; readers can use them for themselves without changing your conversation.',
            'Shared projects: in a project\'s menu choose "Share project" to invite up to 100 people, by a link (choose their role first: editor or chat member) or by email (an invitation sent from Noureon\'s official address, at most 20 a person every hour, with the number left shown). Every member can read all the conversations of the project and can branch one into a conversation of their own (a branch copies the conversation up to the message you choose and never changes the original); each conversation has one writer. The owner and the editors write the instructions and the sources of the project; chat members read them. Sharing a project turns on project memory, one list for all the members: the notes of the project are kept in the owner\'s account; the owner and the editors write them (by hand and by the automatic learning of their replies), chat members only read them; in a shared project a reply may also look back through the past conversations of all its members. The owner can refresh the link (old links stop working), remove members or delete the project; a member can leave, and may make a project of their own from the conversations they wrote there. In a shared project, "Share conversation" copies a link that only the members can open. The owner and the editors can also change the project’s name, icon and colour; only the owner deletes the project. Every conversation stays in its author’s own account: the owner can take another member’s conversation out of the project (it goes back to the author’s history) but cannot delete it. When a member leaves, the member chooses whether the project keeps a copy of what they wrote there (a copy for the owner, who can delete it); when the owner removes a member, the owner chooses. Either way what the person wrote stays in their own history, and the sources they added stay in the project (when removing a member the owner may also choose to delete the files that member added).',
            'A new chat on a phone: when a chat ends with an answer, scroll to its end and keep pulling up; let go once the ring is full and a new chat is open, ready to type. Move back before you let go and nothing happens.',
            'Pinning: Nouras, projects, chats and spaces can be pinned (hold on a phone, “⋯” on a computer). What is pinned is gathered at the top of the left menu, by kind. Drag to put the kinds, or the things of one kind, in the order you like; what you unpin goes back to where it was.'
          ]
        ]
      },
      {
        id: 'council',
        h: '4. Model Council',
        blocks: [
          'The Model Council lets 2 to 5 models each give their view on the same question, and a synthesizer you choose writes one answer.',
          [
            'Consensus mode: each member answers independently and the synthesizer pulls them together. Discussion mode: members first answer independently, then revise after reading each other, and the synthesizer writes the conclusion.',
            'The answer comes with a "consensus and differences" table: who agreed, who held back, and how it was settled.',
            'With web search on, each member searches the web and opens pages by itself (Gemini with Google\'s own search), with the same limits as a reply; it may also load your skills and, when the council is held on the server, read your connectors with the read-only tools you set to "Allow". Members only read: they change nothing. The pages they meet share one numbering, so the answer\'s [1] is the same page for everyone. Attachments a member cannot read are first turned into a text packet by the "Council document translation" model you set in Settings.',
            'The synthesizer writes the answer as an ordinary reply would: it may make files and run Python (in Advanced mode), use command tools, and use connectors that change things, each asked as you set it. It does not search again: it works from what the members found. A presentation it writes gets the visual check, made with the synthesizer, as for a reply.',
            'While the council runs you see a timeline: the stages (answering, discussion, final answer) with their times, and each member with what it is doing; tap a member to see what it searched and read. Once done, the reply keeps one line, "3 members discussed · 1m 20s", that opens to the timeline.',
            'A set of members can be saved as a group and applied later.',
            'By default the council is held on Noureon\'s server and finishes even if you close the page; if you choose to run only on your device it runs in the browser. Each call to a model waits at most 30 minutes; a member that runs out of time counts as failed and the others carry on.'
          ]
        ]
      },
      {
        id: 'research',
        h: '5. Deep research',
        blocks: [
          'Deep research is for questions that need a lot of looking up and a report with its sources. Start it from the menu of the message box.',
          [
            'Plan first: the model drafts a research plan (up to 8 items) and a 60-second countdown starts, in which you can change the items; while you are editing it waits up to 10 minutes. When the countdown ends it starts by itself.',
            'Item by item: it searches, reads pages, cross-checks and writes notes for each item. One research uses at most about 300 calls (searches, pages opened, lookups inside a page) and at most 60 minutes of research time.',
            'Visible progress: the card shows finished items, the percentage, the number of searches and the time used, live, and you can open the sources and the activity.',
            'You can pause, stop, or send a message with extra instructions; one pause lasts at most 2 hours; the whole research at most about 2.5 hours.',
            'The research runs on Noureon\'s server: close the tab or lock the phone, and the result is in the chat when you come back. After a server restart it carries on from its last checkpoint.',
            'The result is a report with citations and charts: preview it in the chat or open it full screen (table of contents, citation cards, sources and activity panels), and export it as PDF, Word or Markdown; the file is made when you export.'
          ],
          'Research needs a web search service: Gemini models can use their built-in search; for other models enter a Tavily or TinyFish key under "Web search" in Settings. A report may contain wrong or outdated information; check the important facts against the cited sources.'
        ]
      },
      {
        id: 'search',
        h: '6. Web search',
        blocks: [
          [
            'Gemini models can use their built-in search. OpenRouter, NVIDIA and OpenCode Go models use the Tavily or TinyFish service you choose: in Settings → Model management → Web search choose the source and enter the key; Tavily has basic and advanced depth, and TinyFish is also used to read the addresses you paste. The same key is used to find the photos in interactive panels.',
            'With "smart search" on, Noureon decides whether a message should search the web first; with an OpenRouter or Gemini key a small judgement model helps decide (what it receives is in the Privacy Policy), and when it fails or is slow the app uses its own word lists.',
            'When a model has no tool ability, the server makes the search first and gives the pages it found to the model as a "search packet"; you can also change this in Settings so that searches are made only on your own device.',
            'The sources cited in an answer are numbered, with the site\'s name and small icon beside them.'
          ]
        ]
      },
      {
        id: 'attachments',
        h: '7. Attachments and camera',
        blocks: [
          [
            'Attachments: images, documents, audio and video. Whether a model can read one directly depends on the model and provider; a document the model cannot read can be turned into detailed text first by the "single-model document translation model" in Settings, for that one request only. In a reply made by the server this step is done on the server: the key of your translation model is sent to the server for that one reply only and is not stored, and the pages whose addresses are in your message are read there on your behalf.',
            'Word, PowerPoint and Excel files: for a model that cannot read them, the app reads the file (its text, tables, charts and pictures) in your browser, or on the server when the server makes the reply, so it is finished even if you close the page and sends that to the model you chose, up to 10 pictures of a file; the translation model is only used for what it cannot do. In a reply made by the server, a Word or PowerPoint file may instead be turned into a PDF in the server\'s sandbox (no network) for the models that read a PDF better (for now, OpenCode Go’s Claude Haiku 5.5, MiniMax M3, MiniMax M3.1 Flash, MiniMax M4, Qwen3.8 Max, Qwen3.8 Flash, Qwen4 Max, GLM-5.4, Muse Ember 1.1 and Hy4 Flash). This happens from the message you send, and follow-up questions see the same PDF. That PDF is kept as a cache for your follow-up questions, is not part of your conversation and does not count toward your 500 MB; it is deleted automatically with the original once the conversation is deleted for good (within about two days), and in any case after 30 days. A temporary chat is never sent to the server, so nothing of it is kept.',
            'Numbers and names of attachments: the model is told each attachment\'s number and file name, for example "Image 2 of 3 in this message: beach.png" (numbered within the message, by kind: images, videos, other files), so you can ask "what is the second picture?" or "what does the contract say?". The file name is sent to the model with the attachment.',
            'Videos: a model that watches videos is given the video itself. A model that sees pictures but not videos takes frames of it by itself: it decides which part and how many, and you can say so too, for example "look closer" or "look at 0:30 to 0:40". A video cannot be attached for a model that sees neither. A GIF is shown to every model that sees pictures as its frames side by side, so it knows how it moves, and it can look closer at a part of it. When something is too small to read, the model can also enlarge a part of a picture or a frame from the original; for a reply made by the server this is done on the server from the file in your cloud storage, and nothing more is kept.',
            'Camera: take a photo and attach it directly, also with the camera of a computer.',
            'Enlarging: tap a picture, a GIF or a video of a message, or a picture the model made, to enlarge it; swipe between those of the same message. At the upper right you can share and download it, and in the box below you can ask about it; with a model that makes pictures, say how it should change.'
          ],
          'A request has a size limit (the server accepts requests of up to 25 MB), so send very large attachments in parts.'
        ]
      },
      {
        id: 'files',
        h: '8. Files and decks',
        blocks: [
          'Ask the model in the chat to make files: decks (PPTX), Word (DOCX), Excel (XLSX), PDF, and a dozen more formats such as CSV, calendars and subtitles.',
          [
            'Files appear as cards; each can be previewed and downloaded, and several can be bundled into one ZIP.',
            'There are 20 deck designs and 9 document styles to choose from; the model can also follow a style you describe.',
            'Visual check: after a deck is made, each slide can be drawn as an image for a model of your choice to check the layout again and fix it if needed; switch automatic visual check on or off in Settings. The pictures are not kept. When a check does not finish or is stopped, its note in the chat has a Retry button to check again.',
            'HTML pages: an HTML file made by the model can be previewed live. It runs in an isolated frame (its scripts and animations work), but it cannot reach your conversations, keys or storage; like any web page it may load pictures or scripts from other websites, so preview only files from a source you trust.',
            'Files are made in your browser (or in the server\'s sandbox); with a cloud account, the files made are saved in your own cloud storage.'
          ]
        ]
      },
      {
        id: 'images',
        h: '9. Image generation',
        blocks: [
          [
            'Models that support image generation (currently 10 image models, including GPT Image, FLUX and Nano Banana) can draw in the chat, take reference pictures, aspect ratio and quality, and keep editing afterwards.',
            'GPT Image 2.6 can also make an animated GIF (you choose the number of frames and the time of one, or just say them in your message; from words only, not from a picture) and an SVG drawing (say "as an SVG", with or without a picture). In an ordinary chat, asking a model for a vector picture makes it write the SVG and show it as a picture.',
            'Images can be previewed, downloaded, reused or opened in the image editing workflow.',
            'By default images are made by the server and finish even if you close the page; if the server restarts while one is being drawn, the request may be sent to the provider a second time, and the provider may charge twice. If you choose to run only on your device, or use a temporary chat or are not signed in, images are made in the browser.',
            'A text model can also draw by itself. Choose a picture model under "Models it can call" in Settings; a text model that reads images and calls tools (marked "Calls models" in the model menu) then draws when you ask, from a prompt it writes, and the pictures appear in its own reply. Each picture has a small number in its corner, counted from 1 in every message, so you can say "the second picture" or "picture 3 from before"; the model looks through the earlier pictures by itself, and when it is not sure which one you mean it asks with a small card (tap the right one, or "Retry" if none fits). It shows which pictures it used, with "Not this" beside each. Under Permissions, "Image generation" decides whether you are asked before each picture or allow it for good; pressing "Not this" while a picture is drawn stops that picture, but the picture model may already have charged you. This works in replies made by the server only.'
          ]
        ]
      },
      {
        id: 'advanced',
        h: '10. Advanced mode (Python sandbox)',
        blocks: [
          'Advanced mode lets the model write Python to process data, draw charts and make files. It is used automatically when the model and the device can run it; when they cannot (a model without tool calls, a council, learning mode) that reply is made in Standard mode, and there is nothing to choose. The code runs in an isolated sandbox:',
          [
            'Run by the server: the code and the files you attached go to Noureon\'s sandbox server and run in a container with limited memory and CPU and no network of its own (it reaches a website only through a filtering proxy, which asks you about each site you have not allowed), which is removed when the reply ends; the files made are saved in your own cloud storage and listed in the reply.',
            'Run in the browser: the code runs in an isolated page (run.noureon.com) with Pyodide, which is loaded from jsDelivr.',
            'When the sandbox fails, the connection is retried, and if needed the work is handed back to the browser.'
          ],
          'Cloud storage is limited to 500 MB per user (attachments, made files and the copies of files shared along with a conversation or a space together; Settings shows the use); files that no conversation refers to any more (for example after a conversation was deleted) are removed automatically after about a day.'
        ]
      },
      {
        id: 'extensions',
        h: '11. Extensions: skills, command tools and connectors',
        blocks: [
          'The Extensions page (the Extensions icon of the left rail on desktop, or the Extensions entry of the left menu on a phone) has three parts.',
          [
            'Skills: a written-down way of working (SKILL.md: name, description, text). There are 11 official skills (including the official skill for making skills). Type / in the message box and choose a skill, and that reply follows it; the model can also decide by itself: it sees only the name and one line of each skill you allow, and loads the full text when it needs it (at most 5 in one reply; each skill has an "allow the model to use it by itself" switch).',
            'Your own skills: paste text, or upload a zip (SKILL.md plus notes, scripts and assets; within 5 MB and 60 files; checked in the browser and again on the server, which refuse programs and installers, links and unsafe paths). Up to 50 skills. You can also ask the model to help make a skill; the draft is shown as a card and saved only after you confirm.',
            'Skills with scripts: a script runs only when the model explicitly runs it, in an isolated sandbox container on the server (the skill folder is read only and not executable, and it reaches a website only through the filtering proxy, which asks you about each site you have not allowed); temporary chats do not offer skills with scripts.',
            'Command tools: 46 official command-line tools (for example Pandoc, FFmpeg, yt-dlp, csvkit), run in an isolated container on the server. Turn them on in the Extensions page, then choose one with @, or allow the model to use them by itself. Some tools are built into the sandbox, some are installed from PyPI at a fixed version, and the rest are downloaded by the sandbox host from their official releases (GitHub) and checked against a fixed hash.',
            'Website connections and consent: whenever a tool or the Python the model writes needs a website, the connection goes through a filtering proxy on the server, which opens only ports 80 and 443 and never reaches the server itself or its internal network. Each site is handled by your rules in Settings → Permissions: allow, ask or refuse; a site with no rule is asked about in the conversation, and no answer in 10 minutes counts as a refusal.',
            'Secure credentials: when a tool needs a login (for example the login cookie of an account), a window asks you for it and it is kept encrypted on the server; you can look at, replace or delete it any time in Settings → Permissions. The model never sees the value, and a credential in the output of a command is hidden.',
            'Connectors: log in to your own account at a service and the model can read what is yours there and, where you allow it, change it (over ninety services for now, such as Google, Notion, GitHub, Dropbox and Canva; the full list is in Extensions → Connectors). You log in on the service\'s own page; Noureon never sees your password, and the login is kept encrypted on the server. In Extensions → Connectors you set each tool to allow, ask each time or refuse: reading tools start as allow, writing tools as ask. A tool that asks shows a card in the conversation with its exact inputs and three answers (allow once, always allow, refuse); no answer in 10 minutes counts as a refusal. Where the service allows it (for example Linear) you can choose a read-only connection; Upstash\'s login page has its own read-only switch, which you decide whether to turn on; Context7 only looks documentation up and has no tool that changes anything. A few services need no login and work once added; when the model uses one, what it asks for goes to that service. A reply makes at most 30 calls to services. Connectors work only in replies the server makes, not in temporary chats; what the model reads from a service goes to the model provider you chose.',
            'Browser agent (by invitation for now): the model can work a real browser on the server for you: open pages, read them, click, type and download. A card in the conversation shows the live screen, and you can take over and hand back at any moment; the work goes on beside the conversation: you can go on chatting, add to the task or ask how far it is, and the result comes as a new message when it is done; the model of the chat works the browser unless you choose another one that can see pictures in Settings → Browser agent (one is needed when the model of the chat cannot see pictures), and when the chosen one has no key or cannot be used, the model of the chat does it; while you have it, the model waits and does not see the screen; you can also ask it to keep a browser open for you (“keep the browser open for me”): it stays yours after the answer is over, the model can neither use nor close it until you hand it back, close it or ask for something in it, for at most 2 hours; the browser closes after 30 minutes without use, with a notice at 20 and at 10 minutes left. When you use it in another conversation, the same browser goes on there with the same tabs; if it is still being used in the first one, you are asked. Redeem an invite code in Settings → Browser agent. A password you choose to keep is sealed in a vault that the model never sees (it can only ask to fill a login on the sites it was saved for); a code or a card detail you type is not given to the model, and a card detail goes straight to the browser and is not kept; before it pays, deletes or changes something, the model asks you first. When the answer is over the browser is paused and kept for up to a week, and it is as you left it the next time (after a week, or after the server is updated, the pages that were open are opened again instead, except a page that asks for a card); the login state is kept so that you stay logged in; in the same place you can choose to be logged out of what you have not used for a while (1 month, 3 months, 6 months or 1 year), log out of a site or delete it all. A file you attach can be put into a page only after you confirm it each time, and a file the browser downloads is kept in your files.',
            'Chrome extension: a side panel in the Chrome of your own computer, to chat about the page beside it or to have the model work in your tabs, with the sites you are signed in to. The extension has a sign-in of its own, also when the website is signed in: press “Sign in” in the panel and enter your password or choose your Google account in the tab that opens. After you sign out of the website, disconnect the computer or install the extension again, you sign in again. The model only sees the page beside the panel when you send a message, the tabs you add with “+” or @, and the tabs it opens; they are kept in one tab group that stays when the work is done, with ✅ before its name when it is done and ❌ when it needs you, until you send the next message. Mark text on a page and choose “Ask Noureon” from the right-click menu to ask about that part only. The model can also put a file you attached into a page, or bring a file from a page into the conversation (up to 10 MB). The permission modes are ask every step, automatic and never ask; payments and deletions are asked about in every one, and you can list sites that are not asked about and sites that are not to be worked on. When a page asks for a login, a code or a card, a panel appears beside it: what you type goes straight into the page and the model never sees it. You can tick a login to be saved in your password vault, so that it is filled in next time; see and delete saved ones in Settings → Browser agent. Cards are not stored. While it works, Chrome shows a debugging notice: “Cancel” there, the stop button of the panel or Esc all stop it. You can disconnect any computer in the settings of the panel or in Settings → Browser agent → Your computers. The chats are the same as on the website; going on with one there uses the browser agent of the server.'
          ],
          'When a tool fetches content from websites, follow those websites\' terms and copyright rules; see the Terms of Use for details.'
        ]
      },
      {
        id: 'server',
        h: '12. Server-side running and closing the tab',
        blocks: [
          'When you are signed in to a cloud account, replies are made on Noureon\'s server by default, so closing the tab or locking the phone does not stop them and the result is in the chat when you come back. This covers ordinary replies, the Model Council, deep research, image generation, web search, Advanced mode and the visual check.',
          [
            'To make replies only on your own device: Settings → Privacy, choose "This device".',
            'Temporary chats, users who are not signed in, and replies that need the browser (the camera) are always made on your device.',
            'One reply may run for 2 hours at most; at most 5 run at once; at most 10 new ones may start in a minute.',
            'For the reply, your API key is kept encrypted for a short time and deleted when the reply ends (at most 2 hours 15 minutes for an ordinary reply, 30 minutes for an image, 3 hours for deep research); it is never kept long term or written to logs. The only exceptions are scheduled tasks and the background programs of spaces (see "Scheduled tasks" and "Spaces" below).',
            'With several tabs open, the reply is shown live in all of them; a lost connection reconnects by itself.',
            'Scheduled tasks: say in a chat “Every morning at eight, look up the weather and sum it up for me” or “Remind me to take my medicine tomorrow at seven in the evening”, or press “+” in Scheduled in the left menu. When the time comes the server does it by itself, also with the page closed, and puts the result in the chat where you set it up (a new chat is made if that one was deleted). In Scheduled you can change the name, the words, how often and when, the model and how deep it thinks, or have each run open a new chat; you can also run a task now, pause it, share it or delete it. A task made in a chat begins with the model of that chat and keeps it when the chat is deleted; a task that runs once moves to Done afterwards. It needs a cloud account, with replies made on the server; up to 200 tasks per person. Nobody is there while a task runs, so connector actions set to “ask each time” are done without asking, and those set to “refuse” are not done. A mail or a page it reads may hold text meant to mislead the model, so say clearly how far a task may go when it sends mail or changes or deletes things. Payments and logins of the browser agent still need you. After 5 failures in a row a task is paused; the chat says what went wrong.',
            'Spaces: name a subject and the model makes a whole page that works, for example “Make a space that records my OpenCode Go usage every hour and draws it as bars” or “Sort the files I have uploaded into photos and documents, and let me find one with a sentence”. Press “Create a space” in the left menu, or just say it in a chat; you can also attach a picture and ask the model to build it after that. A card appears in the chat when it is done: press it to open the space, go on talking to change it, and say so when you want an earlier version back. A space can read public websites and use what is yours in Noureon: the files you uploaded, how much cloud storage is left, chats, projects, memory, scheduled tasks, Nouras, skills, settings, shared links, which model gave each answer, usage and credit at your providers, and connectors; it can also search and ask a model, with your own keys. You say how often it is brought up to date, and the server does it with the page closed, every 5 minutes at most; after 5 failures in a row it stops, and the model puts it right when you say so in the chat. Under “⋯” in the space you can share, rename, change the icon and delete. When something of yours is in the space, it goes along with a shared link only if you tick that you agree; others get a copy as it is at that moment and can add it to their own spaces. Spaces need a cloud account, replies that run on the server and a model that can use tools; a person can have 100 spaces, each remembers up to 4 MB, and the files put into it count towards your storage. A space can also use the camera, the microphone and your location (to scan a code, record a sound, show what is near you): only after you press for it and allow it in the browser. They stop when you leave the space and go on when you open it again. While it is being made or changed, the space is in the left menu; the card and the page it opens show only a progress bar with the step it is at, and you can go back whenever you like. The space itself appears when the whole reply is done.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '13. Memory',
        blocks: [
          [
            'Notes: Noureon keeps what is worth remembering about you as short notes, one fact each (for example: The user prefers short answers). In Settings → Memory you can see, edit, put on the first page, mark as "do not bring up", delete, export or clear all of them. A note you delete is not learned again.',
            'How it is used: the few notes you pinned go with every message; the other notes are looked up only when they bear on what you ask, and your past conversations can be searched the same way on this device. Under a reply you can see "Used N notes from memory" and tell it that a note is not relevant here.',
            'How it learns: while you chat, the model may save a note itself (the reply then shows "Memory updated" with Undo); for a model that cannot, a small model reads what you said once the reply is written. Every note must quote your own words, and secrets are never kept. You can switch learning, use and pause off in Settings. The automatic tidy (and the Tidy now button) archives, merges and replaces notes, and its changes can be undone for 30 days.',
            'Past conversations: a keyword index is built in your browser from your conversations (no model, nothing is sent). The button "Build memory from past conversations" reads your newest 30 conversations with a small model once you press it (the first time you open the memory it also starts on its own). The search by meaning is off until you agree: when on, the text of your past conversations and the pictures, videos, sounds and documents you attached are sent in groups to Gemini Embedding 2 (straight, or through OpenRouter), with your own key, to make vectors. The vectors stay in this browser; with a cloud account you can also turn on "Sync to the cloud account", and they are kept there too, so another device and the server can use them. Turning either off deletes what it kept.',
            'Files of a project: the model of a reply looks into the files of the project by itself (it searches them, reads a part and, when it can see pictures, looks at a picture, frames of a video (the model decides where and how many; they are put together on one picture) or a page of a scanned PDF); the files themselves do not go with your message. A recording can only be located: no model listens to it and no speech is turned into text. In a Model Council each member does the same, read-only. With the search by meaning on, the text of the files, their pictures, short windows of their videos and recordings and the pages of scanned PDFs are also made into vectors; the first time a video or a recording is cut, your browser fetches the cutting program (ffmpeg, about 30 MB) from Noureon\'s own site.',
            'Speech to text (off by default): in Settings → Model Management you can turn on writing down what is said in the recordings and videos you attach, so that a model that cannot listen can read it. Once on, the sound is turned into text in pieces of a minute (at most the first 60 minutes of a file) and, when the page does it, the text with the time of each piece is kept with the message and synced with your conversation like the rest of it. In a project it is the same: the recordings and videos you add to it are written down in the background once it is on, and the text is kept with the source and synced with the project, so that the model can search and read it and knows which second of a video to look at. You choose how: with your own OpenRouter or Gemini key (Whisper large v3 or a Gemini model), or with Whisper, which needs no key (in this browser, and on Noureon\'s server when it makes the reply). With Whisper you choose small (about 250 MB, more exact) or base (about 80 MB, faster); downloaded models are listed in the same place and can be deleted. With Gemini you choose Gemini Transcribe 1 (the default, made for transcription) or Gemini Helium.',
            'Project memory: when you make a project you can choose "Project only" (it cannot be changed afterwards). Such a project uses its own notes only: it does not read or write your general memory, no other chat sees its notes, and deleting the project deletes them. In Settings → Memory these notes are labelled with the project\'s name.'
          ]
        ]
      },
      {
        id: 'data',
        h: '14. Data, sync, export and deletion',
        blocks: [
          [
            'Local first: conversations, projects, the archive, settings, Nouras, API keys, appearance preferences and the index of past conversations are kept in your browser by default. Clearing browser data can remove them.',
            'Cloud sync: once you have bound an Email or Google account in Settings → User, your workspace syncs to your cloud account, and the sync password area of Settings → Security and sign-in has "Sync now" and the sync state. It includes conversations and messages, projects, Nouras, memory notes, sync metadata, deletion markers, and the files you upload or make. To sync API keys you must first create a sync password (at least 10 characters); keys and other sensitive data are encrypted with it before they are uploaded.',
            'Keep the sync password yourself: after it is cleared, existing encrypted data cannot be decrypted. Recovery is by passkey (Settings → Security and sign-in): the key that protects your API keys is sealed on your device with your passkey, so only the passkey can open it. Noureon keeps no copy of the sync password that the service could open.',
            'Export and import (Settings → Data management): export .json or .zip (conversation history with the archive and projects, Nouras, app settings, memory notes; API keys need a sync password to be exported safely). The window lists the items the file holds, each with a tick box: importing replaces only what you tick, and what is not ticked stays as it is, so check first. Review an exported file before sharing it, especially if you chose to include sensitive data. Changing the sync password or removing a passkey puts a new key in place to protect your API keys, and your other devices have to unlock again; a lost device cannot read the keys you save afterwards, but revoke the ones already on it at each provider.',
            'Peer-to-peer transfer: in Settings, "Cross-device sync (P2P)", choose "I want to send" or "I want to receive", connect with an 8-character code or by scanning a QR code, and the items you chose go straight between the two devices; Nouras can be shared this way too.',
            'Storage: cloud attachments, made files and the copies of files shared along with a conversation or a space together are limited to 500 MB per user; generated images are not stopped by that limit.',
            'Danger zone: "Clear all records and data" permanently deletes everything in this browser and cannot be undone. When you are signed in and syncing, deletion and restoration are also synced to the cloud.',
            'Shared items (Settings → Data management): every link you shared with its conversation, permission and date, which you can revoke; for a conversation that was deleted, the record stays ("This conversation was deleted") and you can press "Remove record". Moving a shared conversation to the trash or deleting it makes all its links stop working for everyone (conversations other people already copied are not affected), and you are asked before it happens.',
            'Shared with you (Projects page): the projects whose members you are, with your role in each; you can open them and leave them there.'
          ]
        ]
      },
      {
        id: 'appearance',
        h: '15. Appearance, language and installing',
        blocks: [
          [
            'Appearance: light, dark or follow the system, with an accent color; the home page before sign-in also has a light/dark button at the top right.',
            'Language: the interface is available in Traditional Chinese, English, French, Russian and Spanish, switched in Settings → Personalization; "AI default reply language" sets the language the AI answers in unless you ask otherwise in a conversation.',
            'Accessibility: Settings → Accessibility has "Reduce motion" (when on, transitions and animations are almost all skipped; when off, the reduced-motion setting of your device is followed) and the choice of what Send does while a reply is running.',
            'Install as an app: Noureon is a progressive web app (PWA); use "Add to Home Screen" or "Install" in your browser. Offline, only the cached app itself works; anything that needs a model or the cloud still needs a network.',
            'Update notices: when there is a new version an update notice can appear (switch it off in Settings); the full update history is at noureon.com/updates.',
            'Keyboard shortcuts (desktop): Settings → Keyboard shortcuts lists every shortcut in three groups (Message box, Chat, Navigation) and, apart, the keys that cannot be changed (Enter sends, Shift+Enter makes a new line, Esc closes). Each one can be switched off, or changed: click its keys on the right, then press the new combination; Backspace clears it and Esc cancels; if the keys are already used by another shortcut, or are kept by the browser (such as Ctrl+T), you are told why. Your choices follow your account to your other devices; a phone or a touch screen does not have this tab.'
          ]
        ]
      },
      {
        id: 'troubleshooting',
        h: '16. Troubleshooting',
        blocks: [
          [
            'No reply after sending: check that the key of that model\'s provider is right and has credit, then try another model. Gemini, OpenRouter, NVIDIA and OpenCode Go each have their own error messages and quota rules. For OpenCode Go, an error that mentions Privacy settings (the Global region, or paid endpoints that train on request data) is fixed in the Privacy settings of your OpenCode workspace; usage follows the limits shown in the OpenCode Go console.',
            'A reply is slow or stops: long answers, deep research and the council take time; when the server runs them you can leave and come back. The server allows 5 replies at once and 10 new ones a minute per person.',
            'Sync does not update: check that you are signed in, the sync password is unlocked (enter it in the cloud sync area of Settings when needed) and the network works, then press "Sync now". Offline changes sync when the connection returns.',
            'Forgot the sync password: choose "forgot sync password" and recover with a passkey (see "Accounts, signing in and recovery"). With no passkey you can only start over. If the sync password was cleared, old encrypted data cannot be decrypted.',
            'Data is missing: check whether you changed browser or device or cleared browser data; a local account\'s data exists only in the browser where it was made. Look in the trash for deleted conversations, or import a backup you exported earlier.',
            'Advanced mode or a command tool fails: the sandbox sometimes fails from connection or resource limits, and Noureon retries by itself; if it still fails, ask in a different way or reduce the size of the files.',
            'An interactive panel has no photos: check that a key is entered in Settings → Model management → Web search. A photo that cannot be found, or that its site has since removed, is not shown.',
            'A file or deck looks wrong: check it in the preview; ask the model to adjust the layout, or turn on the visual check so that a model checks it.',
            'The page behaves oddly: reload it, and if needed clear this site\'s cache and load it again; if it persists, report it.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '17. Contact us and report a problem',
        blocks: [
          [
            'Email: support@noureon.com, for account, sign-in, sync, mail, data and usage questions.',
            'Please include: your browser and device (for example iPhone Safari 18), the model or provider you used, when it happened, what you did, and a screenshot or the error from the Console.',
            'Never send API keys, sync passwords, recovery data or any login credential.',
            'Feedback: the feedback form in Settings is sent only when the operator has configured a feedback endpoint; Noura proposals go to the developers the same way.',
            'Official X account: @NoureonAi (https://x.com/NoureonAi).',
            'Source code and issues: https://github.com/NHZallen/Noureon; you are welcome to report problems or make suggestions on GitHub.'
          ]
        ]
      },
      {
        id: 'opensource',
        h: '18. Open source and third-party software',
        blocks: [
          'The source code of Noureon is public on GitHub under the MIT license; you can read it line by line, or host it yourself. If you host it, never commit real provider keys, SMTP credentials, Supabase service keys or other secrets to the repository; use environment variables.',
          'Noureon uses a lot of third-party software (for example Python and its libraries in the sandbox, the command tools, and the libraries of the app itself), each under its own license; the full list is linked as "Third-party software and licenses" on the Extensions page.'
        ]
      }
    ]
  },

  terms: {
    title: 'Terms of Use',
    updated: 'Last updated: December 27, 2026 (applies from Noureon 20.4.0)',
    intro: [
      'Welcome to Noureon. These terms set out the rights and duties of both sides when you use the Noureon service at noureon.com ("the service"). By using the service you confirm that you have read and agree to these terms and to the Privacy Policy; if you do not agree, do not use the service.',
      'The terms are offered by the team that operates Noureon ("we"). The source code of Noureon is published separately under the MIT license; these terms govern the service we operate and do not change the rights that open-source license gives you.'
    ],
    sections: [
      {
        id: 'service',
        h: '1. What the service is',
        blocks: [
          'Noureon is an AI workspace: with your own API keys you use AI models from several providers in one interface, and it offers the Model Council, deep research, web search, attachment analysis, file and deck generation, image generation, Advanced mode (a Python sandbox), extensions (skills, command tools and connectors), Nouras, projects and search, memory, import and export, peer-to-peer transfer, PWA installation, and optional cloud sync and server-side running.',
          'An important fact: Noureon does not provide or resell access to or usage of any model. Models are provided by the third-party AI and search providers you choose, and you settle the cost with them directly.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Accounts and responsibility for data',
        blocks: [
          [
            'You may use only a local account (its data stays in this browser) or bind an Email or Google account to use a cloud account. Give correct information and take responsibility for what happens under your account.',
            'Keep your sign-in password, sync password, recovery data and API keys safe yourself. After a sync password is cleared or lost, existing encrypted data may not be decryptable and we cannot restore it for you.',
            'Local first means your device controls the data, and it also means backups are your responsibility: clearing browser data or changing device or browser can make local data disappear, so export a backup from time to time.',
            'You may not transfer your account to someone else or create accounts in bulk by automation.',
            'An account is for one person; if you use it for an organization, make sure you are entitled to do so.'
          ]
        ]
      },
      {
        id: 'content',
        h: '3. Your content and rights',
        blocks: [
          [
            'The prompts you type, the files you upload, the Nouras, skills and memories you create and the outputs you obtain belong to you or their original rights holders; we do not claim to own them.',
            'You allow us to process this content to the extent needed to provide the features you use, for example saving it in your cloud workspace, sending it to the provider you chose, running it in the sandbox, making files or summaries. We do not use your content for other purposes and we do not sell personal data (see the Privacy Policy).',
            'You must make sure you have the right to use what you upload or ask us to process (including other people\'s works, personal data and confidential information) and you bear the responsibility that follows.',
            'AI output may be similar to what others receive; we do not promise that output is original or that it does not infringe third-party rights.',
            'The photos in interactive panels come from public websites and belong to their owners. Each photo links to its source; before you use a photo elsewhere, check the terms of that site.',
            'When you share a conversation with a link, you decide who gets the link and you are responsible for what it shows; anyone who has the link can read it, and Noureon does not review what is shared. Share only what you have the right to share and are happy to make public.',
            'When you share a project, you decide who joins and which role they get, and you are responsible for the instructions, sources, memory notes and conversations that its members can read. Every member of a shared project can read all of its conversations, files and memory notes, so share only what you are willing to show them; what a person already copied (for example a branch) stays with them after they leave or are removed. Remove a member or refresh the link when someone should no longer have access. If you remove a member you may keep a copy of the conversations they wrote in the project; you are responsible for that copy as for the rest of the project’s content. A member who is removed cannot refuse the copy, but keeps their own conversations.'
          ]
        ]
      },
      {
        id: 'ai',
        h: '4. Limits of AI replies',
        blocks: [
          [
            'AI replies, deep research reports, council conclusions, interactive panels (including what they work out), generated files, images and code may be wrong, incomplete, outdated, biased or unsuitable for a purpose. Cited sources may also be misread or no longer available.',
            'Do not treat them as the only basis for medical, legal, financial, safety, mental-health or other high-risk decisions; confirm important matters with a qualified professional. The mental-health related Nouras in Noureon are not human professionals and do not diagnose; in an emergency contact your local emergency services.',
            'Agreement among several models does not make something correct, and automatic checks such as the visual check cannot promise there are no mistakes. Check every result yourself, especially before you publish, submit or run it.',
            'You decide whether to use AI output and you are responsible for what follows from using it.'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. Providers, keys and costs',
        blocks: [
          [
            'Using the service requires you to obtain API keys from third-party providers (for example Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish) and to follow each provider\'s terms of service, usage policies and privacy policy. What you send is handled under those providers\' rules, which we do not control; we are not responsible for their service quality, availability, content policies or price changes.',
            'All model and search costs are charged to you by the providers. Watch your credit and billing yourself, and we suggest you set a usage limit with the provider.',
            'When the server runs a reply, your key is kept encrypted for a short time and used to call the provider on your behalf to complete that reply (see the Privacy Policy for how long). If the server restarts during an image or the synthesis of a council, a request may be sent again and the provider may charge twice; we do not refund such costs.',
            'Pictures a text model draws for you are charged to your key by the picture model\'s provider, and each reply may ask for several. Stopping a picture with "Not this" does not refund what was already spent, and if you allow "Image generation" for good the model draws without asking first.',
            'The service may also use other third-party infrastructure, for example Supabase (accounts and database storage), Cloudflare (bot checks), GitHub (programs and icons of command tools) and Vercel (web hosting).'
          ]
        ]
      },
      {
        id: 'server',
        h: '6. Server-side running and the sandbox',
        blocks: [
          [
            'Replies run by the server by default so that they continue after the page is closed. You can switch to making replies only on your own device any time in Settings → Privacy.',
            'The server and the sandbox have limits, to keep the service stable: a reply runs for 2 hours at most, 5 at a time per person, 10 new ones a minute, requests of up to 25 MB, deep research up to about 2.5 hours, one model call up to 30 minutes, and cloud storage up to 500 MB per person. The limits may change with the state of the service.',
            'We do not promise that every run will succeed or finish in a given time. The server may restart and a provider may fail; the system tries to retry or continue from a checkpoint, but it can still fail.',
            'Code in the sandbox runs in an isolated container that has no network of its own and reaches a website only through the filtering proxy of the server, with your permission; the container is removed when the reply ends. You may not try to break out of the sandbox, reach other users or the internal network, or use it to consume excessive computing resources.'
          ]
        ]
      },
      {
        id: 'extensions',
        h: '7. Skills, command tools, connectors and code',
        blocks: [
          [
            'The skills you add yourself (including the notes and scripts inside a zip) are your responsibility. Make sure you have the right to use their content and that they contain no malicious code. A script runs only when the model explicitly runs it, in the sandbox.',
            'Command tools use the connections and credentials you provide. You are responsible for following the terms of use, robots rules and copyright rules of the websites they connect to, and for downloading, reading or publishing only what you are entitled to use.',
            'Website connections are handled by the rules you set (allow, ask, refuse). You are responsible for the connections you allow or confirm.',
            'Do not use command tools or skills for anything unlawful, to get around paywalls or access controls, to invade others\' privacy, to send spam, to attack other systems, or to scrape in bulk against a website\'s rules.',
            'Command tools and the sandbox software are third-party software, each with its own license and disclaimer; we obtain them from the official release and check the hash, but we do not promise they are free of defects or insecurity.',
            'Use only your own accounts for the secure credentials you save (for example login cookies); you can look at, replace or delete them any time.',
            'Connectors act on your own accounts at other services (over ninety services for now, such as Google, Notion, GitHub, Dropbox and Canva; the full list is in Extensions → Connectors; a few need no account). What they may do is what you allow in the tool settings and what the service\'s login lets them do; you are responsible for what you allow or confirm, including changes and deletions made in those services, and for following their terms of use. What a service returns is outside our control and the model can be wrong or be misled by it, so look at a tool that changes or deletes things before you allow it.',
            'The browser agent acts on websites with the accounts and logins you give it. You are responsible for what it does there for you: use it only where you are allowed to, follow those websites’ terms, and check what it asks you to confirm. It is offered by invitation, and an invitation that is misused may be withdrawn.',
            'The Chrome extension acts on websites in your own browser, with the accounts you are signed in to, and what it does there counts as done by you. Use it only where you may, follow the terms of those websites, and check what it asks you to confirm; with “never ask” it goes ahead with everything except payments and deletions.',
            'Scheduled tasks run by themselves at the times you set, with your keys, accounts and connectors, and do not ask you again. You are responsible for what they do (sending mail and changing or deleting data included) and for the provider costs they cause; write them clearly, and pause or delete those you no longer need. A run may be late, fail or be skipped when a service is down: do not rely on them for safety, health or anything that must happen on time.',
            'A web page can try to steer the model (prompt injection). We reduce the risk (the model cannot read your passwords or run its own scripts, it asks you before it pays, deletes or changes an account, and a login is filled only on the site it was saved for), but we cannot promise that it never follows a page’s instructions. Do not give it logins whose misuse would be serious, and watch the screen when it matters.'
          ]
        ]
      },
      {
        id: 'acceptable',
        h: '8. Prohibited conduct',
        blocks: [
          'When using the service you may not:',
          [
            'break the law, or ask for output that helps break the law.',
            'infringe anyone\'s intellectual property, privacy, reputation or other rights, or process other people\'s personal data without consent.',
            'make or spread malware, fraud, phishing, harassment, hate, threats of violence, or sexual content involving children.',
            'use the service to harm others, or to create false identities or information that misleads people.',
            'attack, probe or disturb the service, its servers, its account system or the sandbox, or try to get around rate limits, verification and security measures.',
            'access the service by automation beyond normal use, or consume resources in a way that affects other users.',
            'break the terms and usage policies of the third-party providers you use.',
            'use the sharing feature to spread illegal content, content that infringes other people\'s rights, other people\'s personal data, or content of the kinds listed above. When we receive a report or learn of it, we may disable and remove the link; a link reported by three different readers is paused until we have looked at it.',
            'use the browser agent as an anonymous stepping stone to scan, attack or flood other sites, to send spam, or to collect data in bulk.'
          ],
          'If you do, we may limit or stop your access, remove the related content and, where necessary, cooperate with investigations as the law requires.'
        ]
      },
      {
        id: 'ip',
        h: '9. Intellectual property and open source',
        blocks: [
          [
            'The source code of Noureon is published under the MIT license; see LICENSE on GitHub. You may use, change and distribute the code under that license.',
            'The third-party software that Noureon uses is under its own licenses; the list is on the Extensions page.',
            'Do not use the name and logo of Noureon to suggest that your product or service is provided, endorsed or approved by us.'
          ]
        ]
      },
      {
        id: 'privacy',
        h: '10. Privacy',
        blocks: [
          'How we handle your data is written in the Privacy Policy, which is part of these terms. In short: local first by default; what you send goes to the providers you choose; when you choose cloud sync or server-side running, the data needed is stored on or passes through our servers; we do not sell personal data and have no built-in advertising or cross-site tracking.'
        ]
      },
      {
        id: 'changes',
        h: '11. Changes, interruption and ending of the service',
        blocks: [
          [
            'The service is under constant development: features, limits, and the providers and models supported may be added, changed or removed, and the service may be interrupted for a time or for good. Important changes are written in the update history (noureon.com/updates).',
            'You may stop using it at any time and export or delete your data; to delete a cloud account, write to us as the Help Center describes.',
            'If you break these terms, endanger the service or other users, or the law requires it, we may suspend or end your access.'
          ]
        ]
      },
      {
        id: 'disclaimer',
        h: '12. Disclaimer',
        blocks: [
          'The service is provided "as is" and "as available". To the fullest extent the law allows, we make no warranty, express or implied, that the service is fit for any purpose, uninterrupted, error-free, secure, accurate, complete or non-infringing. This is especially so for AI output and the services of third-party providers.'
        ]
      },
      {
        id: 'liability',
        h: '13. Limitation of liability',
        blocks: [
          [
            'To the fullest extent the law allows, we are not liable for any indirect, incidental, special, consequential or punitive damages arising from use of or inability to use the service, including loss of data, loss of profit, provider fees and loss from relying on AI output.',
            'To the fullest extent the law allows, our total liability to you is limited to the amount you paid us for the service; as the service does not currently charge you, that amount is zero.',
            'Liability that the law does not allow to be excluded or limited (for example liability for intent or gross negligence, or rights under local consumer protection law) is not affected by this section.'
          ]
        ]
      },
      {
        id: 'update',
        h: '14. Changes to these terms',
        blocks: [
          'We may change these terms. The new version is published on this page with the date at the top updated, and important changes are also written in the update history. If you keep using the service after a change takes effect, you accept the changed terms; if you do not agree, stop using the service.'
        ]
      },
      {
        id: 'general',
        h: '15. Other',
        blocks: [
          [
            'If any part of these terms is found invalid or unenforceable, the rest stays in force.',
            'The Traditional Chinese version of these terms prevails; versions in other languages are for ease of reading and, if they differ, the Traditional Chinese version applies.',
            'These terms do not replace any agreement between you and a third-party provider.',
            'Where local law requires otherwise, that law applies.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '16. Contact us',
        blocks: [
          'For questions about these terms, write to support@noureon.com (without API keys or passwords). The official X account is @NoureonAi.'
        ]
      }
    ]
  },

  privacy: {
    title: 'Privacy Policy',
    updated: 'Last updated: December 27, 2026 (applies from Noureon 20.4.0)',
    intro: [
      'This policy explains what data Noureon handles, where it is kept, who receives it, for how long, and what choices you have. It covers the default data flows and the extra ones that appear when you turn on cloud sync, server-side running, memory and other features.',
      'In one sentence: Noureon is "local first" by default, so conversations, settings and keys are kept in your browser; what you send goes to the AI and search providers you choose; only when you sign in to a cloud account, turn on sync or have the server run replies does the data needed get stored on or pass through Noureon\'s servers. We do not sell personal data and have no built-in advertising or cross-site tracking.',
      '"Local first" does not mean every AI request runs offline: to get an AI reply, your content has to be sent to the model provider.'
    ],
    sections: [
      {
        id: 'summary',
        h: '1. Data at a glance',
        blocks: [
          [
            'In your browser: conversations, projects and the archive, settings, Nouras, memory notes (for a local account, and a copy of the notes of a cloud account for when the server cannot be reached), the local index of past conversations and, if you turn it on, their vectors, API keys, appearance preferences, local account data.',
            'Sent to AI and search providers: your prompts, conversation context, attachments, system instructions and the model options you choose (section 6).',
            'In Noureon\'s cloud (when you sign in and sync): workspace data (conversations, messages, projects, Nouras, memory notes), uploaded and generated files, the recovery data of your passkeys (which only your passkey can open), skills and skill packs, the logins and tool settings of connectors, secure credentials (section 4 and section 8).',
            'Passing through Noureon\'s server for a while (when you choose server-side running): the history, system instructions and your key that one reply needs, deleted when the reply ends (section 7).',
            'Third-party infrastructure: Supabase, Cloudflare Turnstile, GitHub, Vercel, PeerJS and others (section 17).'
          ]
        ]
      },
      {
        id: 'controller',
        h: '2. Who is responsible, and how to contact us',
        blocks: [
          'Noureon is operated by its development team. For privacy, account, sync, mail or data questions write to support@noureon.com, without API keys, sync passwords or recovery data. The official X account is @NoureonAi. Whoever hosts Noureon themselves is the data controller of that deployment and has to describe their own practices.'
        ]
      },
      {
        id: 'local',
        h: '3. Data kept in your browser',
        blocks: [
          [
            'By default Noureon keeps conversations and messages, projects and the archive, app settings, Nouras, memory notes (for a local account, and a copy of the notes of a cloud account for when the server cannot be reached), the local index of past conversations and, if you turn on the search by meaning, its vectors, provider API keys, appearance preferences, generated-image information and the local profile in the browser\'s storage (IndexedDB and localStorage).',
            'The API keys kept in the browser are sealed at rest with a key that the browser makes for this device by itself (it cannot be exported and no script of the page can read it). This protects against a copy of the browser\'s folder, a backup of it or a dump of its storage, not against a page that has been taken over. After a cloud account unlocks the sync password, this device remembers the unlock (also sealed) until you press lock or sign out.',
            'The optional "Protect the keys on this device" (Settings → Security and sign-in, only for a cloud account with a sync password and a passkey) seals the API keys on this device with the data key of the sync vault instead, so they can be read only after an unlock; you choose how long an unlock lasts (every visit, 1, 3, 7, 14 or 30 days). While locked, the models are still shown and you are asked to unlock the first time a key is needed; nothing is synced to the cloud and nothing stored is overwritten while locked. The switch and the number of days sync with your account settings, so your other devices follow it once they unlock the sync vault; the keys themselves stay sealed on each device and are not uploaded because of it.',
            'localStorage also holds a copy of your light/dark choice, so the page has the right theme when it opens.',
            'The public pages (Help Center, Terms of Use, Privacy Policy, update history) also remember in localStorage the language you chose there; it is sent to no one.',
            'As a PWA, the service worker caches only the files of the app itself (programs, styles, icons), not your conversations or personal data.',
            'The connection details of a cloud sign-in (the session) are kept in the browser by Supabase\'s Auth library.',
            'Clearing browser data can remove the local workspace; exported files are kept by you.'
          ],
          'Noureon uses no advertising or tracking cookies and has no third-party analytics scripts.'
        ]
      },
      {
        id: 'cloud',
        h: '4. Accounts and cloud sync',
        blocks: [
          [
            'Sign-in methods: Email with a password, or a Google account. Verification and mail are handled by Supabase Auth; for Email sign-in we process your Email and a hash of the password, and for Google sign-in we receive the basic details Google provides (for example Email and display name). We never see your Google password.',
            'Google Drive picker: when you choose "Add from Google Drive" in a project, the page loads Google\'s picker and sign-in scripts (from apis.google.com and accounts.google.com, so Google sees that request) and asks Google for a token that can read only the files you pick; the picked files go from Google to your browser, and the token is kept in the page for an hour only.',
            'Web addresses as project sources: a project can have web addresses as sources; only the address is kept with the project (and synced with it). When the model needs the page it reads it through the web-page reading service you chose in Settings (Tavily or TinyFish, with your own key; when the server makes the reply, with the key of that one reply, which is not kept): the address goes to that service, the text of the page comes back to the model, and nothing of the page is saved. The small picture of a site in the list is fetched by your browser directly from the site (/favicon.ico), so the site sees that request; a globe is shown when it cannot be fetched.',
            'Looking into project files: when the model can use tools, the files of a project are not all sent at the start; the model is given the file names and, when it needs to, searches and reads parts of them itself, and only the parts it reads go to the provider of the model you chose. When the page makes the reply, the text is taken from the files on this device; when the server makes it, the server reads those files (PDF, Word, PowerPoint, Excel, text) from your own folder of your cloud storage and takes their text, keeping it only in the server\'s memory for a short while (it is written nowhere else, and at most a few dozen files are held) and not keeping it after the reply. Pictures and scans with no text cannot be looked into this way and are still sent as they are with the message to a model that can see them.',
            'Your picture: when you sign in with Google, the page shows the photo of your Google account (its address comes with the sign-in; the image is loaded from Google\'s servers) until you choose another. If you choose your own, a small round picture (256 × 256, webp) is kept in your cloud account in Supabase Storage (a private bucket that only you can read), with a row in your profile saying it exists; you can change or remove it in Settings → User, and removing it deletes the file. It is shown only to you (in the left menu and the User tab), never to other people, and it is also kept in this browser so that it loads fast.',
            'Registration, sign-in, password recovery and the feedback form use Cloudflare Turnstile as a bot check, so Cloudflare sees browser and connection details.',
            'Signed-in devices and the authenticator app: Supabase Auth keeps a record of each device that is signed in to your account (the browser text it sent, the IP address it came from, and when it was made and last used); the page lists them under Settings → Security and sign-in so that you can sign one device, or all of them, out. The page reads that list through a function of the database that answers only about the person who asks, and signing a device out deletes its record; each sign-out is also mailed to you. If you set up an authenticator app, Supabase Auth keeps its secret to check the six digits, and removing the authenticator deletes it. A passkey is kept as recovery data that only that passkey can open, with its name (by default the name of the device).',
            'The account mail we send is used only for account access and recovery: confirmation of registration, password reset (a code), and notices that a sign-in method, a passkey or an authenticator app was added or removed, that a password was changed, cleared or reset, or that a device (or all of them) was signed out. These notices say which device and browser, which IP address and roughly where (the city and country, when our host provides them) the change came from. That is read from the request that reported the change, is put in the mail and nowhere else, and is not kept by us.',
            'With cloud sync on, Supabase keeps what is needed for cross-device sync: projects, conversations, messages (with their metadata), Nouras, memory notes and the record of their changes, the vectors of your past conversations (only if you turn on syncing them), sync metadata, deletion markers (tombstones), and the files you upload or make (in Supabase Storage).',
            'The sync password: keys and other sensitive content are first encrypted in the browser with your sync password before they go into the cloud vault; without a sync password, provider API keys are not uploaded. Recovery is by passkey: the key that protects your API keys is sealed in your browser with your passkey (the device\'s Face ID, fingerprint or screen lock), and the cloud keeps only the sealed text, which the service cannot open. Noureon keeps no copy of the sync password that the service could open: the old recovery by Email, which kept such a copy encrypted with a key of the server, was removed in November 2026 and every copy was deleted.',
            'You can choose not to sign in to a cloud account; then none of this data leaves your device (apart from the requests you send to providers).'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. The third-party providers you set up',
        blocks: [
          [
            'Providers you can use include Google Gemini, OpenRouter (which passes requests on to the model vendors), NVIDIA API Catalog, OpenCode Go (a subscription service that runs models from several vendors), and the search services Tavily and TinyFish. Set up only the ones you use.',
            'These providers handle your data under their own terms and privacy policies, including whether they log it, keep it or use it for training; we do not control this, and we suggest you check each one\'s settings.',
            'By default your keys are kept in the browser and the browser calls the provider directly, so the requests do not pass through Noureon\'s server; the exceptions are when you choose server-side running, and the proxy endpoints of this site (see below).',
            'OpenCode Go and NVIDIA do not accept requests made directly by a browser. So when your browser makes the reply (with an account kept only on your device, for example), the request passes through our server, or through this site\'s functions (/api/opencode-chat, /api/nvidia-chat) when the server cannot be reached. A request to OpenCode gets the headers it asks of a client (a User-Agent and the id of the conversation, so that OpenCode can route and reuse its cache). Your key and what you send only pass through: we do not store them or write them in a log, and your IP address is used only for a moment, in memory, to limit how many requests are made. OpenCode Go\'s own rules on keeping data apply and differ by model: for example Grok, GPT Luna and Claude Haiku 5.5 keep data for 30 days, and Gemini 4 Argon uses your prompts and replies to train Google\'s models (the picker says so).',
            'If you have set an OpenCode Go key, the page asks OpenCode (opencode.ai) how much is left of your plan\'s 5 hour, weekly and monthly limits, to draw the usage rings above your picture at the foot of the left rail (on a phone, above Extensions in the left menu). This request goes from your browser straight to OpenCode (not through our server), with your key in the Authorization header and nothing else; the answer (percentages and reset times) is only shown on screen and kept in memory for a minute, not stored.',
            'If you have set an OpenRouter key, the page asks OpenRouter (openrouter.ai) for the spending limit of that key and what was spent with it; a ring above your picture at the foot of the left rail (on a phone, above Extensions in the left menu) is drawn only when you have set a spending limit for the key in OpenRouter. This request goes from your browser straight to OpenRouter (not through our server), with your key in the Authorization header and nothing else; the amounts are only shown on screen and kept in memory for a minute, not stored.'
          ]
        ]
      },
      {
        id: 'sent',
        h: '6. What is sent to providers',
        blocks: [
          [
            'When you send a message, the needed prompt content, conversation context, attachments you choose and inputs of generated media, system instructions (including your memories, the Noura in use, the instructions and the sources (the texts, and the files, which are sent as attachments to the model you chose and, when it cannot read a kind of file, turned into text or a PDF first) of the project the conversation is in, and the full text of skills you chose with / or the model loaded) and model options go to the model provider you chose; when a search is needed, the search terms and the addresses you pasted go to the search provider.',
            'Interactive panels: once you have changed something in a panel, the words and numbers it now shows go to the model with your next message. When a panel is to show photos, the search words the model wrote for them go to the search provider you set up. When you ask something in the box below an enlarged photo, the name of the photo and the site it is from go to the model with your question; a model that can see pictures also gets the photo itself.',
            'The Model Council, deep research and the visual check send requests of the same kind to each of the models you chose.',
            'Attachments some models cannot read are first turned into a text packet by the translation model you set, and then handed on to the models that need them.',
            'The file name of each attachment, with its number in the message, is sent to the model together with the attachment (for example "File 1 of 2 in this message: contract.pdf"), so that it can tell which one you mean; a file name can hold personal information, so name files with that in mind.',
            'You can review the message and attachments before sending; once sent, they are subject to the provider\'s rules.'
          ]
        ]
      },
      {
        id: 'server',
        h: '7. Replies made by Noureon\'s server',
        blocks: [
          'For users signed in to a cloud account, replies are made on Noureon\'s server by default, so that a reply continues when the page is closed. In Settings → Privacy you can switch to making replies only on your own device.',
          [
            'What is sent: the browser sends the server the conversation history, system instructions, selected model and provider key (and the search key when search is used) that this one reply needs.',
            'Keeping keys: keys are kept encrypted, only for that reply, and deleted when it ends; at most 2 hours 15 minutes for an ordinary reply, 30 minutes for image generation, and 3 hours for deep research (which may be paused for up to 2 hours). They are never kept long term, never written to logs or error messages, and error messages sent back by providers are scrubbed of keys first. The only exceptions are scheduled tasks you set up and the background programs of your spaces, see "Scheduled tasks" and "Spaces" below.',
            'Naming a conversation: the page names a new conversation itself. When the reply is made on the server, the page also asks the server to name it if the page is closed before it could; the server then asks the model of the reply, with the key of that reply, for a title from the first messages of the conversation (shortened), but only if the conversation is still unnamed a little later. The title is the only thing it writes, and nothing new is kept.',
            'The reply: the server writes the reply into the same cloud workspace the app already syncs.',
            'Messages added during a reply: what you add with "steer" while a reply is running goes over the same encrypted connection to the server making that reply and is held only for that run; files that come with it are first kept in your own cloud storage, like any attachment, and the server reads them from there; when the model takes it, the server writes it into your cloud workspace as an ordinary message of the conversation (like one you send yourself) and passes it, with the rest, to the model provider you chose. A message the model never got to take is written into the reply\'s record so that your browser can send it as the next message when the reply ends. All of it is kept like the rest of the conversation, until you delete it.',
            'Replies that must be finished in the browser (the camera), users who are not signed in and temporary chats are always made on your device and are not sent to the server.',
            'Run records: the server keeps a record of each run (without keys), so that a run can be taken up again after a server restart and, once finished, is kept as the request record of that reply until it is removed; the prompt and the reference pictures of an image are deleted from the record when the image ends. Server logs have one line per event and contain no request content, keys or tokens; fields whose names look like secrets are hidden.',
            'Limits: at most 5 replies at once per person, 10 new ones a minute, requests of up to 25 MB.'
          ]
        ]
      },
      {
        id: 'features',
        h: '8. Data flows of each feature',
        blocks: [
          'Feature by feature, this is which data passes where.',
          [
            'Advanced mode (Python): when run by the server, the code the model writes and the files you attached go to Noureon\'s sandbox server and run in an isolated container with limited resources, which is removed when the reply ends; the container has no network of its own and reaches a website only through the filtering proxy of the server, which asks you about each site you have not allowed (you can switch this off in Settings → Privacy); the files made are saved in your own cloud storage and listed in the reply, up to 500 MB per user, and files no conversation refers to any more are removed automatically after about a day. When run in the browser, the code runs in an isolated page (run.noureon.com) with Pyodide, loaded from jsDelivr.',
            'HTML preview: an HTML file the model made is shown by a page on run.noureon.com, inside a sandboxed frame (without the same-origin right). The file only receives its own source; it cannot read Noureon\'s storage, cookies, conversations or keys, open windows, submit forms or drive the app. But like any web page it may load pictures, scripts and data from other websites, and those websites then see your connection address and what the file sends them (with no referrer). Preview only files from a source you trust.',
            'Deep research: the plan, notes, pages searched and read, report and progress are saved in your cloud workspace; pages are read by the server on your behalf; searches use the search provider key you set. The PDF, Word or Markdown file is made at the moment you export.',
            'Preparing attachments and addresses: when the server makes the reply, reading the content of Word, PowerPoint and Excel files, having your translation model write the documents the model cannot read as text, and reading the pages whose addresses are in your message are all done on the server, so they finish even if you close the page. Your original attachments and the key of the translation model (and the search key when addresses are read) go to the server for that one reply; keys are kept encrypted, used only for that reply and deleted when it ends. The translation model\'s provider is called with your own key. If the server restarts midway these steps are done again from the start, so the translation model\'s provider may charge twice.',
            'Web search: when a model cannot search by itself, the server writes the search query from the conversation with the model you chose (with your own key), sends it to your search provider and puts the pages found in front of the request as a "search packet"; the query, the pages and the answer are written into your cloud workspace. If the server restarts, the search may be made again.',
            'Image generation: when made by the server, the prompt, the options (aspect ratio, size, advanced settings), the reference pictures you attached and the OpenRouter key go to the server over HTTPS; the server asks OpenRouter\'s image endpoint for the image with your key and keeps the picture in your own cloud space. The prompt and reference pictures are kept with the run\'s record (without the key) until the image ends. No preview pictures are made. If the server restarts midway, the request may be sent again and your OpenRouter account may be charged twice.',
            'Pictures a text model draws by itself: when a text model that reads images and calls tools is allowed to draw (you choose a picture model under "Models it can call"), the server uses two keys of yours for that reply, the text model\'s and the picture model\'s (OpenRouter), both kept encrypted only for that reply. The prompt the text model wrote and the reference pictures it names (read from your cloud space, or from your message) go to the picture model with your key. Small copies (at most 512 pixels) of the pictures the text model looks at or has just drawn go to the text model\'s provider so that it can see them. Tiny copies (about 120 pixels, at most 40 for a reply) are kept with the step record of that reply in your conversation so that the steps read the same on every device; the pictures themselves stay in your cloud space (drawn pictures do not count toward the 500 MB). The permission "Image generation" is kept in your settings and synced with them.',
            'Model Council: when held by the server, the browser sends the history, your message and attachments, the members and synthesizing model, what each kind of call is to be told (including system instructions, memory and Nouras) and the provider keys used (and the search keys when it searches). The server asks each model with your key; what finished members answered is kept with the run so that a restart does not ask again, and deleted when the council ends; the synthesis is made again after a restart, so the synthesizing model\'s provider may charge twice. Each model call takes at most 30 minutes. With web search on, each member\'s search words go to Tavily or TinyFish (or Google, for Gemini) and the pages it opens are read through Noureon\'s page reader, as for a reply; members may read your connectors only with read tools you set to "Allow". The synthesis is made as a reply: with Python, files and command tools when the reply would have them, and the connectors as you set them.',
            'Visual check: when automatic check is on and a reply writes a deck, the server draws the slides as pictures, shows them to the model you chose with your own key, and writes any corrected reply into the conversation; the pictures are not kept. When you press Retry on a note, the browser sends the reply’s text, its deck files (where they are in your cloud space) and the conversation before it to the server, which checks them again the same way.',
            'The judgement model: with a key of the provider you choose (the provider and the model are chosen in Settings → Model Management: OpenRouter, with Typesafe Jev 1.16 or Google Gemini Decision 2, or Google Gemini, with Gemini Decision 2 straight from Google), the text of each message (with short excerpts of up to six earlier messages, whether a file is attached, and the names and descriptions of the command tools you let the model use by itself) is sent from the browser to the Decisions API of that provider (OpenRouter\'s, or Google\'s Gemini API), where a small judgement model decides whether the message needs a web search, a downloadable file, a chart or a command tool. Your own key of that provider is used and Noureon keeps none of it; in an image conversation only the text of the picture request, the limits of the picture model (pictures per request and reference pictures) and how many reference pictures are attached (not the pictures themselves) are sent, to decide how many pictures are wanted, which shape, whether it is a collage and whether it asks for more than the model can do. When you make a task on the Scheduled page, or change what it does, the text of the task may be sent for one question too: whether doing it needs the web, or your own things such as your mail and calendar. With no key, a failed call or one that is too slow, the app decides with its own word lists; after two failures in a row it is not tried again for ten minutes. There is no separate switch for it, and choosing "only on my device" does not turn it off, because the call is made by the browser.',
            'Skills: the skills you paste are kept in your own cloud account (only you can read and change them; the server reads them with its service role); a zip skill pack is kept in a private bucket in a folder only you can read and change, and its file list in the skill\'s row. When you choose a skill with /, or the model decides to load one, the full text goes with the message to the provider you chose (and through the server when the server makes the reply, which reads only the one used). When the model reads a text file of a skill (at most 20,000 characters, at most 10 files in a reply), the content goes to the provider the same way. A skill that was neither asked for nor loaded is not sent. When you delete a skill it is deleted with its zip; a zip that no skill points to any more is removed by the server\'s daily clean-up.',
            'Command tools: the list of tools you added is kept in your settings (and synced with them). A tool runs only in an isolated container on the sandbox server; the command the model writes and the files of the conversation are handled as above; the tool\'s program is downloaded by the sandbox host from its official release (GitHub) and checked against a hash. The Extensions page loads each project\'s icon from GitHub, so GitHub sees that request.',
            'Website connections: when a tool or the Python the model writes needs the internet (to download a video, to read a social network, to fetch data or pictures, to install a Python package) it can reach it only through the sandbox host\'s filtering proxy. The proxy decides by your rules in Settings → Permissions (allow, ask or refuse; pypi.org, files.pythonhosted.org, registry.npmjs.org, github.com and two GitHub file hosts are allowed at first); a site with no rule is asked about in the conversation, and no answer in 10 minutes counts as a refusal. The proxy opens only ports 80 and 443, looks up the site itself and refuses every address inside the server (the machine itself, private and pod networks, link-local and metadata addresses and its own public address), whatever the rules say. It sees the site name and the port, never the page or what is sent, and logs the site name and port with the decision (no page address, no content). Your rules are kept in your settings (and synced with them).',
            'Secure credentials: a credential you add for a tool (for example the login cookie of an account) is kept encrypted with AES-256-GCM on the server, under a master key that lives only in the server\'s environment and bound to you and the credential\'s name, in a table only the server can read. It is put in the environment of the tool (or in the login file the tool would save itself, for one command only) only while your own tool runs; what the command prints is scrubbed of the credential before the model or the page sees it, and the model never receives the value. You can look at, replace or delete it in Settings → Permissions; it is deleted when you delete it or the account.',
            'Connectors: when you connect one (over ninety services for now, such as Google, Notion, GitHub, Dropbox and Canva; the full list is in Extensions → Connectors), you log in on the service\'s own page (Noureon never sees your password); the server keeps the access token and the refresh token encrypted with AES-256-GCM under a master key that lives only in the server\'s environment, bound to you and the connector, in a table only the server can read, and never gives them to the browser or the model. The server also keeps the list of the service\'s tools and what you let each tool do (allow, ask or refuse). Connectors work only in replies the server makes, not in temporary chats. When the model uses a tool, the server calls the service with your token and sends what the service returns (for example the content of a page or an issue) to the model provider you chose, as part of the conversation; a tool you set to ask shows its exact inputs in a card first. A reply makes at most 30 calls to services, and a result is cut at 30,000 characters. Disconnecting revokes the token at the service where it offers that and deletes everything kept here; GitHub offers no revocation, so to cancel the authorisation there, remove Noureon under Settings → Applications at GitHub. A few services need no login: there is no token, the server only keeps that you added it, and when the model uses it the server sends it what the tool call carries. Of the connector logos on the Extensions page, the confirmation card and the settings, a few (Google, Notion, Linear and others) are loaded from GitHub (Pally\'s from pally.com), so those sites see that request; the others come from Noureon\'s own site.',
            'Icons and names of cited sources: beside a source in an answer the site\'s small icon and name are shown. Noureon\'s server fetches these (reading the site\'s own page markup, public sites only, with a size and time limit and every redirect checked), so the sites you looked at stay between you and Noureon\'s server and no third-party icon service is asked.',
            'Interactive panels: the program the model writes for a panel runs only in your browser, in a closed environment that cannot reach the internet, the page or your other data. The numbers and options you set are kept with that message (and synced when you are signed in with sync on) and are shown when you share the conversation. If a panel does not work, the page sends its program, the error and your question once more to the same model to put it right, with your own key.',
            'Photos in interactive panels: the search words the model writes for a photo go to the search provider you chose, with your key (Tavily or TinyFish; if nothing is found, the other one when you have a key for it). The addresses of the pages and pictures found then go to Noureon\'s server, which reads the pictures on those pages, makes them smaller and passes them on to your browser; it connects to public sites only, checks every redirect, and never receives your key. Pages our server cannot read are read by TinyFish (when you use TinyFish). To pick a photo that really shows the thing, small copies of the candidates, the search words and the titles of the pages they are from go from your browser to the judgement model you chose; without a key for it they go, with your question, to the model of that answer (only if it can see pictures), with your own key. A picture stays in the server\'s memory for a few minutes, is not stored, and its address is not written in the logs; to prevent abuse, requests are counted for a short time by IP address. The site a picture is on sees our server, not you; you connect to that site yourself only when you open the source, or the name of the site above an enlarged photo. The link, source page and title of a photo are kept with the message; when somebody opens a conversation you shared, its photos come through our server too.',
            'Feedback and Noura proposals: these forms are optional and send only the fields you fill in, only through this site\'s same-origin proxy (/api/google-form-submit, which requires a Turnstile check); if the operator has not set a receiving endpoint the proxy forwards nothing. What is sent goes to the Google Form the operator set up.',
            'Sharing a conversation: when you share one, the server reads that conversation from your cloud workspace and keeps its content as it is at that moment (a snapshot) in a record of the share, with its title, the permission you chose and a link code; your name is added only if you tick "Show my name". The files the conversation uses (attachments, made files and pictures) are copied into a public storage folder. Memory (notes and what was recalled), a Noura\'s instructions, your keys and system instructions are not copied. Anyone who has the link can read the snapshot without signing in; the page asks search engines not to index it and sends no address along when a link on it is followed, but treat the link as public. When a person signed in with a cloud account opens the link, the snapshot is shown inside their own app (only in their browser, not saved); with a share that "can continue", it is saved as their own conversation when they send their first message, without changing yours. Noureon keeps no list of who read a share. Anyone can report a share from its page; the report (with an optional note of up to 500 characters) is kept with the share, together with a one-way fingerprint of the reader\'s network address that is used only to count how many different readers reported it, and we are told of it by mail. A share reported by three different readers is paused (its link stops working and whoever opens it is told it is under review) until we have looked at it; when a share is taken down after review, we mail the email address of the sharer\'s account and that conversation can no longer be shared; while it is down its content is kept but shown to nobody, and if we take the takedown back the link works again (and we mail the sharer again), while deleting the record (or you removing it) deletes the content with it.',
            'Sharing a project: the server keeps the list of the members of a shared project (the account, the role and the time of joining), its invitation links and, for invitations by email, the address, the role and the time. For as long as a person is a member, the server reads the project\'s conversations, messages, instructions, sources and memory notes from the owner\'s cloud workspace and gives them to that member (the traces of the memory used in a reply from before the project was shared are removed). Invitation emails are sent from Noureon\'s official address and counted per sender for the last hour (at most 20). Files of a project count only in the owner\'s storage. When a member leaves, or the owner removes one, what that person wrote in the project goes back to their own history in their own account and is no longer part of the project. If a copy is kept (chosen by the person who leaves, or by the owner for one who is removed, who cannot refuse it), the server copies those conversations, and the files they contain, into the owner’s account, where they count in the owner’s storage (what does not fit is left out and marked in the text) and the owner can delete them. The owner can take any member’s conversation out of the project but cannot delete it. Sources a person added to the project are kept in the owner’s account. The other members of a project see a member’s name and picture (the one chosen in Noureon, else the photo of their Google account). To open a shared project at once, your browser keeps the last list of its conversations (titles, the names of the people who wrote them and the first words of the last messages) and of its files (names and sizes, and the first words of a note), for your account only; leaving the project or being taken out removes it.',
            'Browser agent (by invitation): when the model works a browser, a separate browser runs on Noureon’s browser server (one per person, paused when the task ends; at most 2 hours for a task and 30 minutes idle, with a notice at 20 and at 10 minutes left). The text and pictures of the pages it visits, and what it does, go to the model provider you chose, like any other tool result; if you chose a separate model for the browser in the settings, they go with the task to the provider of that model, with your key for it (to the provider of the chat model when that one cannot be used), and the summary of the result then goes to the provider of the chat model; when you write in the conversation while the browser works, the title, the address and a short part of the text of its page also go to the chat model, so that it knows how far it is; while you have taken over, the model does not see the screen. The live screen goes from the browser server straight to your browser. This browser connects to websites from our server, so websites see the address of our server, not yours. The passwords you choose to keep are sealed (encrypted, bound to your account) and kept in Noureon’s cloud; to fill a login the server opens it and hands it to the browser server, which fills it only on the site it was saved for and never gives it to the model, a log or an event, so the server can read your saved passwords at that moment (as with connector logins). A verification code you type is passed on the same way and not kept. A card detail you type goes from your browser straight to the browser server over HTTPS, is held in memory only until it is filled, and is never written to a log, stored, or sent to the model or to Noureon’s main server. The login state of the browser (cookies and site data) is sealed and kept in your cloud storage so that you stay logged in, together with the addresses of the open pages, which are opened again when needed (except a page that asks for a card). The saved login state holds neither the browser’s own record of tabs nor what was typed into forms. After a task the browser itself is kept paused on the browser server for up to a week (in memory for the first 30 minutes, then moved to an encrypted disk), with its pages and logins as they were, a page that asks for a card closed first; it is deleted when you delete your login data or your access is taken back. Your invite code, the codes you give away and who used them are kept with your account: the person who gave you a code sees your email partly hidden, and the people who run Noureon can see who invited whom and can take access back. A file you attach goes to a website only if you confirm it each time (the browser agent puts it into a file field of the page); a file the browser downloads for you is kept in your own files in Noureon’s cloud storage. The last picture of the page the browser ended on is kept, small, with the message of the work (in your conversation, like the rest of it) so that the tag of the work can show it; it is part of a share of the conversation, and it is deleted with the conversation.',
            'Chrome extension: once you have connected a computer, and when the model needs to see a page, the extension sends the text and pictures of the tabs of the task (the page beside the panel when you sent the message, the ones you added, the ones it opened) and what was done through Noureon’s server to the model provider you chose, like other tool results; text you marked to ask about goes with your message too. Other tabs are not read; the list of your tabs and their small pictures are only shown in the panel and are not sent to our server. The title and address of the page beside a message and the name of each step (the site, the title of the page, the name of a button) are kept in the conversation and synced; the picture of each step stays in the extension on that computer, 200 at most, and goes when you remove the extension. What is in password, code and card fields is not given to the model and is covered before a picture is taken. Logins, codes and cards you type in the panel are put into the page by the extension on that computer and do not pass through our server; only a login you tick to be saved is sent to the server, kept encrypted in your password vault, and given to the extension when it is to be filled in. Cards are not stored. Files brought into the conversation are kept in your cloud files. Websites see your own computer and your own login. The server keeps, for each computer you connected, its name (browser and system), an identifier, when it was last used and whether it was disconnected, only to list and disconnect them. The extension asks for access to all websites because it cannot be known in advance where you will use it; it reads a page only when you use the panel, capture the screen, ask about marked text or have the model work there.',
            'Scheduled tasks: when you make a task in a chat or on the page Scheduled, the server keeps its name, words, times, time zone and model, and the settings it runs with (the system instructions, with your custom instructions and the memory notes given at that time). Because your browser may be closed when it runs, the keys the task uses (the one of the model’s provider, and those for search, pictures, writing down documents or search by meaning when it uses them) stay on the server while the task is active: encrypted with AES-256-GCM under a master key that lives only in the server’s environment, bound to you and to that task, in a table only the server can read, never given back to the browser and never written to logs. They are cleared when the task is paused, done or deleted; when you change a key, the page gives the new one to the active tasks. When a task runs, its words and the last few messages of its chat go to the model provider you chose, like an ordinary reply; connector actions set to “ask each time” are done without asking. When you share a task, the server keeps its name, words and times as they are at that moment, and your account name, and anyone who has the link can read them without signing in, until you press “Stop sharing” on the page of that link or delete the task; your instructions, memory and keys are not included. The suggestions on the page Scheduled are made by sending the titles and beginnings of at most your 24 latest chats, with your own key, to a small model of your model provider; the result stays on this device and is made again once a day. When you make a task without a name, its words go to that small model in the same way to get one.',
            'Spaces: the server keeps a space\'s name, icon, the code of its page and of its background program, its last 12 earlier versions, what it records, the files put into it (in your own cloud folder), which of your things and which websites it says it uses, and its model, in tables only the server can read. The page of a space runs in your browser in a closed frame: it cannot read Noureon\'s page, your login or your keys, and it cannot reach the network itself; everything it asks for is fetched by Noureon\'s server, and only what it said it uses. A space you made may use what you have in Noureon right away: your files and how full your storage is, chats, projects, memory, scheduled tasks, account name and email, settings, Nouras, skills, shared links, the record of your answers, usage at your providers, and connectors (never keys, passwords or logins); it may add to your memory, run or pause your scheduled tasks, and use the actions of connectors you have allowed; one that somebody shared with you first lists what of yours it wants and asks you. When a space reads a website, the site sees our server, not you; when it asks a model or searches, the question and what goes with it are sent to the model provider or search provider you chose, with your own key. When the model makes a space it first runs a few lines to see what the real data looks like; what it sees is sent to the model provider you chose, and nothing of it is kept. A key that an open space needs travels with that one request and is dropped after it. Because a background program also runs with the page closed, the keys it uses stay on the server, encrypted with AES-256-GCM and tied to you and that space; they are cleared when the program stops, when you delete the space, or when you remove that key in Noureon. When a space is made or changed, your browser takes a picture of it, which is sent to your model provider if the model can see pictures, so that it can check its work; the picture is not stored. When you share a space, the server keeps the page, the background program, the name and the icon as they are at that moment, and your account name, readable without signing in by anyone who has the link; only if you tick that you agree are what it records and its files added, and the files are then copied to a public storage folder (its address cannot be guessed, but whoever has the link can read them). Keys and the logins of connectors are never shared. When a space uses the camera, the microphone or your location, this page opens them after you allow it and hands the picture, the sound and the place to that one space only; Noureon’s server does not receive them, unless the space keeps them (in your own space), asks a model about them, or sends them to a website it says it connects to. Turning a recording into text uses the way you chose under Speech to text. A space somebody else shared with you can use them only after you have allowed it.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '9. Memory',
        blocks: [
          [
            'Notes: Noureon keeps short notes about you (one fact each, with your own words that show it, and when it was seen and used). When you are signed in they are kept in your cloud workspace (protected so that only you, and Noureon\'s server when it makes a reply for you, can read them); for a local account they are kept in this browser. You can read, edit, delete, export or clear them at any time. A deleted note leaves only its keywords so that it is not learned again. The record of changes made without being asked is kept for 30 days so that you can undo them.',
            'What goes to a model: a short first page of your pinned notes goes in the system instructions, and the few notes (and pieces of earlier conversations) that bear on your message go after it, to the provider of the model you chose for that reply. When Noureon\'s server makes a reply, it reads your notes from the cloud for that reply and may save notes the model asked to keep; it keeps no key after the reply ends.',
            'Learning and tidying: a small model (by default the cheap model of the same provider as your reply, or the one you pick in Settings; when the server makes a reply it can only use that provider\'s key) reads what you said in the latest turn and decides whether to keep a note. Every note must quote your own words, and the program checks it. Now and then, groups of notes that seem alike (their text, not your conversations) are sent to that model to be merged or replaced; nothing is deleted and you can undo it for 30 days. Switching learning off stops both; switching use off stops notes being given to any model.',
            'Building from past conversations: only when you press the button, the last messages you wrote in your newest 30 conversations are sent to that model to make notes.',
            'Past conversations: a keyword index is made in this browser from your conversations (temporary and deleted ones are left out); it calls no model. When the server makes a reply for a cloud account, it reads the text (not the files) of your newest conversations from your cloud workspace to search them for that reply, and keeps nothing afterwards. The search by meaning is off by default and needs your explicit consent: once given, the text of your past conversations, the pictures, videos, sounds and documents you attached, and your questions are sent to the Gemini Embedding 2 model (straight to Google, or through OpenRouter) with your own key. The vectors stay in this browser (each device builds its own) unless you also turn on "Sync to the cloud account", a separate switch for cloud accounts only: then they are kept in your cloud account (protected so that only you, and Noureon\'s server when it makes a reply for you, can read them), and for a reply made by the server your embedding key goes with that request to turn your question into a vector and is discarded when the reply ends. Turning the search off, or the sync off, deletes the vectors it kept. A reply also keeps, for its sources, the names and days of the past conversations it looked into (never their words).',
            'Files of a project: for a reply made by the server, the files you added to a project are read from your cloud storage for that one reply: the text is cut into passages and searched and, when the model can see pictures, a picture, frames of a video (the model decides where and how many; they are put together on one picture) (taken with ffmpeg on the server) or a page of a scanned PDF (drawn on the server) is made small and shown to the model you chose, in that reply only. Nothing is kept afterwards, and in a Model Council each member is given the same read-only reading. With the search by meaning on (your consent above), the text of these files, their pictures, short windows of their videos and recordings (cut in your browser with ffmpeg, a program of about 30 MB that your browser fetches from Noureon\'s own site the first time) and the pages of scanned PDFs are sent in the same way to the Gemini Embedding 2 model with your own key. Noureon never turns a recording into text; a recording is located only by what the embedding model hears in it.',
            'Speech to text: turning it on is a separate consent, and the sound is not sent anywhere before it. When a reply is made in this browser, the sound of a recording or video you attach is cut into pieces of a minute in your browser (with ffmpeg, a program of about 30 MB that your browser fetches from Noureon\'s own site the first time) and each piece is sent, with your own key, to the speech model of the provider you chose (OpenRouter or Google), or is run through Whisper here, and then it never leaves your device (the first time, your browser downloads the Whisper model, about 250 MB for the small size or 80 MB for the base size, from Hugging Face (huggingface.co) and keeps it; you can delete it in the same place). When a reply is made by Noureon\'s server, the server does this for the reply, so that it goes on when the page is closed: the file goes to the server (a video the model looks at is read from your cloud storage), the server cuts it with ffmpeg and sends each piece to the provider with your key for that one reply, or runs Whisper itself; the sound and the key are not kept after the reply. The text that comes back is kept in the message it belongs to when the page makes it (so it is kept and deleted with that message and, with cloud sync on, stored with it in your cloud account); the text the server makes is used for that reply only and is not kept by the server. A model that cannot listen is given the text in place of the file. In the same place you can say which language is spoken in the recordings; it is only a hint for the speech model and sends nothing more. The recordings and videos of a project are turned into text one at a time while your browser is open, in the same way (with your key, or with Whisper in this browser), and the text is kept in the source of the project, so it is kept and deleted with the source. Turning speech to text off stops it; the text already made stays with its message or source until you delete it.',
            'Project memory: when you make a project you can choose "Project only" (it cannot be changed afterwards). The chats of such a project read and add only the notes of that project (each note carries the project\'s id) and do not use your general memory; the notes learned there do not appear in other chats, the search over past conversations from inside the project looks at the chats of the same project only (and chats outside it never search the project\'s chats), and the export of notes leaves them out. Deleting the project deletes its notes. They are kept and sent in the same way as the other notes; only the scope differs.',
            'Controls: Settings → Memory has the switches for using and learning (and a pause), the choice of the model, the list of notes, export, clear all and the search by meaning. The memory summaries of earlier versions are no longer used.'
          ]
        ]
      },
      {
        id: 'voice',
        h: '10. Camera and microphone',
        blocks: [
          [
            'The camera and the microphone are used only after you press the matching button (on a phone this includes holding the one-line message box to speak) and agree to the browser\'s permission prompt; a photo you take is the attachment you add and is handled under the rules for attachments.',
            'Voice input: press the microphone beside the message box to record; after ■ or ↑ the sound is turned into text and put into the box (↑ also sends the message), and ✕ throws the recording away. The first time, you are told where the sound goes and asked before anything is recorded. It is turned into text the way set for speech to text: with your own OpenRouter or Gemini key by that provider\'s speech model, or with Whisper on this device (the sound then does not leave the device; the model is downloaded from Hugging Face the first time). The sound is used only for this; Noureon does not keep the recording and it does not pass through Noureon\'s server. When the screen is in Traditional Chinese and the text comes back in Simplified characters, it is changed to Traditional ones on your device. On a phone you can also hold the message box, while it is one line, and speak: let go with your finger on the left half to stop (the words go into the box), on the right half to send them.'
          ]
        ]
      },
      {
        id: 'p2p',
        h: '11. Peer-to-peer transfer',
        blocks: [
          'Peer-to-peer transfer between devices uses PeerJS: its public pairing server (0.peerjs.com) only lets two devices find each other, with an 8-character code, or a QR code. Once connected, the items you chose (for example conversations, Nouras, settings) go straight between the two devices and neither pass through nor are stored on Noureon\'s servers. Pair only with devices you trust, and check which items you are about to send.'
        ]
      },
      {
        id: 'logs',
        h: '12. Logs, security and rate limits',
        blocks: [
          [
            'Our server logs have one line per event and hold only fields chosen one by one; they hold no request content, keys or tokens, and fields whose names look like secrets are hidden.',
            'For safety and stability the server has rate limits, counted per account and kept only in the server\'s memory.',
            'All traffic to Noureon\'s servers uses HTTPS; keys and credentials on the server are stored encrypted.',
            'The website has a content security policy (CSP) limiting where the page may load from and connect to.',
            'The sandbox has limits on memory and CPU, and the container is removed when the reply ends.',
            'The browser server writes records of the browser agent with only the domain of the site, the kind of action and the time: no page content, picture, password, code or card detail.'
          ]
        ]
      },
      {
        id: 'analytics',
        h: '13. Analytics, advertising and tracking',
        blocks: [
          'Noureon has no built-in analytics, advertising tracking or cross-site tracking scripts, and does not sell personal data. The home page before sign-in and the public pages (Terms of Use, Privacy Policy, update history) have no analytics scripts either. The providers that host the website and the servers handle connection details (for example IP addresses and request records) to deliver pages and keep the service running. Anyone who hosts Noureon themselves and adds analytics has to describe it separately.'
        ]
      },
      {
        id: 'retention',
        h: '14. How long data is kept, and deletion',
        blocks: [
          [
            'Data in the browser: until you delete it or clear browser data.',
            'The cloud workspace: until you delete it or delete the account; when you are signed in and syncing, deletion and restoration sync to the cloud (with deletion markers). Items in the trash can be restored or deleted for good.',
            'Keys kept temporarily on the server: at most 2 hours 15 minutes for an ordinary reply, 30 minutes for an image, 3 hours for deep research; usually deleted when the reply ends.',
            'Sandbox containers and what is in memory: deleted when the reply ends.',
            'Cloud files: files that no conversation refers to are removed automatically after about a day; a skill\'s zip is deleted with the skill, and a zip no skill points to is removed by the daily clean-up.',
            'Secure credentials: until you delete them or delete the account.',
            'Connector logins: until you disconnect (the token is then revoked at the service where it offers that, and deleted here) or delete the account.',
            'Server logs: only event records without content, kept as operations require. Run records (without keys) are kept until they are removed; the prompt and reference pictures of an image are deleted when the image ends.',
            'Mail sent to support: kept to deal with your question and, where needed, deleted at your request.',
            'Shared conversations: a share is kept until you revoke it, or until its conversation is moved to the trash or deleted, which makes the link stop working at once and clears the snapshot; the record of it (only the title, the permission and the date) stays in Settings → Data management → Shared items until you remove it. The files copied for a share are deleted by the clean-up after it ends. Reports about a share are kept until it has been reviewed. A conversation someone copied from a share is theirs and stays after the share ends.',
            'Shared projects: the members, the invitation links and the memory notes of a shared project are kept until the owner removes the member, refreshes or withdraws the links, or deletes the project (which deletes them with it); a person who leaves or is removed is recorded as removed so that an old link cannot bring them back, and that record is deleted with the project or with their account. Copies kept for the owner when a member left or was removed are the owner’s conversations and stay until the owner deletes them (or with the project).',
            'Browser agent: after a task the browser is kept paused for up to a week, then it and everything in it are deleted (also for up to a week after an account is deleted); the login state and the addresses of the open pages are kept until you log out of a site, delete it or delete the account; if you choose to be logged out of what is not used for 1 month, 3 months, 6 months or 1 year, a login not used for that long is removed (Settings → Browser agent); the passwords you saved stay until you delete them or the account; invite codes stay with the account.',
            'Chrome extension: the names of the computers you connected and when they were last used are kept until you delete the account, 20 at most (the ones unused for longest go first); the credential with which the extension reaches the server lasts 12 hours at most and is only in the memory of the server; the pictures of steps stay on your computer, the oldest going after 200, and all of them when you remove the extension.',
            'Scheduled tasks: a task is kept until you delete it or the account; its keys are kept only while the task is active and are cleared when it is paused, done or deleted. The copy you shared is deleted when you stop sharing it, delete the task or delete the account; what others already added to their own schedule stays theirs.',
            'Spaces: a space, what it records and its earlier versions are kept until you delete the space or the account; the keys of its background program are cleared when the program stops or the space is deleted. The copy you shared is deleted when you stop sharing it, delete the space or delete the account; what others already added to their own spaces stays theirs.'
          ]
        ]
      },
      {
        id: 'rights',
        h: '15. Your choices and rights',
        blocks: [
          [
            'Do not sign in to a cloud account, and no workspace data leaves your device (apart from the requests you send to providers).',
            'In Settings → Privacy choose to make replies only on your own device, and the history and keys are not sent to our servers.',
            'Turn off learning and the search by meaning in Settings → Memory to stop those data flows.',
            'Export, import, delete, restore or permanently delete your data at any time; use "Clear all records and data" to empty this browser.',
            'Look at, replace or delete your secure credentials, connectors, skills and website rules.',
            'To obtain, correct or delete the data of your cloud account, write to support@noureon.com from the Email you registered with; we will reply within a reasonable time. Depending on the law where you live you may also have rights of access, correction, erasure, restriction, portability and objection; write to us to exercise them.'
          ]
        ]
      },
      {
        id: 'children',
        h: '16. Children and international transfer',
        blocks: [
          [
            'Noureon is not a service designed for children. The providers you use also have age rules; follow them.',
            'The providers you choose and the infrastructure we use may be in different countries, so data may be processed outside where you live.'
          ]
        ]
      },
      {
        id: 'thirdparties',
        h: '17. Third-party services at a glance',
        blocks: [
          [
            'Supabase: account verification, database and file storage (for cloud sync and server-side running).',
            'Cloudflare: the Turnstile bot check.',
            'Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish: the model and search providers you set up.',
            'GitHub: downloads and icons of some command tools, and the source code.',
            'PyPI: downloads of the Python packages of some command tools.',
            'Google: signing in with a Google account, and the Google Drive file picker in projects (scripts from apis.google.com and accounts.google.com).',
            'Hugging Face: the Whisper speech models that your browser downloads when you use Whisper for speech to text.',
            'The services you connect or add as connectors (such as Google, Notion and GitHub; the full list is in Extensions → Connectors), when you connect or add them (each has its own terms and privacy policy).',
            'Resend: sends the mail of Noureon\'s server: security notices about your account (with the device, the IP address and roughly where), invitations to a shared project (with the inviter\'s name and the project\'s name), notices that a share was taken down or restored, and the mail we ourselves receive (a report about a share, or, when you press "Join the waitlist" on a connector, your account\'s email address and id and the email address you typed for the account you will log in with, sent to our support mailbox). A mail holds the address it goes to and its text, and Resend handles it under its own terms.',
            'Vercel: web hosting and delivery.',
            'jsDelivr: loading of Python in the browser (Pyodide).',
            'PeerJS: the pairing server of peer-to-peer transfer.',
            'Google Forms: feedback and Noura proposals (when the operator sets it up).',
            'An email delivery service: account verification and recovery mail.'
          ],
          'Each of these services has its own privacy policy.'
        ]
      },
      {
        id: 'selfhost',
        h: '18. Hosting it yourself',
        blocks: [
          'When you host Noureon yourself, never commit real provider keys, SMTP credentials, Resend keys, Supabase service keys, Google Apps Script URLs or other secrets to the repository; use environment variables for server-side settings, and keep provider keys in the local settings unless you have a separate encrypted secret-management plan. If the deployment adds analytics, its owner has to describe it separately.'
        ]
      },
      {
        id: 'changes',
        h: '19. Changes to this policy',
        blocks: [
          'We may change this policy as features change. The new version is published on this page with the date at the top updated, and important changes are also written in the update history (noureon.com/updates). PRIVACY.md on GitHub is updated with it.'
        ]
      },
      {
        id: 'contact',
        h: '20. Contact us',
        blocks: [
          'For privacy, account, sync, mail or data questions: support@noureon.com. Please do not attach API keys, sync passwords or recovery data.'
        ]
      }
    ]
  }
};
