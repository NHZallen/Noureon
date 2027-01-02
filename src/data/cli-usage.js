// What the model is told about each command tool (English; only the server reads this: data/cli-catalog.js holds the list the page shows too).
const OFFICECLI_USAGE = `officecli reads, creates and edits Word (.docx), Excel (.xlsx) and PowerPoint (.pptx) files. No Office is installed; it is one program.
Work in /output (files there are given to the user) and read the user's files from /input (read only: copy a file to /output before changing it).
Start with \`officecli help\`; \`officecli help docx\`, \`officecli help xlsx\`, \`officecli help pptx\` list the elements and \`officecli help docx paragraph\` shows the properties of one. When unsure about a property or a value, run help instead of guessing. Add --json for structured output.

Create and read:
  officecli create report.docx            (type from the extension: .docx .xlsx .pptx)
  officecli view report.docx outline|stats|issues|text|annotated|html
  officecli get report.docx '/body/p[3]' --depth 2 --json
  officecli query report.docx 'paragraph[style=Heading1]'
  officecli validate report.docx

Change (paths use a stable id such as /body/p[@paraId=1A2B3C4D] when one is given; prefer those over positions):
  officecli add report.docx /body --type paragraph --prop text="Summary" --prop style=Heading1
  officecli add slides.pptx / --type slide --prop title="Q4 report"
  officecli add slides.pptx '/slide[1]' --type shape --prop text="Revenue +25%" --prop x=2cm --prop y=5cm --prop size=24
  Every slide gets a real title, made with the slide: --prop title="..." (add --prop layout="Title and Content" --prop text="..." for a body placeholder). A title written in a text box or shape is not a title: PowerPoint's outline, thumbnails and navigation then show the slide as "(untitled)" (check with: officecli view slides.pptx outline). Use shapes and text boxes only for the other elements of a slide.
  officecli set data.xlsx /Sheet1/A1 --prop value="Name" --prop bold=true
  officecli set report.docx '/body/p[@paraId=1A2B3C4D]' --prop text="New text"
  officecli remove report.docx '/body/p[@paraId=1A2B3C4D]'

Every command saves the file. After a series of commands, \`officecli validate <file>\` and \`officecli view <file> issues\` find problems to fix. Design it as a professional would: a clear hierarchy, one restrained palette, consistent spacing.`;

const FFMPEG_USAGE = `ffmpeg converts, trims, joins and re-encodes audio and video (a static build: the program is one file; there is no ffprobe).
Read the user's files from /input (read only) and write every result to /output. Always name an output file, add -y to overwrite and -hide_banner -loglevel error to keep the output short.
A step may run for at most about two minutes (give timeout_seconds up to 120): work on short clips, a lower resolution or a fast preset (-preset veryfast) for long files, and say so when a file is too long.
Leave only the finished file in /output (no intermediate files), and keep it under 50 MB: a larger file is not delivered, so lower the resolution or the bitrate (-crf 28, -vf scale=-2:480) when the result would be bigger.

  Convert / compress video:   ffmpeg -y -i /input/in.mov -c:v libx264 -crf 23 -preset veryfast -c:a aac /output/out.mp4
  Audio only:                 ffmpeg -y -i /input/in.mp4 -vn -c:a libmp3lame -q:a 2 /output/audio.mp3
  Trim without re-encoding:   ffmpeg -y -ss 00:00:10 -to 00:00:30 -i /input/in.mp4 -c copy /output/clip.mp4
  Resize:                     ffmpeg -y -i /input/in.mp4 -vf scale=-2:720 /output/small.mp4
  Frames / thumbnails:        ffmpeg -y -i /input/in.mp4 -vf fps=1 /output/frame_%03d.png      (one frame: -frames:v 1)
  GIF:                        ffmpeg -y -i /input/in.mp4 -vf "fps=12,scale=480:-1" /output/out.gif
  Join files of the same kind: put "file '/input/a.mp4'" lines in /output/list.txt, then ffmpeg -y -f concat -safe 0 -i /output/list.txt -c copy /output/joined.mp4
  What a file holds:          ffmpeg -hide_banner -i /input/in.mp4 2>&1   (it lists the streams, then complains that there is no output: that is expected)`;

const YTDLP_USAGE = `yt-dlp downloads video and audio from many sites (it is run as a Python program and reaches the sites through the network that the person allows).
Deliver ONE finished file and leave nothing else in /output: ask for MP4 straight away, keep scratch files in /work (-P "temp:/work"), and delete anything else it left in /output (a .webm or .m4a source, .part files, subtitles that were not asked for) with rm before you answer.
  Video (MP4):         yt-dlp -P "temp:/work" -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b" --merge-output-format mp4 -o "/output/%(title).80B.%(ext)s" "URL"
                       (joining a separate video and audio needs the ffmpeg tool; when it is not among the tools, use a single-file format: -f "b[ext=mp4]/b")
  Audio as mp3:        yt-dlp -P "temp:/work" -x --audio-format mp3 -o "/output/%(title).80B.%(ext)s" "URL"     (the conversion needs the ffmpeg tool)
  A limit on quality:  -f "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720]"
  Only one video:      add --no-playlist. Subtitles only: --write-subs --sub-langs "en.*,zh.*" --skip-download
  What exists:         yt-dlp -F "URL"      Information only: yt-dlp -J --no-playlist "URL"
Mind the time of a step (at most about two minutes: give timeout_seconds up to 120) and the size: a file larger than 50 MB is not delivered to the user, so for anything long choose a lower quality (720p or 480p) or only the audio, and say so.`;

const TWITTER_USAGE = `twitter reads and writes on X (Twitter) with the person's own login (the credentials are in the environment as TWITTER_AUTH_TOKEN and TWITTER_CT0). Add --json for structured output and --max N to limit how many.
  twitter feed [-t following]        the home timeline         twitter bookmarks
  twitter search "query" -t Latest --max 30 [--from handle --lang en --since 2026-01-01]
  twitter tweet <id or url>          a tweet with its replies  twitter user <handle>   twitter user-posts <handle> --max 20
  twitter followers <handle>         twitter following <handle>
  Writing (only when the person asked for it): twitter post "text" [--image file], twitter reply <id> "text", twitter like <id>, twitter retweet <id>, twitter bookmark <id>, twitter follow <handle>.
Known problem (X's redesign, Aug 2026): "twitter search" fails with HTTP 404 and the warning "Failed to init ClientTransaction ... 'group'". Do not retry it; tell the person search is not working at the moment and offer user-posts, tweet or user instead.`;

const RDT_USAGE = `rdt reads and writes on Reddit with the person's own login. Add --json (or --yaml) for structured output and --compact to save space.
  rdt feed [--subs-only]      rdt popular      rdt all      rdt sub <name> [-s top -t week]      rdt sub-info <name>
  rdt search "query" [-r subreddit -s top -t year]      rdt read <post id> [--expand-more]      rdt show <number from the last list>
  rdt user <name>      rdt user-posts <name>      rdt user-comments <name>
  Writing (only when the person asked for it): rdt upvote <n>, rdt save <n>, rdt subscribe <name>, rdt comment ...`;

const CSVKIT_USAGE = `csvkit is a set of command line tools for CSV files (it is already installed). Read the user's files from /input and write results to /output.
  csvstat /input/data.csv                 the type, range and most common values of each column
  csvcut -c name,price /input/data.csv    pick columns (csvcut -n lists them)      csvgrep -c city -m Taipei /input/data.csv    filter rows
  csvsort -c price -r /input/data.csv     sort                                     csvjoin -c id a.csv b.csv    join on a column
  csvsql --query "select city, count(*) from data group by city" /input/data.csv     run SQL on a file
  in2csv /input/book.xlsx > /output/book.csv    convert Excel or JSON to CSV       csvjson /input/data.csv > /output/data.json    CSV to JSON
Redirect results into /output; use csvlook to print a small table as text.`;

const PANDOC_USAGE = `pandoc converts documents between many formats (Markdown, Word, HTML, LaTeX, EPUB, PDF, ...).
  pandoc /input/in.docx -t markdown -o /output/out.md       pandoc /input/in.md -o /output/out.docx
  pandoc /input/in.md -s -o /output/out.html                 pandoc /input/in.md --toc -o /output/out.epub
  pandoc --list-input-formats / --list-output-formats list what it can read and write.
PDF: LaTeX is installed (XeLaTeX), so pandoc can write a PDF. Always name the engine and a font for Chinese, Japanese and Korean, else the text is lost:
  pandoc /input/in.md -o /output/out.pdf --pdf-engine=xelatex -V CJKmainfont="Noto Sans TC" -V geometry:margin=2.5cm [--toc] [-N]
  Fonts that exist: Noto Sans TC, Noto Serif TC, Noto Sans SC, Noto Sans JP, Noto Sans KR (CJKmainfont), Inter (mainfont). Without any CJK text leave -V CJKmainfont out.
A PDF takes a while (give timeout_seconds 120). If it fails, read the last lines of the error (a missing LaTeX package, a character the font does not have) and try again or make a Word or HTML file instead.`;

const SOX_USAGE = `sox is the Swiss army knife of sound: it converts, trims, mixes and applies effects to audio files.
  sox /input/in.wav /output/out.mp3        sox /input/in.wav /output/short.wav trim 0 30        sox /input/in.wav /output/loud.wav gain -n -3
  sox /input/a.wav /input/b.wav /output/joined.wav       sox --i /input/in.wav (what a file holds)       sox /input/in.wav -n stat (levels)`;

export const CLI_USAGE = Object.freeze({
  officecli: OFFICECLI_USAGE,
  ffmpeg: FFMPEG_USAGE,
  'yt-dlp': YTDLP_USAGE,
  'twitter-cli': TWITTER_USAGE,
  'rdt-cli': RDT_USAGE,
  csvkit: CSVKIT_USAGE,
  pandoc: PANDOC_USAGE,
  sox: SOX_USAGE,
  tesseract: `tesseract reads the text in pictures and scans (OCR). Languages: eng, chi_tra, chi_sim, jpn, kor, fra, rus, spa (join with +).
  tesseract /input/scan.png stdout -l chi_tra+eng
  tesseract /input/scan.png /output/scan -l eng pdf        (a searchable PDF: /output/scan.pdf)
A PDF is not read directly: make pictures first with pdftoppm -r 300 -png /input/doc.pdf /work/page (needs the poppler tool, or use Python).`,
  poppler: `Poppler's PDF tools.
  pdftotext -layout /input/a.pdf /output/a.txt        pdfinfo /input/a.pdf
  pdftoppm -r 150 -png /input/a.pdf /output/page      (one PNG per page; -f 2 -l 4 for some pages)
  pdfimages -all /input/a.pdf /output/img             (the pictures inside)
  pdfunite a.pdf b.pdf /output/joined.pdf             pdfseparate /input/a.pdf /output/p-%d.pdf`,
  ghostscript: `gs (Ghostscript) processes PDF and PostScript. Compress a PDF:
  gs -sDEVICE=pdfwrite -dPDFSETTINGS=/ebook -dNOPAUSE -dBATCH -dQUIET -sOutputFile=/output/small.pdf /input/a.pdf
  (/screen is smaller and rougher, /printer keeps more)
Join: gs -sDEVICE=pdfwrite -dNOPAUSE -dBATCH -sOutputFile=/output/all.pdf /input/a.pdf /input/b.pdf`,
  calibre: `Calibre converts e-books and reads their details.
  ebook-convert /input/book.epub /output/book.mobi       (EPUB, MOBI, AZW3, FB2, HTML, DOCX, TXT, PDF ...)
  ebook-convert /input/book.docx /output/book.epub --title "..." --authors "..."
  ebook-meta /input/book.epub
A PDF output can take a while (give timeout_seconds 120).`,
  qpdf: `qpdf changes PDFs without re-rendering them.
  qpdf --empty --pages /input/a.pdf 1-3 /input/b.pdf -- /output/joined.pdf
  qpdf --rotate=+90:1-z /input/a.pdf /output/turned.pdf
  qpdf --encrypt USER OWNER 256 -- /input/a.pdf /output/locked.pdf
  qpdf --password=SECRET --decrypt /input/locked.pdf /output/open.pdf   (only with a password the user gave)`,
  weasyprint: `weasyprint makes a PDF from HTML and CSS.
  weasyprint /work/report.html /output/report.pdf
Write the HTML yourself, with <meta charset="utf-8"> (without it Chinese turns into nonsense) and @page for size and margins. Chinese needs font-family: "Noto Sans TC" (installed). It does not run JavaScript.`,
  imagemagick: `ImageMagick 6: the commands are convert, mogrify, identify, montage (there is no "magick").
  identify /input/a.jpg
  convert /input/a.jpg -resize 1200x -quality 85 /output/a.jpg
  convert /input/a.png -crop 800x600+10+10 +repage /output/c.png
  montage /input/*.jpg -tile 3x -geometry 400x400+6+6 /output/sheet.jpg
PDF input is switched off here: use pdftoppm (poppler) for PDFs.`,
  exiftool: `exiftool reads and changes the metadata of photos, videos and documents.
  exiftool /input/photo.jpg
  exiftool -j /input/photo.jpg                      (JSON)
  exiftool -all= -o /output/clean.jpg /input/photo.jpg      (remove everything, for privacy)
  exiftool -DateTimeOriginal="2026:01:02 10:00:00" -o /output/new.jpg /input/photo.jpg`,
  libheif: `Convert iPhone HEIC pictures.
  heif-convert /input/photo.heic /output/photo.jpg      (-q 90 for quality; .png also works)
  heif-info /input/photo.heic`,
  rembg: `rembg removes the background of a picture (the model is installed; no network).
  rembg /input/photo.jpg /output/cut.png            (write PNG or WebP to keep the transparency)
  rembg /input/photo.jpg /output/cut.png -a         (softer edges for hair and fur; slower)
  rembg /input/photo.jpg /output/mask.png -m        (the mask only)
To put the cut-out on a colour or another picture, use Python (Pillow) or convert.`,
  gifsicle: `gifsicle shrinks and edits GIFs.
  gifsicle -O3 --lossy=80 /input/a.gif -o /output/small.gif
  gifsicle --resize-width 480 /input/a.gif -o /output/r.gif       --colors 128 for fewer colours
  gifsicle /input/a.gif '#0-20' -o /output/part.gif                (only some frames)`,
  'youtube-transcript': `youtube_transcript_api fetches the subtitles of a YouTube video (give the video id, not the address).
  youtube_transcript_api dQw4w9WgXcQ --languages zh-TW zh-Hant en --format text
  youtube_transcript_api VIDEO_ID --list-transcripts
  --format json | srt | webvtt ; --translate zh-Hant translates where YouTube offers it.
YouTube often blocks servers: if it says the IP is blocked, say so and do not retry.`,
  'gallery-dl': `gallery-dl downloads pictures from image sites.
  gallery-dl -D /output --range 1-20 "URL"
  gallery-dl -j --range 1-5 "URL"        (what it would fetch, as JSON)
Always give --range for a large gallery. Keep the total under 50 MB.`,
  streamlink: `streamlink saves live streams.
  streamlink "URL"                          (lists the qualities)
  timeout 100 streamlink "URL" best -o /output/clip.ts      (a live stream never ends: always bound it)
  --hls-duration 00:01:00 for a recording of a given length. Convert to MP4 with ffmpeg when that tool is added.`,
  spotdl: `spotdl finds the songs of a Spotify link on YouTube Music and saves them with their tags.
  spotdl download "https://open.spotify.com/track/..." --output "/output/{artists} - {title}.{output-ext}"
It needs the ffmpeg tool. One or a few songs per step (each is slow); keep the total under 50 MB.`,
  gdown: `gdown downloads shared files from Google Drive.
  gdown "https://drive.google.com/file/d/ID/view" -O /output/
  gdown --folder "FOLDER_URL" -O /output/
Only files shared with "anyone with the link". Keep the total under 50 MB.`,
  httpie: `HTTPie is a readable HTTP client: http and https commands.
  http GET https://api.example.com/items page==2
  http POST https://api.example.com/items name=value count:=3 Authorization:"Bearer $TOKEN"
  http --download -o /output/file.bin URL
Add --ignore-stdin in scripts.`,
  'aria2': `aria2c downloads files fast, with several connections.
  aria2c -x 4 -s 4 -d /output -o name.bin "URL"
  aria2c -d /output -i /work/urls.txt            (many files)
Only http and https (the network goes through a proxy; BitTorrent does not work).`,
  instaloader: `instaloader saves public Instagram posts.
  instaloader --dirname-pattern=/output/{target} --no-metadata-json --no-captions -- -SHORTCODE     (one post: the part after /p/)
Anonymous access is limited and often refused; if it asks to log in, say so and stop (no login is set up).`,
  jq: `jq filters and reshapes JSON.
  jq '.items[] | {name, price}' /input/a.json
  jq -r '.[] | [.id, .name] | @csv' /input/a.json > /output/a.csv`,
  duckdb: `duckdb runs SQL straight on files (CSV, Parquet, JSON).
  duckdb -c "SELECT city, count(*) FROM '/input/data.csv' GROUP BY city ORDER BY 2 DESC"
  duckdb -csv -c "..." > /output/result.csv
  duckdb -c "COPY (SELECT * FROM '/input/a.csv') TO '/output/a.parquet'"`,
  yq: `yq (Mike Farah's) reads and changes YAML, JSON, XML and TOML.
  yq '.services.web.image' /input/compose.yml
  yq -o=json /input/a.yml            yq -p=xml -o=json /input/a.xml
  yq '.version = "2"' /input/a.yml > /output/a.yml`,
  'sqlite-utils': `sqlite-utils builds and queries SQLite databases.
  sqlite-utils insert /output/data.db people /input/people.csv --csv --detect-types
  sqlite-utils /output/data.db "select * from people limit 5" --table
  sqlite-utils tables /output/data.db --counts --columns`,
  graphviz: `Graphviz draws diagrams from DOT text.
  dot -Tpng -Gdpi=180 /work/g.dot -o /output/g.png       (-Tsvg, -Tpdf)
For Chinese labels set fontname="Noto Sans TC" on graph, node and edge.`,
  gnuplot: `gnuplot draws charts from files and formulas.
  gnuplot -e "set terminal pngcairo size 1200,800; set output '/output/p.png'; set datafile separator ','; plot '/input/d.csv' using 1:2 with lines title 'y'"
For Chinese text add font "Noto Sans TC" to the terminal.`,
  'd2': `d2 draws modern diagrams from D2 text.
  d2 /work/a.d2 /output/a.svg            (--theme 0, --sketch for a hand-drawn look, --layout elk)
Only SVG output works here (PNG would need a browser download).`,
  ripgrep: `rg searches text in many files, fast.
  rg -n "TODO" /input            rg -i -C2 "error" /input/logs       rg --files /input | head`,
  ruff: `ruff checks and formats Python.
  ruff check /work/project               ruff check --fix /work/project
  ruff format --diff /work/project       (copy from /input to /work first when fixing)`,
  shellcheck: `shellcheck finds mistakes in shell scripts.
  shellcheck /input/script.sh            shellcheck -f json /input/script.sh`,
  trivy: `trivy looks for secrets and configuration mistakes in files.
  trivy fs --scanners secret,misconfig --skip-check-update /work/project
Looking for vulnerable packages needs a database that does not fit in this sandbox: do not try --scanners vuln.`,
  uv: `uv manages Python packages quickly.
  uv run --with requests /work/script.py
  uvx --from some-package some-command
  uv venv /opt/pip/v && uv pip install -p /opt/pip/v/bin/python rich && /opt/pip/v/bin/python /work/script.py
/work and /tmp cannot run programs: keep environments under /opt/pip (the defaults for uv's cache and tools are already there).`,
  hugo: `hugo builds static websites.
  hugo new site /work/site && cd /work/site      (write layouts/ and content/ yourself, or copy a theme the user gave)
  hugo -s /work/site -d /output/public --minify
Zip the public folder when it is for the user: cd /output && python -m zipfile -c site.zip public && rm -r public`,
  glab: `glab works with GitLab (the token is in the environment as GITLAB_TOKEN).
  glab issue list -R group/project          glab mr list -R group/project
  glab mr view 12 -R group/project          glab ci list -R group/project
  glab api projects/:id/... (any API call). Writing (create, comment, merge) only when the person asked.`,
  'ast-grep': `ast-grep searches and rewrites code by its structure.
  ast-grep run -p 'console.log($A)' -l js /input/src
  ast-grep run -p 'var $A = $B' -r 'let $A = $B' -l js -U /work/src        (copy to /work before rewriting)`,
  semgrep: `semgrep looks for security problems in code.
  semgrep scan --config p/default --metrics=off /work/project          (the rules are fetched from semgrep.dev)
  semgrep scan -e 'eval($X)' -l py /input                               (your own pattern, no network)`,
  yamllint: `yamllint checks YAML files.
  yamllint /input/file.yml          yamllint -f parsable -d relaxed /input`,
  'supabase-cli': `supabase manages Supabase projects online (the token is in the environment as SUPABASE_ACCESS_TOKEN). Docker is not available, so local commands (start, db reset) do not work.
  supabase projects list
  supabase functions list --project-ref REF
  supabase gen types typescript --project-id REF > /output/types.ts
Changing anything (deploy, secrets, delete) only when the person asked.`,
  prettier: `prettier formats code and text (JS, TS, JSON, CSS, HTML, Markdown, YAML).
  cp /input/a.js /work/a.js && prettier --write /work/a.js && cp /work/a.js /output/
  prettier --check /input/src`
});

/** The instructions of a tool ('' for one that is not in the store). */
export const cliUsage = (id) => (Object.prototype.hasOwnProperty.call(CLI_USAGE, id) ? CLI_USAGE[id] : '');
