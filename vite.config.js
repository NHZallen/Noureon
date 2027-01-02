import { defineConfig } from 'vite';
import { languageSplitPlugin } from './scripts/language-split.mjs';

// The Python sandbox (public/sandbox/) gets the same enforced CSP as on
// run.noureon.com (vercel.json), except that in development it is framed by
// the app on the other local host name (localhost ↔ 127.0.0.1).
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/';
export const SANDBOX_DEV_CSP = `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${PYODIDE_CDN}; connect-src 'self' ${PYODIDE_CDN}; worker-src 'self'; frame-ancestors http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'`;

// The page that shows HTML files for the preview needs to let the file's own inline scripts run; the file sits in a frame of
// its own without allow-same-origin (public/sandbox/html-preview.js). Same policy as its rule in vercel.json.
export const HTML_PREVIEW_DEV_CSP = `default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; media-src data: blob: https:; font-src data: https:; connect-src https:; frame-src https:; worker-src blob:; frame-ancestors http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'`;

const sandboxHeaders = (request, response, next) => {
  if (request.url?.startsWith('/sandbox/')) {
    const preview = request.url.split(/[?#]/)[0] === '/sandbox/html-preview.html';
    response.setHeader('Content-Security-Policy', preview ? HTML_PREVIEW_DEV_CSP : SANDBOX_DEV_CSP);
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
  }
  next();
};

export default defineConfig({
  plugins: [languageSplitPlugin(), {
    name: 'noureon-sandbox-headers',
    configureServer: (server) => { server.middlewares.use(sandboxHeaders); },
    configurePreviewServer: (server) => { server.middlewares.use(sandboxHeaders); }
  }],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api/nvidia-chat': {
        target: 'https://integrate.api.nvidia.com',
        changeOrigin: true,
        rewrite: () => '/v1/chat/completions'
      },
      '/api/step-plan-chat': {
        target: 'https://api.stepfun.com',
        changeOrigin: true,
        rewrite: () => '/step_plan/v1/chat/completions'
      },
      '/api/step-plan-images': {
        target: 'https://api.stepfun.com',
        changeOrigin: true,
        rewrite: (path) => path.includes('operation=edits')
          ? '/step_plan/v1/images/edits'
          : '/step_plan/v1/images/generations'
      },
      '/api/tavily-search': {
        target: 'https://api.tavily.com',
        changeOrigin: true,
        rewrite: () => '/search'
      }
    }
  },
  preview: {
    host: '0.0.0.0'
  },
  // (Not every .html file of the folder is a page of the app: the one of the extension is built by scripts/build-extension.mjs.)
  optimizeDeps: { entries: ['index.html'] },
  // The worker of the small apps loads its engine as a piece of its own (src/app/ui/apps/room/room-worker.js).
  worker: { format: 'es' },
  build: {
    target: 'es2020',
    manifest: 'build-manifest.json',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Each group takes the modules it names and the modules they import (rolldown). A group with a higher priority takes its
        // modules first: the per-language text slices, the update notes and the file cards' core must not be pulled into the chunk of
        // a module that imports them (as the submit lifecycle pulled the file cards' core when all the names shared one priority).
        codeSplitting: {
          groups: [
            // What the build puts before every import() (it was in the file of the English update notes, which every page then loaded: 42 KB).
            { name: (id) => (id.includes('vite/preload-helper') ? 'part-loader' : null), priority: 40 },
            // One small file per language with the words of every split text table (scripts/language-split.mjs).
            { name: (id) => { const slice = /\?language-slice=([\w-]+)/.exec(id); return slice ? `texts-${slice[1]}` : null; }, priority: 30 },
            // The update notes in one language (src/data/update-logs/translations.js) load only when they are shown; the service worker
            // does not precache them.
            { name: (id) => { const notes = /\/src\/data\/update-logs\/(older\/)?(en|fr|ru|es)\.js$/.exec(id); return notes ? `update-notes-${notes[1] ? 'older-' : ''}${notes[2]}` : null; }, priority: 20 },
            { name: (id) => (isFileCardCore(id) ? 'runtime-files' : null), priority: 10 },
            { name: (id) => (WORKSPACE_FILES.test(id) ? 'workspace' : null), priority: 5 },
            { name: chunkName, priority: 0 }
          ]
        }
      }
    }
  }
});

// File cards are rendered synchronously with Markdown, so their small eager core ships in its own chunk instead of growing the
// shell. Generators, the design system, the preview dialog and the authoring guidance stay dynamic imports and must not be pulled into
// this chunk.
function isFileCardCore(id) {
  return id.includes('/src/app/ui/files/')
    && !id.includes('/src/app/ui/files/generators/')
    && !id.includes('/src/app/ui/files/previews/')
    && !id.includes('/src/app/ui/files/design/')
    && !id.includes('/src/app/ui/files/vision/')
    && !id.includes('/src/app/ui/files/file-preview-dialog.js')
    && !id.includes('/src/app/ui/files/file-authoring-guidance.js');
}

// The workspace on this device: its store, its saves, and the tabs that share it (their own chunk beside the chat page, which would pull them in).
const WORKSPACE_FILES = /\/src\/app\/(?:runtime\/kernel\/(?:workspace-(?:loading|storage-selection|tabs|store-registry|store-v2|page-base)|app-data-persistence|go-on-when-held|on-demand-loading|conversation-loader)|sync\/workspace-storage-coordinator)\.js$/;

// (The shared chunk of the libraries that start the page: the same name as the catch-all at the end of chunkName.)
const COMPILER_HELPERS_CHUNK = 'vendor';

function chunkName(id) {
  // The helpers the compiler adds to code that is compiled down (typeof, defineProperty…) are shared by many libraries: they stay in the small shared
  // chunk, not in whichever library's chunk they were first used (they were in the Chart.js chunk, which made every page that uses markdown load it).
  if (id.includes('@oxc-project+runtime')) return COMPILER_HELPERS_CHUNK;
  if (id.includes('/src/app/runtime/shell/council-runtime-texts.js')) return 'council-texts';
  // The submit lifecycle and its parts (submit-input-*.js) ship together.
  if (id.includes('/src/app/runtime/shell/submit-input-')) return 'submit-input';
  if (id.includes('/src/app/runtime/shell/model-registry.js')) return 'model-registry';
  // The start of the page and the page features (made by the shell, shell.js) ship next to the shell, not inside it.
  if (/\/src\/app\/runtime\/(?:features\/(?:app-bootstrap|startup)-lifecycle|shell\/page-features)\.js$/.test(id)) return 'chat-page';
  if (id.includes('/src/app/runtime/messages/message-list-lifecycle.js')) return 'message-list';
  if (!id.includes('node_modules')) {
    return undefined;
  }
  if (id.includes('@supabase')) return undefined;
  // The dictionary of the Chinese characters (about 1 MB) comes only when a dictation is in Simplified characters (ui/voice/voice-text.js).
  if (id.includes('/node_modules/opencc-js/')) return 'vendor-opencc';
  if (id.includes('chart.js')) return 'vendor-chart';
  if (id.includes('katex')) return 'vendor-katex';
  if (id.includes('cropperjs')) return 'vendor-cropper';
  // P2P sharing (src/app/vendors/sharing-vendor.js) loads its libraries together, each in its own file; the QR decoder only
  // where the browser cannot read a QR code itself (src/app/vendors/qr-scanner.js).
  if (id.includes('peerjs')) return 'vendor-sharing-peer';
  // The sync password on a browser whose worker did not start (src/app/sync/vault-password-key.js).
  if (id.includes('/node_modules/hash-wasm/')) return 'vendor-argon2';
  if (id.includes('/node_modules/jsqr/')) return 'vendor-sharing-qr-decoder';
  if (id.includes('qrcode')) return 'vendor-sharing-qrcode';
  if (id.includes('jszip')) return 'vendor-archive';
  // The Word page preview is loaded only when a preview is opened.
  if (id.includes('/node_modules/docx-preview/')) return 'vendor-docx-preview';
  // Word generation is loaded only when a .docx file is downloaded.
  // Its small transitive dependencies must stay with it, or the
  // catch-all vendor chunk would pull them into startup.
  if (/\/node_modules\/(?:docx|xml|xml-js|sax|nanoid|hash\.js|inherits|minimalistic-assert)\//.test(id)) return 'vendor-docx';
  // PowerPoint generation is loaded only when a .pptx file is made.
  if (id.includes('/node_modules/pptxgenjs/')) return 'vendor-pptx';
  // Excel generation is loaded only when a .xlsx file is made.
  if (/\/node_modules\/(?:write-excel-file|fflate)\//.test(id)) return 'vendor-xlsx';
  // PDF generation (pdfmake bundles PDFKit and fontkit) and the PDF
  // preview (PDF.js) load only when a .pdf file is made or previewed.
  if (id.includes('/node_modules/pdfmake/')) return 'vendor-pdf';
  if (id.includes('/node_modules/pdfjs-dist/')) return 'vendor-pdf-preview';
  // Syntax colouring, loaded the first time a code block is shown.
  if (id.includes('/node_modules/highlight.js/')) return 'vendor-highlight';
  // Whisper in the browser (speech to text) and ffmpeg.wasm (videos and recordings) are loaded only when one is needed.
  if (id.includes('/node_modules/@huggingface/') || id.includes('/node_modules/onnxruntime-')) return 'vendor-whisper';
  if (id.includes('/node_modules/@ffmpeg/')) return 'vendor-ffmpeg';
  // Formula typesetting for PDFs, loaded for documents with formulas.
  if (/\/node_modules\/(?:mathjax-full|mhchemparser|mj-context-menu|speech-rule-engine)\//.test(id)) return 'vendor-pdf-math';
  // The closed rooms of the interactive panels live in a worker, which has its own copy; this one is loaded only when a phone has stopped it (ui/apps/room/room-in-page.js).
  if (/\/node_modules\/(?:@jitl|quickjs-emscripten-core|acorn|acorn-jsx|@babel)\//.test(id)) return 'vendor-rooms';
  if (id.includes('marked') || id.includes('dompurify')) return 'vendor-markdown';
  return 'vendor';
}
