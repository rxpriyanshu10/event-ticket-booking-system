// Run locally from the original workspace. Never print transcript contents.
import { readFileSync, readdirSync, writeFileSync, existsSync, lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { parseEnv } from 'node:util'

const mode = process.argv[2]
if (!['--sync', '--check'].includes(mode)) throw Error('Choose --sync or --check')
const here = fileURLToPath(new URL('.', import.meta.url))
const native = join(homedir(), '.codex', 'sessions')
const primary = '01a26b22-e76d-7bf2-80a5-83da8e876524'
const paths = readdirSync(native, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name.endsWith('.jsonl'))
  .map(entry => join(entry.parentPath, entry.name))
const rootPath = paths.find(path => path.endsWith(primary + '.jsonl'))
if (!rootPath) throw Error('Original assessment session unavailable')

function metadata(path) {
  const first = readFileSync(path, 'utf8').split('\n', 1)[0]
  const record = JSON.parse(first)
  if (record.type !== 'session_meta') throw Error('Unexpected metadata')
  return record.payload
}
const root = metadata(rootPath)
const sources = []
for (const path of paths) {
  const info = metadata(path)
  if (info.cwd !== root.cwd) continue
  if (info.id !== primary && info.session_id !== primary && info.parent_thread_id !== primary) {
    throw Error('Another workspace session needs manual classification: ' + basename(path))
  }
  sources.push(path)
}

const envPath = join(here, '..', 'backend', '.env')
const env = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {}
const secrets = [env.JWT_SECRET, ...[env.DATABASE_URL, env.TEST_DATABASE_URL]
  .filter(Boolean).map(url => new URL(url).password)].filter(Boolean)
const localUser = basename(homedir())
const escape = value => value.replace(/[.*+?^$()|[\]\\]/g, '\\$&')

// Substitute only privacy spans in the original UTF-8 text. Do not reserialize JSON.
function redact(raw, info) {
  let result = raw
  for (const id of [info.creator_user_id, info.creator_account_id]) {
    if (id) result = result.replaceAll(id, '[account]')
  }
  for (const secret of secrets) {
    if (secret.length < 12) throw Error('Review short local credentials manually')
    result = result.replaceAll(secret, '[credential]')
  }
  return result
    .replace(/"fingerprint":"[0-9a-f]{64}"/gi, '"fingerprint":"[personal-id]"')
    .replace(/postgres(?:ql)?:\/\/[^@\s"\\]{1,120}:[^@\s"\\]{1,160}@/gi, 'postgresql://[credential]@')
    .replace(/[\w.+-]{1,76}@[\w.-]{1,90}\.[a-z]{2,15}\b/gi, address =>
      /@example\.(test|com|org|net)$|^AI@users\.noreply\.github\.com$/i.test(address) ? address : '[email]')
    .replace(new RegExp('[a-z]:[\\\\/]+Users[\\\\/]+' + escape(localUser), 'gi'), '[home]')
    .replace(/\b[A-Z]:[\\/]+(?:Program Files(?: \(x86\))?|Windows|Users)\b/gi, '[local-path]')
    .replace(new RegExp('(?:rx)?' + escape(localUser) + '(?:10)?', 'gi'), '[user]')
}

const expected = new Set()
for (const path of sources.sort()) {
  const name = basename(path)
  const target = join(here, name)
  expected.add(name)
  const bytes = readFileSync(path)
  const raw = bytes.toString('utf8')
  if (!Buffer.from(raw).equals(bytes) || !raw.endsWith('\n')) throw Error('Incomplete record. Retry after logging stops.')
  const safe = redact(raw, metadata(path))
  const lines = safe.split('\n')
  if (lines.length !== raw.split('\n').length) throw Error('Record count changed')
  for (const line of lines.slice(0, -1)) {
    try { JSON.parse(line) } catch { throw Error('Invalid JSONL in ' + name) }
  }
  if (secrets.some(value => safe.includes(value)) || /-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[\w-]+\.[\w-]+\.[\w-]+/.test(safe))
    throw Error('Private value detected. Stop for review.')
  if (existsSync(target) && !lstatSync(target).isFile()) throw Error('Unsafe output path')
  if (mode === '--sync') {
    if (existsSync(target) && !safe.startsWith(readFileSync(target, 'utf8')))
      throw Error('Existing snapshot diverged. Review before replacing it.')
    writeFileSync(target, safe, { mode: 0o600 })
  }
  if (!existsSync(target) || !readFileSync(target).equals(Buffer.from(safe)))
    throw Error('Missing or stale snapshot: ' + name)
  if (mode === '--check' && !readFileSync(path).equals(bytes))
    throw Error('Session grew during check. Close the session and sync again.')
  console.log(name, lines.length - 1, 'records', createHash('sha256').update(safe).digest('hex'))
}
for (const file of readdirSync(here)) {
  if (file.startsWith('rollout-') && file.endsWith('.jsonl') && !expected.has(file))
    throw Error('Unexpected session export. Review before submission.')
}
