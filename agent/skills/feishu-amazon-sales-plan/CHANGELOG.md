# Changelog — feishu-amazon-sales-plan

## V2.6 — Historical operating analysis for annual planning

- Added the supplemental workbook `template/historical-analysis-template.xlsx` with two sheets: `历年经营总览` and `历年经营明细分析`.
- Added seven overview charts covering monthly units, revenue, ad spend, settlement profit, TACOS, CVR, and SKU/color mix.
- Added monthly SKU/year comparison, monthly totals, anomaly evidence notes, next-year planning implications, an anomaly-event register, and a single historical source ledger.
- Separated immutable historical actuals, evidence-backed comparable-demand references, and next-year forecasts.
- Added anomaly screening for stockouts, SKU substitution, promotions, pricing, ads, conversion, profit, refunds, listing/cart, variation, and supply-chain events.
- Added dynamic historical-year and SKU-series expansion rules.
- Updated the workbook contract and machine-readable schema to 1.6.
- Added `scripts/merge_templates.py` to combine the five-sheet base and two-sheet historical supplement while preserving charts, styles, tables, and original base-sheet values.
- Added GitHub Actions regression coverage for the merge and workbook structure.
- Updated `scripts/validate_output.py` to validate seven sheets, chart titles/series, year groups, monthly notes, anomaly headers, source-ledger headers, and key formatting.

### Important data rules

- Historical analysis is for next-year forecasting and replenishment decisions, not merely year-over-year comparison.
- Profit uses Lingxing settlement profit when available; order gross profit and forecast unit profit must not be substituted.
- Missing or incomplete data remains blank and is not treated as zero.
- An anomaly is a signal to investigate; do not assert stockout, promotion, or causal impact without supporting evidence.
