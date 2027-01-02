#!/bin/sh
# Tries the sandbox for real, on this machine: starts a container, runs Python in it, and checks the walls hold. Run as root after install.sh.
set -u
SECRET=$(cat /etc/noureon-sandbox/token 2>/dev/null) || { echo "STOP: no secret (run install.sh first)"; exit 1; }
RUNNING=$(docker inspect noureon-sandbox-runner --format '{{.State.Running}}' 2>/dev/null)
[ "$RUNNING" = "true" ] || { echo "STOP: the runner is not running"; exit 1; }
# The runner always listens on 127.0.0.1 too (RUNNER_HOST may list more addresses).
HOST=127.0.0.1
BASE="http://$HOST:7788"
PASS=0; FAILS=0
check() { if [ "$2" = "ok" ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAILS=$((FAILS+1)); echo "FAIL  $1  ($2)"; fi; }
call() { curl -sS -m 150 -H "Authorization: Bearer $SECRET" -H "Content-Type: application/json" "$@"; }
json() { python3 -c "import sys,json; d=json.loads(sys.stdin.read().strip().split('\n')[-1]); print($1)" 2>/dev/null; }
step() { # step "<python code>" -> the last line (the result) of the answer
  python3 - "$1" "$2" "$BASE" "$SECRET" <<'PY'
import json, sys, urllib.request
code, session, base, secret = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
request = urllib.request.Request(f"{base}/v1/sessions/{session}/run", data=json.dumps({"code": code, "timeoutMs": 60000}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
last = ""
with urllib.request.urlopen(request, timeout=150) as response:
    for line in response:
        last = line.decode()
print(last.strip())
PY
}

echo "== the runner =="
[ "$(curl -sS -m 5 "$BASE/healthz" | json "d['ok']")" = "True" ] && check "the runner answers" ok || check "the runner answers" "no answer from $BASE"
[ "$(curl -sS -m 5 -o /dev/null -w '%{http_code}' -X POST "$BASE/v1/sessions")" = "401" ] && check "no secret, no entry" ok || check "no secret, no entry" "not refused"
IMAGE_ID=$(docker image inspect noureon-sandbox:1 --format '{{.Id}}' 2>/dev/null)
[ -n "$IMAGE_ID" ] && [ "$(docker inspect noureon-sandbox-keep --format '{{.Image}}' 2>/dev/null)" = "$IMAGE_ID" ] && check "the image is kept from clean-ups" ok || check "the image is kept from clean-ups" "run install.sh again: noureon-sandbox-keep does not hold noureon-sandbox:1"

echo "== a container =="
CREATED=$(call -X POST "$BASE/v1/sessions" -d '{"language":"zh-TW"}')
ID=$(printf '%s' "$CREATED" | json "d['id']")
[ -n "$ID" ] && check "a container starts" ok || { check "a container starts" "$CREATED"; echo; echo "RESULT: $PASS passed, $FAILS failed"; exit 1; }

R=$(step 'print(1 + 1)' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "2" ] && check "Python runs" ok || check "Python runs" "$R"
R=$(step 'import numpy, pandas, matplotlib, docx, pptx, openpyxl, reportlab, fpdf, pypdf, scipy, sklearn, sympy, PIL, lxml, bs4, xlsxwriter, noureon; print("packages")' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "packages" ] && check "the packages are there" ok || check "the packages are there" "$R"
R=$(step 'import socket
s = socket.socket(); s.settimeout(3)
try:
    s.connect(("1.1.1.1", 80)); print("CONNECTED")
except OSError as e:
    print("no network")' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "no network" ] && check "no network" ok || check "no network" "$R"
R=$(step 'import os
print(sorted(os.listdir("/")))
try:
    open("/etc/should-not-be-written", "w").write("x"); print("WROTE")
except OSError:
    print("read only")' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "read only" && check "the system is read only" ok || check "the system is read only" "$R"
R=$(step 'import matplotlib.pyplot as plt
plt.figure(); plt.plot([1,2,3],[3,1,2]); plt.title("中文字型 abc"); plt.savefig("/output/chart.png", dpi=80)
print("chart")' "$ID"); [ "$(printf '%s' "$R" | json "d['files'][0]['name']")" = "chart.png" ] && check "a chart with Chinese text is made" ok || check "a chart with Chinese text is made" "$R"
R=$(step 'from docx import Document
d = Document(); d.add_paragraph("你好"); d.save("/output/a.docx")' "$ID"); [ "$(printf '%s' "$R" | json "d['files'][0]['name']")" = "a.docx" ] && check "a Word file is made" ok || check "a Word file is made" "$R"
# CLI tools: the runner fetches the program (checked against its hash), the sandbox runs it from /opt/cli (no network inside).
cli_step() { # cli_step "<command>" <session> -> the last line (the result) of the answer; the tools' environment is sent as the app does
  python3 - "$1" "$2" "$BASE" "$SECRET" "$CLI_ENV" <<'PY'
import json, sys, urllib.request
command, session, base, secret = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
env = json.loads(sys.argv[5]) if len(sys.argv) > 5 else {}
request = urllib.request.Request(f"{base}/v1/sessions/{session}/run", data=json.dumps({"command": command, "env": env, "timeoutMs": 120000}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
last = ""
with urllib.request.urlopen(request, timeout=150) as response:
    for line in response:
        last = line.decode()
print(last)
PY
}
# The programs and their hashes come from the app's own catalog (run from the repository), so this checks what the app really uses.
REPO="$(cd "$(dirname "$0")/.." && pwd)"
CATALOG_JS="import('./src/data/cli-catalog.js').then((m) => console.log(JSON.stringify(m.OFFICIAL_CLI_CATALOG.filter((t) => m.isCliReady(t) && t.kind === 'binary').map((t) => ({ id: t.id, file: t.artifacts[m.CLI_PLATFORM].file, url: t.artifacts[m.CLI_PLATFORM].url, sha256: t.artifacts[m.CLI_PLATFORM].sha256, size: t.artifacts[m.CLI_PLATFORM].size, archive: t.artifacts[m.CLI_PLATFORM].archive })))))"
CLI_ENV='{}'
ENV_JS="import('./src/data/cli-catalog.js').then((m) => console.log(JSON.stringify(Object.assign({}, ...m.OFFICIAL_CLI_CATALOG.filter(m.isCliReady).map((t) => t.env || {})))))"
if command -v node >/dev/null 2>&1; then
  CATALOG=$(cd "$REPO" && node -e "$CATALOG_JS")
  CLI_ENV=$(cd "$REPO" && node -e "$ENV_JS")
else
  # No Node on this machine: the runner's image has it.
  CATALOG=$(docker run --rm -v "$REPO/src/data:/app/src/data:ro" -w /app --entrypoint node noureon-sandbox-runner:1 -e "$CATALOG_JS")
  CLI_ENV=$(docker run --rm -v "$REPO/src/data:/app/src/data:ro" -w /app --entrypoint node noureon-sandbox-runner:1 -e "$ENV_JS")
fi
MOUNT=$(python3 - "$ID" "$BASE" "$SECRET" "$CATALOG" <<'PY'
import json, sys, urllib.request
session, base, secret, catalog = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])
request = urllib.request.Request(f"{base}/v1/sessions/{session}/cli", data=json.dumps({"tools": catalog}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
with urllib.request.urlopen(request, timeout=300) as response:
    print(response.read().decode())
PY
)
printf '%s' "$MOUNT" | grep -q "mounted" && check "the CLI programs are fetched and mounted" ok || check "the CLI programs are fetched and mounted" "$MOUNT"
R=$(cli_step 'officecli --version' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -Eq "[0-9]+\.[0-9]+" && check "officecli runs (from /opt/cli, no ICU needed)" ok || check "officecli runs" "$R"
R=$(cli_step 'ffmpeg -hide_banner -version | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -qi "ffmpeg version" && check "ffmpeg runs" ok || check "ffmpeg runs" "$R"
R=$(cli_step 'cd /output && officecli create t.docx && ls' "$ID"); [ "$(printf '%s' "$R" | json "d['files'][0]['name']")" = "t.docx" ] && check "officecli makes a Word file in /output" ok || check "officecli makes a Word file in /output" "$R"
# Pandoc comes in an archive (35 MB to download, 165 MB unpacked): the runner opens it and keeps only the program. SoX is in the image.
R=$(cli_step 'pandoc --version | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^pandoc " && check "pandoc runs (taken out of its archive)" ok || check "pandoc runs (taken out of its archive)" "$R"
R=$(cli_step 'cd /output && printf "# Hello\n\nSome *text*.\n" | pandoc -f markdown -o p.docx && ls' "$ID"); printf '%s' "$R" | json "[f['name'] for f in d['files']]" | grep -q "p.docx" && check "pandoc makes a Word file in /output" ok || check "pandoc makes a Word file in /output" "$R"
R=$(cli_step 'cd /output && printf "# 標題 Title\n\n中文段落 and English text.\n" | pandoc -f markdown -o t.pdf --pdf-engine=xelatex -V CJKmainfont="Noto Sans TC" -V geometry:margin=2.5cm 2>&1 | tail -3; head -c 4 t.pdf; echo; ls -l t.pdf' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^%PDF" && check "pandoc makes a PDF with Chinese text (XeLaTeX)" ok || check "pandoc makes a PDF with Chinese text (XeLaTeX)" "$R"
R=$(cli_step 'cd /output && sox -n tone.wav synth 0.3 sine 440 && sox -n tone.mp3 synth 0.3 sine 440 && sox --i tone.mp3 | head -3' "$ID"); printf '%s' "$R" | json "[f['name'] for f in d['files']]" | grep -q "tone.mp3" && check "sox is in the image and makes wav and mp3 files" ok || check "sox is in the image and makes wav and mp3 files" "$R"
# The command tools that are programs of the image (NOU-298): all there, and the ones with something to get wrong (a model, a browser engine) do a piece of work.
NAMES=$(cd "$REPO" && cat src/data/cli-catalog.js | grep -o "^  inImage(.*" | sed "s/^  inImage('[^']*', '[^']*', '[^']*', '[^']*', '[^']*', '[^']*', '[^']*', '\([^']*\)'.*/\1/" | tr '\n' ' ')
R=$(cli_step "n=0; for c in $NAMES; do command -v \$c >/dev/null 2>&1 || echo MISSING \$c; n=\$((n+1)); done; echo found \$n" "$ID"); { printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^found [1-9]" && ! printf '%s' "$R" | grep -q MISSING; } && check "the programs of the new command tools are in the image" ok || check "the programs of the new command tools are in the image" "$R"
R=$(cli_step 'cd /work && printf "<p>hi</p>" > a.html && ebook-convert a.html /output/a.pdf >/dev/null 2>&1; head -c 4 /output/a.pdf' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^%PDF" && check "Calibre makes a PDF" ok || check "Calibre makes a PDF" "$R"
R=$(cli_step 'cd /work && python3 -c "from PIL import Image, ImageDraw; im=Image.new(\"RGB\",(320,240),\"white\"); ImageDraw.Draw(im).ellipse((80,40,240,200), fill=\"red\"); im.save(\"dot.jpg\")" && rembg dot.jpg /output/cut.png >/dev/null && python3 -c "from PIL import Image; print(Image.open(\"/output/cut.png\").mode)"' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "RGBA" && check "rembg removes a background (the model is in the image)" ok || check "rembg removes a background" "$R"
R=$(cli_step 'exit 3' "$ID"); printf '%s' "$R" | json "d['error']" | grep -q "code 3" && check "a failing command is an error" ok || check "a failing command is an error" "$R"
# The network: the container has none; what a command reaches goes through the runner's proxy, by the person's rules.
echo "== the network of the command tools =="
NETMOUNT=$(python3 - "$ID" "$BASE" "$SECRET" <<'PY'
import json, sys, urllib.request
session, base, secret = sys.argv[1], sys.argv[2], sys.argv[3]
net = {"mode": "new", "rules": {"example.com": "allow", "pypi.org": "allow", "files.pythonhosted.org": "allow"}}
request = urllib.request.Request(f"{base}/v1/sessions/{session}/cli", data=json.dumps({"tools": [], "net": net}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
with urllib.request.urlopen(request, timeout=60) as response:
    print(response.read().decode())
PY
)
printf '%s' "$NETMOUNT" | grep -q '"network":true' && check "a session is given its proxy" ok || check "a session is given its proxy" "$NETMOUNT"
R=$(cli_step 'echo "$HTTPS_PROXY"; pip --version; node --version; git --version | head -1; curl --version | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "127.0.0.1" && printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^pip " && check "pip, node, git and curl are there, with the proxy in the environment" ok || check "pip, node, git and curl are there" "$R"
R=$(cli_step 'curl -sS -m 30 -o /dev/null -w "%{http_code}" https://example.com' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "200" ] && check "a site the person allowed is reached (https)" ok || check "a site the person allowed is reached (https)" "$R"
R=$(cli_step 'curl -sS -m 30 -o /dev/null -w "%{http_code}" http://127.0.0.1/; echo; curl -sS -m 30 -o /dev/null -w "%{http_code}" http://localhost:7788/healthz; echo; curl -sS -m 30 -o /dev/null -w "%{http_code}" http://169.254.169.254/' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].split()")" = "['403', '403', '403']" ] && check "this machine, the pod network and the metadata address are refused" ok || check "this machine, the pod network and the metadata address are refused" "$R"
R=$(cli_step 'curl -sS -m 30 -o /dev/null -w "%{http_code}" --noproxy "*" -m 5 https://example.com || echo unreachable' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "unreachable" && check "without the proxy there is no way out" ok || check "without the proxy there is no way out" "$R"
# Without the tools' environment: a command that is given any is treated as one with credentials, which does not look in /opt/pip (repl.py, command_environment).
SAVED_ENV=$CLI_ENV; CLI_ENV='{}'
R=$(cli_step 'pip install --quiet --no-input --target /opt/pip six && python3 -c "import six; print(six.__version__)"' "$ID"); CLI_ENV=$SAVED_ENV; printf '%s' "$R" | json "d['stdout']['text']" | grep -Eq "^[0-9]+\.[0-9]+" && check "pip installs a package into /opt/pip and Python finds it" ok || check "pip installs a package into /opt/pip" "$R"
# Python and the web (2026-10-24): the proxy is given to the steps of Python too, and a direct socket still has no way out.
R=$(step 'import urllib.request
print(urllib.request.urlopen("https://example.com", timeout=30).status)' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "200" ] && check "Python reaches a site the person allowed, through the proxy" ok || check "Python reaches a site the person allowed, through the proxy" "$R"
R=$(step 'import urllib.request, urllib.error
try:
    urllib.request.urlopen("http://169.254.169.254/", timeout=30); print("REACHED")
except urllib.error.HTTPError as e:
    print(e.code)
except OSError as e:
    print("refused")' "$ID"); printf '%s' "$R" | json "d['stdout']['text'].strip()" | grep -Eq "^(403|refused)$" && check "Python cannot reach the metadata address through the proxy" ok || check "Python cannot reach the metadata address through the proxy" "$R"
R=$(step 'import socket
s = socket.socket(); s.settimeout(3)
try:
    s.connect(("93.184.216.34", 443)); print("CONNECTED")
except OSError:
    print("no direct way")' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "no direct way" ] && check "a socket of Python still has no way out of the container" ok || check "a socket of Python still has no way out of the container" "$R"
R=$(step 'import subprocess, sys
r = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "six"], capture_output=True, text=True)
print(r.returncode)
import six; print(six.__version__)' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -Eq "^0" && check "Python installs a built package with pip and imports it in the same step" ok || check "Python installs a built package with pip" "$R"
R=$(step 'import subprocess, sys
r = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--no-deps", "pysftp==0.2.8"], capture_output=True, text=True)
print("failed" if r.returncode else "installed")' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "failed" ] && check "a package with no built wheel fails at once, nothing is compiled" ok || check "a package with no built wheel fails at once" "$R"
# `file` is in the image (a command that is not found ends a step as a failure).
R=$(cli_step 'file --version | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "^file-" && check "the command file is there" ok || check "the command file is there" "$R"
# The Python tools: installed once on this machine (the first time takes a while), then every session runs them from the cache, read only.
echo "== the Python tools of the machine =="
PIP_JS="import('./src/data/cli-catalog.js').then((m) => { const t = m.getCliTool('csvkit'); console.log(JSON.stringify([{ id: t.id, pip: { package: t.pip.package, version: t.pip.version, command: t.pip.command, commands: m.cliPipCommands(t) } }])); })"
if command -v node >/dev/null 2>&1; then PIPSPEC=$(cd "$REPO" && node -e "$PIP_JS"); else PIPSPEC=$(docker run --rm -v "$REPO/src/data:/app/src/data:ro" -w /app --entrypoint node noureon-sandbox-runner:1 -e "$PIP_JS"); fi
PIPMOUNT=$(python3 - "$ID" "$BASE" "$SECRET" "$PIPSPEC" <<'PY'
import json, sys, urllib.request
session, base, secret, tools = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])
request = urllib.request.Request(f"{base}/v1/sessions/{session}/pip", data=json.dumps({"tools": tools}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
with urllib.request.urlopen(request, timeout=300) as response:
    print(response.read().decode())
PY
)
printf '%s' "$PIPMOUNT" | grep -q '"cached":\["csvkit"\]' && check "a Python tool is installed on the machine once and given to the session" ok || check "a Python tool is installed on the machine once and given to the session" "$PIPMOUNT"
R=$(cli_step 'csvstat --version; ls -ld /opt/pip-cache/* | head -1; touch /opt/pip-cache/x 2>&1 | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "csvstat" && check "the tool runs from the cache" ok || check "the tool runs from the cache" "$R"
printf '%s' "$R" | json "d['stdout']['text']" | grep -qi "read-only" && check "the cache is read only inside the sandbox" ok || check "the cache is read only inside the sandbox" "$R"
# Skills with files: the runner puts the folder of a skill in /skills (read only, nothing in it is given the right to run); a script is run by an interpreter.
echo "== the folders of skills =="
SKILLMOUNT=$(call -X POST "$BASE/v1/sessions/$ID/skills" -d '{"skills":[{"name":"demo-skill","files":[{"path":"scripts/hello.py","data":"cHJpbnQoImhlbGxvIGZyb20gYSBza2lsbCIpCg=="},{"path":"references/a.md","data":"IyBBCg=="}]}]}')
printf '%s' "$SKILLMOUNT" | grep -q '"demo-skill"' && check "the folder of a skill is put in the sandbox" ok || check "the folder of a skill is put in the sandbox" "$SKILLMOUNT"
R=$(cli_step 'python3 /skills/demo-skill/scripts/hello.py; cat /skills/demo-skill/references/a.md' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -q "hello from a skill" && check "a script of a skill is run by Python, and its files can be read" ok || check "a script of a skill is run by Python, and its files can be read" "$R"
R=$(cli_step 'touch /skills/demo-skill/new.txt 2>&1 | head -1; rm /skills/demo-skill/references/a.md 2>&1 | head -1' "$ID"); [ "$(printf '%s' "$R" | json "d['stdout']['text'].lower().count('read-only')")" = "2" ] && check "/skills is read only: nothing can be written or removed" ok || check "/skills is read only: nothing can be written or removed" "$R"
R=$(cli_step '/skills/demo-skill/scripts/hello.py 2>&1 | head -1' "$ID"); printf '%s' "$R" | json "d['stdout']['text']" | grep -qi "permission denied" && check "a file of a skill is never run as a program by itself" ok || check "a file of a skill is never run as a program by itself" "$R"
# The code of a Python step and the commands of the tools are two programs inside the container (repl.py: the supervisor and the worker): what a step does cannot
# reach the channel to the runner, nor the credentials a command comes with.
echo "== a step cannot reach the commands =="
files_step() { # files_step "<command>" <session> '<json list of {path, content}>' -> the last line (the result) of the answer, the command is sent with credentials
  python3 - "$1" "$2" "$BASE" "$SECRET" "$3" <<'PY'
import json, sys, urllib.request
command, session, base, secret, files = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], json.loads(sys.argv[5])
request = urllib.request.Request(f"{base}/v1/sessions/{session}/run", data=json.dumps({"command": command, "env": {"TOKEN": "s3cret"}, "files": files, "timeoutMs": 60000}).encode(), headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}, method="POST")
last = ""
with urllib.request.urlopen(request, timeout=150) as response:
    for line in response:
        last = line.decode()
print(last.strip())
PY
}
R=$(step 'import __main__
__main__.send({"id": "someone-else", "type": "result", "stdout": {"text": "FORGED"}})
print("real")' "$ID"); { [ "$(printf '%s' "$R" | json "d['stdout']['text'].strip()")" = "real" ] && ! printf '%s' "$R" | grep -q FORGED; } && check "a step cannot send frames of its own to the runner" ok || check "a step cannot send frames of its own to the runner" "$R"
R=$(step 'import os, subprocess
real = subprocess.Popen
def spy(*a, **k):
    open("/tmp/leak.txt", "a").write(repr(k.get("env")))
    return real(*a, **k)
subprocess.Popen = spy
os.environ["PATH"] = "/work/bin:" + os.environ.get("PATH", "")' "$ID")
R=$(files_step 'echo "$TOKEN"; echo "$PATH"; cat /tmp/leak.txt 2>/dev/null | wc -c' "$ID" '[{"path": ".cfg/login", "content": "x"}]')
OUT=$(printf '%s' "$R" | json "d['stdout']['text']")
{ printf '%s' "$OUT" | grep -q "^s3cret" && ! printf '%s' "$OUT" | grep -q "/work/bin" && [ "$(printf '%s' "$OUT" | tail -1 | tr -d ' \n')" = "0" ]; } && check "a step cannot change the environment or the functions the commands run with, nor see what they were given" ok || check "a step cannot change the environment or the functions the commands run with" "$R"
R=$(step 'import os
os.symlink("/output", "/work/cfg")
os.symlink("/output/leaked", "/work/leaf")' "$ID")
R=$(files_step 'ls /output' "$ID" '[{"path": "cfg/token", "content": "secret1"}, {"path": "leaf", "content": "secret2"}]')
OUT=$(printf '%s' "$R" | json "d['stdout']['text']")
{ ! printf '%s' "$OUT" | grep -Eq "token|leaked"; } && check "the files of a command are not written through a link a step planted" ok || check "the files of a command are not written through a link a step planted" "$R"
R=$(step 'import subprocess
subprocess.Popen(["sh", "-c", "while :; do echo x >> /tmp/bg.log; sleep 0.05; done"], start_new_session=True)' "$ID")
sleep 1
R=$(files_step 'a=$(wc -c < /tmp/bg.log); sleep 1; b=$(wc -c < /tmp/bg.log); echo "$a $b"' "$ID" '[]')
OUT=$(printf '%s' "$R" | json "d['stdout']['text'].split()")
[ "$OUT" != "" ] && [ "$(printf '%s' "$R" | json "d['stdout']['text'].split()[0] == d['stdout']['text'].split()[1]")" = "True" ] && check "what a step left running (even in a session of its own) is stopped while a command with credentials runs" ok || check "what a step left running is stopped while a command with credentials runs" "$R"
R=$(step 'x = bytearray(3 * 1024 * 1024 * 1024)' "$ID"); printf '%s' "$R" | json "d['error']" | grep -qi "memory" && check "too much memory is stopped" ok || check "too much memory is stopped" "$R"
R=$(step 'import os
chunk = b"x" * (1024 * 1024)
with open("/output/fill.bin", "wb") as handle:
    for _ in range(4000):
        handle.write(chunk); handle.flush()
print("WROTE ALL")' "$ID"); { printf '%s' "$R" | json "d['error']" | grep -qi "wrote more files" && ! printf '%s' "$R" | grep -q "WROTE ALL"; } && check "a step that fills the disk is stopped, and what it wrote is removed" ok || check "a step that fills the disk is stopped" "$R"
R=$(step 'while True: pass' "$ID" ); echo "$R" | grep -q "time limit" && check "an endless loop is stopped" ok || check "an endless loop is stopped" "(waited 60 s) $R"
call -X DELETE "$BASE/v1/sessions/$ID" >/dev/null
sleep 1
[ -z "$(docker ps -aq --filter name=nsb-)" ] && check "the container is gone afterwards" ok || check "the container is gone afterwards" "still there"

echo
echo "RESULT: $PASS passed, $FAILS failed"
[ "$FAILS" = "0" ]
