from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
SKILL_ROOT = ROOT / "agent" / "skills" / "feishu-amazon-sales-plan"
TEMPLATE_ROOT = SKILL_ROOT / "template"
BASE_TEMPLATE = TEMPLATE_ROOT / "sales-plan-master.xlsx"
HISTORY_TEMPLATE = TEMPLATE_ROOT / "historical-analysis-template.xlsx"
SCHEMA_PATH = SKILL_ROOT / "schema" / "template-contract.json"

BASE_SHEETS = [
    "销售计划",
    "库存统计",
    "利润测算",
    "竞对分析",
    "月度复盘与补量折扣",
]
HISTORY_SHEETS = ["历年经营总览", "历年经营明细分析"]
HISTORY_CHART_TITLES = [
    "月度销量趋势（件）",
    "月度销售额趋势（USD）",
    "月度广告花费趋势（USD）",
    "月度结算利润趋势（USD）",
    "月度TACOS趋势",
    "月度CVR趋势",
    "各子项/颜色月度销量结构",
]
YEAR_METRICS = [
    "销量（件）",
    "销售额（USD）",
    "平均售价（USD）",
    "Sessions",
    "CVR（销量/Sessions）",
    "广告花费（USD）",
    "广告销售额（USD）",
    "TACOS",
    "ACOS",
    "结算利润（USD）",
    "结算利润率",
    "退款金额（USD）",
    "退款件数率",
    "断货天数",
]
ANOMALY_HEADERS = [
    "事件ID", "历史年份", "月份", "子项/颜色", "ASIN/SKU", "异常类型",
    "异常现象与量化证据", "已证实原因", "可能原因/待核实", "影响范围",
    "历史销量处理方式", "对计划年度销量的影响", "对SKU配比/备货的影响",
    "置信度", "数据来源/缺口",
]
LEDGER_HEADERS = [
    "年份", "月份", "店铺", "站点", "父ASIN", "子ASIN", "MSKU", "FNSKU",
    "子项/颜色", "SKU唯一键（MSKU优先）", "销量（件）", "订单量",
    "销售额（USD）", "Sessions", "广告花费（USD）", "广告销售额（USD）",
    "结算利润（USD）", "退款金额（USD）", "退款件数", "促销类型", "促销天数",
    "平均促销价（USD）", "断货天数", "可售天数", "平均售价（USD）",
    "CVR（销量/Sessions）", "TACOS", "ACOS", "结算利润率", "退款件数率",
    "Listing/购物车异常", "数据完整性", "数据来源/备注",
]


def chart_title_text(chart: object) -> str | None:
    title = getattr(chart, "title", None)
    tx = getattr(title, "tx", None) if title else None
    rich = getattr(tx, "rich", None) if tx else None
    if not rich:
        return None
    parts: list[str] = []
    for paragraph in getattr(rich, "p", []) or []:
        for run in getattr(paragraph, "r", []) or []:
            if getattr(run, "t", None):
                parts.append(run.t)
        field = getattr(paragraph, "fld", None)
        if field and getattr(field, "t", None):
            parts.append(field.t)
    return "".join(parts) or None


class HistoricalSalesPlanTemplateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.base_wb = load_workbook(BASE_TEMPLATE, data_only=False)
        cls.history_wb = load_workbook(HISTORY_TEMPLATE, data_only=False)
        cls.schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    def test_two_template_files_form_exact_seven_sheet_order(self) -> None:
        self.assertEqual(self.base_wb.sheetnames, BASE_SHEETS)
        self.assertEqual(self.history_wb.sheetnames, HISTORY_SHEETS)
        self.assertEqual(
            self.schema["fixed_sheet_order"],
            BASE_SHEETS + HISTORY_SHEETS,
        )
        self.assertEqual(self.schema["hard_rules"]["exact_sheet_count"], 7)
        self.assertFalse(self.schema["hard_rules"]["allow_extra_sheets"])

    def test_overview_has_seven_fixed_charts_and_dynamic_slots(self) -> None:
        ws = self.history_wb["历年经营总览"]
        self.assertEqual(len(ws._charts), 7)
        self.assertEqual(
            [chart_title_text(chart) for chart in ws._charts],
            HISTORY_CHART_TITLES,
        )
        self.assertEqual([len(chart.series) for chart in ws._charts], [5, 5, 5, 5, 5, 5, 10])
        self.assertEqual([ws.cell(7, col).value for col in range(2, 7)],
                         ["历史年度1", "历史年度2", "历史年度3", "历史年度4", "历史年度5"])
        for row, label in {
            105: "月度销量（件）",
            120: "月度销售额（USD）",
            135: "月度广告花费（USD）",
            150: "月度结算利润（USD）",
            165: "月度TACOS",
            180: "月度CVR",
            195: "月度平均售价（USD）",
            210: "所选历史年度：各子项/颜色月度销量结构（SKU系列按实际数量扩展）",
        }.items():
            self.assertEqual(ws.cell(row, 1).value, label)
        self.assertEqual(self.schema["sheets"]["历年经营总览"]["fixed_chart_count"], 7)
        self.assertEqual(self.schema["sheets"]["历年经营总览"]["default_year_slots"], 5)
        self.assertEqual(self.schema["sheets"]["历年经营总览"]["sku_mix_default_slots"], 10)

    def test_detail_has_two_default_year_groups_and_fourteen_metrics_each(self) -> None:
        ws = self.history_wb["历年经营明细分析"]
        self.assertEqual(
            [ws.cell(5, col).value for col in range(1, 5)],
            ["月份", "子项/颜色", "子ASIN", "SKU唯一键（MSKU优先）"],
        )
        analysis_col = next(
            col for col in range(5, ws.max_column + 1)
            if ws.cell(5, col).value == "异常标签"
        )
        self.assertEqual((analysis_col - 5) // 14, 2)
        for group_index in range(2):
            start_col = 5 + group_index * 14
            self.assertEqual(
                [ws.cell(6, start_col + offset).value for offset in range(14)],
                YEAR_METRICS,
            )
        self.assertEqual(ws["A120"].value, "事件ID")
        self.assertEqual([ws.cell(120, col).value for col in range(1, 16)],
                         ANOMALY_HEADERS)
        self.assertEqual([ws.cell(146, col).value for col in range(1, 34)],
                         LEDGER_HEADERS)
        self.assertEqual(self.schema["sheets"]["历年经营明细分析"]["default_year_group_count"], 2)
        self.assertEqual(self.schema["sheets"]["历年经营明细分析"]["dynamic_year_group"]["metric_count"], 14)

    def test_all_twelve_months_have_totals_and_two_analysis_note_rows(self) -> None:
        ws = self.history_wb["历年经营明细分析"]
        total_rows = [
            row for row in range(1, ws.max_row + 1)
            if ws.cell(row, 2).value == "月度合计"
        ]
        self.assertEqual(len(total_rows), 12)
        previous_note_row = 6
        for month, total_row in enumerate(total_rows, 1):
            month_start = previous_note_row + 1
            self.assertEqual(ws.cell(month_start, 1).value, month)
            self.assertEqual(ws.cell(total_row + 1, 1).value, month)
            self.assertEqual(ws.cell(total_row + 1, 2).value, "异常现象/证据")
            self.assertEqual(ws.cell(total_row + 2, 1).value, month)
            self.assertEqual(ws.cell(total_row + 2, 2).value, "计划年度启示")
            previous_note_row = total_row + 2

    def test_template_geometry_and_chart_anchors_survive_storage(self) -> None:
        ws = self.history_wb["历年经营总览"]
        anchors = [(chart.anchor._from.col, chart.anchor._from.row) for chart in ws._charts]
        self.assertEqual(
            anchors,
            [(0, 22), (9, 22), (0, 38), (9, 38), (0, 54), (9, 54), (0, 70)],
        )
        detail = self.history_wb["历年经营明细分析"]
        self.assertEqual((detail.max_row, detail.max_column), (148, 37))
        self.assertEqual(len(detail.merged_cells.ranges), 56)
        self.assertEqual(len(ws.merged_cells.ranges), 11)

    def test_merge_script_builds_valid_seven_sheet_workbook(self) -> None:
        merge_script = SKILL_ROOT / "scripts" / "merge_templates.py"
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "merged-sales-plan.xlsx"
            result = subprocess.run(
                [
                    sys.executable,
                    str(merge_script),
                    "--base",
                    str(BASE_TEMPLATE),
                    "--history",
                    str(HISTORY_TEMPLATE),
                    "--output",
                    str(output),
                ],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stdout + "\n" + result.stderr)
            self.assertIn("MERGED TEMPLATE PASSED", result.stdout)
            merged = load_workbook(output, data_only=False)
            self.assertEqual(merged.sheetnames, BASE_SHEETS + HISTORY_SHEETS)
            self.assertEqual(len(merged["历年经营总览"]._charts), 7)
            self.assertEqual(
                [chart_title_text(chart) for chart in merged["历年经营总览"]._charts],
                HISTORY_CHART_TITLES,
            )
            self.assertEqual((merged["历年经营明细分析"].max_row,
                              merged["历年经营明细分析"].max_column), (148, 37))
            validator = SKILL_ROOT / "scripts" / "validate_output.py"
            validation = subprocess.run(
                [sys.executable, str(validator), "--file", str(output)],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(validation.returncode, 0, validation.stdout + "\n" + validation.stderr)
            self.assertIn("TEMPLATE VALIDATION PASSED", validation.stdout)
            for sheet_name in BASE_SHEETS:
                source = self.base_wb[sheet_name]
                result_sheet = merged[sheet_name]
                self.assertEqual(result_sheet.max_row, source.max_row)
                self.assertEqual(result_sheet.max_column, source.max_column)
                self.assertEqual(
                    sorted(str(item) for item in result_sheet.merged_cells.ranges),
                    sorted(str(item) for item in source.merged_cells.ranges),
                )
                for row in source.iter_rows():
                    for cell in row:
                        source_value = None if cell.value == "" else cell.value
                        result_value = result_sheet.cell(cell.row, cell.column).value
                        if result_value == "":
                            result_value = None
                        self.assertEqual(
                            result_value,
                            source_value,
                            f"Base sheet value changed: {sheet_name}!{cell.coordinate}",
                        )


if __name__ == "__main__":
    unittest.main()
