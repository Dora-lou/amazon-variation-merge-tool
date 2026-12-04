# Sales Plan Templates

This folder stores the approved Excel source templates for `feishu-amazon-sales-plan`.

- `sales-plan-master.xlsx`: the original five operating-plan sheets.
- `historical-analysis-template.xlsx`: the two historical-analysis sheets, including the seven overview charts and the detail matrix, anomaly log, and source ledger.

The Skill runs `scripts/merge_templates.py` to merge the two workbooks in the fixed seven-sheet order defined by `references/template-contract.md` and `schema/template-contract.json`. The global Codex hook synchronizes the installed Skill before a matching task; tasks must use the synchronized local copies and must not ask the user to upload the templates again.

The historical workbook is a blank structure template, not a source of product results. Historical data must be fetched from authorized store/report sources and written into the detail ledger before the overview and charts are populated.
