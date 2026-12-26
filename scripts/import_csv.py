#!/usr/bin/env python3
"""Import your own CSV vocabulary list into app/data/book_data.json and book_data.js.

CSV columns (UTF-8, header row required):
    chapter,chapter_title,word,ipa,pos_cn,example_en,example_cn,collocations,memory_notes,word_family,confusables,synonyms

Multiple values in collocations / memory_notes / word_family / confusables / synonyms
should be separated by semicolons `;`.

Usage:
    python3 scripts/import_csv.py my_vocab.csv --title "我的雅思词书"
"""

import argparse
import csv
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "app" / "data"


def to_slug(word: str) -> str:
    s = unicodedata.normalize("NFD", str(word or "").strip().lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "word"


def split_list(val: str) -> list:
    return [x.strip() for x in re.split(r"[;；]+", str(val or "")) if x.strip()]


def build_book(csv_path: Path, title: str, words_per_page: int) -> dict:
    by_chapter = defaultdict(list)
    chapter_titles = {}

    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            word = (row.get("word") or "").strip()
            if not word:
                continue
            ch_id = int((row.get("chapter") or "1").strip() or 1)
            ch_title = (row.get("chapter_title") or f"Chapter {ch_id}").strip()
            chapter_titles[ch_id] = ch_title
            by_chapter[ch_id].append(row)

    pages = []
    chapters = []
    word_index = {}  # lower_word -> entry
    page_no = 1

    for ch_id in sorted(by_chapter.keys()):
        rows = by_chapter[ch_id]
        ch_title = chapter_titles[ch_id]
        start_page = page_no

        # Opener page
        pages.append({
            "page": page_no,
            "type": "opener",
            "chapter": ch_id,
            "chapterTitle": ch_title,
            "quote_en": "",
            "quote_cn": "",
            "preview_words": [
                {"word": r["word"].strip(), "pos_cn": (r.get("pos_cn") or "").strip()}
                for r in rows[:4]
            ],
            "left": [],
            "right": [],
        })
        page_no += 1

        # Paginate vocab entries two-column
        for i in range(0, len(rows), words_per_page):
            chunk = rows[i : i + words_per_page]
            mid = (len(chunk) + 1) // 2
            left_entries, right_entries = [], []

            for idx, r in enumerate(chunk):
                w = r["word"].strip()
                eid = f"{to_slug(w)}_p{page_no}"
                ex_en = (r.get("example_en") or "").strip()
                ex_cn = (r.get("example_cn") or "").strip()
                entry = {
                    "id": eid,
                    "word": w,
                    "page": page_no,
                    "chapter": ch_id,
                    "ipa": (r.get("ipa") or "").strip(),
                    "pos_cn": (r.get("pos_cn") or "").strip(),
                    "examples": [{"en": ex_en, "cn": ex_cn}] if (ex_en or ex_cn) else [],
                    "collocations": split_list(r.get("collocations", "")),
                    "memory_notes": split_list(r.get("memory_notes", "")),
                    "etymology": [],
                    "_raw_wf": split_list(r.get("word_family", "")),
                    "_raw_cf": split_list(r.get("confusables", "")),
                    "_raw_sy": split_list(r.get("synonyms", "")),
                    "word_family": [],
                    "confusables": [],
                    "synonyms": [],
                }
                word_index.setdefault(w.lower(), entry)
                if idx < mid:
                    left_entries.append(entry)
                else:
                    right_entries.append(entry)

            pages.append({
                "page": page_no,
                "type": "vocab",
                "chapter": ch_id,
                "chapterTitle": ch_title,
                "left": left_entries,
                "right": right_entries,
            })
            page_no += 1

        chapters.append({
            "id": ch_id,
            "title": ch_title,
            "startPage": start_page,
            "endPage": page_no - 1,
            "wordCount": len(rows),
        })

    # Resolve cross-page links (keep strictly in-book words)
    for pg in pages:
        if pg["type"] != "vocab":
            continue
        for e in pg["left"] + pg["right"]:
            for raw_k, out_k in (("_raw_wf", "word_family"), ("_raw_cf", "confusables"), ("_raw_sy", "synonyms")):
                out = []
                for rw in e.pop(raw_k, []):
                    target = word_index.get(rw.lower())
                    if target and target["id"] != e["id"]:
                        out.append({
                            "word": target["word"],
                            "pos": "",
                            "cn": target["pos_cn"][:18],
                            "page": target["page"],
                            "wordId": target["id"],
                        })
                e[out_k] = out

    return {
        "title": title,
        "author": "Custom CSV",
        "totalPages": len(pages),
        "totalWords": sum(c["wordCount"] for c in chapters),
        "chapters": chapters,
        "pages": pages,
    }


def main():
    parser = argparse.ArgumentParser(description="Convert a CSV word list into app/data/book_data.js")
    parser.add_argument("csv_file", type=Path, help="Input UTF-8 CSV file")
    parser.add_argument("--title", default="我的雅思词汇电子书", help="Book title shown in UI")
    parser.add_argument("--words-per-page", type=int, default=10, help="Entries per two-column page")
    args = parser.parse_args()

    book = build_book(args.csv_file, args.title, max(2, args.words_per_page))
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    compact = json.dumps(book, ensure_ascii=False, separators=(",", ":"))
    (DATA_DIR / "book_data.json").write_text(compact, encoding="utf-8")
    (DATA_DIR / "book_data.js").write_text(f"window.BOOK_DATA = {compact};\n", encoding="utf-8")
    print(f"Generated book_data.json & book_data.js: {book['totalPages']} pages, {book['totalWords']} words")


if __name__ == "__main__":
    main()
