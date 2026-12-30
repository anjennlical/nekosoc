"""PDF do relatório: layout sóbrio, sem a identidade visual da interface.

Recebe o documento já composto. Nada aqui interpreta o caso nem o texto: todo conteúdo é escapado.
"""

import io
import re
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from xml.sax.saxutils import escape

from pydantic import Field, StringConstraints
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from .schemas import Language, Model, Short, Text

FONTS = Path(__file__).parent / "fonts"
INK, MUTED, LINE, SHADE = (colors.HexColor(c) for c in ("#1d2430", "#5a6472", "#c9ced6", "#f2f4f7"))
# Uma célula maior que a página não cabe em nenhuma quebra.
MAX_CELL = 3_000


class Block(Model):
    type: Literal["paragraph", "list", "table"]
    text: Text = ""
    items: list[Text] = Field(default=[], max_length=2_000)
    columns: list[Short] = Field(default=[], max_length=12)
    rows: list[list[Text]] = Field(default=[], max_length=2_000)


class Section(Model):
    title: Short
    blocks: list[Block] = Field(max_length=500)


class Document(Model):
    title: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    subtitle: Short
    language: Language
    draft: bool
    meta: list[Annotated[list[Short], Field(min_length=2, max_length=2)]] = Field(max_length=30)
    sections: list[Section] = Field(max_length=60)
    footer: Short


@lru_cache
def _glyphs() -> frozenset[int]:
    faces = {"Sans": "PlexSans", "SansBold": "PlexSans-SemiBold", "Mono": "PlexMono"}
    shared: set[int] | None = None
    for name, file in faces.items():
        font = TTFont(name, FONTS / f"{file}.ttf")
        pdfmetrics.registerFont(font)
        chars = set(font.face.charToGlyph)
        shared = chars if shared is None else shared & chars
    return frozenset(shared or ())


def _safe(text: str, limit: int | None = None) -> str:
    """Escapa a marcação e mostra o código do que a fonte não desenha, em vez de um quadrado vazio."""
    glyphs = _glyphs()
    if limit and len(text) > limit:
        text = f"{text[:limit]} […]"
    shown = "".join(
        char if char == "\n" or ord(char) in glyphs else " " if char == "\t" else f"[U+{ord(char):04X}]"
        for char in text.replace("\r\n", "\n").replace("\r", "\n")
    )
    return escape(shown).replace("\n", "<br/>")


def _style(name: str, **changes) -> ParagraphStyle:
    base = {"fontName": "Sans", "fontSize": 9.5, "leading": 14, "textColor": INK, "splitLongWords": 1}
    return ParagraphStyle(name, **{**base, **changes})


BODY = _style("body", spaceAfter=5)
BULLET = _style("bullet", leftIndent=11, bulletIndent=1, spaceAfter=3)
TITLE = _style("title", fontName="SansBold", fontSize=18, leading=23)
SUBTITLE = _style("subtitle", fontSize=11, leading=15, textColor=MUTED, spaceAfter=9)
HEADING = _style("heading", fontName="SansBold", fontSize=12, leading=16, spaceBefore=13, spaceAfter=5)
LABEL = _style("label", fontName="SansBold", fontSize=8.5, leading=12)
CELL = _style("cell", fontSize=8, leading=11)
TECHNICAL = _style("technical", fontName="Mono", fontSize=7.4, leading=10.5)
DRAFT = {
    "pt": "RASCUNHO: classificação ou escalonamento ainda não confirmados, ou relatório não finalizado.",
    "en": "DRAFT: classification or escalation not yet confirmed, or report not finalized.",
}
PAGE = {"pt": "Página", "en": "Page"}


def _looks_technical(text: str) -> bool:
    return len(text) > 6 and not re.search(r"\s", text) and bool(re.search(r"[\d./:@\[]", text))


def _cell(text: str) -> Paragraph:
    return Paragraph(_safe(text, MAX_CELL), TECHNICAL if _looks_technical(text) else CELL)


def _widths(block: Block, total: float) -> list[float]:
    sizes = [
        min(max([len(name), *(len(row[i]) if i < len(row) else 0 for row in block.rows[:200])]), 46) + 4
        for i, name in enumerate(block.columns)
    ]
    # Nenhuma coluna fica estreita demais para ler.
    floor = total * 0.075
    widths = [max(floor, total * size / sum(sizes)) for size in sizes]
    return [width * total / sum(widths) for width in widths]


def _table(block: Block, width: float) -> Table:
    count = len(block.columns)
    rows = [[Paragraph(_safe(name, 200), LABEL) for name in block.columns]] + [
        [_cell(cell) for cell in (row + [""] * count)[:count]] for row in block.rows
    ]
    table = Table(rows, colWidths=_widths(block, width), repeatRows=1, splitInRow=1, hAlign="LEFT")
    table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), SHADE),
            ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ])
    )
    return table


def _flow(block: Block, width: float) -> list:
    if block.type == "table":
        return [_table(block, width), Spacer(1, 6)] if block.columns else []
    if block.type == "list":
        return [Paragraph(_safe(item), BULLET, bulletText="•") for item in block.items]
    return [Paragraph(_safe(part), BODY) for part in block.text.split("\n") if part.strip()]


def render(document: Document) -> bytes:
    _glyphs()
    buffer = io.BytesIO()
    margin = 20 * mm
    width = A4[0] - 2 * margin

    def frame(canvas, doc):
        canvas.saveState()
        canvas.setStrokeColor(LINE)
        canvas.setLineWidth(0.4)
        canvas.line(margin, 15 * mm, A4[0] - margin, 15 * mm)
        canvas.setFont("Sans", 7.5)
        canvas.setFillColor(MUTED)
        plain = "".join(char if ord(char) in _glyphs() else "?" for char in document.footer)
        canvas.drawString(margin, 10.5 * mm, plain[:110])
        canvas.drawRightString(
            A4[0] - margin, 10.5 * mm, f"{PAGE[document.language]} {canvas.getPageNumber()}"
        )
        canvas.restoreState()

    doc = BaseDocTemplate(
        buffer, pagesize=A4, title=document.title, author="", creator="NekoSOC",
        lang="pt-BR" if document.language == "pt" else "en",
        leftMargin=margin, rightMargin=margin, topMargin=18 * mm, bottomMargin=20 * mm,
    )
    area = Frame(margin, 20 * mm, width, A4[1] - 38 * mm, 0, 0, 0, 0)
    doc.addPageTemplates([PageTemplate(frames=[area], onPage=frame)])

    story: list = [Paragraph(_safe(document.title), TITLE), Paragraph(_safe(document.subtitle), SUBTITLE)]
    if document.draft:
        notice = Table([[Paragraph(DRAFT[document.language], LABEL)]], colWidths=[width])
        notice.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.8, INK), ("PADDING", (0, 0), (-1, -1), 6)]))
        story += [notice, Spacer(1, 8)]
    if document.meta:
        meta = Table(
            [[Paragraph(_safe(a), LABEL), Paragraph(_safe(b), CELL)] for a, b in document.meta],
            colWidths=[width * 0.3, width * 0.7],
        )
        meta.setStyle(TableStyle([
            ("LINEABOVE", (0, 0), (-1, 0), 0.8, INK),
            ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story += [meta, Spacer(1, 4)]
    for index, section in enumerate(document.sections, 1):
        flow = [part for block in section.blocks for part in _flow(block, width)]
        heading = Paragraph(f"{index}. {_safe(section.title)}", HEADING)
        # O título nunca fica sozinho no fim da página.
        head = flow[:1] if flow and not isinstance(flow[0], Table) else []
        story += [KeepTogether([heading, *head]), *flow[len(head):]]
    doc.build(story)
    return buffer.getvalue()
