// The update notes in English (see translations.js): `{ "<version>": [the strings of the note in src/data/update-logs/entries.js, translated] }`.
// Every version that has notes is here, with the same number of strings and the same HTML tags in the same order as the original (tests/update-logs-translations.test.js).
export default {
  "20.5.1": [
    "<strong>Noureon 20.5.1 Release Notes</strong>",
    "With this version the buttons at the top stay where they are while you type on an iPhone, the message box goes up and down with the keyboard, and the page is smoother right after it opens.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>The buttons at the top stay: </strong>when you type in a chat on an iPhone or an iPad, only the chat and the message box go up. The buttons at the top of the screen stay in place, always within reach.</li><li><strong>Together with the keyboard: </strong>the message box comes up and goes away at the speed of the keyboard. A short chat stays where it is and is no longer pushed off the screen.</li><li><strong>Smoother right after opening: </strong>about four seconds after the page opened, work in the background could make a phone pause, and if the keyboard went away just then the message box hung in mid-screen. That work now waits until your hand rests and is done in small steps; background work that holds up the screen while you type is down by 100%.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing to do; this version has no database update.</li><li>The keyboard changes were tested mainly in Chrome on an iPhone; the fields in the settings, the search and the projects, Android and computers are unchanged.</li><li>The percentage is the result of tests before the release on a computer simulating a phone; what you see depends on the device and the network.</li></ul>"
  ],
  "20.5.0": [
    "<strong>Noureon 20.5.0 Release Notes</strong>",
    "This version adds voice input to the message box, gives phones a new way to choose the model and a new message box, and makes the side panels and the settings answer as soon as you touch them.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Voice input: </strong>the message box has a microphone. Tap it to record; when you have finished, put the words in the message box to change them, or send or cancel right away. The sound is turned into text in the way you chose under “Speech to text”, and you are asked before the first use. When the interface is in Traditional Chinese, Simplified characters are written as Traditional ones.</li><li><strong>Speech to text: </strong>for Gemini you can choose the model; the default is now a model made for transcription. Whisper in the browser could not be loaded, which is fixed; the screen no longer stops while it works, and models you have downloaded can be deleted.</li><li><strong>Choosing a model on a phone: </strong>the model and its thinking level are one button. Tap it for a large slider that sets the thinking level, and tap the name above it for the list of models; once you have chosen, the keyboard comes back so you can go on typing.</li><li><strong>The message box on a phone: </strong>it is one line while not in use and shows the model when you open it, and it no longer jumps as it opens and closes. Search, deep research, skills, connectors and the like stand in the text once turned on, followed by a space; the delete key takes the space first and the function after it, so nothing is turned off by mistake. After you choose a file or a function, the keyboard opens by itself.</li><li><strong>Swipe down to hide the keyboard: </strong>on a phone, swipe from above the message box down to the keyboard and it goes with your finger; swipe back and it stays.</li><li><strong>Faster side panels and settings: </strong>on a phone, buttons answer as soon as your finger touches them. When you open or close the left or right panel or the settings, the wait before anything moves is about 57% to 94% shorter; when you tap the settings right after opening Noureon, about 98%.</li><li><strong>Smoother settings: </strong>on a phone the settings come up from below as one page and their sections slide in from the right. Turning a switch in the settings on or off takes about 84% less work, on a computer too.</li><li><strong>Background work no longer gets in the way: </strong>buttons no longer wait while the memory is being tidied in the background.</li><li><strong>Other fixes: </strong>on a phone the left menu now slides out when it closes instead of vanishing; the send button no longer flickers when the page is reloaded; in the dark theme the tick of the “AI adaptive” design can be seen clearly.</li><li><strong>Help Center and Privacy Policy: </strong>they now explain voice input, including where the sound is sent.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing to do; this version has no database update.</li><li>Voice input needs permission to use the microphone; turning speech into text with OpenRouter or Gemini uses your own key and usage.</li><li>The changes for phones were tested mainly in Chrome on an iPhone; the model menu on a computer is unchanged.</li><li>The percentages are results of tests before the release on a computer simulating a phone; what you see depends on the device and the network.</li></ul>"
  ],
  "20.4.3": [
    "<strong>Noureon 20.4.3 Release Notes</strong>",
    "With this version the page no longer jumps while you type on an iPhone, answers on a computer are as wide as the message box, interactive panels stand still while you change numbers, and stopping an answer works at once.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Phone keyboard: </strong>when you type on an iPhone, the page no longer jumps as the keyboard comes up or goes away. The message box, search, projects, settings, extensions, questions about a photo and the small windows all work the same way now.</li><li><strong>Search on a phone: </strong>the field for searching chats and projects is at the top, so the keyboard no longer pushes the results away. The search field of the model menu is no longer pushed off the screen either.</li><li><strong>Projects: </strong>a chat you find and open while the projects page is open is no longer hidden behind it. When you make a project the button no longer jumps, and after typing the name you can press the Done key (✓) on the keyboard to create it; when you choose an icon, the icons no longer cover the colors.</li><li><strong>Side menu: </strong>on a phone it now appears in one piece, not in two steps.</li><li><strong>Wider answers: </strong>on a computer or tablet the text, panels, charts, tables and code of an answer are as wide as the message box, about 20% wider than before, and line up with it.</li><li><strong>Charts: </strong>the newer charts fill the width of the answer with text of the same size, and no longer show extra frames.</li><li><strong>Steadier panels: </strong>when you move a slider or press plus or minus, what is below no longer jumps up and down; the button you are pressing stays where it is, so pressing quickly no longer hits the words beside it. Fields no longer get an outline when you click into them, and a semicolon that sometimes appeared is gone.</li><li><strong>Photos in panels: </strong>on a computer photos are about 25% lower, so it is easier to see what is below. When there are several, you can go through them one by one with arrows. A photo’s name is no longer repeated when it is the same as the title.</li><li><strong>Stopping an answer: </strong>after you press Stop, the text and the button stop at once, with about 98% less waiting, also while a message is still being prepared.</li><li><strong>Opening Noureon: </strong>when the storage of your device does not respond, Noureon tries again by itself and no longer stays on “Preparing workspace”; if it really cannot be read, it tells you what to do.</li><li><strong>Button to the end of the chat: </strong>on a computer it is now exactly in the middle.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing to do; this version has no database update.</li><li>Panels and charts in earlier conversations get the new width and the fixes too.</li><li>The keyboard fixes were tested mainly in Chrome on an iPhone; nothing changes on Android.</li><li>The percentages are results of simulated tests on a computer before the release; what you see depends on the device and the network.</li></ul>"
  ],
  "20.4.2": [
    "<strong>Noureon 20.4.2 Release Notes</strong>",
    "This version sends messages and begins answers faster, makes answers smoother to follow on a phone, and fixes problems with the message box and the photos in panels.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Faster sending: </strong>after you press Send, saving the message, looking in the memory and judging which features are needed now happen at the same time. From the press until the server has the message, the first message of a new chat takes about 62% less time and each one after it about 51% less.</li><li><strong>Answers begin sooner: </strong>for questions that need no interactive panel, the first word appears in about 71% to 76% less time, and a panel nobody needs is no longer put in. The model reads how panels are made only when it wants to make one.</li><li><strong>Less waiting on the server: </strong>what is read before an answer begins, such as the memory and the connectors, is read at the same time and no longer one after the other.</li><li><strong>Smoother answers: </strong>while an answer is being written, a phone is busy for about 36% less time and stutters about 65% less often.</li><li><strong>Sync: </strong>every save used to upload all conversations and projects again; this is fixed, and only what changed is sent.</li><li><strong>Judgement model: </strong>it may take up to 1.5 seconds (1 second before), so it runs out of time less often.</li><li><strong>Message box: </strong>on an iPhone with the keyboard open, the cursor no longer drops below the text.</li><li><strong>Photos in panels: </strong>the large photo no longer jumps in size when you switch between photos of different proportions. Photos in earlier conversations that were not found, or are still the logo of a website, are looked for once more when you open them.</li><li><strong>Options in panels: </strong>on a phone, no outline appears around what you tap.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing to do; this version has no database update.</li><li>An answer that needs a panel first reads how panels are made, so it may begin a little later.</li><li>The percentages are results of tests before the release: sending and display were tested on a computer simulating a phone, the first word with DeepSeek V4.1 Flash. What you see depends on the device, the model and the network.</li></ul>"
  ],
  "20.4.1": [
    "<strong>Noureon 20.4.1 Release Notes</strong>",
    "This version chooses the photos in panels more accurately and finds them faster, and fixes problems with search and memory.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Better photos: </strong>different sights no longer show the same logo of a website. Photos are looked at before they are shown: by the judgement model when its key is set, otherwise by the model of the answer if it can see pictures; when none fits, none is shown. In a test of 15 kinds of photos, the judgement model chose the right one every time. Repeated photos in earlier conversations are looked for again when you open them.</li><li><strong>Photos are found faster: </strong>when several are needed at once, they no longer wait for each other. When a website is slow to answer, the wait is about 60% shorter; when all of them are fast, it is about the same.</li><li><strong>Photos of options can be enlarged: </strong>where you choose something, tap the photo to enlarge it and the words beside it to choose.</li><li><strong>Web search: </strong>models that think first, such as DeepSeek, sometimes gave no search words; this is fixed, and working out the search words takes about 45% less time.</li><li><strong>Dates in memory: </strong>something like “I am moving next month” is now remembered with the real year and month, so it does not become wrong later. What was remembered before is not changed automatically. Updating the memory also takes about 35% less time.</li><li><strong>Repairing panels: </strong>when an interactive panel does not work and the model puts it right by itself, the wait is about 62% shorter.</li><li><strong>Help Center and Privacy Policy: </strong>they now say which model chooses the photos and what is sent to it.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing to do; this version has no database update.</li><li>Choosing photos uses your own key and a small amount of usage of the judgement model or the model of the answer.</li><li>The percentages are results of tests before the release; search, memory and repairing panels were tested with DeepSeek V4.1 Flash. What you see depends on the model, the websites and the network.</li></ul>"
  ],
  "20.4.0": [
    "<strong>Noureon 20.4.0 Release Notes</strong>",
    "With this version an answer can hold interactive panels and photos, there are new charts, and you can add files while a reply is still being written.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Interactive panels: </strong>ask about splitting a bill, comparing things, a trip or a quiz, and the answer can hold a panel you can use right there. The numbers and options you set stay with the conversation, on your other devices too, and when you go on asking, the model knows what the panel shows. A conversation you share keeps them as you set them, and a panel that does not work is put right by the model once, by itself.</li><li><strong>Photos in panels: </strong>with a Tavily or TinyFish key set, a panel can show photos from the web. Open one to enlarge it, swipe to the next, download it, go to the page it comes from, or ask about it right there.</li><li><strong>Visual replies: </strong>in Settings → Personalization choose “Default” or “Concise”. “Concise” keeps mostly to text.</li><li><strong>New charts: </strong>19 new ways to show data, such as changes in rank, a calendar, a tile map, a timeline and survey answers side by side. The charts you know can show several sets of values and values below zero, long labels are no longer cut off, and the colors follow your accent color.</li><li><strong>Growing as they are written: </strong>panels, charts and tables appear bit by bit with the answer instead of only when everything is written.</li><li><strong>A faster browser agent: </strong>the screen appears in about 64% less time, and you see the result of a click about 17% sooner. Typing no longer loses letters, and a browser opens and closes faster.</li><li><strong>Looking at pictures and videos: </strong>uploaded pictures, GIFs, videos and pictures the model made now open in one and the same view. Share and download at the upper right, and ask about it, or say how a picture should change, right below. A computer with a camera can take photos too.</li><li><strong>Add files while a reply is being written: </strong>with “Steer” you can now add pictures, videos, other files or a quote, as many as you like, without stopping the reply. The same goes for a question under an enlarged photo, which follows your choice of Steer, Queue or Send now. Long text is no longer cut short, and text you sent this way no longer comes back in the message box when you change conversations.</li><li><strong>GIFs and videos are seen more fully: </strong>models that see pictures now see every frame of a GIF, not only the first. A model that cannot watch videos takes frames of them by itself and decides how many; there is no longer a limit on their number.</li><li><strong>Help Center and policies: </strong>they now explain interactive panels and photos, including where the search words for a photo go.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done. This version has one database update, which is made for you.</li><li>With Tavily, each photo uses one search of your quota, up to 6 per answer.</li><li>Frames of GIFs and videos are sent to the model as pictures: the more frames, the more usage.</li><li>The percentages come from tests before the release; what you see depends on the site and the network.</li></ul>"
  ],
  "20.3.0": [
    "<strong>Noureon 20.3.0 Release Notes</strong>",
    "This version makes the browser agent faster and easier to handle, and shortens the wait when Noureon opens.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>A faster browser agent: </strong>looking at a page takes about 60% less time, and a page with an ad or a file that never finishes loading opens in about 78% less time. The model can plan several steps at once, such as opening three pages in a row, or filling in a form and sending it.</li><li><strong>The browser when you ask for it: </strong>with the browser agent on, “open this site” or “use the browser” opens the browser first instead of starting with a web search.</li><li><strong>No restart in another conversation: </strong>a browser that is open in another conversation but not being used simply moves over; you are only asked when it is still being used. Closing the browser no longer makes you wait.</li><li><strong>New ways to handle it: </strong>the pill, the card and the big screen follow each other step by step. On a computer you can drag the width of the big screen; on a phone, swiping down or going back returns to the card.</li><li><strong>Order of follow-ups: </strong>what you add while the model is working now stands above the final answer.</li><li><strong>Noureon opens faster: </strong>when you come back after a while, the wait is about 23% to 40% shorter. A new version is prepared in the background, so about 92% fewer files have to be downloaded the next time you open it. The loading screen has a progress bar.</li><li><strong>Other fixes: </strong>“Preparing the files” no longer appears when there are no files, and the settings page of the browser agent opens and closes more smoothly.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li><li>The percentages come from tests before the release; what you see depends on the site, the model and the network.</li></ul>"
  ],
  "20.2.2": [
    "<strong>Noureon 20.2.2 Release Notes</strong>",
    "In this version you decide how long the browser agent keeps your logins.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Logins are kept: </strong>they are no longer cleared after 14 days. To be logged out automatically, choose 1 month, 3 months, 6 months or 1 year in Settings → Browser agent.</li><li><strong>Turning off “Stay logged in”: </strong>you are asked first, and the login information kept is deleted only after you confirm. The passwords in your vault stay.</li><li><strong>Deleting the login state: </strong>fixed a problem where it was saved again when a browser was still open.</li><li><strong>Privacy policy: </strong>updated for how long logins are kept. The browser agent now connects to websites directly from our server and no longer through Cloudflare’s network.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done. Because the address of the connection changed, some sites may ask you to log in again in the browser agent.</li></ul>"
  ],
  "20.2.1": [
    "<strong>Noureon 20.2.1 Release Notes</strong>",
    "This version adjusts the invite codes of the browser agent and corrects the privacy policy.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Invite codes: </strong>“My invite codes” shows who used a code, with the email partly hidden. When a code cannot be redeemed, the reason is now given in the language of the interface.</li><li><strong>Access: </strong>access to the browser agent that is abused can be taken back by the people who run Noureon. After that you can still see and delete the passwords and the login state you kept, in the settings.</li><li><strong>Privacy policy corrected: </strong>the traffic of the browser agent to websites goes through Cloudflare’s network, so websites see an address of Cloudflare; the policy said an address of our server. What the app does has not changed.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.2.0": [
    "<strong>Noureon 20.2.0 Release Notes</strong>",
    "This version lets more models work with videos, and improves interrupted replies, offline use, backups and syncing between devices.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Videos: </strong>models that can watch a video watch it directly; models that only see pictures now take frames from it by themselves and can enlarge a detail, and you can say which part to look at. A model that supports neither cannot be given a video, and you are told why.</li><li><strong>Larger attachments: </strong>with the models of OpenCode Go and NVIDIA you can attach larger files than before.</li><li><strong>Interrupted replies: </strong>when a reply is cut off, what was already written is kept and one small line says why; error messages now have the same simple style.</li><li><strong>Offline: </strong>without a connection a message is not sent, and its text stays in the message box.</li><li><strong>Several devices: </strong>API keys added on different devices are all kept and no longer overwrite each other.</li><li><strong>Backups: </strong>when exporting you can keep the original pictures or compress them; an import first checks that the whole backup can be read, and only then replaces your data.</li><li><strong>Loading: </strong>less is downloaded the first time you open Noureon, and a new version no longer asks you to reload.</li><li><strong>Chats: </strong>archiving the open chat now starts a new one.</li><li><strong>Models: </strong>Laguna S 2.1, which is no longer offered by OpenRouter, has been removed.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done. Old chats that use Laguna S 2.1 move to Nemotron 3 Ultra, which is also free.</li></ul>"
  ],
  "20.1.3": [
    "<strong>Noureon 20.1.3 Release Notes</strong>",
    "This version updates the model list.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>OpenCode Go: </strong>the list is now the current 32 models. New: GLM-5.3 Fast, Kimi K3.1 Pro Fast, GLM-5.4, Step 5, Qwen4 Max, MiniMax M4, Kimi K3.2 Flash, DeepSeek V4.1 Flash 1214 Fast, LongCat 2.5, Muse Ember 1.1, Hy4 Flash and Beam Contributor (a test model); the models that left the service are gone.</li><li><strong>Newer models: </strong>Gemini Helium (in place of Gemini 4 Hydrogen, also for tidying the memory and speech to text), Claude Opus 5.6, Claude Sonnet 5.6, GPT-6.3 Astra, GLM 5.4, MiniMax M4, DeepSeek V4.1 Flash 1214, Grok 4.7 and Step 5.</li><li><strong>Images: </strong>Nano Banana 3 takes over and can make pictures with a transparent background; FLUX 3.1 Image takes over, with 2.5K and 3.5K quality as well.</li><li><strong>Judgement models: </strong>now Jev 1.16 and Gemini Decision 2. Jev 1.16 is better at seeing that you ask for the browser agent.</li><li><strong>Removed: </strong>Crouton Alpha and NVIDIA's Mistral Large 4.</li><li><strong>Video: </strong>Claude and Grok 4.7 take no video, so it is no longer sent to them as it is.</li><li><strong>Privacy policy corrected: </strong>besides your message, the judgement model reads short excerpts of up to six earlier messages; the policy said two. What the app does has not changed.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update. Old chats and settings move to the matching new model; where there is none, to the default model.</li></ul>"
  ],
  "20.1.2": [
    "<strong>Noureon 20.1.2 Release Notes</strong>",
    "This version fixes the list of tabs after the browser agent closes one.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Browser agent: </strong>closing a tab now answers only when the tab is really gone from the list; before, the list asked for right after could still hold the tab that was just closed, and the model would act on a tab that was already closed.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.1.1": [
    "<strong>Noureon 20.1.1 Release Notes</strong>",
    "This version fixes a set of edge-case errors and makes the search of the memory faster.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Server: </strong>a request address that cannot be read no longer stops the server process; a request whose body is JSON but not an object now gets 400, not 500; the last event of a streamed reply is no longer dropped when no line break follows it, and events written with no space after the colon are read.</li><li><strong>Search: </strong>a keyword of a natural-language search with symbols such as C++ or brackets no longer makes the whole search fail, and every keyword is highlighted in the results.</li><li><strong>Dates: </strong>the “today” the model is told is now the date where the person is (it was the UTC date, a day behind in Taipei before 8 in the morning); a message whose date cannot be read is no longer a year called NaN in the time analysis, and “Deleted on” no longer shows NaN.</li><li><strong>Titles: </strong>a conversation title is no longer cut in the middle of an emoji.</li><li><strong>Memory: </strong>when a memory note is rewritten by an update and the expiry date the model gives is not a date, the note no longer expires at once; the note prefetch for each message is about 10 times faster, and the history index updates and searches 5 to 8 times faster.</li><li><strong>Files: </strong>a spreadsheet formula that refers to a range the size of a whole sheet no longer freezes the page, and MIN and MAX work on very long ranges.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.1.0": [
    "<strong>Noureon 20.1.0 Release Notes</strong>",
    "This version updates the model list and removes the OpenAI provider.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>New models: </strong>OpenRouter gets Qwen4 Max, GPT-6.2 Sol, GPT-6.2 Astra and Gemini 4 Neon; NVIDIA gets Kimi K3.1 Pro; Gemini gets Gemini 4 Neon.</li><li><strong>Removed models: </strong>Gemini 4 Argon, Gemini 3.5 Flash Lite and NVIDIA's DeepSeek V4.1 Flash are gone; old chats and settings move to the matching new model by themselves.</li><li><strong>OpenAI provider removed: </strong>OpenAI's own models, the key field, its web search and its speech-to-text option are gone; chats that used an OpenAI model now use the same model on OpenRouter.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update. To use OpenAI models, use an OpenRouter key.</li></ul>"
  ],
  "20.0.7": [
    "<strong>Noureon 20.0.7 Release Notes</strong>",
    "This version fixes the shape of the browser agent card opened from its “Done” tag.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Screen: </strong>after the card is opened from the “Done” tag, the last picture keeps its own shape instead of being cropped or barred by the default shape of the card.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.6": [
    "<strong>Noureon 20.0.6 Release Notes</strong>",
    "This version fixes the screen of the browser agent after a task again.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Screen: </strong>the last picture on the card after a task is done is now always shown whole; when its shape differs from the card it gets bars at the sides instead of being cropped.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.5": [
    "<strong>Noureon 20.0.5 Release Notes</strong>",
    "This version makes the browser agent understand you better and lets you look at a saved login.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Switching it on: </strong>the decision whether to use a browser now looks at the few messages before yours, so a short message such as “look at Twitter” right after you asked the AI to log in also switches the browser agent on.</li><li><strong>Connected site accounts: </strong>open an account to see its user name at once; the password shows only after you confirm with the six-digit code or your passkey, and hides again after 30 seconds.</li><li><strong>Screen: </strong>the buttons of an invite code go to the next line on a narrow screen instead of running off it.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.4": [
    "<strong>Noureon 20.0.4 Release Notes</strong>",
    "This version fixes two problems of the browser agent.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Switching it on: </strong>when you say something short and plain like “use the browser” or “open the browser”, the browser agent is now always switched on, instead of being skipped because the judging model thought it was not clear enough, so the AI no longer keeps answering with searches.</li><li><strong>Screen: </strong>after a task is done, the last picture on the card keeps its own shape instead of having its sides cropped.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.3": [
    "<strong>Noureon 20.0.3 Release Notes</strong>",
    "This version fixes one problem when you take over the browser agent.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Taking over: </strong>when you took over the browser and pressed the eye to show what you type, the AI looking at the page at that moment turned the text back into dots. While you hold the browser the AI now looks at nothing, so the eye stays open until you give the browser back.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.2": [
    "<strong>Noureon 20.0.2 Release Notes</strong>",
    "This version adjusts how the browser agent signs in, hands over and asks you questions.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Signing in: </strong>some sites ask for the user name on one page and the password on the next. You now type them once, and the AI uses what you gave on the next page instead of asking a second time.</li><li><strong>Taking over: </strong>after you press Done in the hand-over panel in the conversation, the browser goes back to the AI by itself, so there is no second press on Give back.</li><li><strong>Questions: </strong>when the AI asks you something, there is now an Other… where you can write what you want to say; the AI takes it as your answer.</li><li><strong>Messages and screen: </strong>the Browser agent chip is shown in the bubble of the message you send; the copy buttons of the invite codes no longer change their width when pressed.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.1": [
    "<strong>Noureon 20.0.1 Release Notes</strong>",
    "This version adjusts the message box and the settings of the browser agent.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Message box: </strong>while the browser agent is on, a Browser agent chip stands above the box, and its cross turns it off. Switching it no longer shows a notice in the corner, and the menu closes after you choose an option in it.</li><li><strong>Settings list: </strong>every part of the settings list on a computer has an icon in front.</li><li><strong>Browser agent settings: </strong>the connected site accounts are listed on a page you open, so the page is shorter; deleting a password is done by one press and no longer says what was deleted, and deleting the login state says nothing either; the icon of a site account is the site's own icon, a default one only when the site has none, and it no longer flashes when the page is drawn again.</li><li><strong>Invite codes: </strong>every invite code in the settings can be copied as a link; a friend who opens it and signs in lands on the redeem page with the code already filled in.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "20.0.0": [
    "<strong>Noureon 20.0.0 Release Notes</strong>",
    "This version adds the browser agent: the model can work a cloud browser, you see its screen in the conversation, and you can take over at any time.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Browser agent: </strong>the model opens pages in a cloud browser, clicks, types, scrolls, reads pages, and downloads and uploads files. The conversation has a live screen, which can be enlarged into a big panel on a computer, and a circle on the screen marks where the model is looking or working.</li><li><strong>Take over and hand back: </strong>press Take over at any time to work yourself (click, type, scroll, paste), and press Give back to the model to return it. If the screen drops while you hold it, the last picture stays and it reconnects by itself.</li><li><strong>Logins and privacy: </strong>the user names and passwords in the vault are never given to the model; codes and payment details are typed only by you; password fields show as dots on the screen, and while you hold the browser the eye shows what you type for a moment. The login state is kept encrypted for 14 days and can be deleted in the settings, or a chosen site can be logged out.</li><li><strong>Replies: </strong>a message added while a reply is running is seen by the model after its next round of tool answers; stopping a reply no longer waits for a slow browser step; when a page has no readable text, it is read with the reply's own browser instead.</li><li><strong>Protection of the keys on this device: </strong>the lock button in the header and the unlock dialog are gone. When the keys are locked and one is needed, no message is sent and a text notice tells you to unlock them in Settings › Security and sign-in.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done. This version has a database update (tables used by the browser agent are added); existing data is not affected.</li></ul>"
  ],
  "19.10.1": [
    "<strong>Noureon 19.10.1 Release Notes</strong>",
    "This version lets the Vercel connector log in.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Vercel connector: </strong>the \"Under review\" mark is gone, and Vercel can be connected from the Connectors page of Extensions. Vercel's login now accepts an app that identifies itself with a metadata document, and Noureon's document now names an icon under 100 KB, as Vercel limits the size of the icon.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "19.10.0": [
    "<strong>Noureon 19.10.0 Release Notes</strong>",
    "This version removes voice input, fixes the background showing when the sidebar is dragged on a phone, and replaces one card on the home page with conversation sharing.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Voice input removed: </strong>the microphone button in the message box and in chat search, the voice input shortcut and the explanation shown on first use are gone, on phones and computers alike. On an iPhone, the browser's built-in speech recognition works only once per page; after that the whole page's microphone receives only silence. This is a problem of the browser itself, and even a blank web page cannot avoid it. Speech to text for attached recordings and videos is not affected.</li><li><strong>Sidebar on phones: </strong>when the sidebar is dragged past its edge, the part that shows keeps the sidebar's colour instead of the screen behind it.</li><li><strong>Home page: </strong>the voice input card under \"And more\" is replaced by conversation sharing.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li><li>A custom key for the voice input shortcut is ignored; other shortcuts are not affected.</li></ul>"
  ],
  "19.9.0": [
    "<strong>Noureon 19.9.0 Release Notes</strong>",
    "This version redesigns the \"+\" panel on phones and every panel that rises from the bottom, turns the function icons into vector icons, gives the forgotten-password pages a new layout, and sends a security notice when a password reset is completed.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>The \"+\" panel on phones: </strong>the \"+\" now opens a panel that rises from the bottom. The first row is Camera, Photos and Files; below it come Google Drive, Search, Model Council, Deep Research, Learning and Design. The picture settings (aspect ratio, resolution, advanced settings) and Design are pages inside the same panel. How a file is made is now automatic: Advanced mode is used when the model supports it and Standard otherwise, so there is nothing to choose, and \"How new chats make files\" has been removed from Settings.</li><li><strong>Panels from the bottom: </strong>the \"+\" panel, the sources panel and \"Add a source\" in a project now share one way of moving: the card floats, the gaps at its edges close as it is pulled up, and pulling it down closes it. The content scrolls at every height, and going back a page keeps the panel as tall as it was pulled.</li><li><strong>Function icons: </strong>Camera, Photos, Files, Search, Model Council, Learning and Deep Research change from pictures to vector icons that follow the theme colour.</li><li><strong>Message row: </strong>on phones the voice input moves to the left of the send button, and the arrows at the right of the model and thinking buttons are gone.</li><li><strong>Forgotten password: </strong>the forgotten-password and reset-password pages have a plain black-and-white layout in the light and the dark theme. When the new password is set, a \"login password was changed\" mail is sent with the time, device, IP address and approximate place.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li></ul>"
  ],
  "19.8.0": [
    "<strong>Noureon 19.8.0 Release Notes</strong>",
    "This version updates the model list, lets the person choose the provider and the model of the judgement model in Settings → Model Management, and adds status dots to the Security and sign-in page.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Model updates: </strong>on OpenRouter, Gemini 3.8 Flash becomes Gemini 4 Hydrogen, Claude Fable 5.1 becomes 5.2, and Gemini 4 Carbon is added; the Google Gemini provider likewise changes to Gemini 4 Hydrogen and adds Gemini 4 Carbon; OpenCode Go adds Hy4 and LongCat 2.5 Free and drops MiMo V2.5 and V2.5 Pro; NVIDIA drops GLM-5.3. Settings and conversations that use these models move to the matching new one (MiMo V2.5 to V2.6 Flash, V2.5 Pro to V2.6 Pro, NVIDIA's GLM-5.3 to GLM-5.3 Flash).</li><li><strong>The judgement model has a provider and a model to choose: </strong>the small model that decides, while a message is sent, whether it needs a web search, a file, a chart or a command tool can now be chosen in Settings → Model Management: first the provider (OpenRouter or Google Gemini), then the model (Jev 1.14 or Gemini Decision 1). The choice follows the account, and the default is still Jev 1.14. The key of the chosen provider is used; with no key, a slow answer or a failure, the built-in keyword lists decide.</li><li><strong>Security and sign-in page: </strong>each row has a status dot (green for set up, amber for needing to prove again, red for not set up), and \"Cloud sync\" is renamed \"Sync password\".</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done, and this version has no database update.</li><li>Claude Fable 5.2 does not take video: a video is turned into another form before it is given to it.</li><li>What the judgement model receives, and from whom, is updated in the Privacy Policy.</li></ul>"
  ],
  "19.7.0": [
    "<strong>Noureon 19.7.0 Release Notes</strong>",
    "This version adds a Security and sign-in page that protects the account and the API keys with passkeys and an authenticator app, ends the old recovery of the sync password by Email, enforces the Content-Security-Policy on every address, and fixes settings pages that were blank on a phone.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Security and sign-in page: </strong>the login password, the cloud sync password, passkeys, the authenticator app and the signed-in devices are together on a new page; a device can be signed out on its own, or all of them at once; adding or removing a sign-in method, a passkey or an authenticator sends a notice mail that names the device, the place and the IP.</li><li><strong>Passkeys and authenticator: </strong>a passkey can unlock the sync vault and can recover a forgotten sync password; with no passkey you can only start over. For an account with an authenticator, important changes ask for the six digits first; a dangerous action of one kind is confirmed once in 10 minutes.</li><li><strong>Sync vault, new version: </strong>the sync password now wraps one fixed data key, so changing the sync password re-encrypts nothing and leaves the registered passkeys alone.</li><li><strong>Recovery by Email ended: </strong>the copy of the sync password that the server kept and that could be recovered by Email is switched off and deleted; to be able to recover, register a passkey.</li><li><strong>Protection of API keys: </strong>the API keys kept in the browser are encrypted by default with a key that belongs to this device and cannot be exported, and the unlock of the sync vault is remembered. The advanced \"Protect the keys on this device\" locks them with a passkey instead, and asks to unlock the first time a key is needed. The server derives a key of its own for each person, a provider's error text no longer carries a key, and the keys page reminds about spending limits.</li><li><strong>Web security: </strong>the Content-Security-Policy is enforced on every address; HTML previews run in a sandbox on a separate domain; SVG pictures are always shown through data: addresses.</li><li><strong>Settings on a phone: </strong>the Security, Model management and Privacy pages open one card at a time, each with a back arrow; pages that were blank when opened or tapped (the protection of keys on this device, speech to text, the login password of a local account) are fixed; ticks now use the same switch as the other settings; the settings close with a smoother animation, and a \"Reduce motion\" setting is added.<li><strong>Across devices and steadier: </strong>the switch and the days of Protect the keys on this device follow the account, and other devices catch up once they unlock; the warning that a model needs an API key and the shut message box no longer flash when the page opens; when a reply is finished by the server with the page closed, the conversation is still named, and titles and search keywords are made by the model you chose; deep research keeps its keys for 3 hours; the personal data panel can be closed again on a phone.</li></li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>This version includes database and server updates.</li><li>For an account that already has a sync password, the vault is upgraded the first time it is unlocked; the key stays the same and nothing is re-encrypted.</li><li>An account that has no passkey yet should add one in Security and sign-in, otherwise a forgotten sync password cannot be recovered.</li><li>When the browser's data is cleared, the key that belongs to this device goes too, and the API keys kept on the device cannot be read: type them again, or take them back from cloud sync.</li></ul>"
  ],
  "19.6.0": [
    "<strong>Noureon 19.6.0 Release Notes</strong>",
    "This version makes Noureon start faster and use less memory, and improves animation, picture loading, the trash, replies across devices and export.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Faster start, less memory: </strong>past chats load only when needed, and larger features such as charts, formulas and avatar cropping load the first time you use them. Measured on a real cloud account (desktop): memory at rest is about 57% lower, the memory peak after loading is about 80% lower, the first screen shows about 30% sooner, and the code loaded at startup is about 28% smaller.</li><li><strong>Motion and feedback: </strong>buttons and panels move more consistently, presses respond more crisply, panels follow your finger when dragged, every icon button shows a tip when the mouse rests on it, and keyboard actions no longer play an animation.</li><li><strong>Pictures and lists: </strong>a picture keeps its real size while it loads, so the screen no longer jumps; the sidebar history loads a page at a time.</li><li><strong>Trash and settings: </strong>while a delete, restore or empty is working, the button shows a turning ring and the same action cannot be started twice; on a phone, opening settings while the page is still loading no longer throws you back to the list.</li><li><strong>Across devices and replies: </strong>a reply started on another device can be followed here, and pressing stop on another device stops it quickly; after “scroll to bottom” is pressed, the chat keeps following the new text.</li><li><strong>Sign-in and export: </strong>a signed-in account no longer sees the “please sign in” notice; on a phone, a finished export needs one tap to open the share or save sheet, and falls back to a download if sharing is refused; subscribing and unsubscribing in the Nouras store responds at once.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>Nothing needs to be done. The first time you open the app after updating, it takes about 2 seconds longer to get ready; after that it is back to normal.</li></ul>"
  ],
  "19.5.0": [
    "<strong>Noureon 19.5.0 Release Notes</strong>",
    "This version adds shared projects: a project can invite up to 100 people by link or email, who use the project's chats, files, instructions and memory according to their role. It also adds preview and download for project sources, branching from a chat, and one-direction finger scrolling in the spreadsheet preview.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Shared projects:</strong> choose \"Share project\" in a project's menu and invite up to 100 people by link or email (sent from the official address, at most 20 an hour), each as an \"Editor\" or a \"Chat member\". Once shared, the memory of the project is fixed to the project memory and members can read every chat, file and memory note in it; editors can change the instructions and add or remove sources, chat members can only chat. The owner can change roles, make a new link (the old links stop working) and remove members. The members' pictures are at the top right of the project page, and it updates live.</li><li><strong>Other people's chats and branches:</strong> members can read the chats of others (read-only) and can branch any reply into a new chat of their own (copied up to that reply, the original is unchanged); branches are marked in the list and in the sidebar.</li><li><strong>Removing and leaving:</strong> when the owner removes a member the owner chooses whether the project keeps a copy of their chats, and may also delete the files they added; a removed person sees a notice page, and the chats they wrote go back to their own history. A member who leaves can move their chats into a project of their own.</li><li><strong>Preview and download of sources:</strong> in the project page, the right-hand panel and the sheet of sources on a phone, every file opens in a preview (text, PDF, Word, Excel, PowerPoint, pictures, videos) and has a download button; project files the model read in a reply are counted in the sources of that reply.</li><li><strong>Faster and steadier opening:</strong> a shared project opens at once with the chats and files it had last time, and projects that are not open are kept up to date in the background; an original that was never uploaded to the cloud is sent automatically from a device that still has it.</li><li><strong>Other fixes:</strong> a finger moves the spreadsheet preview in one direction at a time; a tapped source row no longer keeps a selection box; the preview of a chat in the list no longer sometimes shows the process record as JSON.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>This update includes 12 database migrations (new tables and functions for shared projects, no change to existing data) and the server has to be deployed again (new routes to read a shared project, get its files and upload). Older pages ignore the new fields and keep working. When a project is shared, the public links that shared its chats stop working.</li></ul>"
  ],
  "19.4.0": [
    "<strong>Noureon 19.4.0 Release Notes</strong>",
    "This version moves the image models to GPT Image 2.6, which can make GIFs and SVGs, adds frame-by-frame editing, grid editing and playback speed for GIFs, and lets the text models of every provider draw SVGs and change them from your marks.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>GPT Image 2.6:</strong> The image models of OpenAI and OpenRouter are now GPT Image 2.6, with GIF (2 to 16 frames, 20 to 2000 ms per frame, size automatic by default) and SVG; saying \"make it a GIF\", \"give me an SVG\", \"8 frames\" or \"200 ms per frame\" in the message applies them too. Pictures at a time: up to 10 for a GIF, 1 for an SVG made by the image model itself. OpenRouter cannot make a GIF from a picture.</li><li><strong>Editing a GIF:</strong> The editor shows a GIF frame by frame; each frame has its own marks and history, only the marked frames are edited and the others are left alone. The grid button in the top-right corner of the picture lays all the frames out in one picture to mark on; the model changes it once, the grid is cut up again and only the places that really changed are put back, so the change is the same in every frame. The speed button sets the time of the new GIF. It works with any model that edits pictures and runs on the server, so it finishes even if you close the page.</li><li><strong>GIF speed and download:</strong> A GIF card and its preview have a speed menu in the top-right corner (0.25×, 0.5×, 0.75×, 1×, 1.25×, 1.5×, 2×); with a speed chosen, Download and Share give a GIF with the frame times changed and the pictures untouched.</li><li><strong>SVG:</strong> When you ask for a vector picture, the text models of OpenAI, OpenRouter, Gemini, NVIDIA and OpenCode Go all show it as a picture card, and you can ask for several at once (up to 10). Every SVG is as big as a picture; the button in the top-right corner of the card switches between the picture and its code, and the code can be copied or downloaded as a file.</li><li><strong>Changing an SVG:</strong> A text model that looks at pictures, and GPT Image 2.6, can change an SVG you mark in the editor: the model writes a new SVG from the code and your marks. A model that does not look at pictures does not show Edit.</li><li><strong>Fixes:</strong> Download and Share of pictures did nothing on the live site; saving a picture on an iPhone now goes through the share sheet; the number on a picture lines up with the Edit button; the brush size preview matches what is drawn; the size control and the strip of frames of the editor on a computer are centered.</li></ul>",
    "<strong>Compatibility</strong>",
    "<ul><li>No data format changes: pictures, GIFs and SVGs you already have show as before. Editing a GIF and the SVGs of the text models of other providers run on the server and need the server to be updated too; until it is, the page does them itself (and they stop if the page is closed).</li></ul>"
  ],
  "19.3.0": [
    "<strong>Noureon 19.3.0 Release Notes</strong>",
    "This version redoes the navigation on a computer (an icon rail beside a panel), adds \"Keyboard shortcuts\" to the settings, improves the layout and the way back of the project pages and project chats, lets you have your own categories for the memory, and fixes several display and account problems.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Navigation on a computer:</strong> a rail of icons at the left (Home, Extensions; the account menu has Settings, the personal dashboard and Log out; the usage rings are above the picture), and beside it the panel (new chat, search, projects, history). The panel can be docked or open only while the pointer is on it (Settings → Personalization → Side panel, or the button on the panel, Ctrl+Shift+S): docked it is the flat side of the page, on hover it is a card that floats over the page, and the icon of the button differs too. The Extensions and the settings are full pages whose lists are the panel; the list of the settings is in groups and has a search (it finds the names of settings only); Ctrl+, opens the settings; the new chat is under the search; from 768 to 1023 px wide the panel lies over the page; a phone is as it was. The old buttons of the top bar no longer flash while the app starts.</li><li><strong>Keyboard shortcuts:</strong> Settings → Keyboard shortcuts (computer only) lists every shortcut in three groups (message box, chat, navigation) and the fixed keys; each one can be switched off or changed (click its keys, then press the new ones); a key that is taken, kept by the browser or used for editing text says why, and the first keys can be restored. The choice is kept in the settings and follows your account to other devices; the existing Ctrl+Shift+S, Ctrl+, and Ctrl+Shift+D are in the list, with new ones to focus the message box, attach a file, start a new chat, search chats, go back to the chat, open Extensions and show the shortcuts.</li><li><strong>Projects:</strong> the box of a project page is the chat's own box (files, model, tools, voice); the header of a project chat shows the project's name and only the arrow goes back to the project; the way back is the same on a phone and on a computer; on a computer the back arrow is in the same place in the three project views; choosing a project or a project chat in the menu shuts the menu; small fixes to the memory scope, the empty chat and the spacing of the search.</li><li><strong>Memory:</strong> the categories of the notes are your own (add, rename, remove, move a note); they are kept in the settings of the memory and follow your account, and the model and the tidying use your categories; the page of the notes is quieter, with black and white category chips and a fixed \"+\" at the right.</li><li><strong>Shared conversations and research reports:</strong> a shared conversation is drawn with the same markup as the app, so deep research reports, processes, file cards and formulas show; a research report is marked as such in the list of the sources of a project and to the model.</li><li><strong>Account:</strong> an account made with Google that sets a password is shown as having Email login; an Email that is registered already is told so instead of waiting for a mail that is never sent.</li><li><strong>Other fixes:</strong> the model search hides what does not fit; Escape closes the popovers; the attachment button folds; the settings tabs no longer stay marked; logout is asked in the page's own dialog; the depth button follows the slider; the projects in the chat menu open on a tap; the trash and cloud failures say why; on a phone the panels follow the seen area while you type.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration (the real database already has the account_has_password function); the server has to be redeployed (the memory tools use your categories). The new settings keyboardShortcuts and the memory categories are ignored by an older version and do not stop it from working."
  ],
  "19.2.2": [
    "<strong>Noureon 19.2.2 Release Notes</strong>",
    "This version lets a project have web addresses as sources, lets the report of a deep research be added to a project, fixes a few display problems in the project pages, and shortens the help texts of the projects.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Web address sources:</strong> \"Add a source\" in a project has \"Add a web address\"; paste the address, only its form is checked and nothing is fetched; the row shows the small icon of the site. Only the address is kept; the model reads the page when it needs it, through the web-page reading service you chose in Settings (Tavily or TinyFish), and nothing of the page is saved. The same when the server makes the reply and for council members.</li><li><strong>Research reports in a project:</strong> the menu of the report card and of the reader has \"Add to a project\"; after you pick the project the report (with its list of sources) is added as a Markdown file source. You are told when the project already has it, has no room for more sources, or the report is cut for being too long.</li><li><strong>Display fixes:</strong> the placeholder of the project's message box is no longer cut off when the project name is long; the row of tabs fades out at its end when it does not fit on a narrow screen; on a computer the title and the text of \"Add text\" no longer touch; in the attachment menu \"Image\" is renamed \"Photo library\" and \"Google Drive\" is added with its new icon, and signing in to Google lasts an hour without asking again.</li><li><strong>Shorter help texts:</strong> the hints of the projects, the sources, the speech-to-text settings and adding a report to a project are much shorter (five languages).</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration; the server has to be redeployed (the request has a new field for web address sources; an older server makes the page answer on its own)."
  ],
  "19.2.1": [
    "<strong>Noureon 19.2.1 Release Notes</strong>",
    "This version changes the attachment menu and spares you from signing in again every time you pick files from Google Drive.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Attachment menu:</strong> \"Image\" is renamed \"Photo library\"; \"Google Drive\" is new, and the files you pick from Drive are put in the message box like files chosen from your device. It appears only when the site has the keys for the Google picker, and when the model takes pictures or documents.</li><li><strong>Signing in to Google Drive:</strong> the token of the hour is kept in this tab, so reloading the page or moving between a conversation and a project no longer asks you to sign in; when it has run out, it is renewed silently with the Google account you used last time, without asking which account to use or for permission again. Adding a source to a project and attaching a file to a conversation share the same sign-in. A token that Google says is not valid is cleared, and the next time you sign in again. The sign-in stays in the browser of this device and is not synced across devices.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration and no rebuild of the server image."
  ],
  "19.2.0": [
    "<strong>Noureon 19.2.0 Release Notes</strong>",
    "This version adds projects (the former folders), makes videos, recordings and scanned PDFs searchable and viewable, adds speech to text, and lets models look at the videos of a regular conversation with tools.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Projects:</strong> folders become projects. A project can have instructions (carried by every conversation in it), up to 20 sources (text, files, photos, camera photo or video, Google Drive), a pin, and a memory that belongs to the project only. A file may be up to 30 MB and a project up to 200 MB in all. On a computer there is a projects section in the sidebar and a full projects page.</li><li><strong>The model looks into the project files by itself:</strong> the files of a project no longer go with the message; the model searches them with tools (keywords plus meaning), reads them, and looks at pictures, at a few seconds of a video, or at a page of a scanned PDF; the same when the server makes the reply after you close the page. For the search by meaning, turn on and agree to the vector search in Settings.</li><li><strong>Videos, recordings and scanned PDFs:</strong> a video is cut into pieces of 30 seconds, a recording into pieces of 60 seconds and a scanned PDF into one piece for each page, all searchable; the page and the server both use ffmpeg (the page downloads about 30 MB the first time it is needed).</li><li><strong>Speech to text (off by default):</strong> once you turn it on and agree in Settings → Model Management, what is said in recordings and videos is turned into text with times, a minute at a time, so that a model that cannot listen can read it. Use your own OpenRouter, OpenAI or Gemini key, or Whisper (no key needed; two sizes, small or base, and you can say which language is spoken). Silent pieces are not sent, and a repeating loop is cut down to one saying. When the server makes the reply it does this too, and it goes on after you close the page. The videos and recordings of a project are turned into text in the background, kept with the source and synced.</li><li><strong>Videos in a regular conversation:</strong> a model that sees pictures and calls tools but cannot take a whole video is told the length and the transcript, and looks at a few seconds of it, or searches for what is where, with tools; the members of a council do the same.</li></ul>",
    "<strong>Compatibility</strong>",
    "This version needs seven new database migrations (project instructions, pin, sources, memory scope, taking a project's notes away with the project, the vector search of projects, taking the transcript vectors away with the project), and the front end and the server must be updated together; the server image has to be rebuilt (it adds ffmpeg and Whisper small, about 300 MB more). Existing data is not affected."
  ],
  "19.1.0": [
    "<strong>Noureon 19.1.0 Release Notes</strong>",
    "This version adds conversation sharing with reports and review, adds the Pally and ether.fi connectors, and fixes deleting a conversation from the sidebar and the mobile menu doing nothing.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Sharing a conversation:</strong> choose \"Share\" in the menu of a conversation, pick \"Read only\" or \"Can continue\", choose whether your name is shown, and you get a link (starting with noureon.com/s/). Whoever has the link can read it without signing in; what is shared is the conversation as it is at that moment, and memory, a Noura's instructions and keys are not attached. \"Can continue\" lets a person who is signed in copy it into their own conversations, without changing yours. The page of a link asks search engines not to index it, and following a link on it sends no address along.</li><li><strong>Managing shares:</strong> \"Settings → Data management\" gets \"Shared items\", which lists your shares (up to 30) and lets you revoke a link or remove a record; conversations in the sidebar are tagged \"Shared\" or \"From a share\"; deleting a shared conversation asks first.</li><li><strong>Reports and review:</strong> readers can report a share from its page. A share reported by three different readers is paused, and whoever opens it is told it is under review; after review it can be restored or taken down. When a share is taken down, its sharer gets a mail and that conversation can no longer be shared; a takedown can also be taken back, and then the link works again and the sharer is mailed again.</li><li><strong>New connectors:</strong> Pally and ether.fi are added (both sign in with OAuth), with a new \"Finance\" group.</li><li><strong>Fixes:</strong> deleting a conversation from the sidebar and the mobile menu did nothing (since 19.0.0); sharing a file now sends only the file, with no title or text beside it.</li></ul>",
    "<strong>Compatibility</strong>",
    "This version needs five new database migrations (sharing, report review, under review and taken down, the queue of the takedown mails, undoing a takedown), and the front end and the server must be updated together; mails need the mail service to be set up on the server. Existing data is not affected."
  ],
  "19.0.2": [
    "<strong>Noureon 19.0.2 Release Notes</strong>",
    "This version adds NVIDIA's Mistral Large 4, adjusts the models of OpenCode Go, and puts a link for getting the key above every key in the settings.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>NVIDIA Mistral Large 4:</strong> NVIDIA's Mistral Large 4 is added (free). It reads pictures and calls tools; it does not read video, its thinking cannot be turned off, and the thinking has three levels: low, medium and high.</li><li><strong>OpenCode Go models:</strong> LongCat 2.5 Preview and Gemini 4 Argon Contributor, which are gone, are removed; Gemini 4 Argon takes its new id, and a conversation that had chosen an old model is moved to it and to LongCat 2.0. The hidden free test model Iceman Contributor Free is added; it handles text only, and the first time it is chosen a window says what a test model means.</li><li><strong>Links for the keys:</strong> in Settings → Model management and in the search settings, the key fields of Gemini, OpenRouter, NVIDIA, OpenCode Go, OpenAI and Tavily each have the address where the key is obtained above them.</li><li><strong>Sources panel:</strong> the tabs All, Web, Memory and Chats are fixed above the list, which scrolls under them, so the tabs can no longer be pulled with it, and the fade starts under the tabs; the tabs and the rows are smaller too.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration."
  ],
  "19.0.1": [
    "<strong>Noureon 19.0.1 Release Notes</strong>",
    "This version corrects the times in the step list, and makes the sources in the side panel the same as the ones under a reply.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Time of connectors:</strong> the row of each connector counts only the time it was running, no longer the other work in between or the time spent waiting for your answer, so the times of the rows no longer add up to more than the whole reply.</li><li><strong>Sources in the side panel:</strong> Sources, opened from the button at the top, now also lists the memory the newest reply used and the conversations it looked at, the same as the Sources button under a reply.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration."
  ],
  "19.0.0": [
    "<strong>Noureon 19.0.0 Release Notes</strong>",
    "This version replaces the memory with a memory of notes, and shows, for every reply, which memory it used and which past conversations it looked at.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>A memory of notes:</strong> the memory is a short list of notes (300 at most). Notes marked as standing come with every reply; the others are brought in only when they bear on the question. The model can search the notes or write a new one by itself; a model with no tools is learned from by a small model after the reply. When there are too many notes or repeats they are tidied from time to time, and every change of a tidy is listed under Recent changes and can be undone in one step. In Settings → Memory you can read, edit and delete notes, and block topics with Do not learn.</li><li><strong>Past conversations:</strong> a reply can look back through your past conversations, by keywords, and by meaning too once the search by meaning is on. The first time you open the memory it is built from your latest 30 conversations, and you can press Build the memory from past conversations at any time. For a cloud account the server builds it, and it is finished even if you close the page.</li><li><strong>Search by meaning (optional):</strong> off by default and needs your consent. Once given, the text of your past conversations, and the pictures, videos, sounds and documents you attached, are sent with your own key to Gemini Embedding 2 (straight, or through OpenRouter) to be turned into vectors. The vectors stay on this device; a cloud account can also turn on Sync to the cloud account so that other devices and the server can use them.</li><li><strong>Sources panel:</strong> Sources under a reply puts the pages, the memory it used and the conversations it looked at in one panel, with four tabs: All, Web, Memory and Chats. Memory and chats are kept by name and date only, never the content of a conversation; a note can be marked Not relevant to this chat, and a conversation that is still there can be opened.</li><li><strong>Steps:</strong> Recalled notes: N and Past conversations reviewed: N open to which ones they were. When the model searches by itself, every search and every page it reads is a row of its own, kept with the reply and still there when it is opened again; for a reply the server makes, the steps and the notice while it searches show as they should.</li><li><strong>Data export and import:</strong> the export and import windows list what the file holds, each with a tick box: conversations, folders, Nouras, settings, API keys and memory notes. An import replaces only what is ticked; the rest stays as it is.</li><li><strong>Also:</strong> memory, skills, connectors, command tools and Python steps have matching icons; with voice typing on a phone the message box grows with the text.</li></ul>",
    "<strong>Compatibility</strong>",
    "The old memory summary is not turned into notes: it is emptied when loaded, so use Build the memory from past conversations to make it again; the old table is dropped later by a database migration. This version needs three new database migrations, and the front end and the server must be updated together (the reply protocol becomes 3). Replies saved before this version have no detail of the memory and search steps, so they do not open."
  ],
  "18.24.0": [
    "<strong>Noureon 18.24.0 Release Notes</strong>",
    "This version adds a direct connection to OpenAI's own API, for text and for pictures.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>OpenAI, directly:</strong> enter your OpenAI API key in Settings → Model management and OpenAI's own text and picture models are yours to use. Requests go from your browser (or from the server when the reply is made there) straight to OpenAI, always asking it not to keep the response; the picture models draw, and can build on a picture you already have.</li><li><strong>Choosing the web search:</strong> OpenAI models can search with OpenAI's built-in search ($10 per 1,000 searches, no other search key needed) or with the Tavily or TinyFish you already set up. This choice affects OpenAI models only; the models of other providers are not touched. Choose it in Settings → Web search.</li><li><strong>Anonymous identifier:</strong> by default each request carries a hash made from your account number (never a name or an email) so that, if someone misuses the service, OpenAI can act on that user alone; turn it off in Settings → Model management.</li><li><strong>The provider after each model's name:</strong> the menu shows the provider after the name of every model, so the same model reached through two providers can be told apart.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration. When a reply is made on the server, the server must be updated to this version too before OpenAI models can be used there; until then the page makes the reply on this device."
  ],
  "18.23.0": [
    "<strong>Noureon 18.23.0 Release Notes</strong>",
    "This version adds usage rings and an account picture.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Usage rings:</strong> above Extensions in the left menu, with an OpenCode Go key you see three rings (5 hours, week, month) for what is left; an OpenRouter key that has a limit gets one more ring. Tap a ring and a one-line panel opens beside them with the amounts; tap again to close it. Nothing is shown without a key, when the service does not answer, or when the key has no limit.</li><li><strong>Account picture:</strong> the left menu and Settings → User show a round picture: the photo of your Google account by default, else the first letter of your name. In the User tab you can upload your own, crop it to a square, and change it or go back to the default any time; it is kept in your cloud account and only you can see it.</li><li><strong>Settings fix:</strong> the \"Input during a reply\" choice was not remembered after saving; now it is.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update adds a table and a storage space for the picture (already set up in the cloud database; nothing for you to do); older versions keep working."
  ],
  "18.22.0": [
    "<strong>Noureon 18.22.0 Release Notes</strong>",
    "This version adds adding a message while a reply is being made (steering), changes the scrolling after a message is sent, and updates OpenRouter's GPT-5.6 Terra to GPT-6.1 Terra.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Steering a reply:</strong> while the model is answering, with text in the box, Send hands your message to the reply that is running, and the model sees it the next time it has finished using a tool. The reply is split there: what it did so far (searches, thinking, steps and files) becomes a reply message of its own, your message follows it as an ordinary message of the conversation (you can edit it), and the model goes on in a new reply message. This is for replies the server makes that use tools; a reply that uses no tools, a reply made on this device, and a message with a file or a quote are sent at once instead. With nothing in the box the button is still \"Stop\".</li><li><strong>What Send does during a reply:</strong> Settings → Accessibility has a new choice, \"When you press Send while a reply is running\": steer (the default), queue (send when the reply ends) or send now (stop the reply, then send).</li><li><strong>Scrolling after sending:</strong> after you send a message it goes to the top of the screen with room below it for the reply; the screen no longer follows the reply down as it grows, and follows again once you scroll to the end. The same on phones and computers.</li><li><strong>OpenAI GPT-6.1 Terra:</strong> replaces OpenAI GPT-5.6 Terra. Price: $1 per million input and $5 per million output tokens; context 1,050,000, maximum output 128,000; it takes pictures and files, not video. Thinking levels are low, medium, high, extra high and maximum, with medium the default; thinking cannot be turned off. Chats, Model Council groups and recent models that used GPT-5.6 Terra move to the new one, and a thinking level of \"none\" becomes medium.</li><li><strong>Other changes:</strong> in a reply that was split by a message you added, each message counts only the sites its own part found; a reply message that holds only its process line has no copy row.</li></ul>",
    "<strong>Known limits</strong>",
    "<ul><li>If the server restarts just after a reply was split, that reply ends as \"server restarted\"; what was made before the split is kept.</li><li>In the later messages of a split reply, \"Searched N sites\" counts only that part, but the [n] in the answer still point to the pages found earlier.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration. The messages you add are kept as ordinary messages in your cloud workspace."
  ],
  "18.21.0": [
    "<strong>Noureon 18.21.0 Release Notes</strong>",
    "This version adds the Google connector.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Google connector:</strong> the Connectors page has Google now: log in once and the model can read your Google Calendar, Sheets, Docs, Slides, Drive and Gmail and, where you allow it, create calendar events, write cells, edit documents, add slides, create and share files, write drafts and send mail. The login you get first is \"Read-only\"; to let the model change things, switch the card to \"Read and write\" and log in again. You can set, tool by tool, whether it runs, asks you first or is off; by default every action that changes something asks you first.</li><li><strong>Waitlist:</strong> the Google connector is open to invited accounts only for now. If you are not on the list, you see \"Join the waitlist\" on the Google row; press it and we are told, and we answer at your account’s email when it opens.</li></ul>"
  ],
  "18.20.1": [
    "<strong>Noureon 18.20.1 Release Notes</strong>",
    "This version tidies the list of files under a reply made in Advanced mode.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Files of a reply:</strong> when Advanced mode makes files, the pictures the model downloads on the way, caches and scratch presentations no longer end up in the list of files under the reply, and are no longer checked a second time as if they were finished work.</li></ul>"
  ],
  "18.20.0": [
    "<strong>Noureon 18.20.0 Release Notes</strong>",
    "This version lets Advanced mode on the server reach websites, and adds a setting to turn that off.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Programs can go online:</strong> when Advanced mode runs on the server, the Python the model writes can now reach websites to fetch data and pictures, or to install a Python package it needs. You are asked about every new site you have not allowed yet (allow this time, always allow, refuse); the server’s own internal network can never be reached; a reply can move at most 500 MB.</li><li><strong>Network switch:</strong> the Privacy page of the settings has a new choice, “Network for programs on the server”: connected (ask about new sites) or not connected. When it is not connected, the command tools cannot go online either.</li><li><strong>Question card:</strong> the card that asks whether a website may be reached now reads “The model wants to connect to …”.</li></ul>"
  ],
  "18.19.0": [
    "<strong>Noureon 18.19.0 Release Notes</strong>",
    "This version improves the search of the model menu and adds Kimi K3.1 Pro to OpenCode.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Model search:</strong> several words can be typed in any order, with other words between them; spaces, dashes and dots do not matter (\"gpt5.6\" finds GPT-5.6). While you search, the results stand in one list with the best fit first, and each model appears once. You can also search for \"free\" or for an ability (pictures, documents, search), and a letter or two typed wrong is still found.</li><li><strong>New model:</strong> Kimi K3.1 Pro is added to OpenCode. It reads pictures, calls tools and has a depth of thinking you can set; uploaded documents are translated into text before they are handed to it.</li></ul>"
  ],
  "18.18.0": [
    "<strong>Noureon 18.18.0 Release Notes</strong>",
    "This version makes Claude in Advanced mode build Office and PDF files with the server more reliably, shows thinking summaries for more models, and updates the model lists of several providers.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Making files in Advanced mode:</strong> when Claude Haiku (OpenCode) makes Word, PowerPoint, Excel and PDF files, it now uses the server's Python first instead of writing the content of the file out piece by piece; a reply can run Python up to 100 times. If Python fails or the runs are used up before a file is made, the model gives you the file the usual way.</li><li><strong>Output length:</strong> Claude Haiku, MiniMax M3, MiniMax M3.1 Flash and Qwen can now write longer replies; when a model uses up its output allowance without writing anything, you are told why instead of seeing an empty reply.</li><li><strong>Thinking summaries:</strong> Claude Haiku, MiniMax M3, GPT-6 Luna, GPT-5.6 Luna and Muse Spark 1.3 / 1.2 on OpenCode now show a summary of their thinking.</li><li><strong>OpenCode model list:</strong> the list now matches the 29 models OpenCode offers today. DeepSeek V4 Flash, DeepSeek V4 Flash Vision Exp, Grok 4.6, MiniMax M2.7, Cat Jam and Space Bunny are removed; MiniMax M3.1 Flash and Step 5 Preview are now paid, and chats that used them move to the new versions by themselves.</li><li><strong>OpenRouter and NVIDIA:</strong> MiniMax M3.1 Flash on OpenRouter changes from free to paid ($0.10 per million input, $0.55 per million output); Kimi K3.1 Pro on OpenRouter ($2 per million input, $10 per million output) and MiniMax M3.1 Flash on NVIDIA are added; Kimi K3 and the free Nemotron 3 Super on OpenRouter are removed, and chats that used them move to Kimi K3.1 Pro and Nemotron 3.5 Super VL by themselves.</li><li><strong>Thinking panel:</strong> the large blank space under the thinking text is gone.</li></ul>"
  ],
  "18.17.0": [
    "<strong>Noureon 18.17.0 Release Notes</strong>",
    "This version shows the result text of the automatic visual check as the model writes it, and smooths the changes on screen while a reply runs and when it ends.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Visual check result shown as it is written:</strong> when a presentation is redone, the problems found appear in the chat one line at a time as the model writes them, instead of after the whole answer is done. A reader at the bottom of the chat is followed down; scrolling up stops it from pulling the chat back. The heading no longer states the number of problems.</li><li><strong>A card skeleton where the file will be:</strong> while the presentation is being made, the file's place shows a skeleton the size of the file card (with the current step as text), and the file card takes its place in the same spot, so the message is no longer drawn again.</li><li><strong>Process panel:</strong> the panel folds as soon as the first word of the answer appears (also one you opened yourself); during a visual check the thinking text no longer opens or folds by itself; a round without any thinking no longer shows a \"finished thinking\" row that cannot be opened.</li><li><strong>Narration removed:</strong> the model no longer gives a \"narration\" for each tool call, and no narration text is shown between the steps; the model is told to write no text before a call. Narration saved in older chats is no longer shown.</li><li><strong>End of a reply:</strong> the row of buttons below fades in and the bubble grows gradually instead of jumping.</li></ul>",
    "<strong>Compatibility</strong>",
    "The server's live event result of the visual check is now sent repeatedly while the model writes its answer, each replacing the one before; a page that is not updated yet shows only the first piece of text until the result message is written, and then the whole message. The real database got an updated database function (a message the server writes now updates its conversation, so other tabs are told); no tables or columns were added."
  ],
  "18.16.1": [
    "<strong>Noureon 18.16.1 Release Notes</strong>",
    "This version fixes three small problems and tightens the safety checks on model answers.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Styles and forms in answers:</strong> an answer from a model (or from a page it read) can no longer contain styles that change the look of the whole screen, or forms that send what you type to another site.</li><li><strong>Memory page:</strong> data whose item ids contain special characters (for example imported or synced data) no longer makes the memory page create extra elements.</li><li><strong>Keys in the settings:</strong> an API key typed right after opening the settings for the first time, within seconds of the page loading, is no longer cleared.</li><li><strong>Package update:</strong> dompurify is updated to 3.4.17, which addresses the security advisories of the previous version.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update needs no data migration and adds no server fields."
  ],
  "18.16.0": [
    "<strong>Noureon 18.16.0 Release Notes</strong>",
    "This version lets a text model call the picture model you chose to draw, and lays out the words, the pictures and the steps in one reply.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Text models draw pictures:</strong> after you choose a picture model under “Models a model may call” in Settings, a text model that supports tool calls and image input can draw, change and combine pictures in its reply. The model first says what it will draw, the picture appears between that and the closing words, and both the words and the picture show as they arrive; the wait for a picture has the same size as the one of the picture models. The Permissions tab has a new “Picture generation”: ask each time (default) or always allow.</li><li><strong>Finding earlier pictures and picture numbers:</strong> the pictures of each message are numbered from 1, shown in the composer preview, in your message and on the drawn picture. The model can look at earlier pictures and name them by number; when it is not sure it asks with a picture card, where you can also press “Add details” to write a hint. The step list opens to show which pictures the model looked at, the question shows the reference pictures, and “Not this” stops a drawing under way.</li><li><strong>Thinking level per conversation:</strong> each conversation remembers the level of each model on its own, so going to another model and back does not reset it; a new conversation copies the model and level of the newest single-model conversation, and follows your account to other devices.</li><li><strong>One name for downloads:</strong> a picture is downloaded as “noureon-words-date-time-number”, and backups and bundles use the same time format.</li><li><strong>Fixes:</strong> pairs of $ in text (such as amounts in Chinese) are no longer set as a formula; the brush-size slider of the picture editor no longer jumps from the bottom of the screen to the left; no stray scroll bar shows while the workspace loads; the “+” menu of a picture model on a new desktop chat is no longer cut off by the bottom of the window; the empty reply after sending is a breathing dot; earlier pictures show a soft grey block while they load and then fade in.</li></ul>",
    "<strong>Compatibility</strong>",
    "The new conversation field (thinking level) and picture fields (title, time made) are optional and older versions ignore them, so no data migration is needed. The reply protocol of the server goes up to version 2: the web app and the server need to be updated together."
  ],
  "18.15.4": [
    "<strong>Noureon 18.15.4 Release Notes</strong>",
    "This version fixes the layout going past the screen on a phone when the code a model ran is opened, and no longer folds the step you are reading when a new step starts.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Phone layout:</strong> opening a “Ran code” step no longer lets a long line of code widen the chat past the screen; the code scrolls sideways inside its own card, and long file names wrap.</li><li><strong>Steps stay open:</strong> while the model works step by step, a new step no longer folds the step you opened; only the ones you closed stay closed.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed and there are no new server fields."
  ],
  "18.15.3": [
    "<strong>Noureon 18.15.3 Release Notes</strong>",
    "This version makes the page load less when it opens, and fixes how pictures show in conversations in the trash.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>A lighter start:</strong> the styles of the settings window, the search window, the new-version window, the charts and the image editor, and the features used for a single action, now load the first time they are used. The styles downloaded when the page opens are about a quarter smaller, and the main script is smaller too.</li><li><strong>Scanning the QR code of a P2P share:</strong> it now uses a small scanner made by Noureon. Scanning works the same way, with less code to download.</li><li><strong>Trash:</strong> fixed pictures attached to a conversation in the trash showing as a file row without a name instead of as a picture.</li></ul>",
    "<strong>Internal clean-up</strong>",
    "The code was reorganized without changing any feature: the parts of the page are laid out by area, they no longer look each other up by name while running, and many tests that read the source text were replaced by tests of behaviour.",
    "<strong>Compatibility</strong>",
    "No data migration is needed and there are no new server fields."
  ],
  "18.15.2": [
    "<strong>Noureon 18.15.2 Release Notes</strong>",
    "This version cuts the data wasted on uploading the same files again during cloud sync.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Files already kept are not sent again:</strong> when cloud storage was briefly too slow to answer, the page uploaded every file of your conversations again in full (all of them already saved). It now checks again after 30 seconds which files are already kept; until it can, it asks about each file first and only uploads the ones that are really missing.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed and there are no new server fields."
  ],
  "18.15.1": [
    "<strong>Noureon 18.15.1 Release Notes</strong>",
    "This version doubles the number of steps a reply may run, and fixes replies that needed Python not being run on the server and files a reply made not being shown.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Twice as many steps:</strong> a reply may run Python up to 20 times instead of 10; with CLI tools, Python and commands together up to 50 times instead of 25.</li><li><strong>File cards:</strong> when a reply had more than 20 steps, the files its last steps made had no card and could not be downloaded. This is fixed, and replies already saved that way now show their files too.</li><li><strong>The server’s Python sandbox:</strong> the image of the sandbox was deleted by the server’s automatic clean-up, so replies that needed Python were made on your device instead (and stopped when the page was closed). This is fixed. If the sandbox is ever unavailable again, a notice says so and the reply is marked “Made on this device”.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed. The server’s /healthz has a new sandbox field with the result of the last check of the sandbox; the sandbox host needs install.sh run again."
  ],
  "18.15.0": [
    "<strong>Noureon 18.15.0 Release Notes</strong>",
    "This version adds three free models: MiniMax M3.1 Flash from OpenRouter, and MiniMax M3.1 Flash and Beam from OpenCode Go.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>MiniMax M3.1 Flash on OpenRouter (free):</strong> it can see pictures and video, read a PDF (including the pictures in it) and call tools. Its thinking cannot be turned off; the depth can be set from low to max, medium by default.</li><li><strong>MiniMax M3.1 Flash on OpenCode Go (free):</strong> it can see pictures, read a PDF (including the pictures in it) and call tools; Word and PowerPoint files are first turned into a PDF by the server. Its thinking cannot be turned off; the depth can be set from low to max, medium by default.</li><li><strong>Beam on OpenCode Go (free, a test model):</strong> a text-only model that can call tools and takes no pictures or files. The first time you choose it, a window says it is a test model that may be renamed, changed or removed at any time. Its thinking cannot be turned off; the depth can be set from low to max, high by default.</li><li><strong>Number of models and explanations:</strong> the models to choose from go from 77 to 80; the Help Center’s list of models that get Word and PowerPoint files as a PDF now includes MiniMax M3.1 Flash.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed and there are no new server fields. A free model may be rate-limited or unavailable at times: try again later or choose another model."
  ],
  "18.14.0": [
    "<strong>Noureon 18.14.0 Release Notes</strong>",
    "This version moves reading attachments, translating documents and reading web addresses to the server, so they finish even if you leave the page, and turns Word and PowerPoint files into a PDF first when they go to some OpenCode Go models.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Reading files and addresses on the server:</strong> with a cloud account, a reply made by the server, and a single-model document translator set (or the case in the next item), the files, the documents that need translating and the web addresses of this message are read by the server, so it finishes even if you close the page; the wait row shows the step that is really going on (reading the files, making the PDF, having the translator model read the documents, reading the addresses). When the server does not take the reply, it is done on the page as before.</li><li><strong>Word and PowerPoint go as a PDF:</strong> when sent to OpenCode Go’s Hy3, Muse Spark 1.3 Contributor, Muse Spark 1.2 Contributor, Claude Haiku 5.5, MiniMax M3, Qwen3.8 Max and Qwen3.8 Flash, the Word and PowerPoint files of this message are first turned into a PDF by the server, so the model sees the layout and the pictures, and sees the same on a follow-up question as the first time. Before, this message was read into text and only the messages of the history became a PDF. No translator model needs to be set.</li><li><strong>Wait text:</strong> the step where the translator model reads a document now says “Having the translator model read the documents…” instead of “converting”, and the row no longer flickers once a second.</li><li><strong>Explanations:</strong> the note of “Council document translation” in Settings now says only what it does (turns attachments the council members cannot read into text); the Help Center and the Privacy Policy now explain the server reading files and making the PDF, and name the models.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed. The server’s reply request has a new optional field, documents; when deploying, update the server first, then the page. When Word and PowerPoint files are sent to the models above, what the model receives changes from text to a PDF."
  ],
  "18.13.0": [
    "<strong>Noureon 18.13.0 Release Notes</strong>",
    "This version lets each Model Council member look things up on its own and the synthesizer do the work, adds a timeline that shows the council’s progress, replaces the wait before a reply with a quiet breathing dot, doubles the time of the visual check, and adds a Retry button when a check fails or is stopped.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Members look things up themselves:</strong> each council member searches the web, opens pages, loads skills and reads the connectors you are signed in to (reading only, nothing is changed) on its own, instead of relying on a shared packet looked up beforehand. Each member’s step limit is the same as in an ordinary reply.</li><li><strong>The synthesizer does the work:</strong> the synthesizer writes its answer the way an ordinary reply does: it can make files, run Python (Advanced mode), use command tools and use connectors that change things, each asking first as you set. It no longer searches and answers from what the members found. Presentations it makes also get the AI visual check.</li><li><strong>Council timeline:</strong> while it runs, the stages (answering separately, discussion, final answer) are shown with what each member did (searches, pages read, characters), and a member can be opened to see what it looked up; once done it folds into one line, “3 members discussed · 1m 20s”, which opens to look back. The council record is as wide as the screen on a phone, its tables scroll sideways, and its title stays at the top when it is opened. With a cloud account the server holds the council, so it finishes even if you close the page.</li><li><strong>The wait before a reply:</strong> before the first word only a breathing dot is shown (in your accent colour), with a quiet “Still getting ready…” after 15 seconds; slow steps such as reading files, converting documents and searching are one row of the step list. The model name, the timer and notes on internal steps are gone. Once the reply is written, its line reads “Thought for 12s · Searched 5 sites”. When the server cannot take a reply (unreachable or busy) it is made on this device, and the line says “Made on this device”; the server is now given 40 seconds to take a reply instead of 20.</li><li><strong>Visual check:</strong> the time is doubled (8 minutes to look; 10 minutes to redo a presentation on the page, 20 on the server). When a check fails or is stopped, a note is left in the chat with a Retry button under it, which checks again only the presentations not yet checked; with a cloud account the server checks, and it finishes even if you close the page. The button is not shown when the automatic visual check is off in Settings.</li><li><strong>Sync fix:</strong> fixed conversation sync getting stuck after the messages behind an edit or a new answer were cut away, so that later replies were not handed to the server; a council conversation is now marked Model Council in the sidebar after it is opened again.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed. The database function that gives a place to the messages the server writes was updated (applied to the test environment first, then to the live one). The server requests of the council and the visual check have new fields and a new kind of task (kind vision); when deploying, update the server first, then the page."
  ],
  "18.12.2": [
    "<strong>Noureon 18.12.2 Release Notes</strong>",
    "This version strengthens the protection of the sync password, of reading websites, of connector logins and of cloud files, following a security review.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Sync password:</strong> clearing the sync password now asks for the current one in “Current sync password” first; changing it and recovering it check it too. Someone who only has your signed-in session can no longer replace or remove your sync password recovery data.</li><li><strong>Site icons and names:</strong> reading a site’s icon and name connects only to the public address that was checked, and cannot be sent into an internal network.</li><li><strong>Connector logins:</strong> the limit on coming back to Noureon after a login now counts per source, so many requests from one source no longer block everyone else; every redirect is checked when a service’s login details are read.</li><li><strong>Cloud files:</strong> the rules for cloud file names are stricter and refuse names with parts such as “..”.</li><li><strong>Other:</strong> NVIDIA models stop the request to the service when the page is closed; the contact form only accepts a check passed on the Noureon site; the dependencies of the development tools were updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "No data migration is needed; the rules for cloud files were updated in the database. An older page that changes the sync password is refused and the old password is kept: reload the page."
  ],
  "18.12.1": [
    "<strong>Noureon 18.12.1 Release Notes</strong>",
    "This version lets you ask for the number of pictures, the shape and a collage in your own words, shows how many pictures each picture model makes in the model picker, and improves pictures made several at a time and follow-up edits.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Ask for the count, the shape and a collage in words:</strong> \"Give me two 9:16 meadows\" makes 2 pictures of 9:16 each; \"one 9:16 collage\" makes 1 picture, laid out as a collage by the model. The judgement model reads it, for this message only, without changing the settings you saved; when it does not answer (no key, too slow) the settings on screen are used. In a picture conversation, the text of the request, the limits of the picture model and how many reference pictures are attached (not the pictures themselves) are now also sent to the judgement model; the Privacy Policy is updated.</li><li><strong>More than the model can do is not sent:</strong> a count over what the model makes per request, a shape it does not take, or too many reference pictures: nothing is sent and nothing is paid for, and the chat says why and what to change. Too many reference pictures used to be cut to the first ones and sent; now nothing is sent.</li><li><strong>Ranges in the model picker:</strong> the abilities of a picture model now show ranges such as \"1–6 per request\" and \"References: 0–4\" (only numbers that are known); GPT Image makes 1 to 10 per request.</li><li><strong>Several pictures at a time are no longer a collage or twins:</strong> when two or more are asked for, the prompt says that the count and the shape are set separately, so the picture model no longer draws \"two pictures\" as two panels of one; Qwen Image 2.1 now makes each picture in its own request with its own random seed, so two pictures are no longer almost the same.</li><li><strong>Follow-up edits keep the shape, each its own:</strong> when you build on an earlier picture without attaching one, the new picture keeps the shape of the picture it builds on; when you ask for as many pictures as the last reply held (two or more), new picture N is built on earlier picture N, each keeping its shape. Server requests gain an optional image.groups; a server that does not know it makes the pictures on your device by itself.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Image requests to the server gain an optional field, image.groups; when deploying, update the server first, then the page."
  ],
  "18.12.0": [
    "<strong>Noureon 18.12.0 Release Notes</strong>",
    "This version gives pictures made several at a time their own way of being browsed, adds two Qwen picture models, replaces DeepSeek V4.1 Flash with the new build, and fixes decks that would not open on an iPhone and swipes that opened the right panel by mistake.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Several pictures at a time:</strong> when a request makes several, they are shown as one big picture with a row of small squares under it: tap a small square to change the picture (or press the left and right arrows on it); the big picture fades from one to the next and is not swiped; the small square of the shown picture has a white ring that lights at the moment you tap; while the pictures are being made, a place-holder square is shown for each. On a phone the row of small squares runs out to both edges of the screen and can be slid past them; when it fits, dragging it gives way with resistance and springs back when you let go.</li><li><strong>New picture models:</strong> OpenRouter adds Qwen Image 2.1 Turbo (from $0.0184 per picture) and Qwen Image 2.1 Pro (from $0.046 per picture): 1K and 2K, 13 aspect ratios, up to 6 pictures per request, up to 4 reference pictures, takes a seed. The number of models on the home page, in the Help Center and in the Privacy Policy is now 77.</li><li><strong>DeepSeek V4.1 Flash 1017:</strong> DeepSeek V4.1 Flash on OpenRouter becomes deepseek/deepseek-v4.1-flash-1017, named \"DeepSeek V4.1 Flash 1017\", $0.10 per million input tokens and $0.50 per million output tokens; it takes pictures, files, tool calls and thinking levels (low, high, max) but no video; old chats move to the new build by themselves.</li><li><strong>Picture model settings checked:</strong> set from OpenRouter's parameters: the two GPT Image 2.5 models gain the auto ratio, the quality levels xhigh and max and up to 16 reference pictures, and no longer send a resolution; FLUX.3 Image makes one picture per request and takes up to 10 reference pictures; Krea K3 Edit takes up to 8 reference pictures; quality, background and compression are shown and sent only for GPT Image; the price of each picture model is now in its description.</li><li><strong>Decks on an iPhone:</strong> a PowerPoint deck made in Advanced mode (Python) with speaker notes would not open in the iPhone's file preview; after it is made, the missing entry is now added and the preview opens (a deck made earlier has to be run again to be fixed).</li><li><strong>Swipes no longer open the right panel by mistake:</strong> a swipe to the left that starts on a table, on the row of small squares, or on a row of pictures or files in a message that slides sideways no longer opens the right panel; elsewhere in the chat it still does.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.11.2": [
    "<strong>Noureon 18.11.2 Release Notes</strong>",
    "This version adds two picture models, gives the picture editor a new layout, lists picture models as \"Image generation\" or \"Image editing\" in the picker, and fixes a few display problems.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>New picture models:</strong> FLUX.3 Image Klein on OpenRouter (one picture per request, up to 10 reference pictures, 1K to 4K, 15 aspect ratios) and Krea K3 Edit (a picture-editing model: it needs 1 to 4 reference pictures, 1K and 2K, 7 aspect ratios, takes a seed). For a model that makes one picture per request, the \"Count\" in the advanced settings offers only 1.</li><li><strong>Picture models in the picker:</strong> picture models are now marked \"Image generation\" (they can start from text) or \"Image editing · Needs a picture\", instead of \"Files\" and \"Search\", which they do not use.</li><li><strong>New layout of the picture editor:</strong> a fully black background; the way out, undo, redo, clear and confirm at the top; the brush size is a slider lying under the picture on a phone (the picture takes the whole width and sits in the middle) and a vertical slider on the left on a computer, with a live preview of the brush; the colours and the eraser are one row under the picture.</li><li><strong>Display fix:</strong> on a phone, the first character of the stage label (\"Composing\") at the top left of the picture wait screen is no longer shaved at the edge.</li><li><strong>Names of OpenCode models:</strong> the models of OpenCode no longer have \"OpenCode\" in front in the picker (for example \"Kimi K3\", \"Step 5 Preview\"); the second line of each row still says the provider.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.11.1": [
    "<strong>Noureon 18.11.1 Release Notes</strong>",
    "This version adds three free multimodal models: NVIDIA Nemotron 3.5 Super VL (from OpenRouter and from NVIDIA) and NVIDIA's Step 5 Preview.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>New models:</strong> NVIDIA Nemotron 3.5 Super VL on OpenRouter (free) takes pictures, videos, tool calls and thinking levels (fast, low, medium, high); the NVIDIA provider gets Nemotron 3.5 Super VL (120B A12B) and Step 5 Preview, both free, both taking pictures and tool calls, with thinking levels low, medium and high (Nemotron also has a fast mode; Step 5 Preview cannot turn its thinking off); Nemotron also takes videos, Step 5 Preview does not.</li><li><strong>Model picker:</strong> Step 5 Preview of the NVIDIA provider is listed under the StepFun vendor; the number of models in the home page, the Help Center and the privacy policy is now 73.</li><li><strong>Other NVIDIA models:</strong> NVIDIA ended Kimi K3 on 15 October, so it is gone from the picker (old chats move to the default model); DeepSeek V4.1 Flash, GLM-5.3 Flash and GLM-5.3 were tried and take tool calls, which is now on; DeepSeek V4.1 Flash and GLM-5.3 Flash do not take videos, and say so when one is attached instead of failing after it is sent.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.11.0": [
    "<strong>Noureon 18.11.0 Release Notes</strong>",
    "This version lets the model see the number and the file name of each attachment, gives the judgement model two more things to decide, and improves tables, the phone layout and the colours of code in the dark theme.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Numbers and names of attachments:</strong> the model is given a line before each picture, video and file with its number and file name, for example \"Image 2 of 3 in this message: beach.png\" (numbered within the message, by kind), so you can ask \"what is the second picture?\" or \"what does contract.pdf say?\"; the attachments of earlier messages too. The file name is sent to the model with the attachment, and the privacy policy and the Help Center now say so.</li><li><strong>Judgement model:</strong> the model that decides, when you send a message, whether to search the web, make a file, draw a chart or use a command tool is now typesafe/jev-1.14, and it answers three more questions: whether an address in the message has to be opened and read (an address that is only an example, or part of code, is not read), whether you want something from an earlier conversation back as it was, and whether word for word. Without an OpenRouter key, or when the call is slow or fails, the word lists decide as before.</li><li><strong>Tables:</strong> a plain look: no frame and no lines around cells, a line under the head and a faint line between rows; a column of only numbers is lined up at the right; the spacing of cells is smaller, and a long text wraps instead of making the column wider. On a phone the table runs to the edges of the screen, slides sideways, shows no drag bar, and its first column lines up with the text.</li><li><strong>Phone layout:</strong> the text of a reply starts closer to the screen edge (about 16px instead of 28px) and a reply uses the whole width of the chat; the whole chat no longer slides sideways; a file made by the AI shows \"Download + name\" again on a phone, and its arrow turns blue with the link under the pointer.</li><li><strong>Colours of code in the dark theme:</strong> the code in the source view of a file preview and in the process list now uses light code colours (VS Code Dark+) in the dark theme, instead of dark blue and dark red that could not be read on dark grey.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. The request to the model has a line with the number and the file name before each attachment."
  ],
  "18.10.0": [
    "<strong>Noureon 18.10.0 Release Notes</strong>",
    "This version lets every model make sense of Word, PowerPoint and Excel files, and redoes how files look in the message box, in messages and in the replies of the AI.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Word, PowerPoint and Excel for the models:</strong> handled by what the model can do. A model that reads Office files gets them as they are; a model that reads PDFs gets a PDF made by the server (LibreOffice); the other models get the text, tables, charts and up to 10 pictures read by the app (the input pictures of a picture-making model are not limited). Excel is always turned into text tables. If any step fails, the document translation model is used instead. A follow-up question reads the files attached earlier again, and the conversation shows “Reading the files” while it happens.</li><li><strong>The PDFs that are made do not appear in the conversation:</strong> they are kept only in your own private storage, as a cache, and do not count in the 500 MB; after a conversation is deleted for good the daily clean-up removes them, and they are kept 30 days at most; a temporary chat never sends anything to the server.</li><li><strong>Cards in the message box:</strong> each file is a card with a picture (pictures, videos, and the first page of a PDF, Word, PowerPoint or Excel file; a file over 15 MB and a program’s source show only the icon), the icon of its kind and its name; a click opens the preview. On a computer pictures, videos and files are the same height, with pictures and videos before the files. When a file is removed or added, the other cards no longer flash, they slide into place.</li><li><strong>Files in a message:</strong> after sending, each file is a row with the icon of its kind, its name and the name of its kind, and opens the preview; pictures and videos are above, files below, and the rows have one fixed width.</li><li><strong>Files made by the AI for download:</strong> now a minimal row: a coloured line icon, “Word document (DOCX)” and a “Download title ↗” link; the preview, the download and “Download all” are kept, and light and dark look the same.</li><li><strong>On a phone:</strong> a file is a tile with only its icon and its name; the pictures, videos and files of a message are each a row that slides sideways.</li><li><strong>Deleting a conversation:</strong> after the open conversation is moved to the trash, a new conversation opens at once (also for a batch delete).</li><li><strong>Other:</strong> the plus menu is shortened to the room on the screen and scrolls, so it no longer runs off the screen; the “Save” and “Share” buttons of the picture viewer line up with the close button; OpenCode Go adds Gemini 4 Argon Contributor (pictures, PDFs read directly, thinking levels low, medium and high); Space Bunny is not a free model, and its label is corrected; a notice appears when a model searches the web on its own while it runs (once for each reply).</li></ul>",
    "<strong>Compatibility</strong>",
    "This update adds a private storage area and a database function for the daily clean-up, both already applied to the real database; nothing needs to be migrated on your side."
  ],
  "18.9.0": [
    "<strong>Noureon 18.9.0 Release Notes</strong>",
    "This version adds a model provider, OpenCode Go, and makes the page download only the interface texts of the language it shows.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>OpenCode Go:</strong> paste your own OpenCode Go key in Settings to use the 32 models of its list (Kimi, GLM, DeepSeek, MiMo, Grok, GPT Luna, Claude Haiku, MiniMax, Qwen, Muse Spark and more), 3 of them free for a limited time. All three forms of its API (chat, responses, messages) are supported; tool calls, web search, Advanced mode (Python), replies that go on after the page is closed, the council and deep research all work; models that take pictures can be sent pictures. Usage follows the limits shown in the OpenCode Go console.</li><li><strong>Thinking levels:</strong> each OpenCode model has the thinking options of its own (only the values it was found to accept are sent); a model with no options keeps its own default.</li><li><strong>PDFs read directly:</strong> 18 OpenCode models read an uploaded PDF as it is; other kinds of files, and the other models, still go through the document translation model first.</li><li><strong>Only your language at start:</strong> the interface texts used to be downloaded in all five languages together; now only the one in use is, and another is loaded when you switch to it. For English, the texts downloaded at start (compressed) go from about 141 KB to about 28 KB.</li><li><strong>A first visit follows the system language:</strong> for someone who has never picked a language or signed in, the loading page and the whole app follow the language of the browser or the system; a new user or someone signed out no longer sees the “Preparing your workspace” loading page.</li><li><strong>Timer fix:</strong> in Advanced mode, the time on the top line while the work runs no longer starts again from 0 when the page joins again (a reload, coming back to the tab, a reconnection); it is always the time since the reply began.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Muse Spark Contributor trains Meta’s models on your prompts and responses, and the description of the model says so; for the data retention and training of each model, follow what OpenCode announces.</li><li>The list of OpenCode Go models is decided by OpenCode and may change.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.8.2": [
    "<strong>Noureon 18.8.2 Release Notes</strong>",
    "This version replaces Gemini 3.1 Pro Preview with Gemini 4 Argon, both with the Gemini provider and with OpenRouter.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Model replaced:</strong> Gemini 3.1 Pro Preview of the Gemini provider is now Gemini 4 Argon, and google/gemini-3.1-pro-preview of OpenRouter is now google/gemini-4-argon. Settings, conversations and translator models that used the old one switch to the new one on their own.</li><li><strong>Abilities:</strong> pictures, document upload, tool calls (Python and advanced mode) and web search. The thinking cannot be turned off; the default is “Medium”.</li><li><strong>Thinking levels:</strong> Low, Medium and High with both the Gemini provider and OpenRouter. With Low on OpenRouter the upstream service may currently cut off the second round and report a 504 (the error is shown); if it happens, use Medium or High.</li><li><strong>Price:</strong> until 30 November 2026, $2 per million tokens in and $10 out; from 1 December, $4 and $20. The description of the model gives both.</li><li><strong>Errors are shown:</strong> an error reported by the service in the middle of a stream used to be skipped, so the reply ended without a word; it is now shown.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.8.1": [
    "<strong>Noureon 18.8.1 Release Notes</strong>",
    "Two problems with signing in and language are fixed: signing out on one device no longer signs out the others, and the language picked on the home page is kept after signing in, with no Chinese left behind in Settings or elsewhere.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Only this device signs out:</strong>the sign-out button used to end the sign-in of the account on every device; it now ends only the one in use. The deliberate option in Settings, “sign out all devices after changing the sync password”, is unchanged.</li><li><strong>The language picked on the home page is kept:</strong>a language other than Chinese picked on the home page before signing in is no longer put back to Chinese by the language saved with the account when the page reloads after sign-in; after signing out, the home page stays in the language last used, and the loading screen and the security check (Cloudflare) follow it.</li><li><strong>Changing the language takes effect at once:</strong>when the language is changed in Settings, the cloud sync states and descriptions, the buttons of the account page, the lists on the left, the header, the search window, the colour names, the translator model menus and the picture settings in the plus menu, which used to stay in the old language, change with it.</li><li><strong>Missing translations filled in:</strong>memory suggestions, import progress, the tooltips of messages and pictures, editing a message and many error messages (including the ones shown when signing in) that were written in Chinese only now exist in all five languages; a new test fails if any text lacks a language from now on.</li></ul>"
  ],
  "18.8.0": [
    "<strong>Noureon 18.8.0 Release Notes</strong>",
    "This version adds four services to the connectors: Supabase, Hugging Face, Miro and Canva.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Supabase:</strong> lists the projects of your organisation, looks at tables and logs, searches the documentation and, where you allow it, runs SQL, applies migrations and deploys Edge Functions. The connection covers your whole organisation (including projects in production), so each tool is up to you; an action that changes data asks you first by default.</li><li><strong>Hugging Face:</strong> searches models, datasets, Spaces and papers, reads Hugging Face’s documentation and can call apps on Spaces; calling a Space sends the input to that Space, so it asks you first by default.</li><li><strong>Miro:</strong> reads the content of boards and, where you allow it, creates diagrams, documents and tables. You choose the team that holds the board when you log in.</li><li><strong>Canva:</strong> searches and reads your designs and, where you allow it, generates, resizes, edits and exports designs. Canva only lets the redirect addresses it has approved log in, so Noureon logs in with an app of its own made in Canva’s developer portal.</li><li><strong>New group:</strong> the connectors in the Extensions page have a new group, “Design and whiteboards”, for Miro and Canva.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>You log in to each on its own page; Noureon never sees your password. Hugging Face’s MCP is experimental; on a Miro Enterprise plan an administrator has to enable Miro’s MCP first; some Canva functions need a particular plan.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.7.0": [
    "<strong>Noureon 18.7.0 Release Notes</strong>",
    "This version adds GitHub to the connectors and fixes the colour of “Connected” in the settings.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>GitHub:</strong> searches and reads the repositories, code, issues and pull requests you can see, and, where you allow it, creates issues, comments, creates branches, commits files, and opens and merges pull requests. GitHub’s authorisation includes write access to repositories, so each tool is up to you; an action that changes or deletes data asks you first by default, as with the other connectors.</li><li><strong>The colour of Connected:</strong> in the Permissions page of the settings, “Connected” of a connector was white; it is now green as in the Extensions page (a login needed is yellow).</li><li><strong>Why a login failed:</strong> when a connector cannot begin a login, the page now also shows the error code the service gave; when a service refuses the registration, it is asked again with only what a registration needs.</li><li><strong>Vercel under review:</strong> Vercel lets only the clients it has approved log in; Noureon’s application has been sent, and until it is approved the list says “Under review” and Vercel cannot be connected.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>GitHub does not offer a way to revoke a token: when you disconnect, we delete the token we keep, and to cancel the authorisation at GitHub you remove Noureon under Settings → Applications there.</li><li>GitHub needs CONNECTOR_GITHUB_CLIENT_ID and CONNECTOR_GITHUB_CLIENT_SECRET to be set on the server; without them it cannot be logged in to.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.6.0": [
    "<strong>Noureon 18.6.0 Release Notes</strong>",
    "This version adds three services to the connectors: Context7, Upstash and Vercel.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Context7:</strong> looks up the current official documentation and examples of libraries and frameworks. It has only tools that look documentation up and does not touch your data, so all of them are allowed by default.</li><li><strong>Upstash:</strong> manages your Redis databases (list, look at usage, run commands, create, delete, back up). Upstash’s login page has its own read-only switch, which you decide whether to turn on; left off, the connection can read and write, and Noureon does not force read-only.</li><li><strong>Vercel (under review):</strong> Vercel lets only the clients it has approved log in; Noureon’s application has been sent, and until it is approved Vercel cannot be connected. Once connected it looks at teams, projects, deployments and logs, searches the documentation, and can deploy and manage domains. Vercel’s authorisation does not separate reading from writing, so each tool is set by you to allow, ask or refuse; an action that changes things or costs money, such as a deployment or buying a domain, asks you first by default.</li><li><strong>Settings:</strong> like Notion and Linear, every tool of the three can be set in the Extensions page and in the Permissions tab of the settings, and the confirmation card shows the full parameters in the same way.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>You log in to each of the three on its own page; Noureon never sees your password. Vercel’s MCP is in beta.</li><li>The authorisation screens of Vercel and Upstash may show only an address, not the name and logo of Noureon; that is how they do it.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.5.0": [
    "<strong>Noureon 18.5.0 Release Notes</strong>",
    "This version settles that Notion has one kind of connection: Notion's hosted connector (full access).",
    "<strong>Main changes</strong>",
    "<ul><li><strong>One kind of Notion connection:</strong> a login of our own for Notion (sharing only chosen pages) was tried and then removed; Notion in the Extensions page stays “Full access (MCP)” as before.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.4.2": [
    "<strong>Noureon 18.4.2 Release Notes</strong>",
    "This version fixes the list of connectors not appearing right away after a login.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Coming back from a login:</strong> after logging in at a service and coming back to Noureon, Mine was empty and the connection showed only after switching pages. When the page is opened by its address the state of the account is known a little later, and the list had been drawn empty before that and was not drawn again. It is now drawn again as soon as the account is known.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.4.1": [
    "<strong>Noureon 18.4.1 Release Notes</strong>",
    "This version fixes problems found the first time connectors were used for real, and changes the list and the permissions of connectors.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Where the questions are:</strong> the confirmation card of a connector, and the questions of a command tool about a website and about a login, were inside the folded steps, so people did not know to open them. They now appear in the conversation, right under the line of the steps.</li><li><strong>The connection window:</strong> after going to a service to log in and pressing the browser's Back button, the window stayed on \"Going there…\" with buttons that could not be pressed and no way to cancel. When you come back the button is now restored, and \"Cancel\" is never disabled.</li><li><strong>The name and the icon in Notion:</strong> for a client it knows only from a login file, Notion's authorization page shows just the address of the redirect (api.noureon.com). Notion now gets to know Noureon by registration first (with the name, the icon and the address of the terms), and the login file is used only when the registration is refused.</li><li><strong>Opening in the list:</strong> choosing a connector in the list opens it where it is, with a few words about what it can do and requests to try, instead of jumping to Mine; one that is not connected yet opens the same way, and the Connect button on the right begins the connection.</li><li><strong>Permissions:</strong> the permissions of each connection under Mine can be folded and unfolded, and the Permissions tab of the settings has a new Connectors page where each tool can be set too.</li><li><strong>Icons:</strong> the list, the confirmation card and the settings of the connectors use the logo of each project (taken from GitHub; the first letter of the name is shown when the picture cannot be loaded).</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>A Notion connection that already exists has to be disconnected and connected again to use the new registration.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.4.0": [
    "<strong>Noureon 18.4.0 Release Notes</strong>",
    "This version adds Connectors: the third part of Extensions, which lets the model reach your own accounts at other services.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Connectors:</strong> connect Notion and Linear in Extensions → Connectors. You log in on the service's own page with OAuth (with PKCE), and Noureon never sees your password; the access token and the refresh token are kept encrypted with AES-256-GCM on the server and are not given to the browser or the model. The whole page goes to the service to log in and comes back to the app when it is done, with no pop-up window, so it also works on a phone.</li><li><strong>Tool settings:</strong> each tool can be set to allow, ask each time or refuse: reading tools start as allow and writing tools as ask each time, and after that it is up to you, with no other limit. Linear offers a read-only connection, whose token cannot write at all; the login of Notion does not tell reading from writing, so only the tool settings apply. When the tools of a service change, new or changed tools are switched off until you confirm them.</li><li><strong>The confirmation card:</strong> when the model calls a tool that is set to ask, a card appears in the steps with the connector, the tool and every input, and you can allow once, always allow or refuse; no answer in 10 minutes counts as a refusal.</li><li><strong>Safety:</strong> what a service returns is always treated as data and cannot change what you allowed; a reply makes at most 30 calls to services, and a result longer than 30,000 characters is cut. Connectors are used only in replies the server makes, not in temporary chats. When you disconnect, the token is revoked at the service where it allows that and what is kept is deleted.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>The new tables (user_mcp_connections and mcp_oauth_clients) must be applied to the database on the server side first.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update adds tables and does not change existing data."
  ],
  "18.3.6": [
    "<strong>Noureon 18.3.6 Release Notes</strong>",
    "This version reduces how far a step can go past the limit on what it writes in the sandbox.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>How often it is checked:</strong> how much the output folder of the sandbox had grown was checked once a second, so a step that wrote very fast could finish between two checks and go far past the limit. It is now checked every 250 milliseconds by default (it can be changed with the environment variable SANDBOX_DISK_CHECK_MS), which cuts the excess to about a quarter. The limit is still a measure taken at the time of a check, so a very fast writer can still go slightly past it.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>This change takes effect once the runner on the sandbox host is updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.5": [
    "<strong>Noureon 18.3.5 Release Notes</strong>",
    "This version fixes a start that could fail right after a sandbox container was ended.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Starting again:</strong> after a step ended its container for the limit of what it wrote, of memory or of time, the next step started a new container with the same name; while the old one was not yet fully removed Docker refused the start because the name was taken (exit code 125). Now what is left of a container of that name is removed before a start, and when Docker refuses a start with code 125 it is tried again a little later, three times at most.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>This change takes effect once the runner on the sandbox host is updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.4": [
    "<strong>Noureon 18.3.4 Release Notes</strong>",
    "This version limits how much a sandbox step may write, and keeps the message of a failed start from giving away information about the host.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Limit on what is written:</strong> the output folder of the sandbox is on the host’s disk, and its size limits only decided how many files were sent back, not how much a step could write, so a runaway step could fill the host’s disk. Now, if the output folder grows by more than 1 GiB while a step runs, the step is ended at once and the files it wrote are removed; the files of the earlier steps of the same reply are not touched. “The code wrote more files than a step may.” is reported, with a mark that the environment was restarted. A file with holes is counted for the disk space it really takes.</li><li><strong>Message of a failed start:</strong> when a sandbox container cannot start, the answer says only that the start failed and the exit code; the original output of Docker (which may hold paths of the host and names of images) is written only to the log of the runner.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>These changes take effect once the runner on the sandbox host is updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.3": [
    "<strong>Noureon 18.3.3 Release Notes</strong>",
    "This version fixes how the sandbox reports that the memory limit was exceeded.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Memory limit exceeded:</strong> after 18.3.2 split the Python steps and the commands into two processes, a step that used too much memory only ended the worker process, which was reported as a general “the Python process ended” without saying that the environment had restarted. It is now reported as “the code used more memory than a step may”, and it is marked that the earlier variables are gone, as before. This change takes effect once the runner on the sandbox host is updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.2": [
    "<strong>Noureon 18.3.2 Release Notes</strong>",
    "This version fixes several security issues: how search results are displayed, how formulas that cannot be rendered are displayed, the password check when old local data is imported, an event of the cloud settings sync, the pairing code of peer-to-peer sharing, and the separation of processes inside the sandbox of the advanced mode.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Search results:</strong> when searching conversations, the title and the text of the messages shown in the results were displayed as web content without being escaped, so web markup in them (for example in an imported conversation or in text produced by a model) could be run as code. Titles, text excerpts and error messages are now always shown as plain text, and the highlighting of the search words is unchanged.</li><li><strong>Display of mathematical formulas:</strong> when a formula could not be rendered, the error message put in the formula text the model wrote, and that text was added to the page after the sanitizing, so web markup in it could be run. The text of a formula is now always shown as plain text.</li><li><strong>Importing old local data:</strong> after signing in to a cloud account and choosing to import the old local data, the workspace of the old local account on this device is replaced when the step is confirmed. The old account name and password that were typed were not checked; now the name of that old account and its correct password are required before it goes on, and otherwise “The old account name or password is not correct.” is shown and the old data is left as it is.</li><li><strong>Cloud settings sync:</strong> after the lists of CLI tools and skills are merged, the page receives a notification event, and every field of that event was written into the settings. Now only the lists of tools and skills and their timestamp fields are accepted, and any other field (the keys of the models, for example) is ignored.</li><li><strong>Peer-to-peer sharing:</strong> the pairing code of a share was drawn with the ordinary random function; it is now drawn with the cryptographic random numbers of the browser, which cannot be predicted, and the code is lengthened from 5 to 8 characters (the input field, the QR code and the texts are updated with it). Both the device that sends and the one that receives must be updated to this version to connect.</li><li><strong>Sandbox of the advanced mode and the command tools:</strong> inside the sandbox, the same Python process ran both the code written by a model and the commands of the command tools, so the code could change the environment and the functions the commands were run with, make the file of a command’s credentials be written elsewhere through a link placed beforehand, or read a command while it ran. The sandbox now has two processes: a supervisor holds the channel to the runner, the commands of the tools and their credentials, and a worker only runs the Python steps, whose output and result are checked before they are passed on; the file of credentials is no longer written through links and only as an ordinary file; while a command with credentials runs, the other processes are paused and go on once the command is over and the credential file is removed. If a step ends the Python process, the step reports an error and the next steps use a new process (the earlier variables are gone). In addition, a command with credentials no longer has /opt/pip (which the steps can write and run programs from) on its PATH or PYTHONPATH, and Python does not read the user’s site folder, so a program placed beforehand is not run by a trusted command. This change takes effect once the runner on the sandbox host is updated.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.1": [
    "<strong>Noureon 18.3.1 Release Notes</strong>",
    "This version redesigns the waiting screen for image generation, with a finer dot animation.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Dot animation:</strong> the dots are now drawn directly on the page, with no card background or border. They are smaller and sparser, and their size and strength follow soft clouds that drift slowly over the grid, leaving some areas almost empty. The grid covers the area the finished image will fill, and the colour is still the accent colour currently selected.</li><li><strong>Stage captions:</strong> the text moves above the dots and fades out together with them when the image is ready.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.3.0": [
    "<strong>Noureon 18.3.0 Release Notes</strong>",
    "This version improves the waiting screen while an image is being generated: a dot animation with stage captions.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Dot animation:</strong> the waiting block shows a moving cloud pattern made of dots. The dots use the accent colour currently selected, and stay clear in both light and dark mode. When the system is set to reduce motion, a single still pattern is shown instead.</li><li><strong>Stage captions:</strong> the text at the top left of the block changes with the waiting time: “Creating the image”, “Composing the picture”, “Refining the details”, and after about 40 seconds “Still working. High-quality images take longer”. The captions follow the time and do not report real progress, so no percentage is shown.</li><li><strong>Reopening the page:</strong> when the page is closed and opened again while an image is still being generated on the server, the wait is counted from the real start time, so the captions do not start over.</li><li><strong>Transition on completion:</strong> when the image is ready, the dots fade out and give way to the image.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "18.2.0": [
    "<strong>Noureon 18.2.0 Release Notes</strong>",
    "The Help Center, the Terms of Use and the Privacy Policy have been rewritten in full, with sections and an index, covering every feature and data flow there is now.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Help Center:</strong>a new page, noureon.com/help, with 18 sections from getting started to troubleshooting; the \"Help Center\" in Settings and the footer of the home page link to it.</li><li><strong>Terms of Use:</strong>16 sections on what the service is, responsibility for accounts and data, the limits of AI replies, providers and costs, server-side running and its limits, skills and command tools, prohibited conduct, disclaimer and limitation of liability, and more.</li><li><strong>Privacy Policy:</strong>20 sections explaining what is kept in the browser and in the cloud, what is sent to providers, server-side running and how long keys are kept, the data flow of each feature, memory, voice, peer-to-peer transfer, third-party services and retention.</li><li><strong>Also:</strong>all three documents are in five languages; PRIVACY.md on GitHub is now made from the English version.</li></ul>"
  ],
  "18.1.0": [
    "<strong>Noureon 18.1.0 Release Notes</strong>",
    "The page shown before sign-in has been redone: scroll down to see, in real screens, how the Model Council, deep research and files work, followed by extensions, specs, server-side running, privacy and sign-in.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>New home page:</strong>three scrolling introductions made from screenshots of Noureon's own components, one set for the light and dark themes in each of the five languages; the footer has the updates, GitHub, the official X account @NoureonAi, the terms and the privacy policy.</li><li><strong>Link preview text:</strong>the title and description shown when noureon.com is shared are rewritten.</li><li><strong>Housekeeping:</strong>removed the sample conversations and code of the old home page, which were no longer used.</li></ul>"
  ],
  "18.0.0": [
    "<strong>Noureon 18.0.0 Release Notes</strong>",
    "This version adds Skills: once you add a skill on the Extensions page, the model follows its instructions. There are 11 official skills; you can also paste your own or upload a zip, and ask the model to help you make one. It is the first major version since the CLI store became the Extensions page.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Extensions page:</strong>the CLI store is now called Extensions and has two parts, Skills and CLI tools; its addresses are shortened to /skill and /cli.</li><li><strong>Skills:</strong>a skill is a SKILL.md file (name, description, text). The skills you paste are kept in your own cloud account, which only you can read and change, up to 50 of them; the lists of added skills are merged between devices item by item.</li><li><strong>Using a skill:</strong>type / in the message box and choose a skill, and that reply follows it; the model can also decide by itself: it sees the name and a line about each skill you allow, and loads the full text only when it needs it (you can turn off \"allow the model to use it by itself\" for each skill, and at most 5 are loaded in a reply). Normal, search and Advanced replies are all supported, on this device and on the server.</li><li><strong>Skills with files:</strong>you can upload a zip (SKILL.md with references, scripts and assets; up to 5 MB and 60 files), which is checked in the browser and again on the server, and refuses programs, installers, links and unsafe paths. The model can read the text files of a skill; Python and shell scripts run only in the server sandbox, with the skill folder mounted read only at /skills. Skills with scripts are not offered in a temporary chat.</li><li><strong>Making skills:</strong>the official Make a skill skill finds out what the skill is for, drafts it, tries it and improves it, then puts a skill draft card in the chat; its button opens a window where you read it all (every file of a draft with files can be read) and press Add to save it. The model cannot save a skill itself.</li><li><strong>11 official skills:</strong>Make a skill, Meeting notes, Proofread, Fact-check, Presentation storyline, Email writer, Research brief, Source comparison, Concept explainer, Document Q&A and Summarize. None is added by default: press + on the Extensions page; each has its name and description in five languages, and answers in the language you use.</li><li><strong>Privacy:</strong>the full text of a skill is sent with the message that uses it to the AI provider you chose (and through the server when the server makes the reply); a skill that is not used is not sent. Settings → Privacy and PRIVACY.md explain it.</li><li><strong>Clean-up:</strong>a zip that no skill points to any more (an account that was deleted, a save that did not finish) is handled by the server's daily clean-up, which only reports until it is switched to removing; nothing is deleted before that.</li><li><strong>Other changes:</strong>the thinking depth slider is a track inside a frame with a thumb ringed in the accent colour; on iPhone, while the keyboard is up, the app ends where the visible area ends, a finger no longer drags the whole page, and the @ list fits the visible area; a colour theme that comes from another device is shown at once.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update adds the table user_skills, the bucket user-skill-bundles and a clean-up function (already applied to the live project). For the model to load skills, read skill files and run scripts on the server, the server and the sandbox host need to be updated to this version."
  ],
  "17.17.0": [
    "<strong>Noureon 17.17.0 Release Notes</strong>",
    "This version gives each accent colour its own message bubble colours and adds white to the accent colours of the dark theme.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Bubble colours:</strong> in the light theme the bubble is a pale tint of the colour with dark letters, in the dark theme a deep shade of it with light letters; each of the ten accent colours has its own pair, instead of the accent simply being thinned out.</li><li><strong>Custom colours:</strong> for a colour you pick yourself, the bubble is worked out between the two neighbouring preset colours with the same proportions (light, depth, tint); a grey custom colour gets a grey bubble.</li><li><strong>Black and white:</strong> the light theme's accent colours include Black; in the dark theme the same choice becomes White (the name and the dot change too, even while the menu is open).</li><li><strong>Follow the system:</strong> with the appearance set to follow the system, when the device switches between light and dark the accent and the bubble colours change at once, with no reload.</li><li><strong>Thinking depth slider:</strong> the slider is now a track inside a frame: the filled part is the accent colour, and the thumb is a dark disc (a light one in the dark theme) ringed with the accent all round, kept inside the frame; the thinking depth button in the input box keeps the width of its longest name, and its name follows the thumb while it is dragged, so the panel above it no longer jumps sideways when the level changes.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.16.0": [
    "<strong>Noureon 17.16.0 Release Notes</strong>",
    "This version adds a judgement model: when you send a message, OpenRouter's small Decisions model judges whether it needs a web search, a file, a chart or a command tool, instead of guessing from keywords alone.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Four questions at once:</strong> with an OpenRouter key, each message makes one call that asks the judgement model four things (does it need current facts, a file, a chart, a command tool); a probability of 60% or more counts as yes.</li><li><strong>Command tools, carefully:</strong> only the tools you let the model use by itself are decided on (offered this turn or not); tools you choose with @ are always given.</li><li><strong>If it fails, the old way:</strong> with no OpenRouter key, a failed call or one slower than 1 second, the keyword lists decide exactly as before and nothing is shown; after two failures in a row it waits 10 minutes before trying again. Image conversations send nothing.</li><li><strong>Privacy:</strong> the message text (with short excerpts of the last two messages, whether a file is attached, and the names of the command tools you let the model use by itself) is sent to OpenRouter and Noureon keeps none of it; Settings → Privacy and PRIVACY.md say so.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.15.4": [
    "<strong>Noureon 17.15.4 Release Notes</strong>",
    "This version removes the fade of the side bar list under the search row and makes the fade above the account row leave no cut line.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Under the search row:</strong> the fade is removed; the list simply scrolls under the search row, and the space between the search row and the list is as it was before.</li><li><strong>Above the account row:</strong> the part of the fade closest to the edge is now fully opaque, so text right against the account row is fully covered and then fades in gradually, instead of leaving a cut line of faint half letters; at rest it covers no text of the last row.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.15.3": [
    "<strong>Noureon 17.15.3 Release Notes</strong>",
    "This version fixes the position of the side bar fade of 17.15.2: the fade stopped some distance from the edge, so part of the list under the search row was still uncovered.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Side bar fade:</strong> the position of the strips that stay at the edges of the list is measured from inside the list's padding, so in 17.15.2 they stuck 16 pixels below the edge, and the text under the search row was not faded at all for that distance and looked cut. The strips now sit exactly at the top and bottom edges of the list; a pixel measurement confirms the text at the edge is fully covered and fades in gradually.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.15.2": [
    "<strong>Noureon 17.15.2 Release Notes</strong>",
    "This version fixes again the seam where the list of the side bar was cut under the search row.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Side bar fade:</strong> the fade was a strip laid over the list from outside, and on an iPhone the scrolling list was drawn above it, so the list was cut at a hard edge under the search row. The fade is now a strip inside the list that stays at its top and bottom edges (the way the chat does it), and it covers the text on an iPhone too.</li><li><strong>Side bar background:</strong> the side bar is opaque, in the colour it used to show when it was see-through; on a phone the chat and the message box no longer show through it, and the fades at its edges match its colour exactly.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.15.1": [
    "<strong>Noureon 17.15.1 Release Notes</strong>",
    "This version fixes how the field for the P2P share code looks on a phone, the fade at the top and the bottom of the side bar, and raises the contrast of hint text in the dark theme.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>P2P share code field:</strong> on an iPhone the field where the 5-character code is typed, when receiving folders and when receiving Nouras, was drawn with the system's own inner shadow and focus frame and looked broken; it now has the same style as the other fields.</li><li><strong>Side bar fade:</strong> the fade of the list under the search row and above the account row is a longer gradient that eases out, so the first line of text is no longer cut in half; the right panel is adjusted the same way.</li><li><strong>Dark theme hint text:</strong> secondary text and hint text in the dark theme (the hint of the input, times and so on) is brighter, raising its contrast on the colour of a dialog from 2.9 to 4.3.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.15.0": [
    "<strong>Noureon 17.15.0 Release Notes</strong>",
    "This version renames \"Primary Button Color\" in the settings to \"Accent Color\", replaces its choices with ten new colours, and makes the background of a user message bubble follow the accent.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Accent color:</strong> \"Primary Button Color\" in Settings → Personalization → Appearance is renamed \"Accent Color\", with Blue (the default), Cyan, Green, Lime, Yellow, Orange, Pink, Magenta, Purple, Black and a custom colour code. The whole interface has this one accent: the send button, switches, selected frames and the bubble background all follow it.</li><li><strong>Message bubble:</strong> the \"User Message Bubble Color\" setting is removed; the bubble background is a pale tint of the accent, with a strength that suits the light and the dark theme.</li><li><strong>Dark theme:</strong> an accent that is hard to see on the dark theme is lightened automatically; black shows as a light grey on the dark theme, like the black-and-white main button.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>The colour that was chosen for the bubble background no longer applies; an accent that was chosen earlier from green, yellow, pink, orange or purple is shown as \"Custom\" with the same colour code.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; the userBubbleColor field of the settings is dropped when they are read."
  ],
  "17.14.1": [
    "<strong>Noureon 17.14.1 Release Notes</strong>",
    "This version fixes three display problems reported after the dark mode of 17.14.0 and renames the setting to \"Appearance\".",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Settings on a phone:</strong> in dark mode the whole settings page was translucent and showed the side bar behind it; it now has an opaque background.</li><li><strong>Side bar fade:</strong> the fade at the top and the bottom of the side bar did not match the colour of the side bar, so a lighter band appeared in dark mode and the text of the list showed through the gap; the fade now uses the same colour as the side bar.</li><li><strong>File preview:</strong> the board under the pages of a preview, such as slides, is darker in dark mode, the page numbers follow the text colour and are readable again, and the edge of a slide has a thin line in dark mode.</li><li><strong>Name of the setting:</strong> \"Colour mode\" in Settings → Personalization → Appearance is renamed \"Appearance\".</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.14.0": [
    "<strong>Noureon 17.14.0 Release Notes</strong>",
    "This version adds a dark mode and brings the colours of the interface under one fixed set of names.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Appearance:</strong> Settings → Personalization → Appearance has a new \"Appearance\" option with Light, Dark and Follow system. The default is Light; the choice applies at once and is synced with the cloud settings. The dark theme is a dark grey.</li><li><strong>Every screen:</strong> the main screen, the side bar, conversations, all settings tabs, dialogs, the command tool store, the Nouras store, search, deep research, the personal data panel and its charts, and the citation and source panels have a dark version; file previews (Word, PDF, slides, spreadsheets) and generated images keep a white, paper-like background.</li><li><strong>One set of colours:</strong> text has three levels and backgrounds three layers, with shared lines, accent, state colours and shadows; the pale text of the light theme (hints, message times) is darker, raising its contrast on white from 2.5 to about 3.5.</li><li><strong>Start-up screen:</strong> a person who uses the dark theme no longer sees a white flash when the page opens; the browser bar, the status bar of an installed app and its splash screen are dark too. The home-screen app on iPhone and iPad has a light and a dark start-up picture that follow the appearance of the device.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>The start-up picture on iPhone and iPad follows the appearance of the device, not the Appearance set in the app; the screen of a new model that is not listed yet starts white.</li><li>After the Appearance setting is changed, an installed app changes its splash screen only when the browser next checks for an update.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; the settings gain a colorScheme field that older versions ignore."
  ],
  "17.13.0": [
    "<strong>Noureon 17.13.0 Release Notes</strong>",
    "This version turns the Terms of Use, the Privacy Policy and the update notes into standalone public web pages that can be read and shared without signing in.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Public pages:</strong> the Terms of Use (noureon.com/terms), the Privacy Policy (noureon.com/privacy) and the full update notes (noureon.com/updates) each have their own address. They need no sign-in and do not load the app. The pages are available in 繁體中文, English, Français, Русский and Español; the language follows the browser setting and can be changed at the top right of the page. Light and dark mode follow the system.</li><li><strong>Update notes page:</strong> versions are grouped by month, and each version has a link that can be shared (for example noureon.com/updates#v17.13.0). The page has an index that folds in three levels (year, month, version) and keeps only the month being read open, so it stays short however many versions are added: on desktop it sits at the right and marks the version being read as you scroll; on phones and narrow windows the “Index” sits under the title and, once scrolled, stays in a bar at the top of the window where it can be opened. Once a page is scrolled, a button at the bottom right goes back to the top. Folds and the index sheet open and close with a short animation.</li><li><strong>Update notes in five languages:</strong> the notes of every version are available in 繁體中文, English, Français, Русский and Español. The update notes page shows the selected language, and the new-version window shows the language of the app.</li><li><strong>Entry points:</strong> “Terms and policies” and “Version info” in the settings are now links that open in a new tab; links to the Terms of Use and the Privacy Policy are added at the bottom of the sign-in page; “View full update history” in the new-version window leads to the update notes page. The former update history window in the settings and the expandable terms sections have been removed.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>The three pages are standalone web pages, not part of the app, and are not cached for offline use; they cannot be opened while offline.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.12.1": [
    "<strong>Noureon 17.12.1 Release Notes</strong>",
    "This version updates Claude 4.5 Haiku on OpenRouter to the newly released Claude Haiku 5.5.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Claude Haiku 5.5:</strong> Replaces Claude 4.5 Haiku and appears under Anthropic in the model menu. Priced at US$0.10 per million input tokens and US$0.50 per million output tokens (US$0.50 input and US$2.50 output when the prompt exceeds 100K tokens); the context length is 1M tokens, with up to 128K output tokens per response. Supports image and file input, with text output; can be used for tool calls in Advanced mode (Python).</li><li><strong>Thinking level:</strong> Five levels (Low, Medium, High, Extra high and Max); the default is Medium (the same as the default of the Anthropic API).</li><li><strong>Existing conversations:</strong> Conversations, Model Council groups and recently used models that used Claude 4.5 Haiku switch to Claude Haiku 5.5 automatically.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Claude Haiku 5.5 uses a newer tokenizer; the same text comes to about 30% more tokens than with Claude 4.5 Haiku, so the actual cost does not fall proportionally.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; existing conversations, memory and synced data are not affected."
  ],
  "17.12.0": [
    "<strong>Noureon 17.12.0 Release Notes</strong>",
    "This version adds the ability to remove a single model from a multi-model council while it is running, so that a model that is responding too slowly or is not suitable can be stopped.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>A single model can leave the council:</strong> While a council is running, a \"Leave\" button appears next to each model that is still answering. A confirmation window is shown first; once confirmed, that model stops immediately, the answer it has already produced is not included in the council result, and the remaining models finish the council. This applies to councils run on the device or on the server.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>A council must keep at least 2 models, so the \"Leave\" button is not shown when only 2 models remain.</li><li>The model that composes the final answer cannot leave; to cancel, press \"Stop\".</li><li>The provider may still charge for content a model generated before it left.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.11.0": [
    "<strong>Noureon 17.11.0 Release Notes</strong>",
    "This version moves the multi-model council to the server: once sent, the council completes even if the page is closed or the phone is locked, and the answer is already in the conversation when the page is reopened.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>The multi-model council runs on the server:</strong> When signed in to a cloud account, councils run on Noureon's server by default. The whole process (member answers, discussion, search and synthesis of the answer) is completed on the server; when the page is reopened (or the same conversation is opened on another device), it reattaches to the same progress panel and keeps showing the synthesized answer as it is produced. \"Stop\" can be pressed at any time, and the synthesized text already produced is kept.</li><li><strong>Resuming after a server restart:</strong> Completed member answers and searches are cached temporarily; after a restart only the synthesis is redone, and the models are not asked again.</li><li><strong>One model timing out does not affect the council:</strong> Each call to each model waits for at most 30 minutes; on timeout, that member is counted as failed and the other members finish as usual.</li><li><strong>No more white flash when Settings opens:</strong> Fixed a brief white flash on the screen the first time Settings is opened on a phone.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>A cloud account sign-in is required; when \"This device\" is selected, when not signed in, in a temporary chat, when keys are incomplete or when the request is too large (over 25MB), the council still runs in the browser. It also automatically runs on this device when the server cannot be reached.</li><li>The API keys used by the council (and search keys) are stored encrypted temporarily and deleted when the council ends, and are kept for 2 hours 15 minutes at most; conversation history, messages and attachments, and each model's answers pass through the server; see the Privacy tab and the Privacy Policy for details.</li><li>If the server restarts during synthesis, the synthesis is redone once, and that provider may charge twice.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.10.0": [
    "<strong>Noureon 17.10.0 Release Notes</strong>",
    "This version moves web search, for models that cannot search on their own, to the server: once sent, the search and the reply complete even if the page is closed or the phone is locked.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Search runs on the server:</strong> When web search is enabled and the model cannot search or call tools by itself (for example some NVIDIA and OpenRouter models), the server drafts search queries from the conversation, searches the web, and hands the retrieved pages to the model to answer. The reply still shows \"Searched N sites\" and [n] source labels; during the search, \"Searching with Tavily (or TinyFish)\" is shown.</li><li><strong>Search depth and fallback:</strong> The Tavily search depth chosen in Settings (Basic/Advanced) now also applies on the server (previously searches on the server were always Basic). When the chosen search service returns no results or fails, the other service is used instead (keys for both must be set), the same as in the browser.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>A cloud account sign-in is required; when \"This device\" is selected, when not signed in, in a temporary chat or when the request is too large, searching and replying still happen in the browser. It also automatically runs on this device when the server cannot be reached.</li><li>Search keys (Tavily, TinyFish) are stored encrypted temporarily, like API keys, and deleted when the reply ends; search queries and the retrieved pages pass through the server; see the Privacy tab and the Privacy Policy for details.</li><li>If the server restarts during a search, the search may be run again once.</li><li>In this version, searches for the multi-model council still run in the browser.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.9.2": [
    "<strong>Noureon 17.9.2 Release Notes</strong>",
    "This version adds a notice when a server reply fails, reduces flicker when Settings opens on phones, and fixes short conversations that could not be dragged on phones.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Notice on failure:</strong> If the page is closed after a message is sent and the server could neither complete the reply nor write the error into the conversation, an explanation (for example \"The server could not complete this reply\") is shown after the user's message when the conversation is reopened. Each failure is shown only once and does not reappear after it is deleted.</li><li><strong>Smoother opening of Settings:</strong> Previously, each time Settings was opened, its content was rebuilt while the screen slid in (most noticeable the first time), which appeared as flicker on phones. Now the first opening waits until the content is built before sliding in, and later openings no longer rebuild it.</li><li><strong>Short conversations can be dragged:</strong> Conversations with only one or two messages could not be dragged on iPhone. They now behave like long conversations: the screen follows the finger when dragged and springs back.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Only replies that failed within the last 24 hours and after the last user message are filled in.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.9.1": [
    "<strong>Noureon 17.9.1 Release Notes</strong>",
    "This version fixes images generated on the server being completed but not appearing in the conversation.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Fix for images not appearing:</strong> In 17.9.0, server image generation computed the message position incorrectly when writing the image into the conversation, overlapping the position of the user's message, so the image could not be written. The image is now written after the user's message and remains visible after the page is closed and reopened.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Image requests that were sent during 17.9.0 and failed must be sent again.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.9.0": [
    "<strong>Noureon 17.9.0 Release Notes</strong>",
    "This version adds server-side image generation: once sent, the image is completed even if the page is closed or the phone is locked, and it is already in the conversation when reopened. It also fixes the \"Where replies run\" setting.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Image generation runs on the server:</strong> When signed in to a cloud account, image generation runs on Noureon's server by default. After sending, the page can be closed, the phone locked or another device used; when the image is done it appears in the conversation automatically. If the page is reopened while it is in progress, \"Creating image\" is shown and the image is not generated twice. \"Stop\" can be pressed at any time.</li><li><strong>Preview images removed:</strong> The previews that GPT image models used to show step by step have been removed; during generation only \"Creating image\" is shown, and the full image appears once it is done.</li><li><strong>The \"Where replies run\" setting now takes effect:</strong> Previously, even when \"This device\" was selected on the Privacy tab of Settings, text replies were still handled by the server. Now, when This device is selected, both text replies and image generation run only in this browser.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Server image generation requires a cloud account sign-in; when \"This device\" is selected, when not signed in, in a temporary chat, or when the attached reference images are too large (over 25MB), images are still generated in the browser. It also automatically runs on this device when the server cannot be reached.</li><li>The server temporarily keeps the OpenRouter key encrypted and deletes it when image generation ends, keeping it for 30 minutes at most; the prompt and reference images pass through the server, and the finished image is saved in the user's own cloud space; see the Privacy tab and the Privacy Policy for details.</li><li>If the server restarts during image generation, the request may be sent again once, and the OpenRouter account may be charged twice.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.8.2": [
    "<strong>Noureon 17.8.2 Release Notes</strong>",
    "This version adds the image generation model FLUX.3 Image (Black Forest Labs) and supports more image aspect ratios and qualities.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>FLUX.3 Image:</strong> Appears under Black Forest Labs in the model menu. It can reference up to 10 images at once for editing or compositing, and can generate images up to 4K directly.</li><li><strong>More qualities and ratios:</strong> FLUX.3 Image offers five qualities (768, 1K, 1.5K, 2K and 4K) and 15 aspect ratios, including 1:1, 16:9, 9:16, 3:2, 4:3, 7:5, 5:7, 9:21 and 21:9. The newly added 768 and 1.5K qualities and the 7:5 and 5:7 ratios appear in the menu only for models that support them.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>An OpenRouter key is required; FLUX.3 Image is billed per image, and higher quality costs more (4K is markedly higher than 1K), so please watch usage.</li><li>FLUX.3 Image does not support the \"seed\" setting; entering a seed under Advanced settings may cause failures.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.8.1": [
    "<strong>Noureon 17.8.1 Release Notes</strong>",
    "This version replaces Google's image generation models with the latest Nano Banana 2.1, and shows in Settings how data is currently stored.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>New image generation model:</strong> The former Gemini 3.1 Flash Image, Gemini 3.1 Flash Lite Image and Gemini 3 Pro Image are merged into \"Gemini Nano Banana 2.1\". It supports the ratios 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9 and 21:9, as well as the very narrow or very wide 1:4, 4:1, 1:8 and 8:1; three qualities are available: 1K, 2K and 4K.</li><li><strong>Automatic switch to the new model:</strong> Conversations and settings that used the old models switch to the new model automatically; a selected 512 quality becomes 1K, because the new model has no 512.</li><li><strong>Storage method shown in Settings:</strong> A line of small text is added at the bottom of Data Management stating that data uses split storage; if the line is not shown, the old storage method is still in use.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>Image generation requires an OpenRouter key; 2K and 4K quality cost more than 1K.</li><li>Google will retire the old Gemini 3.1 Flash Image on October 29, 2026; this update has already switched to the new model, so no action is needed from users.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.8.0": [
    "<strong>Noureon 17.8.0 Release Notes</strong>",
    "This version improves page load speed and memory usage: accounts with a large amount of data (especially many images) no longer experience stutter or excessive memory use when opening.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Faster opening, less memory:</strong> Conversations are no longer stored merged as a whole but are kept separately, one per conversation, and are read one by one on opening instead of loading all data into memory at once.</li><li><strong>Images and attachments stored separately:</strong> Images and files in conversations are no longer stored together with the text, for a smoother interface and faster saving.</li><li><strong>Lighter saving:</strong> Only conversations that changed are saved again; the whole data set is no longer rewritten each time.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>The first time the app is opened after the update, it takes a few seconds to reorganize the data into the new storage method; please wait for the screen to appear before using it. Accounts with a large amount of data may take longer.</li><li>After the reorganization is complete, the result is checked first and enabled only if it is correct; if it fails, the original data continues to be used automatically and nothing is lost.</li><li>The original old data is kept for at least another 30 days and is cleared automatically only after everything is confirmed to work.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update reorganizes the data once automatically on the user's device, with no manual action needed; cloud sync and memory work as usual, and cross-device use is unaffected."
  ],
  "17.7.0": [
    "<strong>Noureon 17.7.0 Release Notes</strong>",
    "This version adds \"CLI tools\": the AI can use command-line programs such as OfficeCLI and FFmpeg, run in an isolated sandbox on the server, and the files they produce are shown below the reply.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>CLI store:</strong> \"CLI\" is added to the left sidebar (at noureon.com/cli). The officially provided tools are OfficeCLI (Word, Excel, PowerPoint), FFmpeg (audio and video), yt-dlp (downloading audio and video), csvkit (CSV), Pandoc (document conversion), SoX (audio), twitter-cli and rdt-cli. After a tool is added with \"+\", type @ in the message box to select it; each tool's details page describes its uses and limits.</li><li><strong>Asking before connecting:</strong> When a tool wants to connect to a site, it asks \"Allow this time, Always allow, Refuse\" the first time for each site; internal addresses can never be connected to.</li><li><strong>New \"Permissions\" setting:</strong> Lets you set how network requests are asked about, manage the rules for each site, let the AI use a tool by itself, and keep the login details that tools need (secure credentials, stored encrypted, which can be viewed again and deleted).</li><li><strong>Visual check:</strong> The wait time for checking and redoing presentations is extended, reducing cases where a timeout leaves the presentation unchanged.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>CLI tools require a cloud account sign-in and are used with server replies.</li><li>twitter-cli and rdt-cli require users to provide their own login details; the terms of service of X and Reddit do not allow automated access, and the account may be restricted. When using yt-dlp, please follow each site's terms and copyright rules yourself.</li><li>Third-party software and licenses can be viewed at the bottom of Settings.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no client-side data migration; the new settings sync with the cloud settings."
  ],
  "17.6.0": [
    "<strong>Noureon 17.6.0 Release Notes</strong>",
    "This version adds \"Deep research\": after a topic is given, the system first drafts a research plan, then searches and reads many web pages on its own, and finally produces a complete report with citations. It continues on the server after the page is closed.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Deep research:</strong> Choose \"Deep research\" from the \"+\" menu in the input area. After sending, the research plan is shown first; when the countdown ends, the research starts, and \"Edit\" can be pressed to change the plan or \"Start\" to begin immediately.</li><li><strong>Progress display:</strong> During the research, a progress percentage and the current step are shown; it can be paused or stopped, and additional instructions can be added in the message box at any time, with later research adjusting accordingly.</li><li><strong>Complete report:</strong> The report includes citations and can be read in full screen, with a table of contents on the left and, on the right, the sources and the research process; charts are included when the content has data. It can be downloaded as PDF, Word or Markdown.</li></ul>",
    "<strong>Notes</strong>",
    "<ul><li>A cloud account sign-in is required, and a search key must be entered in Settings; Gemini models are not currently supported.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration."
  ],
  "17.5.0": [
    "<strong>Noureon 17.5.0 Release Notes</strong>",
    "This version allows replies to be produced on Noureon's server: once sent, the reply completes even if the page is closed, the phone is locked or another device is used, and it is already in the conversation when reopened. A \"Privacy\" tab is added to Settings, where replies can be set to be produced on the server or on this device.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Server replies:</strong> Replies are now produced by the server by default (a cloud account sign-in is required). The reply is written and synced as it goes; with the page open it is displayed word by word as usual, and other devices see it live. Pressing \"Stop\" tells the server to stop and keeps what has been written; each user can have at most 5 replies at a time, each lasting at most 2 hours; when the server updates or restarts, replies in progress resume automatically from the checkpoint.</li><li><strong>Live sync and resuming:</strong> The server pushes each small piece of reply text, the thinking process and the web pages found to all open tabs and devices in real time, so that all of them show the same content at the same time. After closing the page, switching to another tab or switching to another conversation and coming back, if the reply is still being produced, the current progress is shown first and then continues in sync with the other tabs; a reply that has finished is the complete reply. If the live channel cannot be reached, it automatically switches to reading the saved messages.</li><li><strong>Always live output:</strong> The \"Output mode\" and \"Typewriter after complete output\" settings are removed; replies are always displayed as they are produced, and those who had chosen the typewriter are switched to live output automatically.</li><li><strong>Python also runs on the server:</strong> Replies in Advanced mode that need to run Python (processing files and data, producing Word/PowerPoint/Excel/PDF files and charts) now run in a container on the server that is isolated from the outside: no internet access, limited memory and time, and deleted when the reply ends. The step list is shown live in every tab, and the reply finishes even if the page is closed; the Word and PowerPoint files produced embed the open-source fonts that Noureon supplies, so they do not shift layout when opened on another computer; the files produced are saved in the user's own cloud space and are shown below the message when reopened. Earlier files in the conversation are also sent only as cloud locations and are no longer uploaded again with every send.</li><li><strong>When the sandbox has problems:</strong> When the VPS cannot be reached or the sandbox is unavailable, Python replies automatically run in the user's browser instead; a brief disconnection during execution is retried automatically with a new sandbox; if retries still fail while the page is still open and the model has not yet written an answer, the reply is also handed back to the browser to be redone.</li><li><strong>Visual check runs on the server:</strong> After a reply writes a presentation, the server automatically draws the slides as images, has the model check them visually, fixes any problems found (for presentations made with Python, the model is asked to produce them again) and writes the result as a new reply. It also completes if the page is closed; all tabs and devices show the same progress line, and during this period no tab can send messages; \"Stop\" aborts it. If the server cannot draw the images, the browser still performs the check as before.</li><li><strong>Privacy tab:</strong> Lists where replies run, what is sent when the server is chosen, the features that currently always stay on the device, and where data is stored. API keys are stored encrypted only temporarily until the reply ends (2 hours 15 minutes at most), are never kept long term and do not appear in logs or error messages.</li><li><strong>Automatic fallback to the device:</strong> When the server cannot be reached, when too many replies are running at the same time, or when this reply uses web search with a model that does not support tool calls, the reply is produced on this device instead; a brief notice is shown when the server cannot be reached or is too busy.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>Web search with models that do not support tool calls, voice input and the camera currently always run on the device.</li><li>There is a limit on the number of Python replies running at the same time; any extra ones wait in a queue.</li><li>Replies when not signed in to a cloud account and in temporary chats are also produced on the device.</li><li>When the server updates, the model stream in progress is redone once.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. After the update, replies are produced by the server by default; those who need to stay on the device can choose This device under \"Settings → Privacy\". Devices that have not yet been updated can still display replies written by the server correctly."
  ],
  "17.4.0": [
    "<strong>Noureon 17.4.0 Release Notes</strong>",
    "This version lets tool-capable models search the web and read pages by themselves, and adds inline citations: small site labels appear at the cited places in the answer, source buttons appear below it, and the right sidebar gains Timeline and Sources tabs.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Models search by themselves:</strong> Models that call tools (including in Advanced mode) can search, open web pages and find text within long pages during a reply, with up to twenty calls, and decide for themselves whether to search. Multiple searches and pages needed in the same round are fetched together, if one search source fails the other is used, content searched recently is cached, and search results carry the date of the data. Search queries are now written by the replying model from the conversation.</li><li><strong>Inline citations:</strong> After a cited sentence in the answer, a small gray rounded label appears (the site icon and name; with several sources it shows \"Site name +1\"). With only one source, a click opens it directly in a new tab; with several sources, an \"N sources\" bottom panel appears. Citations are marked for the sources of a model's built-in search, for tool-calling models and for ordinary models. Copying a reply does not include the citation marks or the execution log.</li><li><strong>Source button and Sources tab:</strong> Below a reply that has sources, a \"Sources\" button (three overlapping site icons) is added next to the copy button: on phones it opens a bottom panel, and on desktop it opens the Sources tab in the right sidebar. Each source row shows the site icon and the name the site declares for itself, the title, the date and a two-line summary; sources now open directly without a confirmation window, and the related notification is removed.</li><li><strong>Right sidebar:</strong> \"Message directory\" is renamed \"Timeline\" and, together with \"Sources\", forms two tabs; the sidebar is wider; on desktop (1024px and above) it opens by pushing the chat page aside, has no white overlay and stays open until Close, Esc or the new panel button on the right of the title bar is pressed. The earlier behavior of popping up when the mouse reached the screen edge is removed, because that hot zone covered the chat scrollbar. The timeline is changed to black-and-white dots with thin lines, shows the speaker and up to three lines of content, and no longer shows markup symbols such as bold and headings (except for tables). While the panel is open it follows the conversation: it is redrawn automatically after switching conversations, a reply finishing, editing and deleting.</li><li><strong>Phone sources panel:</strong> Fills the width, sits flush with the bottom of the screen, follows the finger when dragged using translation only, can be pulled up to nearly full screen, and can be pulled down to close.</li><li><strong>URL display:</strong> In the input box and in sent messages, URLs are shown as a site icon with a short link.</li></ul>",
    "<strong>Fixes and improvements</strong>",
    "<ul><li><strong>Scrollbars:</strong> Unified across the whole site: thin, with a rounded gray thumb and no track background. Pressing the arrows at the ends of a vertical scrollbar scrolls to the very top or bottom with 0.5-second easing; the input area no longer covers the lower part of the chat scrollbar.</li><li><strong>Gradients:</strong> Fade-outs are added below the search bar and above the account bar in the left sidebar, and below the tabs and at the bottom of the right sidebar, so content is no longer cut off by a line when scrolling.</li><li><strong>Highlight in Sources and Timeline:</strong> The row under the mouse pointer now follows in real time during scrolling instead of waiting until scrolling ends; the Timeline no longer has a stuck gray background.</li><li><strong>Sidebar toggles:</strong> Fixed an issue where pressing the top-left menu button while the right sidebar was open (window narrower than 1024px) closed the right sidebar but did not open the left sidebar; fixed a transparent overlay still covering the chat page after the right sidebar was collapsed on desktop, which made the chat page unclickable.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>The names and dates of sources depend on the data provided by each site and search service; when a site has no name, its URL is shown.</li><li>The \"Sources\" tab in the right sidebar lists only the sources of the latest reply that has sources, or of the reply the user pressed, not a combined list for the whole conversation.</li><li>The arrows at the ends of the scrollbar are drawn by the browser and are available only in browsers on some desktop operating systems, not on phones.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. The sources in a reply's execution log gain number, date and summary fields, which are saved with the message; devices that have not been updated ignore these fields and can still display source rows in the old style. Existing conversations, memory and synced data are not affected."
  ],
  "17.3.1": [
    "<strong>Noureon 17.3.1 Release Notes</strong>",
    "This version folds in-progress steps into one line, adds several fixes for the visual check and editing, and makes the search bar's site icon fall back to the next site when the first site has no icon.",
    "<strong>Fixes and improvements</strong>",
    "<ul><li><strong>In-progress steps:</strong> While a reply is being made, the process is folded into one line describing where it is; the steps appear when it is opened (this can be set to expand by default in Settings). The model's thinking becomes a step under \"Working\", and the step timer stops when it ends. After the model has been quiet for a while, \"Writing the code\" is shown, and the words said during the quiet period are revealed gradually instead of all at once. Replies that only search the web and do not run code also get the same \"Processing time\" line. The purpose of each step is now given in the call's note field instead of in text output before the call, so every word of output is part of the answer and is displayed as soon as it appears.</li><li><strong>Visual check:</strong> Slide screens are captured only after fonts have finished loading, so the images the model sees contain text; when the visual-check reply cannot be parsed, the model is asked once more, with no length limit, and the reason is explained in each language; the message a check belongs to is found in the live conversation by message ID, which fixes presentations redone after a refresh being discarded and results being wrongly discarded when the message could not be found.</li><li><strong>Site icons:</strong> Site icons are now fetched by this site's own server (not through a third-party icon service), and sites without an icon no longer show a blank; the search bar's icon moves on to the next site when the first has none, until one is found.</li><li><strong>Editing and sending:</strong> A conversation truncated by editing stays truncated (the truncation point is marked and takes priority over longer copies, and messages after the truncation are synced to the cloud as deletions); replies and visual checks are stopped before an edit truncates the conversation; the notice shown when sending is locked is now displayed in full.</li><li><strong>Other:</strong> The \"[File: filename]\" marker embedded in a reply is removed when a file card exists, and the model is reminded not to write it; the arrow on the phone's collapsed row turns back; a conversation with very short content can still be scrolled; the close button of the file preview no longer has a focus outline. Cloud sync settings gain a \"Sync now\" button and the sync status of each type of data.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; existing conversations, memory and synced data are not affected."
  ],
  "17.3.0": [
    "<strong>Noureon 17.3.0 Release Notes</strong>",
    "This version lets web search for OpenRouter and NVIDIA models use either Tavily or the free TinyFish, and adds reading of URLs in messages; it also adds automatic retirement of expired models and locking of sending during the visual check, and readjusts scrolling at the bottom of the chat on iPhone.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Selectable search source:</strong> \"Search source\" is added in Settings; choose Tavily or TinyFish, and only the API key of the chosen source is needed. Choosing TinyFish shows the TinyFish key field and a link to apply for a key. The default remains Tavily, and existing settings are unaffected.</li><li><strong>Reading URLs in messages:</strong> OpenRouter and NVIDIA models cannot open links themselves; when a message contains a URL, the app first reads the text of the page and then gives it to the model. The reading function of the chosen search source is used first (Tavily Extract or TinyFish Fetch); when there is no key or the page cannot be read, the other source reads it, and a key for only one of the two is enough. At most 5 URLs are read at a time, up to 15,000 characters per page and about 45,000 characters in total.</li><li><strong>URLs trigger search:</strong> When a message contains a URL, web search is enabled for that request regardless of the auto-search setting (when the model can search and the key is set), and a notice of the automatic activation is shown; the conversation's own search switch is unchanged.</li><li><strong>Read results and failure explanations:</strong> A \"Read N pages\" source row is added above the reply, separate from \"Searched N sites\". When a URL cannot be read, or no reading key is set, the model is told so and is asked to explain this honestly to the user rather than guess the content of the page. The council also reads URLs and provides them to the first-round members and the synthesizing model.</li><li><strong>Automatic retirement of expired models:</strong> A model with a retirement date is removed from the model list automatically on that day, and conversations and saved settings that use it switch to the default model, with no manual removal needed. A test model, Space Bunny Alpha (OpenRouter, free, supports image and video input, thinking level from Low to Max), is added, scheduled to retire on 2026-10-05, with the retirement date shown in the menu.</li><li><strong>Sending locked during the visual check:</strong> While the automatic visual check of a presentation is running, no new message can be sent in that conversation, and the input box states the reason; sending is released immediately when the check completes or \"Stop\" is pressed.</li></ul>",
    "<strong>Fixes</strong>",
    "<ul><li><strong>iPhone chat bottom scrolling:</strong> Removed the touch listeners that prevented pinch zoom and could delay swipes while the page was busy (Safari gesture events are used instead); when the finger-release signal is lost, scroll protection no longer wrongly assumes a finger is still pressed; the chat and the thinking, code and output boxes keep a small extra scroll range at the very bottom, so that a swipe starting from the very bottom scrolls normally.</li><li><strong>Thinking row spacing:</strong> Fixed the expand arrow sitting right next to the seconds count.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>Reading URLs depends on the Tavily or TinyFish service; PDFs, sites that require sign-in and sites that block automated reading may not be readable, in which case the model says so honestly.</li><li>For complex, multi-condition queries, TinyFish search may fall short of Tavily advanced search according to third-party evaluations; the response formats of TinyFish and Tavily Extract are implemented according to their documentation, so please report any abnormal reading results.</li><li>If scrolling on iPhone still has problems, please report them with a screen recording attached.</li><li>Space Bunny Alpha is an anonymous test model, and its provider may adjust its behavior before it is retired.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Settings gain a search source field and a TinyFish key; if not set, Tavily is kept. Like other API keys, the TinyFish key is treated as a sensitive setting and is masked on export. The execution log of a reply gains a \"read\" marker for sources; devices that have not been updated ignore it."
  ],
  "17.2.1": [
    "<strong>Noureon 17.2.1 Release Notes</strong>",
    "This version updates Claude Sonnet 5 and OpenAI GPT-6 Sol on OpenRouter to the newer Claude Sonnet 5.5 and GPT-6.1 Sol.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Claude Sonnet 5.5:</strong> Replaces Claude Sonnet 5. The price is unchanged at US$2 per million input tokens and US$10 per million output tokens; supports image and file input; the thinking level has five steps (Low, Medium, High, Extra high and Max), with High as the default.</li><li><strong>OpenAI GPT-6.1 Sol:</strong> Replaces OpenAI GPT-6 Sol. The price is unchanged at US$2 per million input tokens and US$10 per million output tokens; supports image and file input. The thinking level changes to Low, Medium, High, Extra high and Max; \"Fast mode\" is no longer offered, and the default is Medium.</li><li><strong>GPT-6.1 Sol in Advanced mode:</strong> OpenAI documentation states that tool calls for this model require the Responses API, so in Advanced mode (Python) replies, every round for this model goes through OpenRouter's Responses API; thinking summaries are still shown live, and the model's thinking and tool calls are carried back unchanged between rounds. Ordinary conversations, Standard mode and other models keep the original call method.</li><li><strong>Existing conversations:</strong> Conversations, Model Council groups and recently used models that used Sonnet 5 or GPT-6 Sol switch automatically to the new versions; GPT-6 Sol conversations set to \"Fast mode\" use the default \"Medium\".</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>The Responses API path that GPT-6.1 Sol uses in Advanced mode is implemented according to the OpenAI and OpenRouter documentation; if an error appears in Advanced mode, please report the error message.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; existing conversations, memory and synced data are not affected."
  ],
  "17.2.0": [
    "<strong>Noureon 17.2.0 Release Notes</strong>",
    "This version changes the execution process in Advanced mode into a processing panel with one line per step, adds a source row for web search, and lets Gemini use its built-in search and Python together.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Processing panel:</strong> A line \"Processed for 10m 28s\" is shown above the reply; when expanded, each step is one line of gray text that can be expanded individually. Code steps have a terminal icon, searches have a globe icon, and thinking is text only. The time in the title is the total time of the whole reply (search, thinking, execution and file handling); for old replies, the sum of the times of the steps and thinking is used instead. Replies with only thinking and no other steps keep the original single \"Thinking process\" line.</li><li><strong>Step content:</strong> When each code step is expanded, the code appears in a light card labeled \"Python\" with a copy button, syntax-highlighted and scrolling horizontally when too long; the output is shown below the card, and failed steps are marked in red. Collapsed steps show no expand arrow, which appears only on hover and points down when expanded; touch devices have no hover state, so no arrow is shown when collapsed. Step names no longer say \"Nth time\".</li><li><strong>Live display matches the saved one:</strong> The step list while a reply is in progress and the saved processing panel use the same styles, so what is seen matches what is seen when the reply is reopened later. The saved panel expands and collapses with an eased animation and respects the system's \"Reduce motion\" setting.</li><li><strong>Explanations between steps:</strong> What the model says before running code is shown as normal text between the steps, no longer mixed into the final answer, and is saved with the reply. One line is added to the system instructions: before each call of the execution tool, explain in one sentence what will be done and why. The first 400 characters at most of each round are buffered temporarily to decide whether they are an explanation or an answer; short answers appear all at once only when the round ends, and long answers stream as usual.</li><li><strong>Thinking collapsed by default:</strong> Thinking in progress no longer expands automatically; the user expands it when needed, and thinking that has been expanded is not closed when new content arrives. The same applies to the \"Thinking\" line in Standard mode.</li><li><strong>Search sources:</strong> For replies using Tavily or Gemini's built-in search, the processing panel shows \"Searched N sites\", which expands into site icons and domain names. Clicking a source first shows a confirmation window, and only after confirming does it open in a new tab; the window has a \"Don't remind me again\" checkbox, and this choice is remembered only on this device. The small icons are fetched by the browser directly from the site's /favicon.ico, and a globe icon is shown when one cannot be fetched. Only http and https URLs are accepted. Gemini returns Google redirect URLs, so the domain name it provides is shown.</li><li><strong>Gemini searching and running Python together:</strong> Gemini does not allow built-in search and function tools in the same request, so it used to fall back to Standard mode. Now it first runs a search on its own, produces a short summary, and hands the summary to the Python-running turns as reference material. During the search the progress line shows \"Searching the web\", which changes to \"Searched N sites\" when done; search time counts toward the total time; if the search fails, the reply proceeds as usual, only without a summary.</li></ul>",
    "<strong>Other improvements</strong>",
    "<ul><li><strong>Press feedback:</strong> All pressable controls dip slightly and spring back when pressed, and disabled controls shake slightly when pressed; hover styles apply only on devices with a pointer.</li><li><strong>Busy spinners:</strong> Buttons that require waiting, such as export, import, cloud data import, sign-in and image operations, show a spinner while processing.</li><li><strong>Files:</strong> When a file block that the model writes separately has the same name as a document produced by the design system, an extra blank card no longer appears; Word, PowerPoint, Excel and PDF file blocks with empty content are no longer shown as cards, and blank files are no longer produced.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>Search sources are supported only for Tavily and Gemini's built-in search; the built-in search of other providers does not resolve sources. Gemini's sources appear only after the reply is complete, and the Google redirects may stop working in the future.</li><li>Gemini's search is performed only once at the very beginning; the model cannot search again by itself while running code.</li><li>The explanations between steps depend on whether the model writes them as instructed.</li><li>There is currently no settings switch to restore \"Don't remind me again\"; the only way is to clear this site's data.</li><li>Blank file blocks that the model writes by itself in Standard mode are not covered by this change.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. The execution log gains three fields (total time, search sources and step explanations), which are saved with the message; devices that have not been updated ignore these fields and can still display steps in the old style. Existing conversations, memory and synced data are not affected."
  ],
  "17.1.1": [
    "<strong>Noureon 17.1.1 Release Notes</strong>",
    "This version fixes issues with the input area, model picker, chat scrolling and thinking display on phones and iPhone, and adjusts the page header.",
    "<strong>Fixes</strong>",
    "<ul><li><strong>Phone input box:</strong> Changed to two rows, with input on top and tools below, keeping the microphone button; the Settings title is kept, and when returning from Settings the back button returns to its original position.</li><li><strong>Phone model picker:</strong> Opens at the same position as the \"Design\" picker, with a fixed size that no longer changes or jitters during search and when the keyboard opens and closes; the highlight of the cancel button is cleared when the picker is closed from outside.</li><li><strong>Voice input:</strong> The waveform shown while dictating is enlarged.</li><li><strong>Header:</strong> Changed to a thin solid block of fixed height with no divider line, with messages fading out at its lower edge; the height no longer changes depending on whether the temporary chat button appears. When switching conversations, the previous conversation fades out instead of switching abruptly.</li><li><strong>Chat scrolling (iPhone):</strong> The phone's chat column is no longer a second scroll container; a swipe that starts at the bottom of the conversation stays on the conversation and no longer bounces back to the bottom. Opening a conversation no longer jitters first.</li><li><strong>Thinking and code boxes (iPhone):</strong> They can be scrolled normally for reading while a reply streams, and content is not moved under the finger; they can also be swiped up directly when resting at the bottom, with 2 pixels reserved at each end of the scroll box. Text that appears during streaming fades in instead of being blurred.</li><li><strong>Thinking display:</strong> When \"Stop\" is pressed in Advanced mode, the thinking produced so far is kept and marked \"Thinking interrupted\", collapsed by default; when expanded again it jumps to the latest content; thinking continues to be output while the user scrolls up to read; the thinking row responds to a single tap and no longer needs several.</li><li><strong>Reply time and copy:</strong> The time and copy row of each reply is fixed at the far right.</li><li><strong>Bubble color menu:</strong> Fixed the menu collapsing abnormally.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>If scrolling on iPhone still has problems, please report them with a screen recording attached.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration; existing conversations, memory and synced data are not affected."
  ],
  "17.1.0": [
    "<strong>Noureon 17.1.0 Release Notes</strong>",
    "This version redesigns the model selection next to the input box, adds nameable groups to the Model Council, and improves the controls for thinking level, voice input and notifications.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Model picker:</strong> Single model and Model Council are merged into one button and one panel next to the input box, replacing the model menu in the header and the council panel; the top of the panel switches between \"Single model\" and \"Council\". Single model becomes one searchable list grouped by company, with no more tapping through provider, tier, company and category; each row has two lines, the price and description are placed in a tooltip, and more models are visible at once.</li><li><strong>Recent:</strong> The three most recently used models are shown at the top of the single-model list and of the council's member and combiner lists; the list is updated when a model is selected or a message is sent, the model in use is always among them, and these models are also still kept in their original company groups.</li><li><strong>Council groups:</strong> Up to five groups can be saved, each with a name, members and a combiner, and a group is applied with a click; the current setup can be saved as a new group, and on the edit page a group can be renamed (up to 20 characters), have its members and combiner reselected, and be deleted. Consensus or discussion is not part of a group. The council label on the input box now shows only \"Consensus\" or \"Discussion\".</li><li><strong>Thinking level:</strong> Moved out of the model list into a separate button next to the input box (the current level is shown in gray) with a narrow panel. Adjustment is now a stepped slider: one dot per level, with a knob taller than the track, jumping step by step while dragging and showing the level name live, and saving only after release; the arrow keys, Home and End also work, and devices that support vibration give a light buzz at each step.</li><li><strong>Voice input:</strong> After the microphone is pressed, the whole input row becomes a dictation row: a dimmed \"+\", a waveform that grows with the volume, and cancel (✕) and done (✓). On completion the ✓ becomes a spinner, and the text is appended after the original message only once it is done; Enter completes, Esc cancels, and Ctrl+Shift+D starts or completes. Hovering over the microphone shows a tooltip and the shortcut in the interface language. Voice input in the search window is unchanged.</li><li><strong>Top-right notifications:</strong> Changed to white cards with a thin border, with small icons distinguishing success, warning and error, and optionally one action button and a close button; at most 3 are shown at once and the rest are queued, an identical message only updates the existing one, the countdown pauses while the pointer rests on it, notifications stay for 3 to 6 seconds, and on phones they sit at the top edge of the screen. The search notice shown when opening the Model Council is shortened to one sentence, with an \"Enable search\" button.</li><li><strong>Thinking display:</strong> Thinking uses the same style while in progress and after it is finished; in Advanced mode, once the model starts outputting the answer, the thinking row ends and collapses, recording the time spent thinking. The collapse and expand transitions and the panel open/close and page-change animations are adjusted together, and respect the system's \"Reduce motion\" setting.</li></ul>",
    "<strong>Other improvements</strong>",
    "<ul><li>When switching between single model and council, selecting a model, or saving a group, the screen updates first and saving begins only after the screen has been drawn, so it no longer waits for all conversations to be written.</li><li>The \"Design\" button on the input box preloads the picker when the browser is idle or when the pointer or a finger comes near; the picker is drawn only once and kept, thumbnails are drawn one at a time in idle moments, and a spinner is shown first if they are not loaded in time; the panel no longer applies a background blur.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>\"Recent\" follows the order of most recent use and does not count how many times a model has been used.</li><li>The price and description are placed in tooltips, which cannot be seen on touch devices without a pointer.</li><li>The voice waveform requires microphone permission, and the browser must allow the microphone to be used together with speech recognition; otherwise the waveform only fluctuates slightly, and the other functions are not affected. If Ctrl+Shift+D is taken by the browser, press the microphone instead.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Settings gain two fields, \"Council groups\" and \"Recently used models\", which older versions ignore; existing conversations, memory and synced data are not affected."
  ],
  "17.0.0": [
    "<strong>Noureon 17.0.0 Release Notes</strong>",
    "This version lets AI replies produce and preview files such as Word, Excel, PowerPoint and PDF directly, adds an \"Advanced\" way of making them that runs Python in the browser, and provides live display of the thinking process, execution steps and automatic visual check.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Downloadable files:</strong> Files in AI replies appear as cards that can be previewed and downloaded, and multiple files in the same reply can be obtained at once with \"Download all (ZIP)\". Supported formats are text-based ones such as Markdown, CSV, JSON and code, as well as Word (docx), Excel (xlsx), PowerPoint (pptx) and PDF; HTML files are previewed in an isolated sandbox. On iPhone, non-Safari browsers such as Chrome save files through the share sheet.</li><li><strong>PowerPoint:</strong> 17 layouts, with support for native charts and tables, icons, speaker notes, uploaded images and slide preview. The AI adaptive design can be used according to the content, or one of 20 templates can be specified; when a template is specified, the program enforces it, and only the primary and accent colors may be adjusted in the conversation.</li><li><strong>Word and PDF:</strong> Word offers 9 templates and AI adaptive design, a cover page and font embedding, and can be viewed with page preview; PDF shares the same design with Word, all fonts are subset and embedded (including Simplified Chinese, Japanese, Korean and monochrome emoji), and it supports table-of-contents page numbers, bookmarks, vector charts, math formulas and PDF.js preview.</li><li><strong>Excel:</strong> Fixed styles with an adjustable primary color, a formula policy with cached values, frozen panes, filters and merged cells, and support for native charts and worksheet preview (including filter buttons).</li><li><strong>\"Design\" menu:</strong> The \"Design\" button in the input box is split into two pages, Presentations and Word/PDF, and \"Mode: Standard / Advanced\" is added. New conversations default to Advanced, and the default can be changed in Settings.</li><li><strong>Automatic visual check:</strong> After a vision-capable model writes a presentation, the program converts each slide into an image and has the model check it for one round; when problems are found, a new reply containing the corrected file is added. Each file is checked only once, and the check can be turned off in Settings. The check progress is shown as one line below the message, which can be expanded to see each step, and the check can be stopped.</li><li><strong>Advanced mode (Python):</strong> The model can run Python 3.14 and packages such as numpy, pandas, matplotlib, python-docx, python-pptx, openpyxl and reportlab in an isolated sandbox (run.noureon.com) in the browser, to analyze uploaded files, compute charts precisely and produce files. The first use requires a download of about 30 MB. Tool calls with Gemini and OpenRouter are supported; when the model does not support them, the browser does not support them, or the Model Council or Learning mode is used, Standard mode is used automatically and the reason is explained.</li><li><strong>Free-form file creation:</strong> In Advanced mode, the model designs Word, PowerPoint and PDF files itself by default; when a design template is selected, files of that type are handed to the design system instead. The sandbox has the Inter and Source Han Sans and Serif fonts (Traditional and Simplified Chinese, Japanese, Korean) built in, and Word and PowerPoint files automatically embed the fonts they use after the reply ends. Files are produced only when the user asks for a file or provides one; ordinary writing and Q&A are answered in text.</li><li><strong>File storage and preview:</strong> Files produced by Python are saved in the message and are synced, exported and shared with the conversation; custom-built xlsx and pptx readers are provided to preview freely designed files, and other files such as images and ZIP can also be previewed or downloaded. When a file is missing on a device, \"Run again\" can restore it. Freely designed presentations also go through the visual check, and when problems are found, the model re-runs Python to produce a corrected version.</li><li><strong>Execution display:</strong> A step list is shown in the message from the start of a reply: thinking, preparing Python, the code of each run, the live output and the files produced (images as thumbnails); running steps show a timer, and failed steps keep the error. Completed steps collapse to one line, and expanding and collapsing have a brief transition animation, respecting the system's \"Reduce motion\" setting.</li><li><strong>Thinking display:</strong> In any conversation, whenever the model sends thinking, an expandable thinking block is shown above the answer, and it is kept after completion as \"Thinking process\" or \"Thinking summary\" and can still be viewed after a refresh. A model's own thinking is labeled \"Thinking process\"; for models whose provider supplies only a summary (such as Gemini and Claude), it is labeled \"Thinking summary\". Reading earlier thinking is not forced to scroll to the latest content; if the reply is stopped before the answer appears, the thinking is kept as \"Thinking interrupted\" with the content generated so far. A thinking-stream parameter is added to requests to NVIDIA models.</li></ul>",
    "<strong>Other improvements</strong>",
    "<ul><li>When a page was already open before a new version was deployed, a failure to load the new files now shows \"Noureon has just been updated to a new version\" with a reload option, instead of the browser's raw error, and no repeated reload occurs within one minute.</li><li>When \"Stop\" is pressed, the partial reply already received is kept; a reply in progress is kept when switching conversations.</li><li>Code in chat messages and in the file source view is colored by language; the NVIDIA and OpenRouter model catalogs are updated; DOMPurify is upgraded to 3.4.13.</li></ul>",
    "<strong>Known limitations</strong>",
    "<ul><li>The thinking display depends on the provider: Gemini and Claude supply only summaries, and the OpenAI series does not supply thinking text, so in these cases a summary is shown or nothing is shown.</li><li>The preview of a freely designed PowerPoint is drawn approximately by the custom-built reader; shape gradient fills, shadows and some chart details differ from PowerPoint, and the downloaded file is authoritative.</li><li>NVIDIA models currently do not support tool calls and do not use Advanced mode.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Conversations containing execution logs or files are synced to other devices; devices that have not yet been updated to this version show the execution log as a block of raw text and cannot see the files produced by Python, so please update them first. Existing conversations, memory and synced data are not affected."
  ],
  "16.9.1": [
    "<strong>Noureon 16.9.1 Release Notes</strong>",
    "This release improves the save action for temporary chats on desktop, preventing the message timeline on the right from interfering with the bookmark button.",
    "<strong>Fixes</strong>",
    "<ul><li><strong>Save action:</strong> The temporary chat status and bookmark button area at the top right no longer triggers the message timeline, so a temporary chat can be saved permanently reliably.</li><li><strong>Message timeline:</strong> On desktop, the hover trigger area along the right edge now starts below the top bar. The existing ways of opening it are unchanged.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Existing regular chats, temporary chats and memory data are not affected."
  ],
  "16.9.0": [
    "<strong>Noureon 16.9.0 Release Notes</strong>",
    "This release adds a temporary chat mode that can be converted to a regular chat at any time, with a clear choice of memory access and a clear privacy boundary.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Temporary chat:</strong> Can be started from the bottom left of the chat interface. Temporary content does not appear in chat history, search, export or cloud sync, and does not create new memories.</li><li><strong>Personalization controls:</strong> Before starting, a chat can be set to reference existing memories, or to use a non-personalized mode that ignores memories, plugins and custom instructions.</li><li><strong>Permanent saving:</strong> Once a chat has started, it can be saved permanently from the bottom left, and it is converted in place to a regular chat. Content from before saving is not written back into memory retroactively.</li><li><strong>Interface status:</strong> Temporary mode shows its status at the top right, the notice in the center reuses the position of the greeting, and the bottom-left controls no longer shift or cover the main content.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Existing regular chats, memories and sync data are not affected."
  ],
  "16.8.0": [
    "<strong>Noureon 16.8.0 Release Notes</strong>",
    "This release reworks the desktop input bar and its attachment-feature interactions, and fixes the layout stability of the attachment-feature menu on mobile.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Input bar:</strong> The desktop width, spacing, corner radius, shadow and top-edge hairline have been readjusted. Long text extends downward, and an expand control is provided beyond ten lines. Attachments and feature tags no longer deform the input bar.</li><li><strong>Attachment features:</strong> Camera, image, file, web search, Model Council and Learning Mode now use six original PNG icons. The desktop menu adds item highlighting and hides the move-to-bottom button when expanded, and the mobile menu also keeps a compact layout.</li><li><strong>Inline features:</strong> Supported feature tags can be inserted on any line and at any position of the cursor, and can be selected, copied and deleted with Backspace like text. After sending, they stay at the same horizontal level as the message text.</li><li><strong>Stability:</strong> Fixed the issues where attachment features could not be activated again after a message was sent, and where selecting the same attachment repeatedly did not trigger.</li></ul>",
    "<strong>Compatibility</strong>",
    "This update requires no data migration. Existing chats, attachments and model settings are not affected."
  ],
  "16.7.1": [
    "<strong>Noureon 16.7.1 Release Notes</strong>",
    "This release syncs the latest model lists, prices and multimodal capabilities for Gemini, OpenRouter and NVIDIA.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Model upgrades:</strong> Gemini is updated to 3.8 Flash; Claude Fable is updated to 5.1; OpenAI GPT-5.5 is updated to GPT-6 Astra.</li><li><strong>New models:</strong> OpenRouter adds Z.ai GLM 5.3 Flash; NVIDIA is updated to DeepSeek V4 Pro 0813 and Kimi K3.</li><li><strong>Capabilities and prices:</strong> Thinking levels, image input capabilities and prices are updated according to official data, and the DeepSeek descriptions are unified as concise input/output prices.</li><li><strong>Model cleanup:</strong> Ox Alpha is removed; existing model selections fall back safely through the settings migration mechanism.</li></ul>",
    "<strong>Compatibility</strong>",
    "Existing settings for Gemini 3.7 Flash, Claude Fable 5, GPT-5.5 and older NVIDIA models are migrated automatically to the corresponding new models."
  ],
  "16.7.0": [
    "<strong>Noureon 16.7.0 Release Notes</strong>",
    "This release adjusts the streaming presentation and layout stability of chat content, and fixes several issues with math formulas, charts, tables and message actions.",
    "<strong>Main changes</strong>",
    "<ul><li><strong>Math formulas:</strong> Fixed KaTeX command parsing in the production environment, and the splitting of inline delimiters and paired stretchy delimiters across lines. Formulas continue to render live as content streams in, and line wrapping and local horizontal scrolling of long formulas are improved.</li><li><strong>Charts and tables:</strong> While a chart is being generated, the raw code is no longer shown; a localized status message appears instead, and the chart is displayed as soon as the data is complete enough to render. While a table is being generated, repeated rebuilding that caused flicker is avoided, and the existing DOM and scroll state are preserved once it completes.</li><li><strong>Chat layout:</strong> The vertical spacing of user messages and assistant replies, the rhythm of headings and the use of dividers are adjusted to reduce unnecessary visual separation.</li><li><strong>Message and media actions:</strong> Fixed the copy and edit buttons of user messages on desktop hiding too early when the pointer moves over them, and a single image not being right-aligned on mobile.</li></ul>",
    "<strong>Compatibility</strong>",
    "This release does not change existing chat data, account data or the sync format."
  ],
  "16.6.7": [
    "<strong>🚀 Noureon 16.6.7: Video Preview and NVIDIA Model Updates</strong>",
    "This update fixes blank video thumbnails and the color of the media close button, and syncs the latest NVIDIA DeepSeek model.",
    "<strong>✨ What's new:</strong>",
    "<ul><li><strong>🎬 Video thumbnails:</strong> The video module in the input bar and after sending now captures a visible frame as the thumbnail, and uses a dark background while loading.</li><li><strong>✕ Media controls:</strong> The remove and close X buttons on image and video previews are now always shown in white.</li><li><strong>🧠 NVIDIA models:</strong> DeepSeek V4 Flash is updated to DeepSeek V4 Flash 0731, which supports three thinking levels (off, high and max), and existing model settings are migrated automatically.</li></ul>",
    "Noureon will continue to improve the multimedia experience and model support."
  ],
  "16.6.6": [
    "<strong>🚀 Noureon 16.6.6: New Visual Reasoning and Stealth Test Models</strong>",
    "This update adds the latest OpenRouter models, and adds a first-use terms confirmation for third-party Stealth models.",
    "<strong>✨ What's new:</strong>",
    "<ul><li><strong>🧠 New models:</strong> Adds the free test version Ox Alpha, and DeepSeek V4 Flash Vision Exp, which supports image input.</li><li><strong>🔐 First-use confirmation:</strong> The first time Ox Alpha is selected, the Stealth Model Terms are shown. After confirmation the state is saved and the prompt is not repeated.</li><li><strong>🌍 Multilingual and capability data:</strong> Syncs the terms prompt, thinking levels, image input capabilities and latest prices across the five interface languages.</li></ul>",
    "Noureon will continue to update model support and user protection measures."
  ],
  "16.6.5": [
    "<strong>[Noureon 16.6.5: Model List and Provider Support Updates]</strong>",
    "This update refreshes model versions, capability labels and prices based on the latest model data from the Google Gemini API and OpenRouter, and streamlines provider integrations.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>⚡ New-generation models:</strong> Gemini is upgraded to 3.7 Flash; OpenRouter updates DeepSeek, Qwen and Grok, and adds the free versions of GLM 5.3 and Nemotron 3.5 Lightning.</li><li><strong>🧠 Capability data sync:</strong> The selectable thinking levels, image input support, model prices and release ordering are updated according to provider data.</li><li><strong>🧹 Provider cleanup:</strong> The NVIDIA list keeps only DeepSeek, MoonshotAI, Step and Z.ai models; Xiaomi models and the native Step Plan provider integration are removed.</li></ul>",
    "The Noureon team"
  ],
  "16.6.4": [
    "<strong>[Noureon 16.6.4: More Stable Search on Mobile]</strong>",
    "This patch release continues to improve chat search on mobile, making the screen more stable and the interaction cleaner when the on-screen keyboard opens and closes.",
    "<strong>✨ Fix highlights:</strong>",
    "<ul><li><strong>⌨️ More stable keyboard transitions:</strong> The way the mobile browser's visible area is synchronized has been adjusted, reducing screen jumping, delay and brief flashes of the chat background when the keyboard opens and closes.</li><li><strong>📱 Search controls no longer covered:</strong> The input bar and mode selection are now laid out according to the visible area, so search results can still be viewed normally while the keyboard is open.</li><li><strong>✨ Cleaner idle screen:</strong> The magnifier icon and the “Search chats” hint in the center of the mobile search page are removed, so these elements no longer lag or jump when the keyboard switches.</li></ul>",
    "The Noureon team"
  ],
  "16.6.3": [
    "<strong>[Noureon 16.6.3: More Intuitive and Stable Chat Search]</strong>",
    "This patch release reorganizes the chat search experience so that chat content can be found faster on both desktop and mobile.",
    "<strong>✨ Fix highlights:</strong>",
    "<ul><li><strong>🔎 Three search methods:</strong> The title keyword, content keyword and natural language modes are kept, and the currently selected mode follows the user's custom interface colors.</li><li><strong>💬 Clearer results:</strong> Search lists only chats that already exist in the history, uses a single simple chat icon, and removes yellow highlighting, relevance levels and extra preview actions.</li><li><strong>🖥️ Desktop redesign:</strong> A centered search window is used, and the arrangement of the input bar, mode switch, voice and close controls is adjusted to reduce unnecessary whitespace.</li><li><strong>📱 More stable on mobile:</strong> A white search page suited to touch and the on-screen keyboard is used, improving flicker, jumping, obstruction and invisible results while typing.</li></ul>",
    "The Noureon team"
  ],
  "16.6.2": [
    "<strong>[Noureon 16.6.2: Clearer Safety Boundaries and Scope for Nouras]</strong>",
    "This patch release makes Nouras keep clearer boundaries of responsibility in chats, while preventing personalized instructions from affecting background processing.",
    "<strong>✨ Fix highlights:</strong>",
    "<ul><li><strong>🛡️ Reminder when creating high-risk Nouras:</strong> When creating or editing a custom Noura in a high-risk professional field such as medical, psychological, legal or investment, a reminder is shown that it is not professionally verified and cannot replace qualified professional help. Users can still decide whether to continue creating it.</li><li><strong>💬 Chat and background tasks separated:</strong> Noura instructions are applied only to answers visible to the user and to Model Council discussions. They do not enter background tasks such as search, attachment translation or memory organization, reducing unintended personalization effects.</li><li><strong>🤝 Safer mental health Nouras:</strong> “Inner Journey” and “Mindful Guide” are explicitly positioned as assistants for information and organizing thoughts, and do not provide diagnosis, treatment, medical orders or medication adjustment. In the event of imminent danger, they first encourage contacting local emergency resources or a trusted person.</li></ul>",
    "The Noureon team"
  ],
  "16.6.1": [
    "<strong>[Noureon 16.6.1: More Complete Automatic Repair of the Cross-Chat Index]</strong>",
    "This patch release completes the automatic repair of the media index, and makes background indexing progress easier to understand.",
    "<strong>✨ Fix highlights:</strong>",
    "<ul><li><strong>🖼️ Media index filled in automatically:</strong> When the local index of an existing image, audio, video or document is missing, the background check now restores it directly from the saved media summary and attachment. It is no longer necessary to run a manual check and press optimize first.</li><li><strong>🔎 Clearer index progress:</strong> Background processing now appears as “Check local index”, and the numbers of repaired, already present and failed items are distinguished, so the segment-by-segment scan no longer looks like the whole index is rebuilt every time.</li></ul>",
    "The Noureon team"
  ],
  "16.6.0": [
    "<strong>[Noureon 16.6.0: Automatic Search, Fresher Memory and More Reliable Cross-Chat Recall]</strong>",
    "This release makes web search more predictable and cross-chat memory more transparent and stable. An installed PWA can now rotate naturally with the device.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>🌐 More controllable automatic web search:</strong> Search is enabled automatically only for the current question when it clearly needs up-to-date external information. When turned on manually, it continues to apply to the current chat and is not changed by automatic detection.</li><li><strong>🧠 Fresher, more transparent memory:</strong> Adds a syncable memory summary. When an answer refers to an earlier chat, an expandable source is shown and the original chat can be opened to verify the content. When an earlier version of an answer is requested precisely, the system first retrieves the original content and key details.</li><li><strong>🛡️ More reliable local recall:</strong> Fixed the history index possibly being lost or going stale during refresh, sync and move-to-trash scenarios, and added safe recovery and protection of the last valid index.</li><li><strong>📱 PWA free rotation:</strong> An installed Noureon can switch naturally between portrait and landscape on phones and tablets, keeping the chat and core operation state.</li><li><strong>✨ More stable chats:</strong> Fixed the whole-page flash when a model reply completes, and improved presentation when switching models and quoting earlier answers.</li></ul>",
    "The Noureon team"
  ],
  "16.5.0": [
    "<strong>[Noureon 16.5.0: A More Reliable Workspace, Smarter Memory and More Complete Creation Tools]</strong>",
    "This official release brings together the recent core capability upgrades: the cloud workspace moves to a safer, recoverable sync flow; the memory system offers clearer management and consent for cross-chat recall; and creation, image and data presentation features are expanded as well.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>☁️ Safer cloud sync:</strong> Adds live workspace updates, incremental sync, on-demand asset loading, recovery backups and safe deletion, reducing the risk of cross-device sync conflicts and accidental loss.</li><li><strong>🧠 Memory and recall upgrades:</strong> Strengthens personal memory review, conflict handling, topic summaries, media memory and the local history index. Cross-chat recall now requires consent separately on each device.</li><li><strong>🎨 Image and content creation:</strong> Adds OpenRouter and Step Plan image generation, continued editing of the most recently generated image, editing of a specified region, and interactive in-message charts.</li><li><strong>💬 Better chat efficiency:</strong> Supports editing sent messages, quoted follow-up questions, and combined rules for Learning Mode and Noura, and improves the responsiveness of Model Council and the chat interface.</li><li><strong>🔐 Privacy and account protection:</strong> Adds a secure password recovery flow, API key masking and separation of sensitive settings, and sensitive information is better protected when exporting data.</li><li><strong>🌍 Interface and model updates:</strong> Expands the Russian and Spanish interfaces, folder customization, and model ordering and the selectable model list. Several models and the mobile experience are also updated.</li></ul>",
    "The Noureon team"
  ],
  "16.4.5": [
    "<strong>[Gemini 3.0 Flash Now Available and Model List Adjustments]</strong>",
    "This update adds Google Gemini 3.0 Flash Preview and tidies the model list: the older Gemini 2.5 series models are retired, and several cost-effective models are added.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>⚡ Gemini update:</strong> Adds <strong>Gemini 3.0 Flash Preview</strong> (supported through Google native and OpenRouter), with image input support. The older models Gemini 2.5 Pro, Flash and Flash-Lite are retired at the same time.</li><li><strong>🌟 New models:</strong> Adds OpenRouter's <strong>Xiaomi Mimo V2 Flash</strong> (free) and <strong>Minimax M2.1</strong>.</li><li><strong>💻 Coding model update:</strong> Adds <strong>OpenAI GPT-5.2 Codex</strong> (with image input support), replacing GPT-5.1 Codex.</li></ul>",
    "The Noureon team"
  ],
  "16.4.4": [
    "<strong>[GPT-5.2 Series Added and Model List Adjusted]</strong>",
    "This update adds the OpenAI GPT-5.2 series, removes older versions, and adjusts the Qwen series pricing.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>🚀 Model updates:</strong> Adds <strong>OpenAI GPT-5.2</strong> and <strong>GPT-5.2 Pro</strong>. Older models such as GPT-5.1, GPT-4.1 and Grok 4 Fast are retired at the same time.</li><li><strong>⚖️ Pricing changes:</strong> The pricing of <strong>Qwen 3 Next 80B</strong> and <strong>Qwen 3 Coder Exact</strong> has been updated. Please refer to the model list for the latest pricing.</li></ul>",
    "The Noureon team"
  ],
  "16.4.3": [
    "<strong>[Free Coding Model Added, Grok Pricing Adjusted]</strong>",
    "This update adds the free coding model Mistral Devstral 2512, and moves Grok 4.1 Fast to official pricing.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>💻 Free coding model:</strong> Adds <strong>Mistral Devstral 2512</strong>, aimed at code generation and technical questions and answers, free to use.</li><li><strong>💰 Pricing update:</strong> The limited-time free period of <strong>Grok 4.1 Fast</strong> has ended, and it is updated to official pricing (input $0.20 / output $0.50). The old free channel is removed to ensure service stability.</li></ul>",
    "The Noureon team"
  ],
  "16.4.2": [
    "<strong>[Free Vision Models Added]</strong>",
    "This update adds Amazon Nova 2 Lite and DeepSeek V3.2.",
    "<strong>✨ Highlights:</strong>",
    "<ul><li><strong>👁️ Free vision model:</strong> Adds <strong>Amazon Nova 2 Lite</strong>, with image input support, free to use.</li><li><strong>🧠 Text model:</strong> Adds <strong>DeepSeek V3.2</strong>, with lower pricing and reasoning capability.</li></ul>",
    "The Noureon team"
  ],
  "16.4.1": [
    "<strong>[Model Database Cleanup: Vision and Coding Models Added]</strong>",
    "Version 16.4.1 tidies the model database, adds programming and advanced vision recognition models, adjusts the prices of some models and removes outdated options.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>🚀 New models:</strong> Adds <strong>OpenAI GPT-5.1 Codex</strong> and <strong>Claude 4.5 Opus</strong>, both with image input support, as well as <strong>Qwen3 Next 80B</strong> and <strong>Qwen3 VL 30B</strong>.</li><li><strong>💰 Price changes:</strong> The usage rate of <strong>Qwen3 235B</strong> is lowered (to $0.07/$0.46), and the free model <strong>TNG R1T Chimera</strong> is added.</li><li><strong>🧹 List cleanup:</strong> Removes older and duplicate models (such as GPT-oss, the Nano series and the older Qwen VL), and updates the pricing information of Gemini 2.5 Flash Lite Preview.</li></ul>",
    "The Noureon team"
  ],
  "16.4.0": [
    "<strong>[P2P Cross-Device Sync]</strong>",
    "Version 16.4.0 adds the “P2P cross-device sync” feature, which transfers data between devices without registering an account and without storage on a cloud server.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📲 P2P cross-device sync (Peer-to-Peer Sync):</strong> Devices connect directly to each other using WebRTC. The old device generates a QR code, and after the new device scans it with the camera, chat history, settings and Nouras are synced.</li><li><strong>🔒 Privacy protection:</strong> Chat history is transmitted directly through an encrypted channel throughout, without being stored on any third-party server.</li><li><strong>⚡ How to use:</strong> Located in “Settings > Data Management”. No backup export and import steps are needed, and data can be transferred across platforms (mobile / desktop).</li></ul>",
    "The Noureon team"
  ],
  "16.3.0": [
    "<strong>[Full-Screen Interface Adjustments]</strong>",
    "Version 16.3.0 adjusts the interface of the core feature windows to improve the experience on mobile devices.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📱 Full Screen Mode:</strong> The “Settings page”, “Search history messages” and “Personal Data Dashboard” are now presented in full screen.<ul><li><strong>Larger display area:</strong> The previous window margins and maximum width limit are removed so the content fills the whole screen, showing more information and requiring less scrolling when viewing data charts or adjusting multiple settings.</li><li><strong>Mobile experience:</strong> Mobile operation is improved, replacing the previous floating window with an experience close to a native app.</li></ul></li><li><strong>🎨 Visual design:</strong> To match the full-screen layout, the window rounded borders (Rounded Borders) and the surrounding gaps are removed.</li></ul>",
    "The Noureon team"
  ],
  "16.2.0": [
    "<strong>[Backup Compression and Performance Optimization]</strong>",
    "Version 16.2.0 adds a backup compression mechanism and fixes interface issues.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📦 Backup compression (ZIP support):</strong> When data is exported, it is packaged automatically in <code>.zip</code> format.<ul><li><strong>Image compression:</strong> Oversized images are automatically resized to 1920px and converted to JPEG, reducing file size (by up to 90%) while keeping visual clarity.</li><li><strong>File structure:</strong> Images and other attachments (such as PDF and TXT) are stored in the <code>images/</code> and <code>files/</code> folders respectively.</li></ul></li><li><strong>🔄 Backward compatibility:</strong> Import recognizes the new <code>.zip</code> backups and also supports older <code>.json</code> files exported previously.</li><li><strong>🛠️ Interface fix:</strong> Fixed the issue where, after importing records directly on the login page, the old login screen could remain and block scrolling or taps.</li></ul>",
    "The Noureon team"
  ],
  "16.1.1": [
    "<strong>[Vision Models Added and Image Generation Category]</strong>",
    "Version 16.1.1 adds a free model with vision capability, and adds the interface for an image generation category in advance.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>🚀 Grok free vision model:</strong> Adds <code>x-ai/grok-4.1-fast:free</code>, with image input support, free to use.</li><li><strong>🍌 Image generation category:</strong> Adds an “Image Generation” category, with two model options, <strong>Nano banana pro🍌</strong> and <strong>Nano banana🍌</strong>, listed in advance.</li><li><strong>🚧 Notes:</strong> Currently the Nano banana series models provide only the <strong>interface options</strong>. The image generation feature is not yet available, so selecting these models cannot produce images yet. It will be provided in a later version.</li></ul>",
    "The Noureon team"
  ],
  "16.1.0": [
    "<strong>[Mobile Experience and Visual Adjustments]</strong>",
    "Version 16.1.0 adjusts the mobile experience and interface details to keep features consistent across platforms.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📱 Mobile OpenRouter file upload fix:</strong> Fixed the filtering logic of the bottom menu on mobile. When using OpenRouter models (such as Claude and GPT-4), the pull-up menu on the phone now correctly shows the “📁 File” button.</li><li><strong>👀 Shortened file names:</strong> Overly long file names are visually truncated in chat bubbles (first five characters + ...). This is a display adjustment only; the AI model still receives the full file name.</li><li><strong>⚡ Stability:</strong> Optimized the button state detection when switching between Gemini and OpenRouter.</li></ul>",
    "The Noureon team"
  ],
  "16.0.0": [
    "<strong>[OpenRouter File Support and Underlying Upgrade]</strong>",
    "Version 16.0.0 lets models accessed through OpenRouter read files as well, so they can analyze PDF reports and images.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📁 OpenRouter file support:</strong> PDF documents or images can be uploaded to supported OpenRouter models. The system integrates a file parsing engine so that these models can read and analyze the content of uploaded documents, no longer limited to Gemini models.</li><li><strong>🔧 Dual-platform compatibility:</strong> To handle data format differences between platforms, the underlying file transfer logic has been restructured. The system adjusts the format to the target model: for OpenRouter it sends the complete information including the file name to aid parsing, and for Gemini it organizes the data format automatically, resolving transfer errors between the two platforms.</li><li><strong>🎨 Interface adapts to the model:</strong> The attachment menu shows or hides the corresponding upload buttons automatically according to the capabilities of the selected model (whether it supports vision and whether it supports documents).</li></ul>",
    "This update widens the range of file handling in Noureon, which is no longer limited to a single model provider.<br><br>The Noureon team"
  ],
  "15.10.3": [
    "<strong>[Smart Tables and Model Updates]</strong>",
    "Version 15.10.3 improves table reading on mobile devices and updates the model options.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>📊 Table scrolling:</strong> When the AI produces a wide table, an internal horizontal scrollbar is generated automatically. The chat bubble width stays the same, and the full table can be viewed by swiping left and right inside the bubble, so the layout no longer breaks.</li><li><strong>👆 Prevention of accidental mobile gestures:</strong> While swiping to view inside a table, the gesture that brings out the sidebar is temporarily disabled to avoid opening the sidebar by mistake.</li><li><strong>🤖 Model library changes:</strong> Adds <strong>x-ai/grok-4.1-fast</strong> (with image input support, free for a limited time); removes the Sherlock series test models.</li></ul>",
    "The Noureon team"
  ],
  "15.10.2": [
    "<strong>[Folder Customization Update]</strong>",
    "Version 15.10.2 reworks the folder customization system, replacing emoji with SVG line icons.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>🎨 SVG line icons:</strong> Emoji icons are replaced with minimalist SVG icons (including folder, cloud and tag shapes).</li><li><strong>🖌️ Independent colors:</strong> The “icon line color” and the “text label color” can be set independently (black, white and gray are provided).</li><li><strong>📱 Mobile adjustments:</strong> The mobile action menu icons are redesigned (a slider icon represents “Customize”), and layout problems in the customize window and icons overlapping each other are fixed.</li></ul>",
    "The Noureon team"
  ],
  "15.10.1": [
    "<strong>[Model Library Update: Experimental Models Added and List Streamlined]</strong>",
    "Version 15.10.1 adds two free test models provided by OpenRouter, and removes some models.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>🚀 New experimental models:</strong> Adds two Alpha test models, currently free and both supporting image input:<ul style='margin-left: 20px; margin-top: 5px;'><li><strong>Sherlock Dash Alpha:</strong> Designed for fast, direct question answering and task execution.</li><li><strong>Sherlock Think Alpha:</strong> Designed for complex tasks that require deep thinking, reasoning and planning.</li></ul></li><li><strong>🧹 Model list streamlined:</strong> Removes the <strong>Minimax M2</strong> model.</li></ul>",
    "Noureon will keep evaluating and adding models. Feel free to try the test models and give feedback.<br><br>The Noureon team"
  ],
  "15.10.0": [
    "<strong>[Noureon Now Supports PWA Installation]</strong>",
    "Version 15.10.0 upgrades Noureon to a Progressive Web App (PWA), providing an experience closer to a native app.",
    "<strong>✨ Highlights of this update:</strong>",
    "<ul><li><strong>Install to desktop / home screen:</strong> Noureon can be installed on a computer desktop or a phone home screen and launched with one tap. Click the install icon in the browser address bar.</li><li><strong>Offline access:</strong> When the network is unstable or offline, the basic interface of the app can still load, and past records can be viewed.</li><li><strong>Standalone window:</strong> After launching from the desktop icon, Noureon runs in a standalone window, hiding the browser's address bar and buttons.</li><li><strong>Loading speed:</strong> Through caching, launch and loading are faster after the first visit.</li></ul>",
    "The Noureon team"
  ],
  "15.9.1": [
    "<strong>[Model Library Update and Performance Optimization]</strong>",
    "Version 15.9.1 updates the core model library and adjusts the underlying architecture:",
    "<strong>Model updates:</strong>",
    "<ul><li><strong>OpenAI GPT-5.1 model added:</strong> Introduces OpenAI's GPT-5.1.</li><li><strong>Model library cleanup:</strong> Removes the test model <code>Polaris Alpha</code> and the older <code>GPT-5</code>, which is replaced by GPT-5.1.</li></ul>",
    "<strong>Stability and experience optimization:</strong>",
    "<ul><li><strong>Backend architecture adjustment:</strong> The backend services are adjusted to support the new model and improve overall performance.</li><li><strong>Interface fine-tuning:</strong> Fixed style display problems in some interfaces under specific conditions, improving visual consistency.</li></ul>",
    "The Noureon team"
  ],
  "15.9.0": [
    "<strong>[Core Simplification and Experience Optimization]</strong>",
    "Version 15.9.0 adjusts core features and the interface:",
    "<ul><li><strong>Cross-chat memory (Type 2) removed:</strong> To make the AI's responses more focused and predictable, the “cross-chat memory” feature is removed. The AI's memory will contain only the <strong>“personal habit memory (Type 1)”</strong> explicitly set by the user and the context of the current chat. This change simplifies the settings options and makes the AI's behavior more stable and consistent.</li><li><strong>Memory management layout fix:</strong> Fixed the issue in “Settings > Memory Management” where a single overly long personalized memory entry stretched the settings dialog and broke the layout. The text now wraps automatically.</li></ul>",
    "<strong>[Notes]</strong>",
    "This update focuses on adjusting and simplifying core features, making memory management simpler and more reliable.",
    "The Noureon team"
  ],
  "15.8.1": [
    "<strong>[Output Speed and Interface Adjustments]</strong>",
    "Version 15.8.1 improves the display speed of message output and interface details:",
    "<ul><li><strong>New streaming output engine:</strong> The way messages are displayed has been rewritten. The new “frame-synchronized rendering” technology reflects the model's original output speed and eliminates the delay of “the model has finished outputting but the text is still appearing character by character”. The text rendering catch-up delay is <strong>reduced from an average of 2400 ms to 140 ms</strong>.</li><li><strong>Simplified operation:</strong> Based on user feedback, the “tap twice to send” confirmation mechanism is removed, and every tap now sends the message directly.</li></ul>",
    "<strong>[UI Adjustments and Animation Fixes]</strong>",
    "Interface details are adjusted as follows:",
    "<ul><li><strong>Adaptive input bar animation:</strong> Fixed the choppy animation transition when the input bar switches between the “oval” and “rounded rectangle” shapes.</li><li><strong>Layout fix:</strong> Fixed the attachment feature tags or buttons in the oval input bar extending beyond the edge. An adaptive rounded-corner design is now used so that all elements fit inside the input bar in every state.</li></ul>",
    "The Noureon team"
  ],
  "15.8.0": [
    "<strong>[Follow-Up Questions Feature Redesign]</strong>",
    "Version 15.8.0 redesigns the “Follow-Up Questions” feature:",
    "<ul><li><strong>Floating panel:</strong> Follow-up suggestions are shown in a floating panel at the top of the screen. Click the “idea lightbulb” button at the top right to show the suggestions, with no need to scroll to find them.</li><li><strong>Mobile devices:</strong> On phones, the follow-up options change to a “swipe card” mode that can be browsed by swiping left and right, saving screen space and resolving the gesture conflict with the sidebar.</li></ul>",
    "<strong>[Interface Adjustments and Stability Fixes]</strong>",
    "Interface adjustments are as follows:",
    "<ul><li><strong>Chat view:</strong> Removes the dividers between sidebar sections, reduces the spacing, and makes the desktop top title bar thinner, leaving more room for the chat.</li><li><strong>Operation stability:</strong> Fixed the “scroll to bottom” button jumping up and down under certain operations, and removed the duplicate “New Chat” button.</li></ul>",
    "The Noureon team"
  ],
  "15.7.12": [
    "<strong>[Startup Flow Optimization]</strong>",
    "This update optimizes the loading flow, improving issues at startup and refresh:",
    "<ul><li><strong>[Experience fix]</strong> The signed-in state is now kept after refreshing the page, with no need to sign in again.</li><li><strong>[Visual fix]</strong> Fixed the model name above the chat appearing late at startup or refresh.</li><li><strong>[Visual fix]</strong> Fixed the color of main buttons such as the send button first flashing the default blue while loading before changing to the custom color.</li></ul>",
    "The Noureon team"
  ],
  "15.7.11": [
    "<strong>[Model Library Update] Test Model Added</strong>",
    "This update adds one free test model:",
    "<ul><li><strong>[Added]</strong> Adds the <strong>Polaris Alpha (free)</strong> model from OpenRouter, which can be selected in the “Beta Models” category of the model picker.</li></ul>",
    "The Noureon team"
  ],
  "15.7.10": [
    "<strong>[Model Library Update]</strong>",
    "This update includes the following:",
    "<ul><li><strong>[Added]</strong> Adds the <strong>Kimi K2 Thinking</strong> model from Moonshot AI, suited to deep analysis and complex reasoning.</li><li><strong>[Streamlined]</strong> Removes <code>Deepseek V3.1 Chat</code>, <code>Qwen3 235B</code> and <code>Llama 3.3 70B Instruct</code>.</li></ul>",
    "The Noureon team"
  ],
  "15.7.9": [
    "<strong>[Model Library Expansion]</strong>Adds two models that support image input:",
    "<ul><li><strong>Free vision model added (NVIDIA Nemotron):</strong> Introduces NVIDIA's free multimodal model, which supports image understanding and analysis.</li><li><strong>Advanced vision model added (Qwen 2.5 VL):</strong> Adds Qwen's (Tongyi Qianwen) large vision-language model, suited to scenarios that require in-depth image analysis.</li></ul>",
    "<strong>[Model Library Optimization]</strong>Removes the test-stage model <code>Andromeda Alpha</code>.",
    "The Noureon team"
  ],
  "15.7.8": [
    "<strong>[Main Interface Layout Adjustment]</strong> The “model picker” moves from the top right to the top of the chat, replacing the original chat title. Switching models is more direct, and the chat view is cleaner.",
    "<strong>[Sidebar Top Redesign]</strong> Based on user suggestions, the top of the left sidebar is redesigned:",
    "<ul><li><strong>Search first:</strong> The “Search” feature is presented as a wider search box, making it easier to locate past chats.</li><li><strong>Balanced layout:</strong> “New Chat” and “Batch Select” become separate icon buttons.</li></ul>",
    "<strong>[Detail and Experience Fixes]</strong>Adjusts interface interaction details:",
    "<ul><li><strong>Positioning alignment:</strong> Fixed the positioning of the model picker popup, which now expands from the model name text instead of sitting against the screen edge.</li><li><strong>Scrolling fix:</strong> Fixed the model picker popup possibly being unable to scroll, or showing extra blank space, when switching between long and short lists.</li></ul>",
    "<strong>[Visual Space Adjustment]</strong>Slightly increases the default expanded width of the left and right sidebars, making it easier to browse the chat list and the message timeline.",
    "The Noureon team"
  ],
  "15.7.7": [
    "<strong>[Model Library Expansion] Three Qwen3 Series Models Added</strong> Three new Qwen models are now available through OpenRouter.",
    "<strong>[Vision Capability] Qwen3 VL 8B Instruct added:</strong> This lightweight vision model has image recognition capability and stands out among models of its class, <strong>outperforming Gemini 2.5 Flash Lite and GPT-5 Nano</strong>.",
    "<strong>[Two 2507 Models Added]</strong> <strong>`Qwen3 235B (2507)`</strong> and <strong>`Qwen3 235B Thinking (2507)`</strong>, optimized for deep thinking, with <strong>greatly improved</strong> performance over the previous version.",
    "<strong>[Backend Updates and Fixes]</strong>Integrates the new models above into the model picker, and marks the vision capability of `Qwen3 VL 8B Instruct` in the system. The version number is updated to 15.7.7.",
    "Noureon will continue to introduce new models and improve the user experience.<br><br>The Noureon team"
  ],
  "15.7.6": [
    "<strong>[Multimodal Support] Noureon supports OpenRouter vision models.</strong> When a model with vision support is selected, images can be uploaded so that the AI understands the image content, enabling text-and-image chats.",
    "<strong>[Model Library Expansion] Two Qwen (Tongyi Qianwen) vision models added:</strong> Adds <strong>`qwen3-vl-235b-instruct` (paid)</strong> and <strong>`qwen2.5-vl-72b-instruct:free` (free)</strong>.",
    "<strong>[Interface Adjustment] Dynamic feature buttons:</strong> The “Camera” and “Image” options in the “+” button next to the input box are shown only when a model with vision support is selected.",
    "<strong>[Backend Updates and Fixes]</strong>The application version number is updated to 15.7.6, and descriptions of the new models are added to the language file (`i18n.js`) to provide more complete information."
  ],
  "15.7.5": [
    "<strong>[Interface Update] New “tiered” model picker.</strong> To cope with the growing model library, the model selection flow is restructured. Choices are made in order: “Provider” > “Pricing type” > “AI company” > “Model purpose”.",
    "<strong>[Model Library Expansion] 12 models added.</strong> OpenRouter support is expanded with 12 models from companies such as OpenAI, Anthropic, Deepseek and MoonshotAI, including the <strong>GPT-4.1 series</strong> and <strong>Claude 4.5 Sonnet</strong>.",
    "<strong>[Management Adjustment] The model ordering feature on the settings page is synchronized with the picker.</strong> The model management page in “Settings” uses the same category structure, and models can be reordered within each category group.",
    "<strong>[Fix]</strong>Fixed the model picker popup keeping its height and showing an extra scrollbar when “Back” is clicked, and fixed the error in an earlier version where OpenRouter models could not be clicked to select."
  ],
  "15.7.4": [
    "<strong>[Interface Update] Multi-level model picker added.</strong> The model picker is restructured, and choices are made in order: “Provider” > “Pricing type” > “AI company”.",
    "<strong>[Model Library Expansion] 9 models added.</strong> Nine models are added for OpenRouter, including <strong>OpenAI's GPT-5 series and GPT-4.1 Mini</strong>, <strong>x-ai's Grok models</strong> and <strong>Qwen's coding-specific models</strong>.",
    "<strong>[Synchronized Update] Model management interface.</strong> The model management page in “Settings” is updated to the new category structure, and models can be ordered within their own category groups.",
    "<strong>[Naming Change]</strong>To standardize model names, the \"Noureon-\" prefix is removed from all model names, and generic names are used instead (for example, Gemini 2.5 Pro).",
    "<strong>[Fix]</strong>Fixed the model picker keeping its height after “Back” is clicked, and OpenRouter models being unable to be clicked to select in certain flows."
  ],
  "15.7.3": [
    "<strong>[Backend System Update] Data channel upgrade:</strong> The backend processing systems for “Chat history”, “Feedback” and “Noureon proposals” have been upgraded, so that each type of data is received more stably and reliably, laying the groundwork for future personalization features.",
    "<strong>[Data Logging] “Model used” logging added:</strong> The new data channel adds logging of the “model used”, to understand how different models perform on specific tasks and to continuously improve the Noureon service.",
    "<strong>Help Center, Terms of Use and Privacy Policy updates:</strong> The Help Center, Terms of Use and Privacy Policy have been updated. Please review them."
  ],
  "15.7.2": [
    "<strong>[New Feature] Noureon Improvement Program:</strong> To keep improving the quality of Noureon's replies, an AI learning process has been established. Some anonymized chat data will be used to analyze and optimize AI models.",
    "<strong>Privacy protection:</strong> All data used in this program is protected, is used solely to train Noureon, and is not used for any other purpose or shared with any third party.",
    "<strong>[Important Fix]</strong>Fixed an occasional issue: when a brand-new chat was opened, the first round of question-and-answer data sometimes could not be included in the AI model's learning process. The new version ensures that this process is stable."
  ],
  "15.7.1": [
    "<strong>[New Feature] Message timeline highlighting and sync.</strong> The message timeline automatically highlights the message currently being viewed in the main screen.",
    "<strong>Live positioning:</strong> While scrolling through a long chat, the timeline updates the highlighted item in real time, making it easy to follow the current reading position.",
    "<strong>[Important Fix] Interface overlap fixed:</strong> Fixed a display error on mobile devices where the initial welcome message overlapped the top function bar. The new dynamic layout works on all screen sizes.",
    "<strong>Optimization:</strong> Improved rendering performance during page scrolling, ensuring that the new feature does not affect the smoothness of the app."
  ],
  "15.7.0": [
    "<strong>[New Feature] “Message timeline” sidebar added.</strong> In long chats, a specific message can be located quickly.",
    "<strong>Swipe to open:</strong> On desktop, move the pointer to the right edge of the screen; on mobile, swipe from right to left.",
    "<strong>Quick jump:</strong> Click a message in the timeline to jump immediately to the corresponding position in the main screen, with a highlight effect.",
    "<strong>Optimization:</strong> The transition animation of the sign-in flow is smoother and faster, providing a better startup experience.",
    "<strong>Optimization:</strong> When the chat being viewed is deleted, the system now opens a new chat automatically, making the flow more intuitive.",
    "<strong>Fix:</strong> Resolved screen flicker or rough transitions that could occur after sign-in on certain devices."
  ],
  "15.6.1": [
    "<strong>Improved:</strong> Smoothness of the sidebar's internal collapse and expand animations",
    "<strong>Improved:</strong> Uploading files and images is merged into a single Upload",
    "<strong>Improved:</strong> Expanded UI style of the input box + extended features",
    "<strong>Fixed:</strong> The model menu being too transparent"
  ],
  "15.6.0": [
    "<strong>Improved:</strong> New highlight for the selected chat in history, making it clearer which chat is currently in use",
    "<strong>Added:</strong> More Nouras",
    "<strong>Fixed:</strong> Global search returning records from the trash"
  ],
  "15.5.0": [
    "<strong>Updated:</strong> New sidebar style"
  ],
  "15.4.9": [
    "<strong>Fixed:</strong> The loading screen letting the home page underneath scroll"
  ],
  "15.4.6": [
    "<strong>Improved:</strong> Text output style"
  ],
  "15.4.2": [
    "<strong>Improved:</strong> The issue of forced scrolling to the bottom while the AI is outputting"
  ],
  "15.3.8": [
    "<strong>Fixed:</strong> Duplicate content appearing in search"
  ],
  "15.3.7": [
    "<strong>Fixed:</strong> The input bar causing the screen to zoom"
  ],
  "15.3.6": [
    "<strong>Fixed:</strong> The input bar being obscured"
  ],
  "15.3.5": [
    "<strong>Fixed:</strong> Tables in AI replies extending beyond the screen on mobile"
  ],
  "15.3.4": [
    "<strong>Added:</strong> gemini2.5-Pro, gemini2.5-flash preview, gemini2.5-flash-lite preview",
    "<strong>Removed:</strong> Pico model"
  ],
  "15.3.3": [
    "<strong>BETA:</strong> Internal test version"
  ],
  "15.3.2": [
    "<strong>BETA:</strong> Internal test version"
  ],
  "15.3.1": [
    "<strong>Improved:</strong> Follow-up questions better match user habits",
    "<strong>Replaced:</strong> The Mill model is replaced by the Mistral3.2 model"
  ],
  "15.3.0": [
    "<strong>Added:</strong> Feedback and Nouras proposal features"
  ],
  "15.2.1": [
    "<strong>Fixed:</strong> In the input field, Enter now inserts a line break and Shift+Enter now confirms",
    "<strong>Fixed:</strong> Code in AI replies extending beyond the screen border"
  ],
  "15.2.0": [
    "<strong>Fixed:</strong> The input field being unable to wrap lines and expand"
  ],
  "15.1.1": [
    "<strong>Fixed:</strong> The + features being shown incorrectly for openrouter models"
  ],
  "15.0.1": [
    "<strong>Fixed:</strong> The update dialog popping up by mistake",
    "<strong>Replaced:</strong> The Ultra model is replaced with Grok4-fash"
  ],
  "15.0.0": [
    "<strong>Added:</strong> Cross-chat memory feature",
    "<strong>Improved:</strong> Logic and prompts of the cross-chat memory feature",
    "<strong>Improved:</strong> Logic and prompts of the learning and research features",
    "<strong>Fixed:</strong> Add-on features inside and outside the input bar extending past the right side of the input box",
    "<strong>Fixed:</strong> The import feature on the mobile home page being unable to import",
    "<strong>Fixed:</strong> Add-on features inside and outside the input bar overlapping the input box"
  ],
  "14.9.9": [
    "<strong>Improved:</strong> Logic of version update push notifications"
  ],
  "14.9.8": [
    "<strong>Improved:</strong> Animation of the input bar's extended features",
    "<strong>Improved:</strong> Blurry text in the input bar"
  ],
  "14.9.7": [
    "<strong>Fixed:</strong> Inconsistent top and bottom width of the input bar",
    "<strong>Fixed:</strong> The input bar not collapsing properly after extended features are cancelled",
    "<strong>Improved:</strong> How the input bar's extended features are displayed"
  ],
  "14.9.6": [
    "<strong>Added:</strong> Changed the position where the in-use status of web search and Nouras is shown"
  ],
  "14.9.5": [
    "<strong>Fixed:</strong> Gradient colors not filling buttons"
  ],
  "14.9.4": [
    "<strong>Improved:</strong> Changed the background color transparency of content attached in the input field"
  ],
  "14.9.3": [
    "<strong>Fixed:</strong> Content attached in the input field being covered when it pops up"
  ],
  "14.9.2": [
    "<strong>Improved:</strong> Navigation issue in the Nouras Store"
  ],
  "14.9.1": [
    "<strong>Improved:</strong> Font color of the Nouras Store"
  ],
  "14.9.0": [
    "<strong>Added:</strong> The Nouras Store now integrates with the custom wallpaper, and a gel glass effect is added"
  ],
  "14.8.17": [
    "<strong>Added:</strong> Interaction effects between the chat input bar and the follow-up questions module"
  ],
  "14.8.16": [
    "<strong>Improved:</strong> Removed pinch-to-zoom and double-tap zoom on mobile"
  ],
  "14.8.15": [
    "<strong>Improved:</strong> Improved the existing animations"
  ],
  "14.8.14": [
    "<strong>Improved:</strong> Changed the expand and close logic of follow-up questions"
  ],
  "14.8.13": [
    "<strong>Improved:</strong> The follow-up questions module being too large on desktop",
    "<strong>Removed:</strong> The gray overlay shown when the sidebar expands"
  ],
  "14.8.12": [
    "<strong>Improved:</strong> The gel glass material of the sidebar, the follow-up questions bar and message bubbles"
  ],
  "14.8.11": [
    "<strong>Improved:</strong> The follow-up questions background is changed to a floating-marker style",
    "<strong>Fixed:</strong> The chat window name not adapting and changing"
  ],
  "14.8.10": [
    "<strong>Improved:</strong> Reduced the range of selectable text on the page to improve the experience",
    "<strong>Added:</strong> Added a message hold feature: messages that were sent are retained when switching between chats"
  ],
  "14.8.9": [
    "<strong>Added:</strong> Added a Trash feature to the “Settings” page, so users can view deleted items and permanently delete or restore them."
  ],
  "14.8.8": [
    "<strong>Added:</strong> Added an entry for version update information on the “About” page, so users can view the update logs of all versions.",
    "<strong>Added:</strong> Added an “Enable Update Notifications” switch. When turned on, the latest version's update content pops up on every load.",
    "<strong>Improved:</strong> The update log content is consolidated into a standalone update-logs.js file, making later maintenance and edits easier."
  ],
  "14.8.6": [
    "<strong>Added:</strong> Sidebar items on mobile now support long press to open a shortcut menu.",
    "<strong>Improved:</strong> The message distribution chart on the data dashboard gains year / month / day filtering.",
    "<strong>Fixed:</strong> Fixed page elements in the Nouras Store being hard to see in custom wallpaper mode."
  ],
  "14.8.5": [
    "<strong>Added:</strong> A new personal data dashboard, providing statistical charts such as model usage share and message count distribution.",
    "<strong>Added:</strong> A “Scroll to bottom” button, making it easy to jump quickly to the latest message when there are many messages.",
    "<strong>Improved:</strong> The natural language search feature now calculates a relevance score based on keyword weights, making search results more accurate."
  ]
};
