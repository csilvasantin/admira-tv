#!/usr/bin/env python3
"""Build the 20 public solution sheets in ES and EN from the approved cards.

Install the build dependency with ``python -m pip install reportlab`` and run:
    python tools/gen-solution-dossiers.py
    python tools/gen-solution-dossiers.py --check

The generated PDFs are versioned assets; production does not need Python.
Names, descriptions and any supplied hashtags are reproduced without rewriting.
No videos, credentials or other remote resources are downloaded by this build.
"""

from __future__ import annotations

import argparse
import html
import io
import json
from pathlib import Path
import re

import reportlab
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfdoc import PDFString
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parents[1]
PAGE_WIDTH, PAGE_HEIGHT = 595.2756, 841.8898  # A4, points
MARGIN = 48
TEXT_WIDTH = PAGE_WIDTH - MARGIN * 2
INK = colors.HexColor("#101927")
MUTED = colors.HexColor("#455367")
PALE = colors.HexColor("#f0f3f7")
LANGUAGES = ("es", "en")
COPY = {
    "es": {
        "type": "DOSIER DE SOLUCIÓN", "language": "ESPAÑOL",
        "ecosystem": "EN EL ECOSISTEMA ADMIRA",
        "suite": "SOLUCIONES DEL MISMO PILAR",
        "discover": "DESCUBRE LA SOLUCIÓN", "open": "Abrir la ficha de solución",
        "catalog": "Catálogo de soluciones", "tags": "HASHTAGS",
        "footer": "Ficha de solución", "pillar": "Pilar",
    },
    "en": {
        "type": "SOLUTION DOSSIER", "language": "ENGLISH",
        "ecosystem": "IN THE ADMIRA ECOSYSTEM",
        "suite": "SOLUTIONS IN THE SAME PILLAR",
        "discover": "EXPLORE THE SOLUTION", "open": "Open the solution card",
        "catalog": "Solution catalogue", "tags": "HASHTAGS",
        "footer": "Solution sheet", "pillar": "Pillar",
    },
}


def load_cards(root: Path = ROOT):
    home = json.loads((root / "apps/home-catalog.json").read_text(encoding="utf-8"))
    legacy = {row["slug"]: row for row in json.loads(
        (root / "apps/public-catalog.json").read_text(encoding="utf-8"))}
    pillars = json.loads((root / "apps/pilares.json").read_text(encoding="utf-8"))["pilares"]
    by_id = {pillar["id"]: pillar for pillar in pillars}
    cards = []
    for zone in home["zonas"]:
        pillar = by_id[zone["pilar"]]
        zone_cards = [dict(legacy[item["slug"]] if item.get("desde_catalogo") else item)
                      for item in zone["tarjetas"]]
        for item in zone_cards:
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", item["slug"]):
                raise ValueError(f"Invalid solution slug: {item['slug']}")
            for language in LANGUAGES:
                for field in ("name", "description"):
                    if not isinstance(item.get(f"{field}_{language}"), str) or not item[f"{field}_{language}"]:
                        raise ValueError(f"Missing {field}_{language} in {item['slug']}")
            cards.append((item, pillar, zone_cards))
    if len(cards) != 20 or len({card[0]["slug"] for card in cards}) != 20:
        raise ValueError("The public home must contain 20 unique solutions")
    return cards, pillars


def hashtags(card, language):
    """Keep source spelling and order; never add or translate hashtag tokens."""
    value = card.get(f"hashtags_{language}", card.get("hashtags", ""))
    if isinstance(value, list):
        return " ".join(str(tag) for tag in value)
    return str(value or "")


def paragraph(pdf, text, top, *, size=12, leading=18, bold=False, width=TEXT_WIDTH,
              x=MARGIN, color=INK):
    style = ParagraphStyle(
        "sheet", fontName="AdmiraSansBold" if bold else "AdmiraSans",
        fontSize=size, leading=leading, textColor=color, alignment=TA_LEFT,
        splitLongWords=False, spaceBefore=0, spaceAfter=0,
    )
    content = Paragraph(html.escape(str(text)).replace("\n", "<br/>"), style)
    _, height = content.wrap(width, PAGE_HEIGHT)
    content.drawOn(pdf, x, top - height)
    return top - height


def label(pdf, text, top, *, color=MUTED):
    return paragraph(pdf, text, top, size=8, leading=12, bold=True, color=color)


def register_fonts():
    # Bitstream Vera is included and licensed with ReportLab. Embedding it makes
    # accented ES names and descriptions portable without local system fonts.
    fonts = Path(reportlab.__file__).resolve().parent / "fonts"
    pdfmetrics.registerFont(TTFont("AdmiraSans", str(fonts / "Vera.ttf")))
    pdfmetrics.registerFont(TTFont("AdmiraSansBold", str(fonts / "VeraBd.ttf")))


def make_pdf(card, pillar, zone_cards, pillars, language):
    register_fonts()
    words = COPY[language]
    name = card[f"name_{language}"]
    description = card[f"description_{language}"]
    slug = card["slug"]
    home = "https://www.admira.tv/" + ("en/" if language == "en" else "?lang=es")
    detail = f"{home}#solucion-{slug}"
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream, pagesize=(PAGE_WIDTH, PAGE_HEIGHT),
                        pageCompression=1, invariant=1)
    pdf.setTitle(f"{name} | Admira | {language.upper()}")
    pdf.setAuthor("Admira")
    pdf.setSubject(description)
    pdf.setCreator("Admira solution catalogue")
    pdf.setKeywords(hashtags(card, language))
    pdf._doc.Catalog.Lang = PDFString(language)
    accent = colors.HexColor(pillar["color"])

    pdf.setFillColor(INK)
    pdf.rect(0, PAGE_HEIGHT - 150, PAGE_WIDTH, 150, stroke=0, fill=1)
    pdf.setFillColor(accent)
    pdf.rect(0, PAGE_HEIGHT - 154, PAGE_WIDTH, 4, stroke=0, fill=1)
    pdf.setFillColor(colors.white)
    pdf.setFont("AdmiraSansBold", 33)
    pdf.drawString(MARGIN, PAGE_HEIGHT - 65, "admira")
    paragraph(pdf, "admira.tv", PAGE_HEIGHT - 82, size=10, leading=14,
              color=colors.HexColor("#d7e0eb"))
    pdf.setFont("AdmiraSansBold", 8)
    pdf.drawRightString(PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 50, words["type"])
    pdf.setFont("AdmiraSans", 8)
    pdf.drawRightString(PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 68, words["language"])
    label(pdf, f"{pillar['n']}  /  {pillar['nombre']}  /  {pillar[f'verbo_{language}']}",
          PAGE_HEIGHT - 119, color=colors.white)

    top = PAGE_HEIGHT - 188
    title_size = 27 if len(name) < 33 else 24
    top = paragraph(pdf, name, top, size=title_size, leading=33, bold=True)
    top = paragraph(pdf, description, top - 22, size=14, leading=22, color=MUTED)
    top -= 28
    pdf.setStrokeColor(colors.HexColor("#d7dfe8"))
    pdf.line(MARGIN, top, PAGE_WIDTH - MARGIN, top)
    top -= 22

    top = label(pdf, words["ecosystem"], top)
    top -= 14
    column_width = TEXT_WIDTH / len(pillars)
    for index, item in enumerate(pillars):
        x = MARGIN + index * column_width
        active = item["id"] == pillar["id"]
        pdf.setFillColor(accent if active else PALE)
        pdf.roundRect(x, top - 59, column_width - 5, 59, 5, stroke=0, fill=1)
        pdf.setFillColor(INK if active else MUTED)
        pdf.setFont("AdmiraSansBold", 8)
        pdf.drawString(x + 9, top - 18, item["n"])
        pdf.drawString(x + 9, top - 33, item["nombre"])
        pdf.setFont("AdmiraSans", 7)
        pdf.drawString(x + 9, top - 47, item[f"verbo_{language}"])
    top -= 85

    top = label(pdf, words["suite"], top)
    top = paragraph(pdf, "  /  ".join(item[f"name_{language}"] for item in zone_cards),
                    top - 11, size=10, leading=16, color=MUTED)
    tags = hashtags(card, language)
    if tags:
        top = label(pdf, words["tags"], top - 20)
        top = paragraph(pdf, tags, top - 10, size=10, leading=16, color=MUTED)

    # Keep the action panel and footer on one printable A4 page.
    panel_top = min(top - 25, 238)
    if panel_top < 156:
        raise ValueError(f"Sheet content exceeds its page: {slug}/{language}")
    pdf.setFillColor(PALE)
    pdf.roundRect(MARGIN, panel_top - 105, TEXT_WIDTH, 105, 8, stroke=0, fill=1)
    paragraph(pdf, words["discover"], panel_top - 15, size=8, leading=12,
              bold=True, color=MUTED, x=MARGIN + 15, width=TEXT_WIDTH - 30)
    paragraph(pdf, words["open"], panel_top - 35, size=12, leading=17,
              bold=True, x=MARGIN + 15, width=TEXT_WIDTH - 30)
    paragraph(pdf, f"www.admira.tv/{'en/' if language == 'en' else '?lang=es'}#solucion-{slug}",
              panel_top - 59, size=8, leading=12, color=MUTED,
              x=MARGIN + 15, width=TEXT_WIDTH - 30)
    paragraph(pdf, pillar["dominio"], panel_top - 80, size=9, leading=12, color=MUTED,
              x=MARGIN + 15, width=TEXT_WIDTH - 30)
    pdf.linkURL(detail, (MARGIN, panel_top - 73, PAGE_WIDTH - MARGIN, panel_top),
                relative=0, thickness=0)
    pdf.linkURL(f"https://www.{pillar['dominio']}/",
                (MARGIN, panel_top - 101, PAGE_WIDTH - MARGIN, panel_top - 75),
                relative=0, thickness=0)

    pdf.setStrokeColor(colors.HexColor("#d7dfe8"))
    pdf.line(MARGIN, 69, PAGE_WIDTH - MARGIN, 69)
    pdf.setFont("AdmiraSans", 8)
    pdf.setFillColor(MUTED)
    pdf.drawString(MARGIN, 49, f"Admira  /  {words['catalog']}  /  {language.upper()}")
    pdf.drawRightString(PAGE_WIDTH - MARGIN, 49, "1 / 1")
    pdf.showPage()
    pdf.save()
    return stream.getvalue()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if versioned PDFs need regeneration")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "apps/pdf")
    args = parser.parse_args(argv)
    cards, pillars = load_cards()
    if not args.check:
        args.output_dir.mkdir(parents=True, exist_ok=True)
    stale = []
    for card, pillar, zone_cards in cards:
        for language in LANGUAGES:
            suffix = "" if language == "es" else "-en"
            path = args.output_dir / f"{card['slug']}{suffix}.pdf"
            data = make_pdf(card, pillar, zone_cards, pillars, language)
            if args.check:
                if not path.is_file() or path.read_bytes() != data:
                    stale.append(path.name)
            else:
                path.write_bytes(data)
    if stale:
        parser.exit(1, "Regenerate solution PDFs: " + ", ".join(stale) + "\n")
    print(f"{'Checked' if args.check else 'Generated'} 40 solution PDFs (20 ES + 20 EN)")


if __name__ == "__main__":
    main()
