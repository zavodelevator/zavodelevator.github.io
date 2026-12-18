#!/usr/bin/env python3
"""Context guard для будь-якої сесії Claude Code (без LLM, лише stdlib).

UserPromptSubmit -> попередження, коли контекст великий (WARN/STOP пороги).
PreCompact       -> зберігає останні повідомлення користувача на диск.
SessionStart     -> (compact|resume) повертає стан у контекст.

Стан: ~/.claude/context-state/<проєкт>/tail.md (авто) + ручний файл стану,
перший знайдений з: .claude/orchestrator-state.md, Реєстр/_дані/orchestrator-state.md,
vault/Реєстр/_дані/orchestrator-state.md (відносно CLAUDE_PROJECT_DIR).
Режим --user: якщо в проєкті є власна копія хука, мовчить (щоб не дублювати).
Пороги: CONTEXT_WARN_K (250), CONTEXT_STOP_K (330), CONTEXT_WINDOW_K (400)."""
import datetime, json, os, pathlib, re, sys

HOME = pathlib.Path.home()
STATE_CANDIDATES = (".claude/orchestrator-state.md", "Реєстр/_дані/orchestrator-state.md",
                    "vault/Реєстр/_дані/orchestrator-state.md")


def project_dir(data):
    return pathlib.Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd())


def state_dir(proj):
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", str(proj)).strip("-") or "root"
    d = HOME / ".claude/context-state" / slug
    d.mkdir(parents=True, exist_ok=True)
    return d


def read_jsonl(path):
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    yield json.loads(line)
                except ValueError:
                    continue
    except (OSError, TypeError):
        return


def used_tokens(path):
    last = None
    for e in read_jsonl(path):
        if e.get("type") == "assistant" and not e.get("isSidechain"):
            u = (e.get("message") or {}).get("usage")
            if u:
                last = u
    if not last:
        return 0
    return sum(int(last.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))


def user_texts(path, n):
    out = []
    for e in read_jsonl(path):
        if e.get("type") != "user" or e.get("isSidechain"):
            continue
        c = (e.get("message") or {}).get("content")
        if isinstance(c, list):
            c = " ".join(p.get("text", "") for p in c if isinstance(p, dict) and p.get("type") == "text")
        if isinstance(c, str) and c.strip() and not c.lstrip().startswith("<"):
            out.append(c.strip()[:600])
    return out[-n:]


def on_prompt(data):
    k = used_tokens(data.get("transcript_path")) // 1000
    warn = int(os.environ.get("CONTEXT_WARN_K", "250"))
    stop = int(os.environ.get("CONTEXT_STOP_K", "330"))
    window = int(os.environ.get("CONTEXT_WINDOW_K", "400"))
    if not k or k < warn:
        return
    pct = round(100 * k / window)
    if k >= stop:
        print(f"[context-guard] Контекст {k} тис. ({pct}% вікна) ≥ {stop} тис. НЕ запускай нових агентів і великих читань. "
              "Онови файл стану (.claude/orchestrator-state.md або vault Реєстр/_дані/orchestrator-state.md): відкриті задачі, PR, "
              "рішення, наступний крок — і попроси користувача: /compact з фокусом на файл стану.")
    else:
        print(f"[context-guard] Контекст {k} тис. ({pct}% вікна). Важке — в субагентів і файли, у чаті лише висновки; "
              "тримай файл стану актуальним.")


def on_precompact(data, proj):
    msgs = user_texts(data.get("transcript_path"), int(os.environ.get("STATE_KEEP_USER", "8")))
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    lines = [f"# Хвіст перед компактом ({ts}, {proj})", "", "## Останні повідомлення користувача"]
    lines += [f"- {m}" for m in msgs] or ["- (немає)"]
    (state_dir(proj) / "tail.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def on_start(data, proj):
    if data.get("source") not in ("compact", "resume"):
        return
    parts = []
    for rel in STATE_CANDIDATES:
        p = proj / rel
        if p.exists():
            parts.append(p.read_text(encoding="utf-8")[:12000])
            break
    tail = state_dir(proj) / "tail.md"
    if tail.exists():
        parts.append(tail.read_text(encoding="utf-8")[:6000])
    if parts:
        print("СТАН СЕСІЇ (з диска, після компакту). Продовжуй з нього, не перечитуй усе заново:\n\n" + "\n\n".join(parts))


def main():
    raw = sys.stdin.read()
    try:
        data = json.loads(raw) if raw.strip() else {}
    except ValueError:
        data = {}
    proj = project_dir(data)
    if "--user" in sys.argv and (proj / ".claude/hooks/context_guard.py").exists():
        return
    ev = data.get("hook_event_name", "")
    if ev == "UserPromptSubmit":
        on_prompt(data)
    elif ev == "PreCompact":
        on_precompact(data, proj)
    elif ev == "SessionStart":
        on_start(data, proj)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
