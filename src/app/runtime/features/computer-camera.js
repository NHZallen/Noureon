// The camera of a computer, for the message box and for the box under a picture that is looked at (ui/viewer/): a phone opens its own camera from the choice of a file, a computer only shows its
// files there, so the page opens the camera itself, in the dialog the projects have for it (ui/projects/project-camera.js, loaded when it is used).

import { cameraAvailable } from '../../ui/projects/camera-available.js';

let there = false;

/** Finds out whether this computer has a camera, now and whenever one is plugged in or out (`onChange()`). Asking which devices there are asks the person nothing. */
export function watchCamera({ document, onChange = () => {} }) {
  const devices = cameraAvailable(document) ? document.defaultView.navigator.mediaDevices : null;
  const look = async () => {
    const list = await Promise.resolve(devices?.enumerateDevices?.()).catch(() => null);
    const now = Boolean(list?.some(({ kind }) => kind === 'videoinput'));
    if (now === there) return;
    there = now;
    onChange();
  };
  void look();
  devices?.addEventListener?.('devicechange', look);
  return () => { devices?.removeEventListener?.('devicechange', look); there = false; };
}

/** Whether the page opens the camera itself: a computer that has one. */
export const computerHasCamera = () => there;
/** Whether "Camera" is offered at all: a phone always has one, a computer only when it was found. */
export const cameraOffered = (document) => there || !cameraAvailable(document);

/** The dialog, over whatever is on the screen: `take(file)` is given the photo (or the video), `fail(words)` says why there is none. `videos`: a video may be recorded too. */
export async function openComputerCamera({ document, getText, videos, take, fail }) {
  // A dialog of its own: only that lies over the one of the viewer.
  const host = document.createElement('dialog');
  host.className = 'computer-camera';
  try {
    const [{ openCameraDialog }] = await Promise.all([import('../../ui/projects/project-camera.js'), import('../../../styles/projects.css')]);
    document.body.append(host);
    host.showModal();
    const { close } = openCameraDialog({ document, root: host, text: getText, videos, onCapture: take, onError: () => fail(getText('pjCameraFailed')), onClose: () => host.remove() });
    host.oncancel = (event) => { event.preventDefault(); close(); };
  } catch { host.remove(); fail(getText('pjCameraFailed')); }
}
