// Compile the actual relay without the desktop command macros or WebView.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NetManager } from '../packages/runtime/src/net.ts'

test('embedded Rust relay handles real joins, RPCs and disconnects', async () => {
  const cwd = resolve('dist/lan-smoke')
  await mkdir(cwd + '/src', { recursive: true })
  const source = await readFile('apps/editor-desktop/src-tauri/src/lan.rs', 'utf8')
  await writeFile(cwd + '/Cargo.toml', '[package]\nname="lan-smoke"\nversion="0.1.0"\nedition="2021"\n[dependencies]\nserde_json="1"\n')
  await writeFile(cwd + '/src/main.rs', source.replace('use tauri::command;', '').replaceAll('#[command]', '') + `
fn main() {
    println!("{}", lan_start_server(Some(0), Some("lab".into()), Some("Line\\nTwo".into())).unwrap());
    println!("{}", lan_start_server(Some(0), None, None).unwrap());
    let _ = std::io::stdin().read_line(&mut String::new());
    assert!(lan_stop_server().unwrap());
}
`)
  execFileSync('cargo', ['build', '--quiet'], { cwd, stdio: 'inherit' })
  const child = spawn(resolve(cwd, 'target/debug/lan-smoke' + (process.platform === 'win32' ? '.exe' : '')),
    [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  globalThis.window = globalThis
  const a = new NetManager(), b = new NetManager()
  try {
    const server = JSON.parse((await lines.next()).value)
    assert.equal(server.started, true)
    assert.equal(server.gameName, 'Line\nTwo')
    assert.equal(JSON.parse((await lines.next()).value).started, false)
    const opts = { url: 'ws://127.0.0.1:' + server.port, mode: 'client-server-ws', room: 'lab' }
    assert.ok(await a.connect(opts))
    assert.ok(await b.connect(opts))
    const result = []
    a.onRpc('hello', (payload, sender) => result.push([payload, sender]))
    b.rpc('hello', 7, a.peerId)
    for (let i = 0; i < 100 && !result.length; i++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(result, [[7, b.peerId]])
    b.disconnect()
    for (let i = 0; i < 100 && a.getPeers().length !== 1; i++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(a.getPeers().length, 1)
    assert.ok(a.connected)
  } finally {
    a.disconnect()
    b.disconnect()
    child.stdin.end('\n')
    assert.equal(await exit, 0)
  }
})
