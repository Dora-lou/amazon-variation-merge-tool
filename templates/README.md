# Amazon category template library

This directory stores the shared Amazon category-template bundle used by Variation Merge and Listing Editor.

## Manage templates from the workbench

Open **Template Center** from the workbench home page or Operations Tools page:
- Upload original .xlsx / .xlsm workbooks.
- Set Amazon Product Type, display name, marketplace and notes.
- Replace an existing Product Type after confirmation.
- Remove templates from the active catalogue; Git commit history retains previous versions.

The Template Center writes:
- `templates/amazon-template-library.zip` — original workbook bytes plus the embedded manifest.
- `templates/manifest.json` — searchable catalogue metadata.

The workbench reads this shared bundle from GitHub Raw. All devices can use the same templates without browser-specific imports.

## Upload authorization

A Fine-grained Personal Access Token is required only for cloud upload/update/delete:
- Repository access: only `Dora-lou/amazon-variation-merge-tool`
- Repository permissions: `Contents: Read and write`
- The token is stored only in the current browser when the user opts to remember it. It is never written to the repository.

Current catalogue includes PET_BED_MAT and ANIMAL_SHELTER.
