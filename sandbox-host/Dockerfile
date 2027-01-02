# The image every sandbox container is made from: Python with the packages the model is told it has, node, git and curl for the command
# tools, the app's fonts pinned to regular and bold, and the `noureon` module. Built on the host from the repository root:
#     docker build -f sandbox-host/Dockerfile -t noureon-sandbox:1 .
# Nothing in it is secret.

# 1. The files made from the repository: the `noureon` module, and the fonts.
FROM python:3.12-slim-bookworm AS assets
RUN pip install --no-cache-dir fonttools brotli
RUN apt-get update && apt-get install -y --no-install-recommends nodejs && rm -rf /var/lib/apt/lists/*
WORKDIR /build
# package.json says the .js files are modules (without it Node reads public/sandbox/runtime.js the old way and cannot import from it).
COPY package.json ./package.json
COPY public/sandbox ./public/sandbox
COPY sandbox-host/export-noureon-module.mjs sandbox-host/build_fonts.py ./sandbox-host/
COPY src/assets/fonts ./fonts
RUN node sandbox-host/export-noureon-module.mjs /build/noureon.py \
 && python sandbox-host/build_fonts.py /build/fonts /build/pinned-fonts

# 2. The programs of the command tools that their makers publish as an image of their own: each is one file taken out of it (pinned by digest, so that
# a build always gets the same bytes; to update one, take the digest of the new version with `docker image inspect`).
FROM mikefarah/yq:4.55.1@sha256:fa87b3ad7c976c0bed64906caf15d7038da29b47d70259a613aa7694de6dc71b AS tool-yq
FROM terrastruct/d2:v0.10.1@sha256:2fab3bef7fadc0f6ae56ded6ec2fac23ababdbacea5178d804af5c340a354daf AS tool-d2
FROM aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 AS tool-trivy
FROM ghcr.io/gohugoio/hugo:v0.172.0@sha256:768adeb250cd6eabadd54012cc7aaf9ab2d98fe9f9fd08c6976cd6a77a068e49 AS tool-hugo
FROM duckdb/duckdb:2.0.1@sha256:bea79f93bb3af272364f74739bf14348d12cc7f998e743258c9bbbd0915b2f95 AS tool-duckdb
FROM gitlab/glab:v1.140.0@sha256:564fdf43551311f571a7d1b6262d2eeb26c4a6c17c8ae0ce2f5417a8d3bdfa57 AS tool-glab

# 3. The image.
FROM python:3.12-slim-bookworm
# What the command tools need when they reach the network (through the runner's proxy): node and npm, git, curl and the certificates.
# `file` too: a model checks what a file it fetched is with it, and a command that is not found ends the step as a failure.
# SoX (the sound tool of the store, Debian's own package) is here too: its official download is source code only.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl file git nodejs npm sox libsox-fmt-all \
 && rm -rf /var/lib/apt/lists/*
# LaTeX, for Pandoc's PDF (`--pdf-engine=xelatex`): XeLaTeX, the packages Pandoc's template uses, and xeCJK for Chinese, Japanese and Korean (the fonts
# are the app's own, below). About 400 MB; installed before the fonts so that a change of the fonts does not install it again.
RUN apt-get update && apt-get install -y --no-install-recommends fontconfig lmodern texlive-xetex texlive-latex-recommended texlive-latex-extra \
    texlive-fonts-recommended texlive-plain-generic texlive-lang-chinese \
 && rm -rf /var/lib/apt/lists/*
# LibreOffice, to turn a Word or PowerPoint file into a PDF (server/office-pdf.js: the models that read a PDF better than the file). Writer and Impress only, no recommended packages
# (about 500 MB); before the fonts, so that a change of the fonts does not install it again. The profile of the user goes to /tmp (the rest of the container is read-only).
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress \
 && rm -rf /var/lib/apt/lists/*
# The command tools of the store that are Debian's own packages (data/cli-catalog.js, kind 'image'), and the libraries WeasyPrint (a Python tool) draws text with.
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr tesseract-ocr-eng tesseract-ocr-chi-tra tesseract-ocr-chi-sim tesseract-ocr-jpn tesseract-ocr-kor tesseract-ocr-fra tesseract-ocr-rus tesseract-ocr-spa \
    poppler-utils ghostscript qpdf imagemagick libimage-exiftool-perl libheif-examples aria2 graphviz gnuplot-nox jq ripgrep shellcheck \
    libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 calibre \
 && rm -rf /var/lib/apt/lists/*
# And the ones that come from npm.
RUN npm install -g prettier@3.10.3 supabase@3.6.0 && npm cache clean --force
COPY --from=tool-yq /usr/bin/yq /usr/local/bin/yq
COPY --from=tool-d2 /usr/local/bin/d2 /usr/local/bin/d2
COPY --from=tool-trivy /usr/local/bin/trivy /usr/local/bin/trivy
COPY --from=tool-hugo /usr/bin/hugo /usr/local/bin/hugo
COPY --from=tool-duckdb /duckdb /usr/local/bin/duckdb
COPY --from=tool-glab /usr/bin/glab /usr/local/bin/glab
RUN pip install --no-cache-dir \
    numpy pandas matplotlib scipy scikit-learn sympy pillow lxml beautifulsoup4 \
    python-docx python-pptx openpyxl XlsxWriter reportlab fpdf2 pypdf
# The background remover (the `rembg` tool): the package with our own small command (its own one drags in a web interface), and its model, which the
# package fetches from its publisher and checks against the checksum it carries. REMBG_MODEL=0 leaves the model out (a build that cannot reach GitHub).
ARG REMBG_MODEL=1
RUN pip install --no-cache-dir 'rembg[cpu]==2.0.91'
COPY sandbox-host/rembg_cli.py /usr/local/bin/rembg
RUN chmod 755 /usr/local/bin/rembg \
 && if [ "$REMBG_MODEL" = 1 ]; then U2NET_HOME=/opt/models NUMBA_CACHE_DIR=/tmp/numba python -c "from rembg import new_session; new_session('u2net')"; fi
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 MPLBACKEND=Agg HOME=/work PYTHONPATH=/opt/noureon
COPY --from=assets /build/noureon.py /opt/noureon/noureon.py
COPY --from=assets /build/pinned-fonts /fonts
COPY sandbox-host/repl.py /opt/noureon/repl.py
# matplotlib builds its font list once, here, so a step does not wait for it; the runner's container starts from this copy.
RUN mkdir -p /usr/share/fonts/truetype/noureon && cp /fonts/*.ttf /usr/share/fonts/truetype/noureon/ \
 && fc-cache -f \
 && MPLCONFIGDIR=/opt/mplcache python -c "import matplotlib.font_manager as m; print(len(m.fontManager.ttflist), 'fonts')" \
 && chmod -R a+rX /opt /fonts
USER 65534:65534
ENTRYPOINT ["python", "-u", "/opt/noureon/repl.py"]
