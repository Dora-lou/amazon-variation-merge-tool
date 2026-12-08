# Amazon category template library

This directory stores the Amazon US category-template bundle used by the variation merge and Listing editor tools.

Upload the supplied bundle to this exact path:

`templates/amazon-template-library.zip`

The ZIP must contain:
- `manifest.json`
- `PET_BED_MAT.xlsm`
- `ANIMAL_SHELTER.xlsm`

The browser tools fetch the bundle from GitHub Raw and read it locally with JSZip. The original workbooks retain their hidden sheets, dropdown lists, valid values, and attribute mappings.

Local custom templates may override a built-in template with the same category. GitHub built-in templates are read-only in the workbench.

Current catalog:
- PET_BED_MAT — Amazon US pet bed mat
- ANIMAL_SHELTER — Amazon US animal shelter
