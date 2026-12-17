// dsh media plugin — local Kokoro TTS + ffmpeg tools for the harness.
//
// Tools:
//   kokoro_speech — synthesize narration to a 24 kHz mono WAV with the local
//                   Kokoro-82M pipeline (~/.venvs/kokoro311, zero network).
//                   postChain=true adds the Apple-ad-style VO chain
//                   (warm low-mids + presence + −3 dB shelf + tanh comp + −3 dBFS).
//   video_mux     — mux encoded video + voice-over into a final mp4 with EXPLICIT
//                   stream mapping (the silent-mux trap: ffmpeg's default picker
//                   takes the video source's empty audio track). Returns
//                   { out, durationS, audioPeakDb, silent } — silent=true means
//                   volumedetect saw -91 dB, i.e. the audio track is dead.
//
// Config:
//   python?: string       default ~/.venvs/kokoro311/bin/python3
//   ffmpeg?: string      default ~/.local/bin/ffmpeg
//   ffprobe?: string     default ~/.local/bin/ffprobe
//   defaultVoice?: string default am_michael (warm American male)
//
// Install in a profile patch:
//   - insert:
//       - id: media-tools
//         name: '~/.dsh/improve/media-tools.mjs'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

const SYNTH_SCRIPT = `
import sys, json
import numpy as np, soundfile as sf
from kokoro import KPipeline

job = json.load(open(sys.argv[1]))
text = job["text"]
voice = job["voice"]
speed = job["speed"]
post = job["postChain"]

pipe = KPipeline(lang_code="a")
audio = np.concatenate([a for _, _, a in pipe(text, voice=voice, speed=speed)])
audio = audio.astype("float32")

if post:
    fs = 24000
    X = np.fft.rfft(audio)
    om = 2 * np.pi * np.fft.rfftfreq(len(audio), 1 / fs)
    # warm low-mids +2 dB @ 200 Hz; presence +1.5 dB @ 3 kHz; -3 dB shelf > 8 kHz
    def amp(f, g_db):
        g = 10 ** (g_db / 20.0)
        return g + (1 - g) * np.exp(-om / (2 * np.pi * f))
    X = X * amp(200, 2) * amp(3000, 1.5)
    high = om > 2 * np.pi * 8000
    X[high] *= 10 ** (-3 / 20.0)
    audio = np.fft.irfft(X, n=len(audio))
    audio = np.tanh(1.8 * audio) / np.tanh(1.8)
    peak = np.abs(audio).max()
    if peak > 0:
        audio = 0.707 * audio / peak  # -3 dBFS

sf.write(job["out"], audio, 24000)
print(f"{len(audio) / 24000:.3f}")
`

export const name = 'media-tools'
export const inject = ['tools']

export const Config = z.object({
  python: z.string().default(join(os.homedir(), '.venvs/kokoro311/bin/python3')),
  ffmpeg: z.string().default(join(os.homedir(), '.local/bin/ffmpeg')),
  ffprobe: z.string().default(join(os.homedir(), '.local/bin/ffprobe')),
  defaultVoice: z.string().default('am_michael'),
})

export function apply(ctx, config) {
  const py = config.python ?? join(os.homedir(), '.venvs/kokoro311/bin/python3')
  const ffmpeg = config.ffmpeg ?? join(os.homedir(), '.local/bin/ffmpeg')
  const ffprobe = config.ffprobe ?? join(os.homedir(), '.local/bin/ffprobe')
  const defaultVoice = config.defaultVoice ?? 'am_michael'

  ctx.tools.register(
    defineTool({
      name: 'kokoro_speech',
      description:
        'Synthesize professional narration to a WAV file (24 kHz mono) with local Kokoro TTS. Use for movie/video voice-over. postChain=true applies the Apple-ad-style VO chain (warm low-mids, presence, shelf, compression, −3 dBFS) so it sounds like pro narration. Returns { out, seconds, voice }.',
      parameters: {
        text: { type: 'string', required: true, description: 'Text to speak. Write brand names phonetically where pronunciation matters ("BACKR" as "backer").' },
        out: { type: 'string', required: true, description: 'Absolute output .wav path' },
        voice: { type: 'string', description: `Kokoro voice name; default ${defaultVoice}. Alternatives: am_fenrir, af_heart, af_bella` },
        speed: { type: 'number', description: 'Pace multiplier; 0.9 = confident product-film pace' },
        postChain: { type: 'boolean', description: 'Apply the professional-VO post chain (default false = raw voice)' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { out: { type: 'string' }, seconds: { type: 'number' }, voice: { type: 'string' } },
        },
        render: (_a, v) => [{ type: 'text', text: `Wrote ${v.out} (${v.seconds}s, voice ${v.voice})` }],
      },
      async execute(args) {
        const voice = args.voice ?? defaultVoice
        const speed = args.speed ?? 0.9
        const workdir = mkdtempSync(join(tmpdir(), 'kokoro-'))
        const job = join(workdir, 'job.json')
        const script = join(workdir, 'synth.py')
        writeFileSync(job, JSON.stringify({ text: args.text, voice, speed, out: args.out, postChain: !!args.postChain }))
        writeFileSync(script, SYNTH_SCRIPT)
        mkdirSync(dirname(args.out), { recursive: true })
        const stdout = execFileSync(py, [script, job], { timeout: 300000, maxBuffer: 1 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
        return { out: args.out, seconds: parseFloat(stdout.trim()) || 0, voice }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'video_mux',
      description:
        'Mux a video file and a voice-over audio file into a final mp4 with explicit stream mapping (-map 0:v:0 -map 1:a:0, aac 160k 48 kHz, +faststart). Returns { out, durationS, audioPeakDb, silent } — silent=true means the muxed audio track is dead; re-check the source files before shipping.',
      parameters: {
        video: { type: 'string', required: true, description: 'Absolute path to the (silent or not) video input' },
        audio: { type: 'string', required: true, description: 'Absolute path to the voice-over/bed WAV' },
        out: { type: 'string', required: true, description: 'Absolute output .mp4 path' },
        reencodeVideo: { type: 'boolean', description: 'Transcode video (libx264 crf18) instead of stream-copy; use when the source is not h264' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            out: { type: 'string' },
            durationS: { type: 'number' },
            audioPeakDb: { type: 'number' },
            silent: { type: 'boolean' },
          },
        },
        render: (_a, v) => [
          {
            type: 'text',
            text: `Wrote ${v.out} (${v.durationS}s, audio peak ${v.audioPeakDb} dB${v.silent ? ' — track is SILENT' : ''})`,
          },
        ],
      },
      async execute(args) {
        const vcodec = args.reencodeVideo ? '-c:v libx264 -crf 18 -preset medium' : '-c:v copy'
        execFileSync(
          ffmpeg,
          [
            '-y', '-hide_banner', '-loglevel', 'error',
            '-i', args.video, '-i', args.audio,
            '-map', '0:v:0', '-map', '1:a:0',
            ...vcodec.split(' '),
            '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
            '-movflags', '+faststart',
            args.out,
          ],
          { timeout: 600000, maxBuffer: 1 << 20 },
        )
        const probe = JSON.parse(
          execFileSync('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', args.out], {
            timeout: 60000,
            maxBuffer: 1 << 20,
          }).toString(),
        )
        const durationS = Number(probe.format.duration ?? 0)
        let audioPeakDb = -91
        try {
          const vol = execFileSync(ffmpeg, ['-hide_banner', '-i', args.out, '-af', 'volumedetect', '-f', 'null', '-'], {
            timeout: 300000,
            maxBuffer: 1 << 20,
            stdio: ['ignore', 'pipe', 'pipe'],
          }).toString()
          const m = /peak level:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/.exec(vol)
          if (m) audioPeakDb = Number(m[1])
        } catch {
          /* peak probe is diagnostic only */
        }
        return { out: args.out, durationS, audioPeakDb, silent: audioPeakDb < -80 }
      },
    }),
  )

  ctx.logger?.info?.(`media-tools: kokoro=${py} ffmpeg=${ffmpeg} voice=${defaultVoice}`)
}
