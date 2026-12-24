// A picture, a video or a GIF of a message, a file or a project, looked at by itself: all of them open in the viewer of the app (ui/viewer/picture-viewer.js), which is loaded with the first of them.

import { getRuntimeTexts } from '../i18n/runtime-texts.js';
import { prepareVideoThumbnails } from '../features/video-thumbnail-lifecycle.js';

let viewer = null;
const loadViewer = () => (viewer ||= Promise.all([import('../../ui/viewer/picture-viewer.js'), import('../../ui/viewer/picture-viewer.css').catch(() => {})]).then(([module]) => module).catch((error) => { viewer = null; throw error; }));

export function createMediaPreviewLifecycle({
    document,
    navigator,
    File,
    getInlineMediaSrc,
    getUiLanguage,
    logWarn = (...args) => console.warn(...args),
    load = loadViewer
}) {
    /** `media`: { mimeType, data or src, name }; `sourceElement`: where it stands in the page. `among`: the ones beside it ([{ media, element }]), a swipe away. Resolves when it is open. */
    const openMediaPreview = async (media, sourceElement = null, among = [{ media, element: sourceElement }]) => {
        if (!media) return;
        try {
            const { openPictures } = await load();
            await openPictures({
                pictures: among.map(({ media: one, element }) => ({ src: getInlineMediaSrc(one), type: one.mimeType || '', name: one.name || one.mimeType || 'attachment', share: true, place: element })),
                at: Math.max(0, among.findIndex((one) => one.media === media)),
                language: getUiLanguage(),
                gifSpeed: getRuntimeTexts(getUiLanguage()).gifSpeed,
                navigator,
                FileCtor: File
            });
        } catch (error) {
            logWarn('The preview could not be opened:', error);
        }
    };

    const bindMediaPreviewButtons = (root, mediaParts = []) => {
        prepareVideoThumbnails(root, { document });
        const thumbs = [...root.querySelectorAll('.message-media-thumb')];
        thumbs.forEach(button => {
            // It begins to load when the finger comes down.
            button.addEventListener('pointerdown', () => { void load().catch(() => {}); });
            button.addEventListener('click', () => {
                const among = thumbs.map((element) => ({ element, media: mediaParts[Number(element.dataset.mediaIndex)] })).filter((one) => one.media);
                void openMediaPreview(mediaParts[Number(button.dataset.mediaIndex)], button, among);
            });
        });
        // A file of the message opens in the same preview as a file the model made.
        root.querySelectorAll('button.message-file-row').forEach(button => {
            button.addEventListener('click', async () => {
                const media = mediaParts[Number(button.dataset.mediaIndex)];
                if (!media) return;
                try {
                    const { openUploadedFilePreview } = await import('../../ui/files/uploaded-file-preview.js');
                    await openUploadedFilePreview({
                        document,
                        window: document.defaultView,
                        file: { id: `message-file-${button.dataset.mediaIndex}`, name: media.name || 'file', type: media.mimeType, base64: getInlineMediaSrc(media) },
                        language: getUiLanguage(),
                        returnFocusTo: button
                    });
                } catch (error) {
                    logWarn('File preview failed:', error);
                }
            });
        });
    };

    return {
        openMediaPreview,
        bindMediaPreviewButtons
    };
}
