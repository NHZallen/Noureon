// A chosen file as the chat sends it: its bytes as a data address, a picture made smaller. Used by the message box and by the box under a picture that is looked at (ui/viewer/viewer-ask.js).

const LONGEST = 1600;
const QUALITY = 0.78;

/** A picture at most 1600 pixels long, as JPEG. A GIF stays as it is (it moves), and so does what cannot be opened. */
export const smallerPicture = (dataUrl, mimeType, { document = globalThis.document, ImageCtor = globalThis.Image, logger = console, fileName = 'image' } = {}) => new Promise((resolve) => {
  const type = mimeType || '';
  const asItIs = () => resolve({ base64: dataUrl, type });
  if (!type.startsWith('image/') || type === 'image/gif' || typeof ImageCtor !== 'function') { asItIs(); return; }
  const img = new ImageCtor();
  img.onload = () => {
    const scale = Math.min(1, LONGEST / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) { asItIs(); return; }
    ctx.fillStyle = 'white'; // a JPEG has no transparency: the picture is flattened on white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    resolve({ base64: canvas.toDataURL('image/jpeg', QUALITY), type: 'image/jpeg' });
  };
  img.onerror = () => {
    logger.warn?.(`Could not normalize uploaded image for chat: ${fileName}`);
    asItIs();
  };
  img.src = dataUrl;
});

/** `file` (a File or a Blob with a `name`) as one of the files of a message. */
export const readForChat = (file, { FileReaderCtor = globalThis.FileReader, randomUUID = () => crypto.randomUUID(), name = file.name, ...rest } = {}) => new Promise((resolve, reject) => {
  const reader = new FileReaderCtor();
  reader.onload = async (event) => {
    const { base64, type } = await smallerPicture(event.target.result, file.type, { ...rest, fileName: name });
    resolve({ id: randomUUID(), name, type, originalType: file.type, size: file.size, base64 });
  };
  reader.onerror = () => reject(reader.error || new Error('The file could not be read.'));
  reader.readAsDataURL(file);
});
