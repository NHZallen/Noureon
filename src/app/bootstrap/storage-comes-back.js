// The page could not start because the storage of this device did not answer (kernel/idb-open.js): it is asked again and again, and the page starts over as soon as it answers, so the person only has to close the
// tab that has it.

const PAUSE_MS = 1000;

export async function startOverWhenStorageAnswers({ makeStorage, reload, pauseMs = PAUSE_MS }) {
  for (;;) {
    try {
      await makeStorage().getItem('chat_lastUser');
      break;
    } catch {
      await new Promise((resolve) => { setTimeout(resolve, pauseMs); });
    }
  }
  reload();
}
