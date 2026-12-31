#!/usr/bin/env python3
"""Validate the public PDF deliverables against their approved source cards.

Run with ``python -m unittest discover -s tools -p test_solution_dossiers.py``.
Build dependencies: reportlab, pypdf.
"""

import importlib.util
import io
from pathlib import Path
import re
import unittest

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("dossiers", ROOT / "tools/gen-solution-dossiers.py")
DOSSIERS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DOSSIERS)


def normalized(text):
    return re.sub(r"\s+", " ", text).strip()


class PublicSolutionDossiers(unittest.TestCase):
    def test_all_40_sheets_have_exact_source_text_and_public_links(self):
        cards, _ = DOSSIERS.load_cards()
        self.assertEqual(len(cards), 20)
        found = set()
        for card, pillar, _ in cards:
            for language in ("es", "en"):
                with self.subTest(solution=card["slug"], language=language):
                    suffix = "" if language == "es" else "-en"
                    path = ROOT / "apps/pdf" / f"{card['slug']}{suffix}.pdf"
                    found.add(path.name)
                    reader = PdfReader(path)
                    self.assertEqual(len(reader.pages), 1)
                    self.assertEqual(reader.trailer["/Root"]["/Lang"], language)
                    text = normalized(reader.pages[0].extract_text())
                    self.assertIn(normalized(card[f"name_{language}"]), text)
                    self.assertIn(normalized(card[f"description_{language}"]), text)
                    tags = DOSSIERS.hashtags(card, language)
                    if tags:
                        self.assertIn(normalized(tags), text)
                    home = "https://www.admira.tv/" + ("en/" if language == "en" else "?lang=es")
                    urls = [annotation.get_object()["/A"]["/URI"]
                            for annotation in reader.pages[0].get("/Annots", [])]
                    self.assertIn(f"{home}#solucion-{card['slug']}", urls)
                    self.assertIn(f"https://www.{pillar['dominio']}/", urls)
                    # The public sheets never expose an email, address or credential.
                    self.assertNotIn("@", text)
                    self.assertNotRegex(text, r"\b(?:10|127|192\.168)\.\d+\.\d+")
                    self.assertNotRegex(text.lower(), r"\b(?:pronto|coming soon)\b")
        self.assertEqual(len(found), 40)

    def test_hashtags_keep_spelling_accents_and_order_in_both_languages(self):
        cards, pillars = DOSSIERS.load_cards()
        source, pillar, zone = cards[0]
        card = dict(source, hashtags=["#AdmiraNeXT", "#CarteleríaDigital", "#AI"])
        for language in ("es", "en"):
            data = DOSSIERS.make_pdf(card, pillar, zone, pillars, language)
            text = normalized(PdfReader(io.BytesIO(data)).pages[0].extract_text())
            self.assertIn("#AdmiraNeXT #CarteleríaDigital #AI", text)

    def test_build_is_reproducible(self):
        cards, pillars = DOSSIERS.load_cards()
        card, pillar, zone = cards[0]
        first = DOSSIERS.make_pdf(card, pillar, zone, pillars, "es")
        self.assertEqual(first, DOSSIERS.make_pdf(card, pillar, zone, pillars, "es"))


if __name__ == "__main__":
    unittest.main()
