"""Build the editable English working draft. Requires python-docx and Pillow."""
from pathlib import Path
import re
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH as Align
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT

HERE = Path(__file__).resolve().parent
TARGET = HERE / "SIGAP-L.docx"
FONT = "Times New Roman"


def element(name, **attrs):
    node = OxmlElement("w:" + name)
    for key, value in attrs.items():
        node.set(qn("w:" + key), str(value))
    return node


def reference(p, url):
    link = element("hyperlink")
    link.set(qn("r:id"), p.part.relate_to(url, RT.HYPERLINK, is_external=True))
    label = url.replace("https://doi.org/", "doi:")
    if "github.com" in url:
        label = "Study repository" if "tree/" in url else "Forecast verification protocol"
    run = p.add_run(label)
    run.font.color.rgb = RGBColor.from_string("174F7A")
    run.font.size = Pt(10)
    link.append(run._r)
    p._p.append(link)


def table(doc, lines):
    rows = [[c.strip() for c in line.strip("|").split("|")] for line in lines]
    widths = [6.14, 1.35, 1.66, 2.18, 4.57] if len(rows[0]) == 5 else [7.45, 2.95, 2.45, 3.05]
    tbl = doc.add_table(rows=0, cols=len(widths))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    for col, width in zip(tbl.columns, widths):
        col.width = Cm(width)
    borders = element("tblBorders")
    for side in ("top", "bottom", "insideH", "insideV", "left", "right"):
        borders.append(element(side, val="single", sz="4", color="D9D9D9"))
    tbl._tbl.tblPr.append(borders)
    for i, values in enumerate([rows[0], *rows[2:]]):
        row = tbl.add_row()
        row._tr.get_or_add_trPr().append(element("cantSplit"))
        if not i:
            row._tr.get_or_add_trPr().append(element("tblHeader"))
        for j, (cell, text, width) in enumerate(zip(row.cells, values, widths, strict=True)):
            cell.width = Cm(width)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            if not i:
                cell._tc.get_or_add_tcPr().append(element("shd", fill="E1EAF2"))
            p = cell.paragraphs[0]
            p.alignment = Align.RIGHT if j else Align.LEFT
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(3)
            p.paragraph_format.keep_with_next = i == 0
            r = p.add_run(text)
            r.bold = i == 0
            r.font.size = Pt(9.6)


def build():
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.top_margin = section.bottom_margin = section.left_margin = section.right_margin = Cm(2.54)
    section.header_distance = section.footer_distance = Cm(1.27)
    for name, size, bold, italic in (("Normal",10,False,False), ("Title",18,True,False),
                                     ("Heading 1",10.5,True,False), ("Heading 2",10.5,False,True),
                                     ("Caption",9.5,False,True)):
        style = doc.styles[name]
        style.font.name, style.font.size = FONT, Pt(size)
        style.font.bold, style.font.italic = bold, italic
        style.font.color.rgb = RGBColor(0, 0, 0)
        for font in style.element.xpath(".//w:rFonts"):
            for attr in list(font.attrib):
                if "theme" in attr.lower():
                    del font.attrib[attr]
        for border in style.element.xpath(".//w:pBdr"):
            border.getparent().remove(border)
        fmt = style.paragraph_format
        fmt.line_spacing, fmt.space_after = 1.0, Pt(6)
        fmt.space_before = Pt(8 if name.startswith("Heading") else 0)
        fmt.keep_together = True
    footer = section.footer.paragraphs[0]
    footer.alignment = Align.CENTER
    text = footer.add_run("SIGAP-L    /    Author review draft     ")
    text.font.name, text.font.size = FONT, Pt(9)
    text.font.color.rgb = RGBColor.from_string("465769")
    footer._p.append(element("fldSimple", instr="PAGE"))
    lines = (HERE / "artikel.md").read_text(encoding="utf-8").splitlines()
    idx = 0
    start = False
    while idx < len(lines):
        line = lines[idx].strip()
        idx += 1
        if not line:
            continue
        if line == "---":
            start = True
            continue
        if line.startswith("|"):
            data = [line]
            while idx < len(lines) and lines[idx].startswith("|"):
                data.append(lines[idx])
                idx += 1
            table(doc, data)
            continue
        if line.startswith("# "):
            p = doc.add_paragraph(line[2:], "Title")
        elif line.startswith("## "):
            p = doc.add_heading(line[3:], level=1)
        elif line.startswith("### "):
            p = doc.add_heading(line[4:], level=2)
        elif line.startswith("!["):
            file = line.split("](")[1].rstrip(")")
            p = doc.add_paragraph()
            p.alignment = Align.CENTER
            shape = p.add_run().add_picture(str(HERE / file), width=Cm(13.95 if file == "figure-1.png" else 15.8))
            shape._inline.docPr.set("descr", line[2:].split("]")[0])
            p.paragraph_format.keep_with_next = True
        elif line.startswith("> "):
            p = doc.add_paragraph(line[2:])
            p.alignment = Align.CENTER
        elif line.startswith("**"):
            prefix, suffix = line[2:].split("**", 1)
            p = doc.add_paragraph()
            p.add_run(prefix).bold = True
            p.add_run(suffix)
            if prefix.startswith("Table"):
                p.paragraph_format.keep_with_next = True
                p.alignment = Align.CENTER
        elif line.startswith("*"):
            p = doc.add_paragraph(line.strip("*"), "Caption")
            p.paragraph_format.space_before = Pt(4)
            p.paragraph_format.keep_with_next = False
        elif re.match(r"^\[\d+\]", line):
            body, url = line.rsplit(" ", 1)
            p = doc.add_paragraph(body + " ")
            p.paragraph_format.first_line_indent = Cm(-.53)
            p.paragraph_format.left_indent = Cm(.53)
            reference(p, url)
        else:
            p = doc.add_paragraph()
            p.add_run(line).italic = lines[idx-3] == "## Abstract"
        if start:
            p.paragraph_format.page_break_before = True
            p.paragraph_format.space_before = Pt(0)
            start = False
    doc.core_properties.author = ""
    doc.core_properties.title = lines[0][2:]
    doc.core_properties.subject = "Working draft for scientific review"
    doc.save(TARGET)
    print(TARGET)


if __name__ == "__main__":
    build()
