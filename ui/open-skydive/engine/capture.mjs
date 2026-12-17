// Native display capture. Mirrors Open Skydive desktop/mcp.mjs captureNative.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

const DARWIN_PATH = ['/usr/sbin', '/usr/bin', '/bin', '/usr/local/bin', '/opt/homebrew/bin', process.env.PATH ?? '']
  .filter(Boolean)
  .join(':')

export async function captureNative(signal) {
  const file = join(tmpdir(), `open-skydive-dsh-${randomUUID()}.jpg`)
  try {
    if (process.platform === 'darwin') {
      const env = { ...process.env, PATH: DARWIN_PATH }
      try {
        await exec('/usr/sbin/screencapture', ['-x', '-t', 'jpg', file], { signal, timeout: 10000, env })
      } catch {
        await exec('screencapture', ['-x', '-t', 'jpg', file], { signal, timeout: 10000, env })
      }
      const buf = await readFile(file)
      return `data:image/jpeg;base64,${buf.toString('base64')}`
    }
    if (process.platform === 'linux') {
      try {
        const { stdout } = await exec('import', ['-window', 'root', 'jpg:-'], {
          signal,
          timeout: 10000,
          encoding: 'buffer',
          maxBuffer: 20 * 1024 * 1024,
        })
        return `data:image/jpeg;base64,${stdout.toString('base64')}`
      } catch {
        await exec('scrot', ['-o', file], { signal, timeout: 10000 })
        const buf = await readFile(file)
        return `data:image/jpeg;base64,${buf.toString('base64')}`
      }
    }
    if (process.platform === 'win32') {
      const escaped = file.replace(/'/g, "''")
      const ps = [
        'Add-Type -AssemblyName System.Windows.Forms,System.Drawing;',
        '$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds;',
        '$bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height);',
        '$g=[System.Drawing.Graphics]::FromImage($bmp);',
        '$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size);',
        `$bmp.Save('${escaped}',[System.Drawing.Imaging.ImageFormat]::Jpeg);`,
        '$g.Dispose();$bmp.Dispose();',
      ].join(' ')
      await exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        signal,
        timeout: 10000,
      })
      const buf = await readFile(file)
      return `data:image/jpeg;base64,${buf.toString('base64')}`
    }
    throw Error(`Unsupported platform for native capture: ${process.platform}`)
  } finally {
    await unlink(file).catch(() => {})
  }
}

export function splitDataUrl(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/]+=*)$/i.exec(String(dataUrl || ''))
  if (!m) throw Error('Expected a base64 PNG, JPEG, or WebP image data URL')
  return { mimeType: m[1].toLowerCase(), data: m[2] }
}
