#!/usr/bin/env python3
"""Merge the approved five-sheet sales-plan master with the two-sheet historical-analysis template."""

from __future__ import annotations

import argparse
from copy import copy
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.worksheet.table import Table


BASE_SHEETS = [
    "销售计划",
    "库存统计",
    "利润测算",
    "竞对分析",
    "月度复盘与补量折扣",
]
HISTORY_SHEETS = ["历年经营总览", "历年经营明细分析"]
FINAL_SHEETS = BASE_SHEETS + HISTORY_SHEETS


def copy_dimension(source_dimension, target_dimension) -> None:
    """Copy sizing/visibility attributes without carrying source-workbook style IDs."""
    for attr in (
        "width",
        "height",
        "hidden",
        "bestFit",
        "outlineLevel",
        "collapsed",
        "min",
        "max",
        "thickTop",
        "thickBottom",
    ):
        if hasattr(source_dimension, attr):
            try:
                setattr(target_dimension, attr, getattr(source_dimension, attr))
            except (AttributeError, TypeError):
                pass


def copy_sheet(source, target_workbook):
    if source.title in target_workbook.sheetnames:
        raise ValueError(f"Duplicate sheet name while merging templates: {source.title}")

    target = target_workbook.create_sheet(source.title)

    for row in source.iter_rows():
        for source_cell in row:
            target_cell = target.cell(
                row=source_cell.row,
                column=source_cell.column,
                value=source_cell.value,
            )
            if source_cell.has_style:
                target_cell.font = copy(source_cell.font)
                target_cell.fill = copy(source_cell.fill)
                target_cell.border = copy(source_cell.border)
                target_cell.alignment = copy(source_cell.alignment)
                target_cell.number_format = source_cell.number_format
                target_cell.protection = copy(source_cell.protection)
            if source_cell.comment:
                target_cell.comment = copy(source_cell.comment)
            if source_cell.hyperlink:
                target_cell._hyperlink = copy(source_cell.hyperlink)

    for merged_range in source.merged_cells.ranges:
        target.merge_cells(str(merged_range))

    for key, dimension in source.column_dimensions.items():
        copy_dimension(dimension, target.column_dimensions[key])

    for key, dimension in source.row_dimensions.items():
        copy_dimension(dimension, target.row_dimensions[key])

    target.sheet_format = copy(source.sheet_format)
    target.sheet_properties = copy(source.sheet_properties)
    target.views = copy(source.views)
    target.page_margins = copy(source.page_margins)
    target.page_setup = copy(source.page_setup)
    target.print_options = copy(source.print_options)
    target.protection = copy(source.protection)
    target.auto_filter = copy(source.auto_filter)
    target.sheet_state = source.sheet_state
    target.freeze_panes = source.freeze_panes
    target.print_area = source.print_area
    target.print_title_rows = source.print_title_rows
    target.print_title_cols = source.print_title_cols

    if source.data_validations is not None:
        target.data_validations = copy(source.data_validations)
    if source.conditional_formatting is not None:
        target.conditional_formatting = copy(source.conditional_formatting)
    if source.row_breaks is not None:
        target.row_breaks = copy(source.row_breaks)
    if source.col_breaks is not None:
        target.col_breaks = copy(source.col_breaks)

    existing_table_ids = [
        table.id
        for worksheet in target_workbook.worksheets
        for table in worksheet.tables.values()
    ]
    next_table_id = max(existing_table_ids, default=0) + 1
    for table in source.tables.values():
        copied_table = Table(
            displayName=f"History_{table.displayName}",
            ref=table.ref,
        )
        copied_table.id = next_table_id
        copied_table.name = copied_table.displayName
        next_table_id += 1
        for attribute in (
            "comment",
            "tableType",
            "headerRowCount",
            "insertRow",
            "insertRowShift",
            "totalsRowCount",
            "totalsRowShown",
            "published",
            "headerRowDxfId",
            "dataDxfId",
            "totalsRowDxfId",
            "headerRowBorderDxfId",
            "tableBorderDxfId",
            "totalsRowBorderDxfId",
            "headerRowCellStyle",
            "dataCellStyle",
            "totalsRowCellStyle",
            "connectionId",
        ):
            setattr(copied_table, attribute, getattr(table, attribute))
        if table.autoFilter is not None:
            copied_table.autoFilter = copy(table.autoFilter)
        if table.sortState is not None:
            copied_table.sortState = copy(table.sortState)
        copied_table.tableColumns = [copy(column) for column in table.tableColumns]
        if table.tableStyleInfo is not None:
            copied_table.tableStyleInfo = copy(table.tableStyleInfo)
        target.add_table(copied_table)

    for chart in source._charts:
        target.add_chart(copy(chart), copy(chart.anchor))

    for image in source._images:
        target.add_image(copy(image), copy(image.anchor))

    return target


def merge_templates(base_path: Path, history_path: Path, output_path: Path) -> Path:
    if not base_path.is_file():
        raise FileNotFoundError(f"Base template not found: {base_path}")
    if not history_path.is_file():
        raise FileNotFoundError(f"Historical template not found: {history_path}")

    base_workbook = load_workbook(base_path, data_only=False)
    history_workbook = load_workbook(history_path, data_only=False)

    if base_workbook.sheetnames != BASE_SHEETS:
        raise ValueError(
            f"Base template sheet contract mismatch: expected {BASE_SHEETS}, "
            f"got {base_workbook.sheetnames}"
        )
    if history_workbook.sheetnames != HISTORY_SHEETS:
        raise ValueError(
            f"Historical template sheet contract mismatch: expected {HISTORY_SHEETS}, "
            f"got {history_workbook.sheetnames}"
        )

    for source_sheet in history_workbook.worksheets:
        copy_sheet(source_sheet, base_workbook)

    if base_workbook.sheetnames != FINAL_SHEETS:
        raise ValueError(
            f"Merged workbook sheet contract mismatch: expected {FINAL_SHEETS}, "
            f"got {base_workbook.sheetnames}"
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    base_workbook.save(output_path)

    # Reopen the output to catch corrupt chart/drawing/table relationships before handoff.
    check_workbook = load_workbook(output_path, data_only=False)
    if check_workbook.sheetnames != FINAL_SHEETS:
        raise ValueError("Merged workbook failed read-back sheet-order validation")
    if len(check_workbook["历年经营总览"]._charts) != 7:
        raise ValueError("Merged workbook failed read-back chart validation")

    return output_path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True, help="Path to sales-plan-master.xlsx")
    parser.add_argument("--history", required=True, help="Path to historical-analysis-template.xlsx")
    parser.add_argument("--output", required=True, help="Output path for the merged seven-sheet workbook")
    args = parser.parse_args()

    output = merge_templates(Path(args.base), Path(args.history), Path(args.output))
    print(f"MERGED TEMPLATE PASSED: {output}")
    print("Sheets: " + " / ".join(FINAL_SHEETS))
    print("Historical overview charts: 7")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
