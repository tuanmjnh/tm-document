# 05. AI Providers, Chrome Built-in AI (Offline), Storage & PWA

## Multi-Provider AI Management (`/settings?tab=ai`)
- Includes built-in support for **Google AI (Gemini - Server)** via `GEMINI_API_KEY`, **Chrome Built-in AI (Gemini Nano — Offline)** requiring no API key, plus 20+ OpenAI-compatible providers, Anthropic, and local **Ollama** (`http://127.0.0.1:11434/v1`).
- Click **Test** or **Test All** to measure latency (`ms`), fetch available models, and detect quota exhaustion (`HTTP 429 Quota Exceeded`) early.
- Use the **Model Selector** in the header to switch quickly between enabled models.

## Chrome Built-in AI (Gemini Nano & Small Expert Models — 100% Offline)
- Runs directly on **Chrome Desktop 138+** with Gemini Nano support: completely free, no API key required, and sensitive documents/contracts **never leave your device**.
- Open **Settings → AI Providers** to view status across 6 local APIs (`Gemini Nano`, `vi ↔ en Translator`, `Summarizer`, `Rewriter`, `Proofreader`, `Writer`) and click **Download Chrome AI Models** (user-triggered).
- Once downloaded, TM Document automatically enables:
  - **Offline Fallback**: Runs local Gemini Nano automatically when offline.
  - **Local Proofreader**, **Summarizer**, and **Rewriter** utilities.
  - **Bilingual Translator (`vi ↔ en`)** preserving `{{...}}` template placeholders in Word and Contract Studio.
  - **Structured Extraction (`extractJSON`)** to populate Party A/B and line items from emails or messages into Contract Studio.

## Storage & PWA Cache Management (`/settings?tab=storage` & `pwa`)
- Inspect IndexedDB usage, L1 cache efficiency, and Service Worker status.
- Supports **pre-caching the app for offline use** (including `/editor`, `/contracts`, `/pdf`, `/templates`, etc.) while caching only static assets — never personal account API responses.
- You can **export a full JSON backup** or **clear local data** whenever you want a fresh start.

## Installing as a PWA
- On Chrome, Edge, or compatible browsers, click **Install App** at the bottom of the left sidebar to launch TM Document as a standalone offline-ready app.
