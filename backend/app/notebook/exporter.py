from __future__ import annotations

import base64
import io
import json
import re
import uuid

from app.execution import c_source, cpp_source, java_source
from app.models.execution import ExecutionCell
from app.models.notebook import CellOutput, NotebookCell, NotebookDocument, NotebookMetadata

EXPORT_FORMATS: dict[str, tuple[str, str]] = {
    "cpp": ("cpp", "text/x-c++src"),
    "c": ("c", "text/x-csrc"),
    "python": ("py", "text/x-python"),
    "java": ("java", "text/x-java-source"),
}


def _with_replay_flag(source: str) -> str:
    """Exported programs run each cell once, so CODEBOOK_REPLAYING is 0."""
    if "CODEBOOK_REPLAYING" not in source or "define CODEBOOK_REPLAYING" in source:
        return source
    lines = source.split("\n")
    last_include = max((i for i, line in enumerate(lines) if line.lstrip().startswith("#include")), default=-1)
    lines.insert(last_include + 1, "#define CODEBOOK_REPLAYING 0")
    return "\n".join(lines)


def export_notebook_cpp(cells: list[ExecutionCell]) -> str:
    return _with_replay_flag(cpp_source.build_export_source(cells))


def export_notebook_c(cells: list[ExecutionCell]) -> str:
    return _with_replay_flag(c_source.build_export_source(cells))


def export_notebook_python(cells: list[ExecutionCell]) -> str:
    blocks: list[str] = []
    for index, cell in enumerate(cells, start=1):
        if not cell.source.strip():
            continue
        if cell.type == "markdown":
            blocks.append("\n".join(f"# {line}".rstrip() for line in cell.source.splitlines()))
        else:
            blocks.append(f"# %% Cell {index}\n{cell.source.rstrip()}")
    return "\n\n".join(blocks).rstrip() + "\n"


def export_notebook_java(cells: list[ExecutionCell]) -> str:
    return java_source.build_export_source(cells)


def export_notebook_source(cells: list[ExecutionCell], language: str) -> tuple[str, str, str]:
    """Return ``(source, extension, media_type)`` for a notebook's language."""
    language = (language or "cpp").lower()
    builders = {
        "cpp": export_notebook_cpp,
        "c": export_notebook_c,
        "python": export_notebook_python,
        "java": export_notebook_java,
    }
    builder = builders.get(language, export_notebook_cpp)
    ext, media = EXPORT_FORMATS.get(language, EXPORT_FORMATS["cpp"])
    return builder(cells), ext, media


# ------------------------------------------------------------------ Jupyter
IPYNB_KERNELS = {
    "python": ({"name": "python3", "display_name": "Python 3", "language": "python"}, {"name": "python", "file_extension": ".py"}),
    "cpp": ({"name": "xcpp17", "display_name": "C++17", "language": "C++"}, {"name": "c++", "file_extension": ".cpp"}),
    "c": ({"name": "c", "display_name": "C", "language": "c"}, {"name": "c", "file_extension": ".c"}),
    "java": ({"name": "java", "display_name": "Java", "language": "java"}, {"name": "java", "file_extension": ".java"}),
}
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _ipynb_lines(text: str) -> list[str]:
    lines = text.split("\n")
    return [line + "\n" for line in lines[:-1]] + ([lines[-1]] if lines[-1] else [])


def _ipynb_text(value: object) -> str:
    if isinstance(value, list):
        return "".join(str(part) for part in value)
    return "" if value is None else str(value)


def export_notebook_ipynb(notebook: NotebookDocument) -> str:
    language = (notebook.metadata.language or "python").lower()
    kernelspec, language_info = IPYNB_KERNELS.get(language, IPYNB_KERNELS["python"])
    cells: list[dict] = []
    for cell in notebook.cells:
        base = {"id": re.sub(r"[^A-Za-z0-9-_]", "-", cell.id)[:64] or uuid.uuid4().hex[:8], "metadata": {}, "source": _ipynb_lines(cell.source)}
        if cell.type == "markdown":
            cells.append({**base, "cell_type": "markdown"})
            continue
        outputs: list[dict] = []
        for output in cell.outputs:
            if output.type in ("stdout", "stderr", "error"):
                if output.text:
                    outputs.append({"output_type": "stream", "name": "stdout" if output.type == "stdout" else "stderr", "text": _ipynb_lines(output.text)})
            elif output.type == "display" and output.mime and output.data is not None:
                data = {output.mime: output.data if output.mime.startswith("image/") and output.mime != "image/svg+xml" else (
                    base64.b64decode(output.data).decode("utf-8", errors="replace") if output.mime == "image/svg+xml" else output.data)}
                data["text/plain"] = output.text or ""
                outputs.append({"output_type": "display_data", "data": data, "metadata": {}})
        cells.append({**base, "cell_type": "code", "execution_count": cell.executionCount, "outputs": outputs})
    payload = {
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {"kernelspec": kernelspec, "language_info": language_info, "codebook": {"name": notebook.metadata.name}},
        "cells": cells,
    }
    return json.dumps(payload, indent=1, ensure_ascii=False) + "\n"


def _ipynb_language(metadata: dict) -> str:
    candidates = [
        str((metadata.get("kernelspec") or {}).get("language") or ""),
        str((metadata.get("language_info") or {}).get("name") or ""),
        str((metadata.get("kernelspec") or {}).get("name") or ""),
    ]
    for raw in candidates:
        value = raw.lower()
        if not value:
            continue
        if value.startswith("python") or value in ("ipython", "py"):
            return "python"
        if "c++" in value or "cpp" in value or value.startswith("xcpp"):
            return "cpp"
        if value == "java" or "java" in value:
            return "java"
        if value == "c":
            return "c"
    return "python"


def _ipynb_outputs(raw_outputs: list) -> list[CellOutput]:
    outputs: list[CellOutput] = []
    for raw in raw_outputs or []:
        kind = raw.get("output_type")
        if kind == "stream":
            outputs.append(CellOutput(type="stdout" if raw.get("name") != "stderr" else "stderr", text=_ipynb_text(raw.get("text"))))
        elif kind in ("display_data", "execute_result"):
            data = raw.get("data") or {}
            plain = _ipynb_text(data.get("text/plain"))
            for mime in ("image/png", "image/jpeg"):
                if mime in data:
                    outputs.append(CellOutput(type="display", mime=mime, data=_ipynb_text(data[mime]).replace("\n", ""), text=plain or None))
                    break
            else:
                if "image/svg+xml" in data:
                    svg = _ipynb_text(data["image/svg+xml"])
                    outputs.append(CellOutput(type="display", mime="image/svg+xml", data=base64.b64encode(svg.encode("utf-8")).decode("ascii"), text=plain or None))
                elif "text/html" in data:
                    outputs.append(CellOutput(type="display", mime="text/html", data=_ipynb_text(data["text/html"]), text=plain or None))
                elif "text/markdown" in data:
                    outputs.append(CellOutput(type="display", mime="text/markdown", data=_ipynb_text(data["text/markdown"]), text=plain or None))
                elif plain:
                    outputs.append(CellOutput(type="stdout", text=plain if plain.endswith("\n") else plain + "\n"))
        elif kind == "error":
            trace = "\n".join(ANSI_RE.sub("", str(line)) for line in raw.get("traceback") or [])
            text = trace or f"{raw.get('ename', 'Error')}: {raw.get('evalue', '')}"
            outputs.append(CellOutput(type="error", text=text))
    return outputs


def notebook_from_ipynb(filename: str, content: str) -> NotebookDocument:
    try:
        payload = json.loads(content)
    except ValueError as exc:
        raise ValueError("Not a valid Jupyter notebook (JSON could not be parsed).") from exc
    if not isinstance(payload, dict) or "cells" not in payload:
        raise ValueError("Not a Jupyter notebook: no cells found.")
    metadata = payload.get("metadata") or {}
    name = str((metadata.get("codebook") or {}).get("name") or re.sub(r"\.ipynb$", "", filename, flags=re.I) or "Imported notebook")
    cells: list[NotebookCell] = []
    for raw in payload.get("cells") or []:
        kind = raw.get("cell_type")
        source = _ipynb_text(raw.get("source"))
        cell_id = f"cell-{uuid.uuid4().hex[:8]}"
        if kind == "code":
            cells.append(NotebookCell(id=cell_id, type="code", source=source, outputs=_ipynb_outputs(raw.get("outputs") or []), executionCount=raw.get("execution_count")))
        else:
            cells.append(NotebookCell(id=cell_id, type="markdown", source=source))
    return NotebookDocument(metadata=NotebookMetadata(name=name, language=_ipynb_language(metadata)), cells=cells)


def export_notebook_cppnb(payload: dict) -> str:
    return json.dumps(payload, indent=2)


def export_notebook_cbnb(payload: dict) -> str:
    return json.dumps(payload, indent=2)


def export_notebook_pdf(cells: list[ExecutionCell] | list[NotebookCell], title: str, language: str = "cpp") -> bytes:
    try:
        from datetime import datetime
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import cm
        from reportlab.platypus import HRFlowable, Paragraph, Preformatted, SimpleDocTemplate, Spacer, Table, TableStyle
    except ImportError as exc:
        raise RuntimeError("PDF export requires reportlab. Install it in backend requirements.") from exc

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=1.5 * cm,
        leftMargin=1.5 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.5 * cm,
    )
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "DocTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=24,
        textColor=colors.HexColor("#0f172a"),
        alignment=0,
    )
    subtitle_style = ParagraphStyle(
        "DocSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#64748b"),
    )
    badge_in_style = ParagraphStyle(
        "BadgeIn",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor("#4f46e5"),
    )
    badge_type_style = ParagraphStyle(
        "BadgeType",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#64748b"),
        alignment=2,
    )
    mono_style = ParagraphStyle(
        "CodeMono",
        parent=styles["Code"],
        fontName="Courier",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#0f172a"),
        backColor=colors.HexColor("#f8fafc"),
        borderColor=colors.HexColor("#cbd5e1"),
        borderWidth=0.75,
        borderPadding=8,
        borderRadius=4,
    )
    md_style = ParagraphStyle(
        "MarkdownBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#0f172a"),
    )
    output_style = ParagraphStyle(
        "OutputMono",
        parent=styles["Code"],
        fontName="Courier",
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#0f172a"),
        backColor=colors.HexColor("#f1f5f9"),
        borderColor=colors.HexColor("#cbd5e1"),
        borderWidth=0.75,
        borderPadding=7,
        borderRadius=4,
    )
    output_error_style = ParagraphStyle(
        "OutputErrorMono",
        parent=styles["Code"],
        fontName="Courier",
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#b91c1c"),
        backColor=colors.HexColor("#fef2f2"),
        borderColor=colors.HexColor("#fecaca"),
        borderWidth=0.75,
        borderPadding=7,
        borderRadius=4,
    )
    output_label_style = ParagraphStyle(
        "OutputLabel",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8,
        textColor=colors.HexColor("#334155"),
        leading=10,
    )

    story: list = []
    
    # Document Header Banner
    doc_title = title.strip() if title else "Untitled Notebook"
    story.append(Paragraph(doc_title, title_style))
    story.append(Spacer(1, 0.1 * cm))
    now_str = datetime.now().strftime("%B %d, %Y - %H:%M")
    story.append(Paragraph(f"Exported from CodeBook &bull; {now_str} &bull; {len(cells)} cells", subtitle_style))
    story.append(Spacer(1, 0.2 * cm))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceAfter=12))

    lang_map = {
        "c": "C Source",
        "cpp": "C++ Source",
        "python": "Python Source",
        "java": "Java Source"
    }
    source_label = lang_map.get(language.lower(), "Source")

    for idx, cell in enumerate(cells, start=1):
        kind_label = source_label if cell.type == "code" else "Markdown"
        cell_header_table = Table(
            [[Paragraph(f"<b>[In {idx}]</b>", badge_in_style), Paragraph(kind_label, badge_type_style)]],
            colWidths=[doc.width * 0.5, doc.width * 0.5],
        )
        cell_header_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f1f5f9")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LINEBELOW", (0, 0), (-1, -1), 0.75, colors.HexColor("#cbd5e1")),
                ]
            )
        )
        story.append(cell_header_table)
        story.append(Spacer(1, 0.1 * cm))

        if cell.type == "code":
            story.append(Preformatted(cell.source or " ", mono_style))
        else:
            markdown_text = (
                (cell.source or "")
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\n", "<br/>")
            )
            story.append(Paragraph(markdown_text or " ", md_style))

        outputs = getattr(cell, "outputs", []) or []
        for output in outputs:
            if output.type in ("input", "notice"):
                continue
            if output.type == "display":
                story.append(Spacer(1, 0.1 * cm))
                flowable = _pdf_display(output, doc.width, Preformatted, output_style)
                if flowable is not None:
                    story.append(flowable)
                continue
            label = output.type.upper()
            text = output.text or " "
            story.append(Spacer(1, 0.1 * cm))
            story.append(Paragraph(f"&gt; {label}", output_label_style))
            story.append(Spacer(1, 0.05 * cm))
            if output.type == "markdown":
                markdown_output = (
                    text.replace("&", "&amp;")
                    .replace("<", "&lt;")
                    .replace(">", "&gt;")
                    .replace("\n", "<br/>")
                )
                story.append(Paragraph(markdown_output or " ", md_style))
            elif output.type == "stderr" or output.type == "error":
                story.append(Preformatted(text, output_error_style))
            else:
                story.append(Preformatted(text, output_style))

        story.append(Spacer(1, 0.45 * cm))

    doc.build(story)
    return buffer.getvalue()


def _pdf_display(output, max_width: float, preformatted, style):
    """A reportlab flowable for a rich output (images inline, HTML as text)."""
    mime = output.mime or ""
    if mime in ("image/png", "image/jpeg") and output.data:
        try:
            from reportlab.lib.utils import ImageReader
            from reportlab.platypus import Image

            raw = base64.b64decode(output.data)
            reader = ImageReader(io.BytesIO(raw))
            width, height = reader.getSize()
            scale = min(1.0, max_width / float(width or 1))
            return Image(io.BytesIO(raw), width=width * scale, height=height * scale)
        except Exception:
            return preformatted("[image]", style)
    if mime == "text/html":
        text = re.sub(r"<[^>]+>", " ", output.data or "")
        text = re.sub(r"[ \t]+", " ", text)
        return preformatted((output.text or text).strip() or "[HTML output]", style)
    return preformatted(output.text or output.data or " ", style)
