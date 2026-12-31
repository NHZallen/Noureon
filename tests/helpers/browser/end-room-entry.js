import { createChatScrollPosition } from '../../../src/app/runtime/features/chat-scroll-position.js';
import { sendAnchor } from '../../../src/app/runtime/features/send-anchor.js';
import { settleScrollBoxesOffTheirEdges } from '../../../src/app/ui/motion/reader-scroll-guard.js';

window.settle = settleScrollBoxesOffTheirEdges;
window.sendAnchor = sendAnchor;
window.scrollPosition = createChatScrollPosition;
