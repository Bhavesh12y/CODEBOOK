"""Java documentation from the learner's own JDK (read through JShell).

Oracle's documentation licence does not allow shipping the Java docs, so
CodeBook ships none: JShell reads the Javadoc comments from the JDK that is
installed (its ``lib/src.zip``).  This module turns a learner's question into
JShell inputs and the raw Javadoc into small, safe HTML.
"""
from __future__ import annotations

import html
import re
import textwrap
from html.parser import HTMLParser

# Classes a beginner meets first (shown when browsing).
JAVA_CLASSES = [
    "String", "Scanner", "Math", "System", "Integer", "Double", "Character", "Boolean", "StringBuilder",
    "ArrayList", "List", "HashMap", "Map", "HashSet", "Set", "LinkedList", "ArrayDeque", "Arrays", "Collections",
    "Random", "Object", "Exception", "Iterator", "Optional", "Objects",
]

# Method name -> (owner, static?) for questions that only name a method ("what does nextInt do").
METHOD_OWNERS: dict[str, tuple[str, bool]] = {
    **{name: ("System.out", True) for name in ("println", "print", "printf")},
    **{name: ("Scanner", False) for name in ("nextInt", "nextLine", "next", "nextDouble", "nextLong", "nextBoolean", "hasNext", "hasNextInt", "hasNextLine")},
    **{name: ("String", False) for name in (
        "length", "charAt", "substring", "indexOf", "lastIndexOf", "equals", "equalsIgnoreCase", "toUpperCase", "toLowerCase",
        "split", "trim", "strip", "replace", "startsWith", "endsWith", "isEmpty", "isBlank", "compareTo", "toCharArray", "repeat", "chars",
    )},
    **{name: ("ArrayList", False) for name in ("add", "get", "set", "size", "remove", "clear", "addAll", "indexOf")},
    **{name: ("HashMap", False) for name in ("put", "getOrDefault", "containsKey", "containsValue", "keySet", "values", "entrySet", "putIfAbsent", "merge")},
    **{name: ("Math", True) for name in ("max", "min", "abs", "sqrt", "pow", "random", "round", "floor", "ceil", "cbrt", "hypot")},
    **{name: ("Integer", True) for name in ("parseInt", "valueOf", "toBinaryString", "toHexString")},
    **{name: ("Arrays", True) for name in ("sort", "fill", "asList", "toString", "copyOf", "binarySearch", "stream")},
    **{name: ("Collections", True) for name in ("reverse", "shuffle", "unmodifiableList")},
    **{name: ("StringBuilder", False) for name in ("append", "insert", "reverse", "deleteCharAt", "setCharAt")},
    **{name: ("Character", True) for name in ("isDigit", "isLetter", "isUpperCase", "isLowerCase", "isWhitespace", "toUpperCase")},
}

# Lower-case words learners use for classes.
CLASS_WORDS = {
    "string": "String", "strings": "String", "scanner": "Scanner", "math": "Math", "arraylist": "ArrayList",
    "list": "ArrayList", "lists": "ArrayList", "hashmap": "HashMap", "map": "HashMap", "dictionary": "HashMap",
    "set": "HashSet", "hashset": "HashSet", "stringbuilder": "StringBuilder", "integer": "Integer",
    "random": "Random", "arrays": "Arrays", "array": "Arrays", "system": "System", "character": "Character",
    "str": "String", "sb": "StringBuilder", "sc": "Scanner",
}

STATIC_OWNERS = {"Math", "Integer", "Double", "Arrays", "Collections", "Character", "System", "Objects", "Boolean", "Long", "List", "Map", "Set"}

STOP = {"what", "is", "the", "a", "an", "how", "to", "use", "do", "does", "in", "java", "method", "class", "function", "of",
        "kya", "hai", "kaise", "karte", "ka", "ki", "ke", "batao", "samjhao", "explain", "me", "my", "and"}


def java_inputs(query: str) -> list[str]:
    """JShell inputs to try for a question, best first ("ArrayList add" -> "((ArrayList) null).add(")."""
    tokens = [t for t in re.findall(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*", query) if t.lower() not in STOP]
    inputs: list[str] = []

    def member(owner: str, name: str) -> None:
        if owner == "System.out":
            inputs.append(f"System.out.{name}(")
            return
        if owner in STATIC_OWNERS or (name in METHOD_OWNERS and METHOD_OWNERS[name][1] and METHOD_OWNERS[name][0] == owner):
            inputs.append(f"{owner}.{name}(")
        inputs.append(f"(({owner}) null).{name}(")
        inputs.append(f"{owner}.{name}(")

    owner: str | None = None
    for token in tokens:
        if "." in token:
            head, _, name = token.rpartition(".")
            if head in {"System.out", "System.err"}:
                inputs.append(f"{head}.{name}(")
                continue
            cls = CLASS_WORDS.get(head.lower(), head if head[:1].isupper() else None)
            if cls:
                member(cls, name)
            continue
        if token[:1].isupper():
            owner = token
            continue
        if token.lower() in CLASS_WORDS and owner is None:
            owner = CLASS_WORDS[token.lower()]
            continue
        if owner:
            member(owner, token)
        elif token in METHOD_OWNERS:
            member(*METHOD_OWNERS[token][:1], token)
    if owner and not inputs:
        inputs.append(owner)  # the class itself
    elif owner:
        inputs.append(owner)
    return list(dict.fromkeys(inputs))[:6]


# ------------------------------------------------------------ javadoc -> HTML

_ALLOWED = {
    "p", "br", "ul", "ol", "li", "pre", "code", "b", "i", "em", "strong", "dl", "dt", "dd", "table", "thead", "tbody",
    "tr", "th", "td", "caption", "blockquote", "sub", "sup", "var", "samp", "kbd", "small", "h4", "h5",
}
_RENAMES = {"h1": "h4", "h2": "h4", "h3": "h4", "h6": "h5", "tt": "code", "strong": "strong"}


class _Sanitiser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.open: list[str] = []

    def handle_starttag(self, tag, attrs):
        tag = _RENAMES.get(tag, tag)
        if tag not in _ALLOWED:
            return
        if tag == "br":
            self.out.append("<br>")
            return
        span = "".join(f' {k}="{v}"' for k, v in attrs if k in {"colspan", "rowspan"} and (v or "").isdigit())
        self.out.append(f"<{tag}{span}>")
        self.open.append(tag)

    def handle_endtag(self, tag):
        tag = _RENAMES.get(tag, tag)
        if tag in self.open:
            while self.open:
                last = self.open.pop()
                self.out.append(f"</{last}>")
                if last == tag:
                    break

    def handle_data(self, data):
        self.out.append(html.escape(data, quote=False))

    def result(self) -> str:
        while self.open:
            self.out.append(f"</{self.open.pop()}>")
        return "".join(self.out)


def sanitise(markup: str) -> str:
    parser = _Sanitiser()
    parser.feed(markup)
    parser.close()
    return parser.result()


def _reference_label(ref: str) -> str:
    """{@link Collection#add(Object) label} -> label; {@link List#add} -> List.add()."""
    ref = ref.strip()
    target, _, label = ref.partition(" ")
    if label.strip():
        return label.strip()
    target = target.lstrip("#")
    target = target.replace("#", ".")
    target = re.sub(r"\(.*\)", "()", target)
    return target.rsplit(".", 2)[-2] + "." + target.rsplit(".", 1)[-1] if target.count(".") > 1 and "(" in target else target


_SNIPPET_MARKUP = re.compile(r"\s*//\s*@(?:link|highlight|replace|start|end)\b.*$")


def _snippet_code(rest: str) -> str:
    """{@snippet lang=java : code} -> the code, without its attributes and // @highlight-style markup."""
    head, colon, code = rest.partition(":")
    if not colon or not re.fullmatch(r"(?:\s*[\w-]+\s*=\s*(?:\"[^\"]*\"|'[^']*'|\S+))*\s*", head):
        code = rest  # no attribute part: it is all code
    lines = []
    for line in code.split("\n"):
        cleaned = _SNIPPET_MARKUP.sub("", line)
        if cleaned.strip() or not line.strip():
            lines.append(cleaned.rstrip())
    return textwrap.dedent("\n".join(lines)).strip("\n")


def _inline_tags(text: str) -> str:
    """Replace {@tag ...} (with nested braces) by HTML."""
    out: list[str] = []
    i = 0
    while i < len(text):
        start = text.find("{@", i)
        if start < 0:
            out.append(text[i:])
            break
        out.append(text[i:start])
        depth, j = 0, start
        while j < len(text):
            if text[j] == "{":
                depth += 1
            elif text[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        body = text[start + 2 : j]
        name, _, rest = body.partition(" ") if " " in body or "\n" in body else (body, "", "")
        name = name.strip()
        rest = rest.strip()
        if name in {"code", "literal"}:
            out.append(f"<code>{html.escape(rest, quote=False)}</code>" if name == "code" else html.escape(rest, quote=False))
        elif name in {"link", "linkplain"}:
            label = _reference_label(rest)
            out.append(f"<code>{html.escape(label)}</code>" if name == "link" else html.escape(label))
        elif name == "value":
            out.append(f"<code>{html.escape(_reference_label(rest) or 'value')}</code>")
        elif name == "return":
            out.append(f"Returns {_inline_tags(rest)}")
        elif name in {"index", "systemProperty", "summary"}:
            out.append(_inline_tags(rest.split(" ", 1)[0] if name == "index" else rest))
        elif name == "snippet":
            out.append(f"<pre>{html.escape(_snippet_code(rest), quote=False)}</pre>")
        # {@inheritDoc}, {@docRoot} and unknown tags vanish.
        i = j + 1
    return "".join(out)


_BLOCK_TITLES = {"param": "Parameters", "return": "Returns", "throws": "Throws", "exception": "Throws", "since": "Since", "see": "See also", "apiNote": "Note"}


def render_javadoc(raw: str) -> str:
    """Raw Javadoc comment -> small HTML (description, then parameters / returns / throws)."""
    if not raw.strip():
        return ""
    lines = raw.replace("\r\n", "\n").split("\n")
    description: list[str] = []
    blocks: list[tuple[str, str]] = []
    for line in lines:
        match = re.match(r"\s*@(\w+)\s*(.*)", line)
        if match:
            blocks.append((match.group(1), match.group(2)))
        elif blocks:
            blocks[-1] = (blocks[-1][0], blocks[-1][1] + "\n" + line)
        else:
            description.append(line)
    parts = [sanitise(_inline_tags("\n".join(description)))]
    grouped: dict[str, list[str]] = {}
    deprecated = ""
    for tag, body in blocks:
        body = body.strip()
        if tag == "deprecated":
            deprecated = sanitise(_inline_tags(body))
            continue
        if tag not in _BLOCK_TITLES:
            continue  # implNote, implSpec, author, serial, hidden ...
        if tag in {"param", "throws", "exception"}:
            name, _, rest = body.partition(" ")
            name = re.sub(r"\{@link\s+([^}]+)\}", r"\1", name)
            item = f"<code>{html.escape(name.strip())}</code> — {sanitise(_inline_tags(rest.strip()))}"
        elif tag == "see":
            item = f"<code>{html.escape(_reference_label(re.sub(r'<[^>]+>', '', body)))}</code>"
        else:
            item = sanitise(_inline_tags(body))
        grouped.setdefault(_BLOCK_TITLES[tag], []).append(item)
    if deprecated:
        parts.insert(0, f'<p class="warning"><strong>Deprecated.</strong> {deprecated}</p>')
    for title in ("Parameters", "Returns", "Throws", "Note", "See also", "Since"):
        items = grouped.get(title)
        if not items:
            continue
        if len(items) == 1 and title in {"Returns", "Since", "Note"}:
            parts.append(f"<h5>{title}</h5><p>{items[0]}</p>")
        else:
            parts.append(f"<h5>{title}</h5><ul>{''.join(f'<li>{item}</li>' for item in items)}</ul>")
    return "\n".join(part for part in parts if part.strip())
