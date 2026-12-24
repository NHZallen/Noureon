/** Whether this page can open the camera of a computer by itself (a screen with a pointer and a browser that gives the camera). A phone does not need it: its own camera opens from the file choice. */
export const cameraAvailable = (document) => {
  const win = document.defaultView;
  return Boolean(win?.navigator?.mediaDevices?.getUserMedia) && win.matchMedia?.('(pointer: fine)')?.matches === true;
};
