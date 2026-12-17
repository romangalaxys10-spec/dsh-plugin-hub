// Best-effort native desktop actions without the Electron app.
// Primary live path remains the Open Skydive desktop bridge.
// macOS uses Quartz via python3 when available; Linux uses xdotool; Windows uses PowerShell SendInput.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { toPoint } from './actions.mjs'

const exec = promisify(execFile)

const KEY_MAP_WIN = {
  enter: '{ENTER}',
  tab: '{TAB}',
  space: '{SPACE}',
  escape: '{ESC}',
  backspace: '{BS}',
  delete: '{DEL}',
  left: '{LEFT}',
  right: '{RIGHT}',
  up: '{UP}',
  down: '{DOWN}',
  home: '{HOME}',
  end: '{END}',
  pageup: '{PGUP}',
  pagedown: '{PGDN}',
}

async function pythonQuartz() {
  const code = 'import Quartz; print("ok")'
  await exec('python3', ['-c', code], { timeout: 3000 })
}

async function macClick(x, y, button = 'left', clicks = 1) {
  const script = `
import Quartz, time
def click(x, y, button, clicks):
    t = {'left': Quartz.kCGMouseButtonLeft, 'right': Quartz.kCGMouseButtonRight}[button]
    for _ in range(clicks):
        for down in (True, False):
            e = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown if down else Quartz.kCGEventLeftMouseUp, (x, y), t)
            if button == 'right':
                e = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventRightMouseDown if down else Quartz.kCGEventRightMouseUp, (x, y), t)
            Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
            time.sleep(0.04)
click(${x}, ${y}, '${button}', ${clicks})
`
  await exec('python3', ['-c', script], { timeout: 5000 })
}

async function macMove(x, y) {
  await exec(
    'python3',
    ['-c', `import Quartz; e=Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventMouseMoved, (${x}, ${y}), Quartz.kCGMouseButtonLeft); Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)`],
    { timeout: 3000 },
  )
}

async function macDrag(x1, y1, x2, y2) {
  await exec(
    'python3',
    [
      '-c',
      `import Quartz, time
def drag(x1,y1,x2,y2):
    Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, (x1,y1), Quartz.kCGMouseButtonLeft)
    e = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, (x1,y1), Quartz.kCGMouseButtonLeft)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
    steps = 24
    for i in range(1, steps+1):
        u = i/steps
        x = x1 + (x2-x1)*u
        y = y1 + (y2-y1)*u
        m = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDragged, (x,y), Quartz.kCGMouseButtonLeft)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, m)
        time.sleep(0.012)
    u = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseUp, (x2,y2), Quartz.kCGMouseButtonLeft)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, u)
drag(${x1},${y1},${x2},${y2})`,
    ],
    { timeout: 8000 },
  )
}

async function macScroll(dy, x, y) {
  const wheel = dy > 0 ? -1 : 1
  const amount = Math.min(40, Math.ceil(Math.abs(dy) / 12))
  await exec(
    'python3',
    [
      '-c',
      `import Quartz
for _ in range(${amount}):
    e = Quartz.CGEventCreateScrollEvent(None, Quartz.kCGScrollEventUnitLine, ${wheel}, 0)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)`,
    ],
    { timeout: 4000 },
  )
}

async function macKey(key) {
  // Use key codes matching Skydive macos.mjs where possible.
  const codes = {
    enter: 36, tab: 48, space: 49, escape: 53, backspace: 51, delete: 117,
    home: 115, pageup: 116, end: 119, pagedown: 121, left: 123, right: 124, down: 125, up: 126,
  }
  const flags = {
    'primary+a': 0, 'primary+c': 0, 'primary+z': 0, 'primary+shift+z': 0,
    'primary+f': 0, 'primary+b': 0, 'primary+i': 0, 'primary+u': 0,
    'primary+s': 0, 'primary+l': 0, 'primary+t': 0, 'primary+shift+t': 0,
    'primary+n': 0, 'primary+tab': 0, 'primary+shift+tab': 0,
  }
  let script
  if (key.startsWith('primary+')) {
    const rest = key.replace('primary+', '')
    const shift = rest.startsWith('shift+') ? rest.replace('shift+', '') : null
    const target = shift ?? rest
    const map = { a: 0, s: 1, f: 3, z: 6, c: 8, b: 11, t: 17, i: 34, u: 32, l: 37, n: 45 }
    const code = map[target]
    if (code === undefined) throw Error(`Unsupported key: ${key}`)
    script = `
import Quartz, time
def key(code, shift):
    for down in (True, False):
        e = Quartz.CGEventCreateKeyboardEvent(None, code, down)
        flags = Quartz.kCGEventFlagMaskCommand
        if shift:
            flags |= Quartz.kCGEventFlagMaskShift
        Quartz.CGEventSetFlags(e, flags)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
        time.sleep(0.03)
key(${code}, ${shift ? 'True' : 'False'})
`
  } else {
    const code = codes[key]
    if (code === undefined) throw Error(`Unsupported key: ${key}`)
    script = `
import Quartz, time
def key(code):
    for down in (True, False):
        e = Quartz.CGEventCreateKeyboardEvent(None, code, down)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
        time.sleep(0.03)
key(${code})
`
  }
  await exec('python3', ['-c', script], { timeout: 4000 })
}

async function macType(text) {
  const escaped = JSON.stringify(text)
  await exec(
    'python3',
    [
      '-c',
      `import Quartz, time
text = ${escaped}
for ch in text:
    e = Quartz.CGEventCreateKeyboardEvent(None, 0, True)
    Quartz.CGEventKeyboardSetUnicodeString(e, len(ch.encode('utf-16-le'))//2, ch)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
    time.sleep(0.012)`,
    ],
    { timeout: 15000 },
  )
}

async function linuxAct(action, bounds) {
  const args = []
  const p = action.x != null && bounds ? toPoint(action, bounds) : null
  switch (action.name) {
    case 'move':
      if (!p) throw Error('move needs x/y')
      args.push('mousemove', String(p.x), String(p.y))
      break
    case 'click':
      if (!p) throw Error('click needs x/y')
      args.push('mousemove', String(p.x), String(p.y), 'click', '1')
      break
    case 'doubleClick':
      if (!p) throw Error('doubleClick needs x/y')
      args.push('mousemove', String(p.x), String(p.y), 'click', '--repeat', '2', '1')
      break
    case 'rightClick':
      if (!p) throw Error('rightClick needs x/y')
      args.push('mousemove', String(p.x), String(p.y), 'click', '3')
      break
    case 'drag':
      if (!p) throw Error('drag needs x/y')
      args.push('mousemove', String(p.x), String(p.y), 'mousedown', '1', 'mousemove', String(action.x2 != null && bounds ? toPoint({ x: action.x2, y: action.y2 }, bounds).x : p.x), String(action.y2 != null && bounds ? toPoint({ x: action.x2, y: action.y2 }, bounds).y : p.y), 'mouseup', '1')
      break
    case 'scroll':
      args.push('click', action.dy > 0 ? '5' : '4')
      break
    case 'type':
      args.push('type', '--delay', '12', action.text)
      break
    case 'key':
      args.push('key', action.key.replace('primary+', 'ctrl+'))
      break
    default:
      throw Error(`xdotool does not support ${action.name}`)
  }
  await exec('xdotool', args, { timeout: 8000 })
}

function screenBoundsFromEnv(env) {
  // Caller supplies physical bounds; normalized 0..1000 map onto this rect.
  if (!env) return null
  const { x, y, width, height } = env
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  return { x, y, width, height }
}

export async function nativeAct(actions, { bounds, signal } = {}) {
  const rect = screenBoundsFromEnv(bounds)
  const platform = process.platform
  for (const a of actions) {
    signal?.throwIfAborted()
    if (['wait', 'done', 'mark', 'arrow', 'draw', 'clear'].includes(a.name)) continue
    if (platform === 'darwin') {
      await pythonQuartz().catch(() => {
        throw Error('macOS live control needs python3 with Quartz (pyobjc). Prefer the Open Skydive desktop bridge.')
      })
      const p = a.x != null && rect ? toPoint(a, rect) : null
      switch (a.name) {
        case 'move':
          if (!p) throw Error('move needs x/y')
          await macMove(p.x, p.y)
          break
        case 'click':
          if (!p) throw Error('click needs x/y')
          await macClick(p.x, p.y, 'left', 1)
          break
        case 'doubleClick':
          if (!p) throw Error('doubleClick needs x/y')
          await macClick(p.x, p.y, 'left', 2)
          break
        case 'rightClick':
          if (!p) throw Error('rightClick needs x/y')
          await macClick(p.x, p.y, 'right', 1)
          break
        case 'drag': {
          if (!p || a.x2 == null) throw Error('drag needs x/y/x2/y2')
          const q = toPoint({ x: a.x2, y: a.y2 }, rect)
          await macDrag(p.x, p.y, q.x, q.y)
          break
        }
        case 'scroll': {
          const at = p ?? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
          await macScroll(a.dy, at.x, at.y)
          break
        }
        case 'type':
          await macType(a.text)
          break
        case 'key':
          await macKey(a.key)
          break
        default:
          throw Error(`macOS driver does not support ${a.name}`)
      }
    } else if (platform === 'linux') {
      await linuxAct(a, rect)
    } else if (platform === 'win32') {
      // Bounded PowerShell SendInput fallback for click/move/type/key.
      const p = a.x != null && rect ? toPoint(a, rect) : null
      if (a.name === 'type') {
        await exec('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${a.text.replace(/'/g, "''")}')`], { timeout: 8000, signal })
      } else if (a.name === 'key') {
        const k = KEY_MAP_WIN[a.key] ?? a.key
        await exec('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${k}')`], { timeout: 5000, signal })
      } else if (p && ['click', 'doubleClick', 'rightClick', 'move'].includes(a.name)) {
        const button = a.name === 'rightClick' ? 'RIGHT' : 'LEFT'
        const clicks = a.name === 'doubleClick' ? 2 : 1
        await exec(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${p.x}, ${p.y}); ` +
              Array.from({ length: clicks }, () => `[System.Windows.Forms.SendKeys]::SendWait('{${button}}')`).join('; '),
          ],
          { timeout: 5000, signal },
        )
      } else {
        throw Error(`Windows native driver does not support ${a.name} without the desktop bridge`)
      }
    } else {
      throw Error(`Unsupported platform for native control: ${platform}`)
    }
  }
  return { driver: 'native', platform, count: actions.filter((a) => !['wait', 'done'].includes(a.name)).length }
}

export async function detectScreenBounds() {
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await exec(
        'python3',
        ['-c', 'import Quartz; f=Quartz.CGDisplayBounds(Quartz.CGMainDisplayID()); print(int(f.origin.x), int(f.origin.y), int(f.size.width), int(f.size.height))'],
        { timeout: 3000 },
      )
      const [x, y, width, height] = stdout.trim().split(/\s+/).map(Number)
      if ([x, y, width, height].every(Number.isFinite) && width > 0) return { x, y, width, height }
    } catch {}
    try {
      const { stdout } = await exec('osascript', ['-e', 'tell application "System Events" to get {position, size} of first desktop'], { timeout: 3000 })
      const nums = stdout.split(',').map((s) => Number(s.trim()))
      if (nums.length === 4 && nums.every(Number.isFinite)) return { x: nums[0], y: nums[1], width: nums[2], height: nums[3] }
    } catch {}
    return null
  }
  if (process.platform === 'linux' && process.env.DISPLAY) {
    try {
      const { stdout } = await exec('xdotool', ['getdisplaygeometry'], { timeout: 2000 })
      const [width, height] = stdout.trim().split(/\s+/).map(Number)
      if (width > 0) return { x: 0, y: 0, width, height }
    } catch {}
  }
  if (process.platform === 'win32') {
    try {
      const { stdout } = await exec('powershell', ['-NoProfile', '-Command', '[System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size.Width; [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size.Height'], { timeout: 3000 })
      const [width, height] = stdout.trim().split(/\r?\n/).map(Number)
      if (width > 0) return { x: 0, y: 0, width, height }
    } catch {}
  }
  return null
}
