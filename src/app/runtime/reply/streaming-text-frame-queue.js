// Drawing the words once in every frame is right for a page that draws them in a few milliseconds. On a slow phone, or far into a long answer, one drawing takes longer than a frame, and
// drawing again at once leaves no time for a finger. So after a drawing that took long the next one waits in proportion, and what came meanwhile is drawn with it (the letters fade in, so
// the steps are not seen). A drawing under EASY_MS waits for nothing but the next frame.
const EASY_MS = 6;
const REST = 1.5;
const MAX_REST_MS = 120;

export function createStreamingTextFrameQueue({
    drainText = () => {},
    onFirstChunk = () => {},
    scheduleFrame = (callback) => callback(),
    waitForFrame = async () => {},
    now = () => performance.now(),
    setTimer = (callback, ms) => setTimeout(callback, ms),
    clearTimer = (timer) => clearTimeout(timer)
} = {}) {
    // When the next drawing may be made, and the wait for it ({ timer }).
    let restUntil = 0;
    let resting = null;
    let textQueue = '';
    let isFrameRequested = false;
    let hasReceivedFirstChunk = false;

    const getSnapshot = () => ({
        hasReceivedFirstChunk,
        isFrameRequested,
        queuedText: textQueue
    });

    const drainFrame = () => {
        if (textQueue.length > 0) {
            const chunkToDrain = textQueue;
            textQueue = '';
            const began = now();
            drainText(chunkToDrain);
            const ended = now();
            restUntil = ended - began > EASY_MS ? ended + Math.min((ended - began) * REST, MAX_REST_MS) : 0;
        }
        isFrameRequested = false;
        return getSnapshot();
    };

    const requestFrame = () => {
        if (isFrameRequested) return false;
        isFrameRequested = true;
        const wait = restUntil ? restUntil - now() : 0;
        if (wait > 1) resting = { timer: setTimer(() => { resting = null; scheduleFrame(drainFrame); }, wait) };
        else scheduleFrame(drainFrame);
        return true;
    };

    // The answer is over: what is left is drawn without a rest.
    const stopResting = () => {
        restUntil = 0;
        if (!resting) return;
        clearTimer(resting.timer);
        resting = null;
        scheduleFrame(drainFrame);
    };

    return {
        enqueue(chunk = '') {
            const nextChunk = String(chunk || '');
            if (!nextChunk) {
                return { ...getSnapshot(), ignored: true, scheduledFrame: false };
            }
            if (!hasReceivedFirstChunk) {
                hasReceivedFirstChunk = true;
                onFirstChunk();
            }
            textQueue += nextChunk;
            const scheduledFrame = requestFrame();
            return { ...getSnapshot(), ignored: false, scheduledFrame };
        },
        async flushUntilIdle() {
            stopResting();
            while (isFrameRequested || textQueue.length > 0) {
                if (!isFrameRequested) {
                    requestFrame();
                }
                await waitForFrame();
            }
            return getSnapshot();
        },
        /** Takes back up to `chars` characters not drawn yet; returns how many are left to take from what is drawn. */
        cut(chars = 0) {
            const count = Math.max(0, Number(chars) || 0);
            const held = Math.min(count, textQueue.length);
            if (held) textQueue = textQueue.slice(0, textQueue.length - held);
            return count - held;
        },
        getSnapshot
    };
}
