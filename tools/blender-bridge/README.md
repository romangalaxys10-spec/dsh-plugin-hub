# blender-bridge

Drive a live **Blender Lab** MCP bridge from DeepSeek Harness.

## Tools

- **blender_execute** — run a Python snippet in the open Blender session. Strict JSON result.
- **blender_status** — probe the bridge (port open? Blender version?).

## How it talks

TCP to 127.0.0.1:9876. Null-byte-delimited JSON.

## Config

- host: 127.0.0.1
- port: 9876
- timeoutMs: 300000 (EEVEE renders are slow; Cycles slower)

## Requirements

- Blender running with the Lab MCP add-on listening on 9876.
- Blender 5.x: read_factory_settings is blocked. Use read_homefile(use_empty=True, use_factory_startup=True).
- light .color wants RGB (3-tuple), not RGBA.
- action.fcurves was removed in 5.x. Default Bezier interpolation is fine.

## Install

Copy blender-bridge.mjs to ~/.dsh/profiles/web/plugins/ and add the block from sample/cordis.patch.example.yml. Restart DSH.

## QA

- Syntax OK
- Exports name / apply / Config
- Runtime: bridge is down unless Blender is open (expected). blender_status returns reachable=false.
