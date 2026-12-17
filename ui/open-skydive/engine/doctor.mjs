// Environment doctor. Ported from Open Skydive desktop/doctor.mjs, without Electron systemPreferences.
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export const MAC_SETTINGS_URLS = Object.freeze({
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
})

export const modelName = 'sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05'
export const voiceHome = join(homedir(), '.cache', 'open-skydive')
export const defaultModel = join(voiceHome, modelName)

export function modelFiles(dir = defaultModel) {
  if (!existsSync(dir)) return
  const names = readdirSync(dir)
  const files = { tokens: join(dir, 'tokens.txt') }
  for (const component of ['encoder', 'decoder', 'joiner']) {
    const match = names.find((s) => s.startsWith(component) && s.endsWith('.onnx'))
    if (!match) return
    files[component] = join(dir, match)
  }
  if (existsSync(files.tokens)) return files
}

function checkNode(version = process.versions.node) {
  const [major, minor] = String(version).split('.').map(Number)
  const ok = major > 22 || (major === 22 && minor >= 12)
  return {
    id: 'node',
    label: 'Node.js',
    status: ok ? 'ok' : 'missing',
    detail: `v${version}`,
    fix: ok ? '' : 'Install Node.js 22.12 or newer.',
  }
}

async function checkTesseract(execFn, env) {
  try {
    const { stdout } = await execFn('tesseract', ['--list-langs'], {
      timeout: 3000,
      windowsHide: true,
      env: { PATH: env.PATH, LD_LIBRARY_PATH: env.LD_LIBRARY_PATH, TESSDATA_PREFIX: env.TESSDATA_PREFIX },
    })
    const langs = String(stdout)
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('List of available'))
    const hasEng = langs.includes('eng')
    const hasZh = langs.includes('chi_sim')
    return {
      id: 'tesseract',
      label: 'Local OCR (Tesseract)',
      status: hasEng ? 'ok' : 'warn',
      detail: langs.length ? `langs: ${langs.slice(0, 6).join(', ')}${langs.length > 6 ? '…' : ''}` : 'installed',
      fix: hasEng
        ? hasZh
          ? ''
          : 'Optional: install chi_sim and set ocrLang=eng+chi_sim for Chinese OCR.'
        : 'Install the English Tesseract language pack (eng).',
    }
  } catch {
    return {
      id: 'tesseract',
      label: 'Local OCR (Tesseract)',
      status: 'warn',
      detail: 'not found on PATH (optional)',
      fix: 'Install Tesseract for quoted label clicks and text-only OCR mode.',
    }
  }
}

function checkPlatformPermissions(platform, env) {
  if (platform === 'darwin') {
    return [
      {
        id: 'accessibility',
        label: 'macOS Accessibility',
        status: 'warn',
        detail: 'check System Settings',
        fix: 'Enable the host app (and Open Skydive if used) in System Settings → Privacy & Security → Accessibility.',
        settingsUrl: MAC_SETTINGS_URLS.accessibility,
      },
      {
        id: 'screen',
        label: 'macOS Screen Recording',
        status: 'warn',
        detail: 'check System Settings',
        fix: 'Enable Screen Recording for the host app in System Settings → Privacy & Security.',
        settingsUrl: MAC_SETTINGS_URLS.screen,
      },
      {
        id: 'microphone',
        label: 'macOS Microphone',
        status: 'warn',
        detail: 'optional for voice',
        fix: 'Optional: allow Microphone access for voice input.',
        settingsUrl: MAC_SETTINGS_URLS.microphone,
      },
    ]
  }
  if (platform === 'linux') {
    const xwayland = Boolean(env.DISPLAY) && env.XDG_SESSION_TYPE === 'wayland'
    const wayland = Boolean(env.WAYLAND_DISPLAY || env.XDG_SESSION_TYPE === 'wayland') && !env.DISPLAY
    const ok = Boolean(env.DISPLAY) && !xwayland
    return [
      {
        id: 'display',
        label: 'Linux Display',
        status: ok ? 'ok' : 'warn',
        detail: ok ? `X11 (${env.DISPLAY})` : xwayland ? 'Wayland via XWayland' : wayland ? 'Wayland only' : 'no DISPLAY set',
        fix: ok ? '' : 'Desktop control requires an X11 session; the practice canvas works on Wayland.',
      },
    ]
  }
  return [
    {
      id: 'display',
      label: 'Desktop Driver',
      status: platform === 'win32' ? 'ok' : 'warn',
      detail: platform === 'win32' ? 'Windows Win32 driver' : `unsupported (${platform})`,
      fix: '',
    },
  ]
}

export async function runDoctor({ platform = process.platform, nodeVersion = process.versions.node, env = process.env, config = null, execFn = exec } = {}) {
  const voiceReady = Boolean(modelFiles(config?.voicePath || env.SKYDIVE_ASR_DIR))
  const checks = [
    checkNode(nodeVersion),
    ...checkPlatformPermissions(platform, env),
    await checkTesseract(execFn, env),
    {
      id: 'speech',
      label: 'Offline Speech Pack',
      status: voiceReady ? 'ok' : 'warn',
      detail: voiceReady ? 'Sherpa-ONNX (Mandarin & English) ready' : 'not installed (optional)',
      fix: voiceReady ? '' : 'Install the Open Skydive speech pack (~134 MB) under ~/.cache/open-skydive, or run skydive voice-install.',
    },
    {
      id: 'bridge',
      label: 'Desktop bridge',
      status: config?.bridgeUrl ? 'ok' : 'warn',
      detail: config?.bridgeUrl ? config.bridgeUrl : 'not configured',
      fix: config?.bridgeUrl ? '' : 'Start Open Skydive with SKYDIVE_MCP_PORT and SKYDIVE_MCP_TOKEN for live annotations and approved control.',
    },
    {
      id: 'valen',
      label: 'Valen-Decision',
      status: config?.valenUrl ? 'ok' : 'warn',
      detail: config?.valenUrl ? `${config.valenModel || 'valen-2b'} @ ${config.valenUrl}` : 'disabled',
      fix: config?.valenUrl ? '' : 'Set valenUrl to the hosted or local Valen endpoint.',
    },
  ]
  const ok = checks.every((c) => c.status !== 'missing')
  return { ok, platform, checks }
}
