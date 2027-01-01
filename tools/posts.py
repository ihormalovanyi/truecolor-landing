#!/usr/bin/env python3
"""Builds the site's posts, their shelves, the feed and the site map. Nothing to install: Python alone.

    python3 tools/posts.py            what is published
    python3 tools/posts.py --drafts   and the drafts too, to look at them here

A post is one file, posts/<shelf>/<address>.md, and becomes https://gettruecolor.com/<shelf>/<address>/ :

    ---
    title: How it is called in search and at the top
    description: One or two sentences, for the card and for search.
    date: 2027-01-15
    image: /posts/img/name.webp
    alt: What the picture shows
    draft: yes                      (optional: not published)
    updated: 2027-02-01             (optional)
    label: Masks                    (optional: a guide's tool, a version in the news)
    open: /app/adjust               (optional, guides: what "Open" in the iPhone's banner goes to)
    ---
    The text: ## and ### headings, **bold**, *italic*, `code`, [links](https://…), lists with - or 1.,
    > quotes, ``` blocks of code, --- a line. A picture is ![what it shows](/posts/img/name.webp "Caption").
    A heading that begins with a number, "## 1. Add a layer", is a step.
    Before and after:  ::compare /posts/img/a.webp /posts/img/b.webp "Caption"
    Something to play with, kept in posts/embeds/name.html:  ::embed name "Caption"
    A table is lines of | cell | cell |, and the first of them is its head.

A shelf with no posts has no page, no link and no line in the map.
"""
import datetime, html, json, re, struct, subprocess, sys
from email.utils import format_datetime
from pathlib import Path

ROOT = Path(sys.argv[sys.argv.index("--root") + 1]) if "--root" in sys.argv else Path(__file__).resolve().parent.parent
SITE, DRAFTS = "https://gettruecolor.com", "--drafts" in sys.argv
STORE = "https://apps.apple.com/app/true-color-layer-photo-editor/id6792055821"
# Each shelf has its own address, its own page and its own way to look (assets/posts.css, body.<shelf>).
SHELVES = {
    "guides": ("Guides", "Guide", "How to do it in True Color, step by step."),
    "tech-notes": ("Tech Notes", "Tech Note", "How the app is built, and why it is built that way."),
    "news": ("News", "News", "New versions, features and offers."),
}
PAGES = ["index.html", "support.html", "privacy.html", "terms.html", "licenses.html"]
MADE = "<!-- Made by tools/posts.py: change the post, not this page. -->"
e = lambda s: html.escape(str(s), quote=True)


def size(src):
    """The width and height of a WebP or a PNG of ours, so the page never jumps as it loads."""
    f = ROOT / src.lstrip("/")
    if not src.startswith("/") or not f.is_file(): sys.exit(f"No such picture on the site: {src}")
    b = f.read_bytes()[:40]
    if b[:8] == b"\x89PNG\r\n\x1a\n": return struct.unpack(">II", b[16:24])
    if b[12:16] == b"VP8 ": return tuple(v & 0x3FFF for v in struct.unpack("<HH", b[26:30]))
    if b[12:16] == b"VP8L":
        n = int.from_bytes(b[21:25], "little"); return (n & 0x3FFF) + 1, (n >> 14 & 0x3FFF) + 1
    if b[12:16] == b"VP8X": return int.from_bytes(b[24:27], "little") + 1, int.from_bytes(b[27:30], "little") + 1
    sys.exit(f"Pictures are WebP or PNG: {src}")


def img(src, alt, more=' loading="lazy"'):
    w, h = size(src)
    return f'<img src="{e(src)}" alt="{e(alt)}" width="{w}" height="{h}"{more}>'


def inline(t):
    codes = []
    t = re.sub(r"`([^`]+)`", lambda m: codes.append(f"<code>{e(m[1])}</code>") or f"\0{len(codes) - 1}\0", t)
    t = html.escape(t, quote=False)
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: f'<a href="{m[2].replace(chr(34), "%22")}">{m[1]}</a>', t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    return re.sub(r"\0(\d+)\0", lambda m: codes[int(m[1])], t)


def body(text):
    out, lines, i = [], text.strip("\n").split("\n"), 0
    starts = re.compile(r"(#{2,3} |```|> |[-*] |\d+\. |!\[|::compare |::embed |---$|\| )")
    caption = lambda c: f"<figcaption>{inline(c)}</figcaption>" if c else ""
    while i < len(lines):
        l = lines[i].rstrip()
        if not l: i += 1; continue
        if l.startswith("```"):
            code = []; i += 1
            while i < len(lines) and not lines[i].startswith("```"): code.append(lines[i]); i += 1
            out.append(f"<pre><code>{e(chr(10).join(code))}</code></pre>"); i += 1; continue
        if m := re.match(r"(#{2,3}) (.+)", l):
            n, t = len(m[1]), m[2]; i += 1
            slug = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")
            if n == 2 and (s := re.match(r"(\d+)\. (.+)", t)):
                out.append(f'<h2 class="step" id="{slug}"><i>{s[1]}</i>{inline(s[2])}</h2>')
            else: out.append(f'<h{n} id="{slug}">{inline(t)}</h{n}>')
            continue
        if l == "---": out.append("<hr>"); i += 1; continue
        if m := re.match(r'!\[([^\]]*)\]\((\S+?)(?: "(.*)")?\)$', l):
            out.append(f"<figure>{img(m[2], m[1])}{caption(m[3])}</figure>"); i += 1; continue
        if m := re.match(r'::compare (\S+) (\S+)(?: "(.*)")?$', l):
            w, h = size(m[1])
            out.append(f'<figure><div class="ba" style="aspect-ratio:{w}/{h}">{img(m[1], "Before")}{img(m[2], "After")}<span class="cap l">Before</span>'
                       f'<span class="cap r">After</span><i class="line"></i><span class="knob" aria-hidden="true"></span>'
                       f'<input type="range" min="0" max="100" value="50" aria-label="Before and after"></div>{caption(m[3])}</figure>'); i += 1; continue
        if m := re.match(r'::embed (\S+)(?: "(.*)")?$', l):
            f = ROOT / "posts" / "embeds" / f"{m[1]}.html"
            if not f.is_file(): sys.exit(f"No such thing to play with: {f}")
            out.append(f'<figure class="embed">{f.read_text(encoding="utf8").strip()}{caption(m[2])}</figure>'); i += 1; continue
        if l.startswith("| "):
            rows = []
            while i < len(lines) and lines[i].startswith("| "): rows.append([inline(c.strip()) for c in lines[i].strip().strip("|").split("|")]); i += 1
            out.append('<div class="table"><table><thead><tr>' + "".join(f"<th>{c}</th>" for c in rows[0]) + "</tr></thead><tbody>"
                       + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows[1:]) + "</tbody></table></div>"); continue
        if re.match(r"([-*]|\d+\.) ", l):
            tag = "ul" if l[0] in "-*" else "ol"; items = []
            while i < len(lines) and (m := re.match(r"(?:[-*]|\d+\.) (.+)", lines[i])): items.append(m[1]); i += 1
            out.append(f"<{tag}>" + "".join(f"<li>{inline(x)}</li>" for x in items) + f"</{tag}>"); continue
        if l.startswith("> "):
            q = []
            while i < len(lines) and lines[i].startswith("> "): q.append(lines[i][2:]); i += 1
            out.append(f"<blockquote><p>{inline(' '.join(q))}</p></blockquote>"); continue
        p = [l]; i += 1
        while i < len(lines) and lines[i].strip() and not starts.match(lines[i]): p.append(lines[i].strip()); i += 1
        out.append(f"<p>{inline(' '.join(p))}</p>")
    return "\n".join(out)


def read(f, shelf):
    s = f.read_text(encoding="utf8")
    m = re.match(r"---\n(.*?)\n---\n(.*)", s, re.S) or sys.exit(f"{f}: it has no head between --- lines")
    p = {k.strip(): v.strip() for k, v in (l.split(":", 1) for l in m[1].split("\n") if ":" in l)}
    if lost := [k for k in ("title", "description", "date") if not p.get(k)]: sys.exit(f"{f}: no {', '.join(lost)}")
    if p.get("image") and not p.get("alt"): sys.exit(f"{f}: say in alt what the picture shows")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", f.stem): sys.exit(f"{f}: an address is small letters, digits and hyphens")
    p["day"] = datetime.date.fromisoformat(p["date"]); p["last"] = datetime.date.fromisoformat(p.get("updated") or p["date"])
    words = len(re.findall(r"\w+", m[2]))
    return p | {"shelf": shelf, "slug": f.stem, "path": f"/{shelf}/{f.stem}/", "html": body(m[2]), "minutes": max(1, round(words / 220))}


day = lambda d: f"{d:%B} {d.day}, {d.year}"
time = lambda p: f'<time datetime="{p["day"]}">{day(p["day"])}</time>'


def meta(p):
    label = f'<span>{e(p["label"])}</span>' if p.get("label") else ""
    return f'<span>{SHELVES[p["shelf"]][1]}</span>{label}' + (f'<span>{p["minutes"]} min</span>' if p["shelf"] == "guides" else time(p))


def page(path, title, description, main, full, shelf, image=None, ld=None, more=""):
    nav = "".join(f'<a href="/{k}/"{" aria-current=page" if k == shelf else ""}>{SHELVES[k][0]}</a>' for k in full)
    pic = image or "/assets/og.png"; w, h = size(pic)
    return f"""<!doctype html>
<html lang="en">
{MADE}
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title) if len(title) > 47 or "True Color" in title else e(title) + " · True Color"}</title>
<meta name="description" content="{e(description)}">
<meta name="robots" content="max-image-preview:large">
<meta name="theme-color" content="#FFFFFF">
<meta name="color-scheme" content="light">
<link rel="canonical" href="{SITE}{path}">
<link rel="alternate" type="application/rss+xml" title="True Color" href="{SITE}/feed.xml">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/icon-32.png">
<link rel="icon" type="image/png" sizes="64x64" href="/assets/icon-64.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta property="og:site_name" content="True Color">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:image" content="{SITE}{pic}">
<meta property="og:image:width" content="{w}">
<meta property="og:image:height" content="{h}">
<meta name="twitter:card" content="summary_large_image">
{more}<link rel="stylesheet" href="/assets/posts.css">
{f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False).replace("</", "<" + chr(92) + "/")}</script>' if ld else ""}
</head>
<body class="{shelf}">
<header><div class="wrap">
  <a class="brand" href="/"><img src="/assets/icon-400.webp" alt="" width="32" height="32">True Color</a>
  <nav aria-label="Sections">{nav}</nav>
  <a class="get" href="{STORE}">Get the app</a>
</div></header>
<main>
{main}
</main>
<footer><div class="wrap">
  <span>© {datetime.date.today().year} True Color · This site sets no cookies and runs no trackers.</span>
  <nav aria-label="Site">{nav}<a href="/feed.xml">RSS</a><a href="/support.html">Support</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a></nav>
</div></footer>
<script>document.querySelectorAll('.ba').forEach(function(b){{b.querySelector('input').addEventListener('input',function(){{b.style.setProperty('--x',this.value+'%')}})}})</script>
</body>
</html>
"""


def card(p):
    return (f'<a class="card" href="{p["path"]}">' + (img(p["image"], p["alt"]) if p.get("image") else "")
            + f'<div><p class="meta">{meta(p)}</p><h2>{e(p["title"])}</h2><p>{e(p["description"])}</p></div></a>')


def write(path, text):
    f = ROOT / path; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(text, encoding="utf8")


def between(name, text):
    f = ROOT / "index.html"; s = f.read_text(encoding="utf8"); a, b = f"<!-- {name}:start -->", f"<!-- {name}:end -->"
    if s.count(a) != 1 or s.count(b) != 1: sys.exit(f"index.html has lost its {a}")
    f.write_text(s[:s.index(a) + len(a)] + text + s[s.index(b):], encoding="utf8")


posts = [read(f, k) for k in SHELVES for f in sorted((ROOT / "posts" / k).glob("*.md"))]
posts = sorted((p for p in posts if DRAFTS or p.get("draft", "no") != "yes"), key=lambda p: (p["day"], p["slug"]), reverse=True)
full = [k for k in SHELVES if any(p["shelf"] == k for p in posts)]
for k in SHELVES:  # only pages this script made are ever taken away
    for f in (ROOT / k).glob("**/index.html"):
        if MADE in f.read_text(encoding="utf8"): f.unlink()
    for d in sorted((ROOT / k).glob("**/"), reverse=True):
        if d.is_dir() and not any(d.iterdir()): d.rmdir()

brand = {"@type": "Organization", "name": "True Color", "url": SITE + "/", "logo": SITE + "/assets/icon-512.png"}
for p in posts:
    others = [x for x in posts if x["shelf"] == p["shelf"] and x is not p][:3]
    ld = {"@context": "https://schema.org", "@type": "TechArticle" if p["shelf"] == "tech-notes" else "BlogPosting", "headline": p["title"],
          "description": p["description"], "datePublished": p["date"], "dateModified": str(p["last"]), "author": brand, "publisher": brand,
          "mainEntityOfPage": SITE + p["path"], "image": SITE + (p.get("image") or "/assets/og.png")}
    hero = f'<figure class="hero">{img(p["image"], p["alt"], " fetchpriority=high")}</figure>' if p.get("image") else ""
    store = (f'<aside class="store"><img src="/assets/icon-400.webp" alt="" width="64" height="64"><div><b>True Color</b><span>Layer photo editor for iPhone and iPad</span></div>'
             f'<a href="{STORE}">Get the app</a></aside>')
    rest = f'<section class="more wrap"><h2>More from {SHELVES[p["shelf"]][0]}</h2><div class="shelf">{"".join(map(card, others))}</div></section>' if others else ""
    banner = f'<meta name="apple-itunes-app" content="app-id=6792055821{", app-argument=" + SITE + e(p["open"]) if p.get("open") else ""}">\n'
    write(p["path"].strip("/") + "/index.html", page(p["path"], p["title"], p["description"],
        f'<article><div class="top"><p class="meta">{meta(p)}</p><h1>{e(p["title"])}</h1><p class="dek">{e(p["description"])}</p></div>{hero}\n<div class="text">\n{p["html"]}\n{store}</div></article>{rest}',
        full, p["shelf"], p.get("image"), ld, banner))
for k in full:
    name, _, line = SHELVES[k]
    write(f"{k}/index.html", page(f"/{k}/", name, line, f'<div class="wrap"><div class="top"><h1>{name}</h1><p class="dek">{line}</p></div><div class="shelf">'
                                  + "".join(card(p) for p in posts if p["shelf"] == k) + "</div></div>", full, k))

latest = [next(p for p in posts if p["shelf"] == k) for k in full]  # the newest of each shelf
small = lambda p: (f'<a href="{p["path"]}">' + (img(p["image"], p["alt"]) if p.get("image") else f'<i class="plain" aria-hidden="true">{SHELVES[p["shelf"]][0]}</i>') + f'<p class="eyebrow">{SHELVES[p["shelf"]][1]}</p><h3>{e(p["title"])}</h3><p>{e(p["description"])}</p></a>')
between("posts", f'\n  <section class="block band white">\n    <div class="wrap">\n      <div class="head center"><p class="eyebrow blue">From the blog</p><h2>Read on.</h2></div>\n      <div class="latest">{"".join(map(small, latest))}</div>\n    </div>\n  </section>\n  ' if latest else "")
between("shelves", "".join(f'<a href="/{k}/">{SHELVES[k][0]}</a>\n      ' for k in full))

if posts:
    when = lambda p: format_datetime(datetime.datetime.combine(p["day"], datetime.time(9), datetime.timezone.utc))
    write("feed.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>True Color</title><link>{SITE}/</link><description>Guides, technical articles and news of True Color, the layer photo editor for iPhone and iPad.</description><language>en</language>\n'
          + "".join(f'<item><title>{e(p["title"])}</title><link>{SITE}{p["path"]}</link><guid>{SITE}{p["path"]}</guid><category>{SHELVES[p["shelf"]][0]}</category><pubDate>{when(p)}</pubDate><description>{e(p["description"])}</description></item>\n' for p in posts) + "</channel></rss>\n")
else: (ROOT / "feed.xml").unlink(missing_ok=True)


def changed(f):
    """The day a page last changed: of its last commit, or today while it has changes of its own."""
    git = lambda *a: subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, text=True).stdout.strip()
    return str(datetime.date.today()) if git("status", "--porcelain", "--", f) else git("log", "-1", "--format=%cs", "--", f) or str(datetime.date.today())


urls = [("/" if f == "index.html" else "/" + f, changed(f)) for f in PAGES]
urls += [(f"/{k}/", str(max(p["last"] for p in posts if p["shelf"] == k))) for k in full] + [(p["path"], str(p["last"])) for p in posts]
write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + "".join(f"<url><loc>{SITE}{u}</loc><lastmod>{d}</lastmod></url>\n" for u, d in urls) + "</urlset>\n")
print(f"{len(posts)} posts on {len(full)} shelves, {len(urls)} addresses in the map")
