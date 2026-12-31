# Privacy Policy — TM Document

**Last updated:** November 28, 2026  
**Application:** TM Document  
**Home page:** `/`

---

## 1. Introduction
TM Document is committed to protecting user privacy and personal data. This policy explains how the application collects, processes, stores, and protects information when you use TM Document in a web browser, as a PWA, or through Google Cloud / Google APIs integrations.

## 2. Local-First Data Processing
Most core workflows in TM Document execute **directly inside your browser**:
- **Document editing, Decree 30/2020 validation, DOCX/PDF/Excel conversion, and image/icon editing**: Processed 100% client-side without uploading files to third-party servers.
- **Local storage**: Draft documents, Style Profiles, library files, and provider preferences are stored in **IndexedDB** and **localStorage** on your device.
- **Session secrets**: API keys you enter for third-party AI providers are kept only in **sessionStorage** for the current tab and are never stored in our server database.

## 3. Data When Using AI & Server API Features
- When you explicitly trigger an AI task (analysis, tone review, page OCR, etc.), the selected content is sent via `/api/v1/ai/tasks` to the AI provider you configured (Google Gemini, OpenAI-compatible, Anthropic, or local Ollama).
- TM Document does **not** sell, share, or use your document contents to train AI models.

## 4. Google API Access (Google Cloud Console)
If you connect Google services (such as Google Drive or Google Workspace) via OAuth 2.0:
- The application requests only the minimum OAuth scopes required to perform actions you initiate.
- TM Document's use and transfer of information received from Google APIs adheres to the **Google API Services User Data Policy**, including **Limited Use** requirements.

## 5. Security & User Control
- You can inspect, export a JSON backup, or wipe all local data at any time under **AI, Storage & PWA** or **Quick System Settings**.
- All outbound server requests enforce HTTPS validation and private-network blocking (SSRF protection).

## 6. Contact
If you have questions about this Privacy Policy or data requests, please contact the administrator via the project page or the support email listed on the Google Cloud Console OAuth consent screen.
