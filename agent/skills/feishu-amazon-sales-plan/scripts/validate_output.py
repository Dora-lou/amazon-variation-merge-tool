#!/usr/bin/env python3
"""Validate a Feishu sales-plan workbook exported to .xlsx against the fixed 7-sheet contract."""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from openpyxl import load_workbook

SHEETS = ["销售计划", "库存统计", "利润测算", "竞对分析", "月度复盘与补量折扣", "历年经营总览", "历年经营明细分析"]
INVENTORY_HEADERS = ["产品名称", "ASIN", "MSKU", "FNSKU", "FBA可售", "FBA待调仓", "FBA实际在途", "AWD可用", "AWD标发在途", "规划总库存", "库存日期", "来源/口径"]
PROFIT_HEADERS = ["ASIN", "FNSKU", "产品名称", "产品成本 USD", "FBA配送费 USD", "其他固定成本 USD", "平台佣金率", "其他售价计提率", "售价 USD", "默认TACOS", "退货率", "仓储率", "固定成本 USD", "公式估算单件净利 USD", "公式估算单件利润率", "阶段广告费 USD", "成本状态", "数据来源/假设"]
COMPETITOR_HEADERS = ["竞对ASIN", "品牌", "商品标题（原文）", None, None, None, None, "四月合计", None, None, None, None, "可比性/说明"]
REVIEW_HEADERS = ["ASIN", "产品名称", "所选月计划销量", "所选月实际销量", "差值（实际−计划；负数=未达）", "待完成目标量", "售价 USD", "原价单件净利 USD", "折后售价 USD", "折后单件净利 USD", "折后预计总利润 USD", "前期未完成量", "本月补量参考（不叠加）", "库存余量（正式计划）", "成本状态", "计划/实际状态"]
ERROR_TOKENS = ("#REF!", "#VALUE!", "#DIV/0!", "#NAME?", "#N/A")
HISTORY_KPI_METRICS = ["销量（件）", "销售额（USD）", "平均售价（USD）", "Sessions", "CVR（销量/Sessions）", "广告花费（USD）", "广告销售额（USD）", "TACOS", "ACOS", "结算利润（USD）", "结算利润率", "退款金额（USD）", "退款件数率"]
HISTORY_YEAR_METRICS = ["销量（件）", "销售额（USD）", "平均售价（USD）", "Sessions", "CVR（销量/Sessions）", "广告花费（USD）", "广告销售额（USD）", "TACOS", "ACOS", "结算利润（USD）", "结算利润率", "退款金额（USD）", "退款件数率", "断货天数"]
HISTORY_BASE_HEADERS = ["月份", "子项/颜色", "子ASIN", "SKU唯一键（MSKU优先）"]
HISTORY_ANALYSIS_HEADERS = ["异常标签", "事实/数据证据", "原因判断（已证实/可能/待核实）", "置信度", "对计划年度的启示"]
HISTORY_ANOMALY_HEADERS = ["事件ID", "历史年份", "月份", "子项/颜色", "ASIN/SKU", "异常类型", "异常现象与量化证据", "已证实原因", "可能原因/待核实", "影响范围", "历史销量处理方式", "对计划年度销量的影响", "对SKU配比/备货的影响", "置信度", "数据来源/缺口"]
HISTORY_LEDGER_HEADERS = ["年份", "月份", "店铺", "站点", "父ASIN", "子ASIN", "MSKU", "FNSKU", "子项/颜色", "SKU唯一键（MSKU优先）", "销量（件）", "订单量", "销售额（USD）", "Sessions", "广告花费（USD）", "广告销售额（USD）", "结算利润（USD）", "退款金额（USD）", "退款件数", "促销类型", "促销天数", "平均促销价（USD）", "断货天数", "可售天数", "平均售价（USD）", "CVR（销量/Sessions）", "TACOS", "ACOS", "结算利润率", "退款件数率", "Listing/购物车异常", "数据完整性", "数据来源/备注"]
HISTORY_CHART_TITLES = ["月度销量趋势（件）", "月度销售额趋势（USD）", "月度广告花费趋势（USD）", "月度结算利润趋势（USD）", "月度TACOS趋势", "月度CVR趋势", "各子项/颜色月度销量结构"]

def month_count(start: str, end: str) -> int:
    sy, sm = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    return (ey - sy) * 12 + em - sm + 1

def rgb(cell):
    color = cell.fill.fgColor
    if color.type == "rgb" and color.rgb:
        return color.rgb[-6:].upper()
    return None

def check_header(ws, row, headers, errors, dynamic_positions=()):
    for col, expected in enumerate(headers, 1):
        actual = ws.cell(row, col).value
        if col in dynamic_positions:
            continue
        if expected is not None and actual != expected:
            errors.append(f"{ws.title}!{ws.cell(row,col).coordinate}: expected {expected!r}, got {actual!r}")

def chart_title_text(chart):
    title = getattr(chart, "title", None)
    tx = getattr(title, "tx", None) if title else None
    rich = getattr(tx, "rich", None) if tx else None
    if not rich:
        return None
    parts = []
    for paragraph in getattr(rich, "p", []) or []:
        for run in getattr(paragraph, "r", []) or []:
            if getattr(run, "t", None):
                parts.append(run.t)
        field = getattr(paragraph, "fld", None)
        if field and getattr(field, "t", None):
            parts.append(field.t)
    return "".join(parts) or None


def find_section_row(ws, prefix, start=1):
    for row in range(start, ws.max_row + 1):
        value = ws.cell(row, 1).value
        if isinstance(value, str) and value.startswith(prefix):
            return row
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True, help="Feishu-exported .xlsx file")
    ap.add_argument("--start-month", help="YYYY-MM")
    ap.add_argument("--end-month", help="YYYY-MM")
    ap.add_argument("--expected-asins", default="", help="Comma-separated target product ASINs")
    ap.add_argument("--strict-format", action="store_true", help="Also verify key template colors and font")
    args = ap.parse_args()

    path = Path(args.file)
    if not path.is_file():
        print(f"ERROR: file not found: {path}")
        return 2

    wb = load_workbook(path, data_only=False)
    errors = []
    if wb.sheetnames != SHEETS:
        errors.append(f"Sheet order/count mismatch: expected {SHEETS}, got {wb.sheetnames}")

    if "销售计划" in wb.sheetnames:
        ws = wb["销售计划"]
        fixed = [ws.cell(13, c).value for c in range(1, 4)]
        if fixed != ["ASIN", "产品名称", "当前总库存"]:
            errors.append(f"销售计划!A13:C13 mismatch: {fixed!r}")
        if not str(ws["D13"].value or "").endswith("计划量"):
            errors.append(f"销售计划!D13 must be a dynamic month-range header ending in 计划量")
        month_merges = sorted(
            [r for r in ws.merged_cells.ranges if r.min_row == 1 and r.max_row == 1 and r.min_col >= 5],
            key=lambda r: r.min_col
        )
        if not month_merges:
            errors.append("销售计划 has no merged month title blocks on row 1")
        else:
            for rng in month_merges:
                width = rng.max_col - rng.min_col + 1
                headers = [ws.cell(13, c).value for c in range(rng.min_col, rng.max_col + 1)]
                allowed = ["销售比例", "日均", "月销量", "售价 USD"]
                if width != 4 or headers != allowed:
                    errors.append(f"销售计划 month block {rng}: invalid width/header {headers!r}")
                if width == 4:
                    ratio_col, qty_col = rng.min_col, rng.min_col + 2
                    for sku_row in range(14, 20):
                        ratio = ws.cell(sku_row, ratio_col)
                        qty = ws.cell(sku_row, qty_col)
                        if qty.data_type == "f":
                            errors.append(f"{ws.title}!{qty.coordinate}: SKU month sales must be an editable input")
                        if ratio.data_type != "f":
                            errors.append(f"{ws.title}!{ratio.coordinate}: SKU sales share must be a formula")
                for row in range(1, 13):
                    expected_merge = f"{ws.cell(row,rng.min_col).coordinate}:{ws.cell(row,rng.max_col).coordinate}"
                    if expected_merge not in {str(x) for x in ws.merged_cells.ranges}:
                        errors.append(f"销售计划 missing merged range {expected_merge}")
                        break
            if args.start_month and args.end_month:
                expected = month_count(args.start_month, args.end_month)
                if len(month_merges) != expected:
                    errors.append(f"Month count mismatch: expected {expected}, got {len(month_merges)}")

    if "库存统计" in wb.sheetnames:
        ws = wb["库存统计"]
        if ws.max_column != 12:
            errors.append(f"库存统计 must have exactly 12 columns, got {ws.max_column}")
        check_header(ws, 3, INVENTORY_HEADERS, errors)

    if "利润测算" in wb.sheetnames:
        ws = wb["利润测算"]
        if ws.max_column != 18:
            errors.append(f"利润测算 must have exactly 18 columns, got {ws.max_column}")
        check_header(ws, 3, PROFIT_HEADERS, errors)

    if "竞对分析" in wb.sheetnames:
        ws = wb["竞对分析"]
        if ws.max_column != 13:
            errors.append(f"竞对分析 must have exactly 13 columns, got {ws.max_column}")
        check_header(ws, 3, COMPETITOR_HEADERS, errors, dynamic_positions=(4,5,6,7,9,10,11,12))
        for col in range(4, 8):
            if not str(ws.cell(3,col).value or "").endswith("销量"):
                errors.append(f"竞对分析!{ws.cell(3,col).coordinate} must be a month sales header")
        for col in range(9, 13):
            if not str(ws.cell(3,col).value or "").endswith("占比"):
                errors.append(f"竞对分析!{ws.cell(3,col).coordinate} must be a month share header")

    if "月度复盘与补量折扣" in wb.sheetnames:
        ws = wb["月度复盘与补量折扣"]
        if ws.max_column != 16:
            errors.append(f"月度复盘与补量折扣 must have exactly 16 columns, got {ws.max_column}")
        check_header(ws, 6, REVIEW_HEADERS, errors)


    if "历年经营总览" in wb.sheetnames:
        ws = wb["历年经营总览"]
        if len(ws._charts) != 7:
            errors.append(f"历年经营总览 must contain exactly 7 contract charts, got {len(ws._charts)}")
        if ws["A7"].value != "指标":
            errors.append(f"历年经营总览!A7 must be '指标', got {ws['A7'].value!r}")
        overview_year_cols = [col for col in range(2, ws.max_column + 1) if ws.cell(7, col).value not in (None, "")]
        overview_year_count = len(overview_year_cols)
        overview_year_series_required = max(5, overview_year_count)
        if overview_year_count < 2:
            errors.append(f"历年经营总览 should contain at least 2 historical-year labels when two or more years are available, got {overview_year_count}")
        for col in overview_year_cols:
            year_value = ws.cell(7, col).value
            if not (isinstance(year_value, int) or (isinstance(year_value, str) and (year_value.isdigit() or year_value.startswith("历史年度")))):
                errors.append(f"历年经营总览!{ws.cell(7,col).coordinate} must contain a historical year label, got {year_value!r}")
        for header_row in [106, 121, 136, 151, 166, 181, 196]:
            table_years = [ws.cell(header_row, col).value for col in overview_year_cols]
            kpi_years = [ws.cell(7, col).value for col in overview_year_cols]
            if table_years != kpi_years:
                errors.append(f"历年经营总览 row {header_row} historical-year headers do not match KPI years")
        for row, expected in enumerate(HISTORY_KPI_METRICS, 8):
            if ws.cell(row, 1).value != expected:
                errors.append(f"历年经营总览!A{row}: expected {expected!r}, got {ws.cell(row,1).value!r}")
        expected_data_tables = {
            105: "月度销量（件）",
            120: "月度销售额（USD）",
            135: "月度广告花费（USD）",
            150: "月度结算利润（USD）",
            165: "月度TACOS",
            180: "月度CVR",
            195: "月度平均售价（USD）",
            210: "所选历史年度：各子项/颜色月度销量结构（SKU系列按实际数量扩展）",
        }
        for row, expected in expected_data_tables.items():
            if ws.cell(row, 1).value != expected:
                errors.append(f"历年经营总览!A{row}: expected data-table label {expected!r}, got {ws.cell(row,1).value!r}")
        if len(ws._charts) == 7:
            sku_series_count = sum(1 for col in range(2, ws.max_column + 1) if ws.cell(211, col).value not in (None, ""))
            if sku_series_count < 10:
                errors.append(f"历年经营总览 must retain at least 10 SKU/colour series slots, got {sku_series_count}")
            for idx, (chart, expected_title) in enumerate(zip(ws._charts, HISTORY_CHART_TITLES), 1):
                actual_title = chart_title_text(chart)
                if actual_title != expected_title:
                    errors.append(f"历年经营总览 chart {idx}: expected title {expected_title!r}, got {actual_title!r}")
                expected_series = max(10, sku_series_count) if idx == 7 else overview_year_series_required
                if len(chart.series) < expected_series:
                    errors.append(f"历年经营总览 chart {idx}: expected at least {expected_series} dynamic series slots, got {len(chart.series)}")

    if "历年经营明细分析" in wb.sheetnames:
        ws = wb["历年经营明细分析"]
        for col, expected in enumerate(HISTORY_BASE_HEADERS, 1):
            if ws.cell(5, col).value != expected:
                errors.append(f"历年经营明细分析!{ws.cell(5,col).coordinate}: expected {expected!r}, got {ws.cell(5,col).value!r}")
        analysis_start = None
        for col in range(5, ws.max_column + 1):
            if ws.cell(5, col).value == "异常标签":
                analysis_start = col
                break
        if analysis_start is None:
            errors.append("历年经营明细分析 has no 异常标签 analysis column")
        else:
            year_width = analysis_start - 5
            if year_width < 28 or year_width % 14 != 0:
                errors.append(f"历年经营明细分析 has invalid historical year-group width: {year_width}")
            else:
                year_count = year_width // 14
                active_detail_years = 0
                for yi in range(year_count):
                    label = ws.cell(5, 5 + yi * 14).value
                    if isinstance(label, int) or (isinstance(label, str) and label.isdigit()):
                        active_detail_years += 1
                minimum_groups = max(2, active_detail_years)
                if year_count < minimum_groups:
                    errors.append(f"Historical detail has {year_count} year groups but requires at least {minimum_groups} for available historical years")
                for yi in range(year_count):
                    start_col = 5 + yi * 14
                    year_label = ws.cell(5, start_col).value
                    if year_label in (None, ""):
                        errors.append(f"历年经营明细分析 missing historical year label at {ws.cell(5,start_col).coordinate}")
                    for off, expected in enumerate(HISTORY_YEAR_METRICS):
                        actual = ws.cell(6, start_col + off).value
                        if actual != expected:
                            errors.append(f"历年经营明细分析!{ws.cell(6,start_col+off).coordinate}: expected {expected!r}, got {actual!r}")
            for off, expected in enumerate(HISTORY_ANALYSIS_HEADERS):
                actual = ws.cell(5, analysis_start + off).value
                if actual != expected:
                    errors.append(f"历年经营明细分析!{ws.cell(5,analysis_start+off).coordinate}: expected {expected!r}, got {actual!r}")

        total_rows = [row for row in range(1, ws.max_row + 1) if ws.cell(row, 2).value == "月度合计"]
        if len(total_rows) != 12:
            errors.append(f"历年经营明细分析 must contain 12 monthly total rows, got {len(total_rows)}")
        previous_note_row = 6
        for month, total_row in enumerate(total_rows, 1):
            month_start = previous_note_row + 1
            if ws.cell(month_start, 1).value != month:
                errors.append(f"历年经营明细分析!A{month_start} must start month {month}, got {ws.cell(month_start,1).value!r}")
            anomaly_row, planning_row = total_row + 1, total_row + 2
            if ws.cell(anomaly_row, 1).value != month or ws.cell(anomaly_row, 2).value != "异常现象/证据":
                errors.append(f"历年经营明细分析 rows after month {month} total must include 异常现象/证据")
            if ws.cell(planning_row, 1).value != month or ws.cell(planning_row, 2).value != "计划年度启示":
                errors.append(f"历年经营明细分析 rows after month {month} total must include 计划年度启示")
            previous_note_row = planning_row

        anomaly_title_row = find_section_row(ws, "关键异常事件清单")
        ledger_title_row = find_section_row(ws, "历史经营数据底稿")
        if anomaly_title_row is None:
            errors.append("历年经营明细分析 missing key anomaly-event section title")
        else:
            check_header(ws, anomaly_title_row + 1, HISTORY_ANOMALY_HEADERS, errors)
        if ledger_title_row is None:
            errors.append("历年经营明细分析 missing historical source-ledger title")
        else:
            check_header(ws, ledger_title_row + 1, HISTORY_LEDGER_HEADERS, errors)

    expected_asins = {x.strip().upper() for x in args.expected_asins.split(",") if x.strip()}
    if expected_asins:
        checks = [
            ("销售计划", 14, 1, "合计 / 校验"),
            ("库存统计", 4, 2, "合计"),
            ("利润测算", 4, 1, None),
            ("月度复盘与补量折扣", 7, 1, "合计"),
        ]
        for sheet, start_row, col, stop_label in checks:
            if sheet not in wb.sheetnames:
                continue
            ws = wb[sheet]
            for row in range(start_row, ws.max_row + 1):
                if stop_label and ws.cell(row, 1).value == stop_label:
                    break
                value = ws.cell(row, col).value
                if isinstance(value, str) and re.fullmatch(r"[A-Z0-9]{10}", value.upper()):
                    if value.upper() not in expected_asins:
                        errors.append(f"{sheet}!{ws.cell(row,col).coordinate} contains ASIN outside this task: {value}")

    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and any(token in cell.value for token in ERROR_TOKENS):
                    errors.append(f"{ws.title}!{cell.coordinate} contains formula error token {cell.value!r}")

    if args.strict_format:
        checks = [
            ("销售计划", "E1", "FFE84A"),
            ("销售计划", "A2", "F9E3EC"),
            ("销售计划", "E4", "D9F0EC"),
            ("销售计划", "E13", "D9EAF7"),
            ("库存统计", "A3", "D9EAF7"),
            ("利润测算", "A3", "D9EAF7"),
            ("竞对分析", "A3", "D9EAF7"),
            ("月度复盘与补量折扣", "A6", "D9EAF7"),
            ("历年经营总览", "A7", "D9EAF7"),
            ("历年经营明细分析", "E6", "D9EAF7"),
            ("销售计划", "G14", "EAF3FB"),
            ("销售计划", "E14", "E2F0D9"),
        ]
        for sheet, cell, expected in checks:
            if sheet in wb.sheetnames:
                actual = rgb(wb[sheet][cell])
                if actual != expected:
                    errors.append(f"Format mismatch {sheet}!{cell}: expected #{expected}, got {actual}")
        if "销售计划" in wb.sheetnames:
            font_name = wb["销售计划"]["A1"].font.name
            if font_name and font_name != "等线":
                errors.append(f"Font mismatch: expected 等线, got {font_name!r}")

    if errors:
        print("TEMPLATE VALIDATION FAILED")
        for item in errors:
            print(" - " + item)
        return 1
    print("TEMPLATE VALIDATION PASSED")
    print(f"Sheets: {len(wb.sheetnames)}; order: {' / '.join(wb.sheetnames)}")
    if "销售计划" in wb.sheetnames:
        count = len([r for r in wb["销售计划"].merged_cells.ranges if r.min_row == 1 and r.max_row == 1 and r.min_col >= 5])
        print(f"Planning month blocks: {count}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
