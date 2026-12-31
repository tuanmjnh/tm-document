# 02. Document Editor & Decree 30/2020 Formatting

The **Document Editor & Formatting** module (`/editor`) helps you compose Vietnamese administrative documents with compliant structure and export to DOCX, HTML, Markdown, or JSON.

## Standard Editing Workflow
1. **Create or Import a Document**: Click **New** or **Import File** (`.docx`, `.md`, `.html`, `.txt`, `.json`).
2. **Fill in Vietnamese Administrative Metadata**:
   - **Governing agency** (e.g., *Hanoi People's Committee*)
   - **Issuing agency** (e.g., *Department of Science and Technology*)
   - **Document number & symbol** (e.g., *1248/SKHCN-VP*)
   - **Place & issue date**
   - **Document type** & **Subject summary**
3. **Edit Content Blocks**: Add paragraphs, section headings, lists, tables, recipient lists, and signature blocks (`KT.`, `TM.`, title, full name).
4. **Validate & Auto-Normalize**:
   - Run formatting checks to detect alignment, font, capitalization, or missing mandatory field issues.
   - Use the **AI Assistant** (when a model is configured) to polish administrative tone, suggest subject lines, or OCR scanned images.
5. **Save & Export**: Documents save instantly to IndexedDB and can be exported to `.docx`, `.html`, or `.md`.
