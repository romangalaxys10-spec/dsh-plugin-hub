# media-tools

Local **Kokoro TTS** + **ffmpeg** mux.

## Tools

- **kokoro_speech** — 24 kHz mono WAV. Optional Apple-ad VO chain (warm low-mids, presence, -3 dB shelf, tanh comp, -3 dBFS).
- **video_mux** — mux video + voice-over into mp4 with explicit stream mapping. Returns out, durationS, audioPeakDb, silent. silent=true means the audio track is dead.

## Config

- python: ~/.venvs/kokoro311/bin/python3
- ffmpeg: ~/.local/bin/ffmpeg
- ffprobe: ~/.local/bin/ffprobe
- defaultVoice: am_michael

Voices: am_michael, am_fenrir, af_heart, af_bella.

## Requirements

- macOS / Apple silicon recommended.
- Kokoro-82M in the venv above (zero network).
- ffmpeg + ffprobe at the paths above (or on PATH).

## Install

Copy media-tools.mjs to ~/.dsh/profiles/web/plugins/ and add the block from sample/cordis.patch.example.yml. Restart DSH.

## QA

- Syntax OK
- Exports name / apply / Config
- Runtime: kokoro import OK; ffmpeg 7.0 at ~/.local/bin/ffmpeg
