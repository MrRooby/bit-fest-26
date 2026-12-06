"""Rdzeń: wyszukanie → scoring → pobranie → przetworzenie → deduplikacja."""
from __future__ import annotations

from functools import partial

from .http import HttpClient, HttpError
from .imaging import ImageError, dhash, hamming, sha256, to_jpeg
from .inputs import Item
from .partnum import build_queries, family
from .scorer import Candidate, score
from .sources import search_commons, search_commons_categories, search_openverse, search_wikipedia

ALL_SOURCES = ("commons", "category", "wikipedia", "openverse")
from .store import Store

DUP_HAMMING = 4


class Harvester:
    def __init__(self, store: Store, http: HttpClient, min_score: int = 65, dry_run: bool = False,
                 use_openverse: bool = True, sources: tuple[str, ...] = ALL_SOURCES,
                 wiki_langs: tuple[str, ...] = ("en", "pl", "de")):
        self.store, self.http, self.min_score = store, http, min_score
        self.dry_run = dry_run
        self.sources = tuple(s for s in sources if use_openverse or s != "openverse")
        self.wiki_langs = wiki_langs

    def candidates(self, item: Item) -> list[Candidate]:
        """Kandydaci ze wszystkich zapytań; Commons najpierw, Openverse tylko gdy brak pewnego trafienia."""
        queries = build_queries(item.part_number, item.name, item.manufacturer, item.item_type)
        pool: dict[str, Candidate] = {}

        exact = [q for q in queries if q.startswith('"')]  # numer i rodzina, bez wariantu z producentem

        def good() -> bool:
            return any(c.score >= self.min_score for c in pool.values())

        def run(name, search, qs):
            for q in qs:
                try:
                    cands = search(self.store, self.http, q)
                except (HttpError, ValueError) as e:
                    raise HttpError(f"{name}({q}): {e}") from e
                for c in cands:
                    score(c, item.part_number, item.manufacturer)
                    old = pool.get(c.image_url)
                    if not old or c.score > old.score:
                        pool[c.image_url] = c
                if good():
                    return

        # kolejność wg precyzji; kolejne źródło tylko gdy wcześniejsze nie dało pewnego trafienia
        for src in self.sources:
            if good():
                break
            if src == "commons":
                run(src, search_commons, queries)
            elif src == "category":
                tokens = [item.part_number] + ([family(item.part_number)] if family(item.part_number) else [])
                for tok in tokens:
                    run(src, partial(search_commons_categories, token=tok), [tok])
                    if good():
                        break
            elif src == "wikipedia":
                for lang in self.wiki_langs:
                    run(f"wikipedia-{lang}", partial(search_wikipedia, lang=lang), exact)
                    if good():
                        break
            elif src == "openverse":
                run(src, search_openverse, queries)
        return sorted(pool.values(), key=lambda c: -c.score)

    def _fetch(self, c: Candidate):
        hit = self.store.image_get(c.image_url)
        if hit:
            return hit[0], int(hit[1]), hit[2]
        raw = self.http.get(c.image_url).content
        jpeg = to_jpeg(raw)
        sha, dh = sha256(jpeg), dhash(jpeg)
        self.store.image_put(c.image_url, sha, dh, jpeg)
        return sha, dh, jpeg

    def process(self, item: Item) -> dict:
        """Zwraca rekord raportu i zapisuje stan."""
        base = dict(item_type=item.item_type, item_id=item.item_id, label=item.label, match=item.match)
        try:
            cands = self.candidates(item)
        except HttpError as e:
            self.store.item_put(item.item_type, item.item_id, item.label, "error", detail={"error": str(e)}, match=item.match)
            return {**base, "status": "error", "error": str(e)}
        top = [self._brief(c) for c in cands[:5]]
        good = [c for c in cands if c.score >= self.min_score]
        if not good:
            self.store.item_put(item.item_type, item.item_id, item.label, "not_found",
                                score=cands[0].score if cands else 0, match=item.match, detail={"top": top})
            return {**base, "status": "not_found", "top_candidates": top}
        if self.dry_run:
            return {**base, "status": "would_fetch", "best": self._brief(good[0]), "top_candidates": top}
        rejected = []
        for c in good:
            try:
                sha, dh, jpeg = self._fetch(c)
            except (ImageError, HttpError) as e:
                rejected.append({**self._brief(c), "reason": str(e)}); continue
            dup = self._duplicate(item, sha, dh)
            if dup:
                rejected.append({**self._brief(c), "reason": f"duplicate of {dup}"}); continue
            self.store.item_put(item.item_type, item.item_id, item.label, "found", score=c.score, source=c.source,
                                title=c.title, source_url=c.source_url, image_url=c.image_url, author=c.author,
                                license=c.license, sha256=sha, dhash=str(dh), match=item.match,
                                detail={"reasons": c.reasons, "rejected": rejected})
            return {**base, "status": "found", "best": self._brief(c), "rejected": rejected}
        self.store.item_put(item.item_type, item.item_id, item.label, "not_found", score=good[0].score,
                            match=item.match, detail={"top": top, "rejected": rejected})
        return {**base, "status": "not_found", "top_candidates": top, "rejected": rejected}

    def _duplicate(self, item: Item, sha: str, dh: int) -> str | None:
        with self.store.lock:
            rows = self.store.db.execute("SELECT item_type,item_id,sha256,dhash,label FROM items WHERE status='found'").fetchall()
        for r in rows:
            if (r[0], r[1]) == (item.item_type, item.item_id):
                continue
            if r[2] == sha or (r[3] and hamming(int(r[3]), dh) <= DUP_HAMMING):
                return r[4]
        return None

    @staticmethod
    def _brief(c: Candidate) -> dict:
        return dict(title=c.title, score=c.score, license=c.license, author=c.author, source=c.source,
                    source_url=c.source_url, image_url=c.image_url, reasons=c.reasons)
