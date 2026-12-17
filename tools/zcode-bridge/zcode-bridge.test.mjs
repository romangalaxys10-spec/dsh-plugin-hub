// Standalone smoke test for zcode-bridge conversion (no DSH write).
import { openZcodeDb, listProjects, listSessions, getZcodeSession, loadSessionMessages, convertZcodeSession, renderTranscript } from './zcode-bridge.mjs'
import { validateSessionLog, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'

const dbPath = '~/.zcode/cli/db/db.sqlite'
const db = openZcodeDb(dbPath)

const projects = listProjects(db, dbPath)
console.log('projects', projects.length)
console.log('top 5:', projects.slice(0, 5).map(p => `${p.directory} (${p.sessions})`).join(' | '))

const sessions = listSessions(db, dbPath, { limit: 8 })
console.log('\nrecent sessions:')
for (const s of sessions) {
  console.log(`  ${s.id} | ${s.title} | ${s.messageCount} msgs | ${s.directory}`)
}

// Convert the smallest few interactive sessions and validate each log.
const candidates = listSessions(db, dbPath, { limit: 40, includeSubagents: false })
  .filter(s => s.messageCount > 2 && s.messageCount < 40)
  .slice(0, 6)

console.log('\nconverting', candidates.length, 'small sessions...')
let ok = 0
let fail = 0
for (const row of candidates) {
  try {
    const full = getZcodeSession(db, dbPath, row.id)
    const loaded = loadSessionMessages(db, dbPath, row.id)
    const conversion = convertZcodeSession(
      { session: full, messages: loaded.messages },
      { createId: () => crypto.randomUUID() },
    )
    const header = {
      version: SESSION_FORMAT_VERSION,
      id: brandString('test-' + row.id),
      createdAt: conversion.createdAt,
      cwd: full.directory ?? '/tmp',
      isSeeded: false,
    }
    validateSessionLog(header, conversion.events)
    const { transcript } = renderTranscript({ session: full, messages: loaded.messages }, { maxChars: 2000 })
    console.log(`OK ${row.id} turns=${conversion.turns.length} events=${conversion.events.length} title=${JSON.stringify(conversion.title)} transcript=${transcript.length}c`)
    ok++
  } catch (error) {
    console.error(`FAIL ${row.id}: ${error.message}`)
    fail++
  }
}

// Also convert one large recent session (truncate messages).
const big = sessions[0]
if (big) {
  const full = getZcodeSession(db, dbPath, big.id)
  const loaded = loadSessionMessages(db, dbPath, big.id)
  const conversion = convertZcodeSession(
    { session: full, messages: loaded.messages },
    { createId: () => crypto.randomUUID(), maxMessages: 80 },
  )
  const header = {
    version: SESSION_FORMAT_VERSION,
    id: brandString('test-big'),
    createdAt: conversion.createdAt,
    cwd: full.directory ?? '/tmp',
    isSeeded: false,
  }
  validateSessionLog(header, conversion.events)
  console.log(`OK big ${big.id} msgs=${loaded.messages.length} turns=${conversion.turns.length} events=${conversion.events.length}`)
  ok++
}

db.close()
console.log(`\nresult ok=${ok} fail=${fail}`)
if (fail > 0) process.exit(1)
