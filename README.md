# Nova Vox AI — Voice-Only AI Assistant

A real-time, voice-only AI assistant built with **Next.js 15 (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Groq (`whisper-large-v3`, `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`)**, **Microsoft Edge Neural TTS (`msedge-tts`)**, and a live **Cloudflare Workers Remote MCP Server** (`web-research-mcp`).

**Live Demo:** https://nova-vox-ai.vercel.app

## Features

- **Voice-Only 3D Reactive Orb:** Distinct `Idle`, `Listening`, `Researching`, `Thinking`, `Speaking`, and `Unavailable` states with real-time NDJSON progress captions (`Researching... (1/3)` -> `Deep researching... (3/3)`).
- **Tap-to-Talk & Hands-Free Call Mode:** Defaults to reliable Tap-to-Talk (`Single Tap -> Speak -> Tap to Send`), with an optional `Hands-Free: On` continuous call mode featuring `echoCancellation`, `noiseSuppression`, `300ms+` continuous speech VAD, and `450ms` post-speech echo cooldown.
- **Automatic 1-to-1 Multilingual Neural Voices:** Zero manual voice switching — strict 1-to-1 language lock automatically pairs **Urdu (`اردو`)** with `ur-PK-UzmaNeural`, **Hindi (`हिन्दी`)** with `hi-IN-SwaraNeural`, and **English** with `en-US-AriaNeural`.
- **Clarify-First & Research-First AI Router:** Asks a concise clarifying question whenever essential user context is missing (e.g. phone brand or city) instead of guessing, and defaults to live web research on the very first ask with dynamic current-date freshness and future-date zero-hallucination guards.
- **Remote Cloudflare MCP & Dual Memory:** Connects to a hardened Cloudflare Workers MCP server (`/mcp`, `/lessons`, `/health`) with multi-source search, `Cite-or-Abstain` outputs, OWASP LLM01 prompt-injection sanitization, private device memory (`localStorage`), and Cloudflare KV-backed global shared lessons (`SHARED_LESSONS`).

## Local Setup

```bash
npm install
cp .env.example .env.local   # Add GROQ_API_KEY (and optional GEMINI_API_KEY)
npm run dev
```

Open `http://localhost:3000` in Chrome or Edge and tap the orb to speak.
