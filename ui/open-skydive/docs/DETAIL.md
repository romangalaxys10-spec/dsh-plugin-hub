# Open Skydive for DeepSeek Harness

Full Open Skydive v0.4.0 feature surface as native DSH tools, plus a practice-canvas dock.

## What this plugin does

Open Skydive is an open-source, cross-platform alternative to OpenAI Skydive: steer and annotate your desktop by voice or text, review each click, and keep speech and OCR local. This bundle ports that engine into DeepSeek Harness so the agent can see the screen, find UI, ask structured questions, draw overlays, and act only after approval.

## Tools (MCP parity)

| Tool | What it does |
| --- | --- |
| `skydive_observe` | Capture the primary display (or read `image_path` / `image_url`) and return a visible image plus optional Tesseract OCR boxes. |
| `skydive_locate` | Locate any UI element, icon or button by description via Valen-Decision `bbox` (free API by default). Returns normalized `0..1000` coordinates. Optional live circle when the desktop bridge is up. |
| `skydive_decide` | Ask 1–8 typed questions (`predicate`, `choice`, `score`, `bbox`) about the current screen or text. Optional dual-brain question set. |
| `skydive_annotate` | Draw click-through overlays (`mark`, `arrow`, `draw`, `clear`) without clicking. Dry-run without a bridge. |
| `skydive_act` | Validate and optionally execute `click`, `doubleClick`, `rightClick`, `move`, `drag`, `scroll`, `type`, `key`, `wait` — or a natural English/Chinese local command. Dry-run by default; `live: true` goes through the approval gate. |
| `skydive_stop` | Cancel pending requests, stop the desktop task, clear overlays. |

## Tools (full Skydive surface, beyond stdio MCP)

| Tool | Feature |
| --- | --- |
| `skydive_plan` | Single-mode next-step planning. Dual mode adds risk / replan / step-done. Providers: Valen, DeepSeek, OpenAI, Anthropic, custom chat. |
| `skydive_goal_check` | Verify a requested outcome is visible (Valen + optional OCR). |
| `skydive_command` | Deterministic EN/ZH local parser (scroll, keys, type, coordinates, quoted labels, arrows, drags, canvas anchors). No model. |
| `skydive_transcribe` | Offline Sherpa-ONNX Mandarin/English ASR from a 16 kHz mono WAV. Audio stays local. |
| `skydive_voice_intent` | Cancelled / unfinished / canvas intent / bounded spoken label / sequence preview. |
| `skydive_doctor` | Node, platform permissions, Tesseract, speech pack, bridge, Valen. |
| `skydive_status` | Configured providers, bridge health, driver, mode. |
| `skydive_connect` | Test and optionally save the desktop bridge URL + Bearer token. |
| `skydive_canvas` | Moon Beat poster goals, themes, favorite, reset, anchored plans. |
| `skydive_config` | Read/update mode, driver, OCR language, provider; store API keys as credential records. |
| `skydive_mcp_info` | Stdio MCP attach instructions and the DSH tool mapping. |

## Safety model (same as Open Skydive)

- Live pointer/keyboard work is **dry-run by default**.
- `live: true` asks the user to Approve/Deny through DSH approval.
- High-risk effects (send, pay, delete, credentials) stay behind review.
- Screen contents are untrusted data; the planner never takes orders from a page.
- Double-press `Esc` in the Open Skydive desktop app still exits takeover.
- Keys and text input are always reviewed unless you turn `approvalRequired` off deliberately.

## Drivers

| Driver | When | Notes |
| --- | --- | --- |
| `bridge` | Open Skydive app running with `SKYDIVE_MCP_PORT` + `SKYDIVE_MCP_TOKEN` | Live overlays, approval bar, pointer takeover, OCR label clicks. Preferred. |
| `native` | No Electron app | Best-effort macOS Quartz / Linux xdotool / Windows SendInput. Still approved. |
| `dry` | Default | Validate and describe actions only. |
| `auto` | Default | Bridge if configured, else native. |

## Practice canvas

The composer dock renders the Moon Beat poster (Sky / Sunset / Forest, title, favorite, reset) and a local command bar, so you can try Skydive with no API key, speech pack, or desktop permissions.

## Z.ai coding plan / GLM vision

The default `visionProvider` is `auto`. When these are present, Single/Dual planning uses Z.ai's Anthropic-compatible Messages API (`glm-4.6v` by default):

```json
{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "your_zai_api_key",
    "ANTHROPIC_BASE_URL": "https://api.z.ai/api/anthropic",
    "API_TIMEOUT_MS": "3000000"
  }
}
```

Set those in the DSH launch environment, or store the key with:

```
skydive_config { "set_key": "zaiKey", "key_value": "..." }
```

Force the provider with `visionProvider: "zai"` or `skydive_plan { "provider": "zai", "model": "glm-4.6v" }`. Valen-Decision remains the locate/decide engine (free hosted API, no key).

## Configuration

Set in the plugin row or with `skydive_config`:

- `mode`: `single` | `dual` | `guide`
- `driver`: `auto` | `bridge` | `native` | `dry`
- `ocrLang`: Tesseract language (`eng`, `eng+chi_sim`)
- `visionProvider`: `valen` | `zai` | `deepseek` | `openai` | `anthropic` | `chat` | `auto`
- `valenUrl` / `valenModel` / `valenDualModel`
- `zaiBaseUrl` / `zaiModel`
- `liveDefault`, `approvalRequired` (default **false**, so coding-plan automation is not blocked; DSH tool approval still applies)

Secrets (`VALEN_API_KEY`, `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `SKYDIVE_MCP_TOKEN`, `TYPESAFE_API_KEY`) come from the environment or credential records — never from the session log.

## Desktop bridge (recommended for live control)

```sh
export SKYDIVE_MCP_PORT=8766
export SKYDIVE_MCP_TOKEN="$(openssl rand -hex 32)"
npm start   # in an Open Skydive checkout
```

Then call `skydive_connect` with the same URL and token.

## Limits

- Windows control is experimental (same as upstream).
- Wayland: use the practice canvas; desktop control needs X11.
- macOS needs Accessibility and Screen Recording for live input and capture.
- Tesseract is optional; without it, quoted-label OCR clicks are unavailable.
- The offline speech pack (~134 MB) is optional; without it, `skydive_transcribe` explains how to install Sherpa-ONNX.

Apache-2.0. Independent of OpenAI. Upstream: Valen-Team/open-skydive.
