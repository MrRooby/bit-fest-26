"""Minimalny parser S-wyrażeń w formacie plików KiCad (.kicad_sym)."""

Atom = str
SExpr = list  # lista atomów i zagnieżdżonych list


class SExprError(ValueError):
    pass


def parse(text: str) -> SExpr:
    """Parsuje pierwsze S-wyrażenie z tekstu. Napisy w cudzysłowach zwracane bez cudzysłowów."""
    stack: list[list] = []
    result: list | None = None
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in " \t\r\n":
            i += 1
        elif ch == "(":
            new: list = []
            if stack:
                stack[-1].append(new)
            stack.append(new)
            i += 1
        elif ch == ")":
            if not stack:
                raise SExprError(f"nadmiarowy nawias zamykający na pozycji {i}")
            done = stack.pop()
            i += 1
            if not stack:
                result = done
                break
        elif ch == '"':
            i += 1
            buf = []
            while True:
                if i >= n:
                    raise SExprError("niezamknięty napis")
                c = text[i]
                if c == "\\" and i + 1 < n:
                    nxt = text[i + 1]
                    buf.append({"n": "\n", "t": "\t", "r": "\r"}.get(nxt, nxt))
                    i += 2
                elif c == '"':
                    i += 1
                    break
                else:
                    buf.append(c)
                    i += 1
            if not stack:
                raise SExprError("napis poza wyrażeniem")
            stack[-1].append("".join(buf))
        else:
            start = i
            while i < n and text[i] not in ' \t\r\n()"':
                i += 1
            if not stack:
                raise SExprError("atom poza wyrażeniem")
            stack[-1].append(text[start:i])
    if result is None:
        raise SExprError("brak kompletnego wyrażenia")
    return result


def children(expr: SExpr, head: str) -> list[SExpr]:
    return [c for c in expr if isinstance(c, list) and c and c[0] == head]
