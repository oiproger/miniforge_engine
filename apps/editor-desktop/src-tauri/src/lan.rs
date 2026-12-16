//! Zero-dependency embedded LAN WebSocket Room Relay + WebRTC Signaling Server
//! + UDP LAN Discovery Beacon for Miniforge Engine Desktop (Tauri v2).
//! Uses the host application’s existing serde_json and Tauri dependencies.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tauri::command;

const DISCOVERY_PORT: u16 = 41234;

#[derive(Clone)]
struct LanServerInfo {
    local_ip: String,
    port: u16,
    url: String,
    room: String,
    game_name: String,
}

impl LanServerInfo {
    fn to_json(&self, started: bool) -> String {
        serde_json::json!({
            "localIp": self.local_ip, "port": self.port, "url": self.url,
            "room": self.room, "gameName": self.game_name, "started": started,
        }).to_string()
    }
}

struct ServerHandle {
    running: Arc<AtomicBool>,
    info: LanServerInfo,
}

static LAN_SERVER: OnceLock<Mutex<Option<ServerHandle>>> = OnceLock::new();

fn server_slot() -> &'static Mutex<Option<ServerHandle>> {
    LAN_SERVER.get_or_init(|| Mutex::new(None))
}

fn detect_local_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

// ---- Minimal stdlib SHA-1 & Base64 for RFC 6455 WebSocket Accept ----
fn sha1(input: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x67452301;
    let mut h1: u32 = 0xEFCDAB89;
    let mut h2: u32 = 0x98BADCFE;
    let mut h3: u32 = 0x10325476;
    let mut h4: u32 = 0xC3D2E1F0;

    let bit_len = (input.len() as u64) * 8;
    let mut msg = input.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }
    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}


// ---- Minimal stdlib SHA-256 for v3.2 room password verification ----
fn sha256_hex(input: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (input.len() as u64) * 8;
    let mut msg = input.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i*4], chunk[i*4+1], chunk[i*4+2], chunk[i*4+3]]);
        }
        for i in 16..64 {
            let s0 = w[i-15].rotate_right(7) ^ w[i-15].rotate_right(18) ^ (w[i-15] >> 3);
            let s1 = w[i-2].rotate_right(17) ^ w[i-2].rotate_right(19) ^ (w[i-2] >> 10);
            w[i] = w[i-16].wrapping_add(s0).wrapping_add(w[i-7]).wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);
            hh = g; g = f; f = e; e = d.wrapping_add(temp1);
            d = c; c = b; b = a; a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a); h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c); h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e); h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g); h[7] = h[7].wrapping_add(hh);
    }
    let mut hex = String::with_capacity(64);
    for word in h {
        hex.push_str(&format!("{:08x}", word));
    }
    hex
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

fn encode_ws_text(text: &str) -> Vec<u8> {
    let payload = text.as_bytes();
    let len = payload.len();
    let mut frame = Vec::with_capacity(len + 10);
    frame.push(0x81);
    if len < 126 {
        frame.push(len as u8);
    } else if len < 65536 {
        frame.push(126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(payload);
    frame
}

/// Parse one RFC6455 frame from a buffered TCP stream. Retains incomplete
/// frames across socket read timeouts instead of desynchronizing the stream.
fn read_ws_frame(stream: &mut TcpStream, buffer: &mut Vec<u8>) -> Result<Option<String>, ()> {
    loop {
        if buffer.len() >= 2 {
            let first = buffer[0];
            let opcode = first & 0x0f;
            if first & 0x80 == 0 || buffer[1] & 0x80 == 0 { return Err(()); }
            if !matches!(opcode, 1 | 8 | 9 | 10) { return Err(()); }
            let mut len = (buffer[1] & 0x7f) as usize;
            let mut offset = 2;
            if len == 126 {
                if buffer.len() < 4 { /* need more data */ }
                else { len = u16::from_be_bytes([buffer[2], buffer[3]]) as usize; offset = 4; }
            } else if len == 127 {
                if buffer.len() < 10 { /* need more data */ }
                else {
                    let bytes: [u8; 8] = buffer[2..10].try_into().map_err(|_| ())?;
                    let wide = u64::from_be_bytes(bytes);
                    if wide > 256 * 1024 { return Err(()); }
                    len = wide as usize;
                    offset = 10;
                }
            }
            if len > 256 * 1024 || matches!(opcode, 8 | 9 | 10) && len > 125 { return Err(()); }
            let header_ready = (buffer[1] & 0x7f) < 126 || (buffer[1] & 0x7f) == 126 && buffer.len() >= 4 || buffer.len() >= 10;
            if header_ready && buffer.len() >= offset + 4 + len {
                let mask = [buffer[offset], buffer[offset+1], buffer[offset+2], buffer[offset+3]];
                let mut bytes = buffer[offset+4..offset+4+len].to_vec();
                buffer.drain(..offset+4+len);
                for (i, byte) in bytes.iter_mut().enumerate() { *byte ^= mask[i % 4]; }
                if opcode == 8 { return Err(()); }
                if opcode == 9 {
                    let mut pong = Vec::with_capacity(bytes.len() + 2);
                    pong.extend_from_slice(&[0x8a, bytes.len() as u8]);
                    pong.extend_from_slice(&bytes);
                    let _ = stream.write_all(&pong);
                    continue;
                }
                if opcode == 10 { continue; }
                return String::from_utf8(bytes).map(Some).map_err(|_| ());
            }
        }
        if buffer.len() > 256 * 1024 + 32 { return Err(()); }
        let mut chunk = [0u8; 8192];
        match stream.read(&mut chunk) {
            Ok(0) => return Err(()),
            Ok(n) => buffer.extend_from_slice(&chunk[..n]),
            Err(ref err) if matches!(err.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock) => return Ok(None),
            Err(_) => return Err(()),
        }
    }
}

struct ClientEntry {
    socket: TcpStream,
    peer_id: String,
    room: String,
    name: String,
    joined_order: usize,
}
struct RoomMeta {
    name: String,
    game: String,
    max_players: usize,
    password_hash: String,
    public: bool,
    creator: String,
}
type ClientMap = Arc<Mutex<HashMap<usize, ClientEntry>>>;
type RoomMap = Arc<Mutex<HashMap<String, RoomMeta>>>;
fn valid_id(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b':'))
}
fn broadcast_to_room(map: &mut HashMap<usize, ClientEntry>, room: &str, message: &str, exclude: usize, to: Option<&str>) {
    let frame = encode_ws_text(message);
    for (id, peer) in map.iter_mut() {
        if *id != exclude && peer.room == room && (to.is_none() || to == Some(peer.peer_id.as_str())) {
            let _ = peer.socket.write_all(&frame);
        }
    }
}
fn send_roster(map: &mut HashMap<usize, ClientEntry>, room: &str, host_id: &str) {
    let members: Vec<serde_json::Value> = map.values().filter(|c| c.room == room).map(|c| serde_json::json!({"id": c.peer_id, "name": c.name})).collect();
    let ids: Vec<String> = map.values().filter(|c| c.room == room).map(|c| c.peer_id.clone()).collect();
    let pkt = serde_json::json!({"type":"peer-list","from":"server","room":room,"ts":0,"payload":{"peers":ids,"members":members,"hostId":host_id}}).to_string();
    broadcast_to_room(map, room, &pkt, usize::MAX, None);
}
fn remove_client(id: usize, clients: &ClientMap, rooms: &RoomMap) {
    if let Ok(mut map) = clients.lock() {
        if let Some(removed) = map.remove(&id) {
            if !removed.room.is_empty() {
                let remaining_count = map.values().filter(|c| c.room == removed.room).count();
                let mut host_id = String::new();
                if let Ok(mut rmap) = rooms.lock() {
                    if remaining_count == 0 {
                        rmap.remove(&removed.room);
                    } else if let Some(meta) = rmap.get_mut(&removed.room) {
                        if meta.creator == removed.peer_id {
                            if let Some(next_host) = map.values()
                                .filter(|c| c.room == removed.room)
                                .min_by_key(|c| c.joined_order)
                            {
                                meta.creator = next_host.peer_id.clone();
                            }
                        }
                        host_id = meta.creator.clone();
                    }
                }
                let message = serde_json::json!({"type":"leave","from":removed.peer_id,"room":removed.room,"ts":0}).to_string();
                broadcast_to_room(&mut map, &removed.room, &message, id, None);
                send_roster(&mut map, &removed.room, &host_id);
            }
        }
    }
}
fn handle_client(mut stream: TcpStream, id: usize, clients: ClientMap, rooms: RoomMap, running: Arc<AtomicBool>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let mut req_buf = Vec::<u8>::new();
    while !req_buf.windows(4).any(|w| w == b"\r\n\r\n") {
        if req_buf.len() > 8192 { return; }
        let mut chunk = [0u8; 2048];
        match stream.read(&mut chunk) { Ok(n) if n > 0 => req_buf.extend_from_slice(&chunk[..n]), _ => return }
    }
    let end = match req_buf.windows(4).position(|w| w == b"\r\n\r\n") { Some(n) => n + 4, None => return };
    let request = String::from_utf8_lossy(&req_buf[..end]);
    if !request.starts_with("GET ") || !request.to_ascii_lowercase().contains("upgrade: websocket") { return; }
    let key = request.lines().find_map(|line| {
        let (name, value) = line.split_once(':')?;
        if name.eq_ignore_ascii_case("Sec-WebSocket-Key") { Some(value.trim().to_string()) } else { None }
    });
    let Some(ws_key) = key else { return };
    if ws_key.len() != 24 || !ws_key.ends_with("==") { return; }
    let accept = base64_encode(&sha1(format!("{}258EAFA5-E914-47DA-95CA-C5AB0DC85B11", ws_key).as_bytes()));
    let response = format!("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n", accept);
    if stream.write_all(response.as_bytes()).is_err() { return; }
    if let Ok(cloned) = stream.try_clone() {
        let _ = cloned.set_write_timeout(Some(Duration::from_millis(300)));
        if let Ok(mut map) = clients.lock() {
            map.insert(id, ClientEntry { socket: cloned, peer_id: String::new(), room: String::new(), name: String::new(), joined_order: id });
        }
    }
    let mut frame_buffer = req_buf[end..].to_vec();
    let _ = stream.set_read_timeout(Some(Duration::from_millis(350)));
    let mut rate_started = std::time::Instant::now();
    let mut rate_count = 0u32;
    while running.load(Ordering::Relaxed) {
        let msg = match read_ws_frame(&mut stream, &mut frame_buffer) {
            Ok(Some(msg)) => msg,
            Ok(None) => continue,
            Err(_) => break,
        };
        if rate_started.elapsed() >= Duration::from_secs(1) { rate_started = std::time::Instant::now(); rate_count = 0; }
        rate_count += 1;
        if rate_count > 180 { break; }
        let Ok(pkt) = serde_json::from_str::<serde_json::Value>(&msg) else { break };
        let Some(ty) = pkt.get("type").and_then(|v| v.as_str()) else { break };
        let from = pkt.get("from").and_then(|v| v.as_str()).unwrap_or("");
        let room = pkt.get("room").and_then(|v| v.as_str()).unwrap_or("");
        if let Ok(mut map) = clients.lock() {
            if ty == "list-rooms" {
                let mut list: Vec<serde_json::Value> = Vec::new();
                if let Ok(rmap) = rooms.lock() {
                    for (rkey, meta) in rmap.iter() {
                        if !meta.public { continue; }
                        let count = map.values().filter(|c| c.room == *rkey).count();
                        if count == 0 { continue; }
                        list.push(serde_json::json!({
                            "room": rkey,
                            "name": meta.name,
                            "game": meta.game,
                            "players": count,
                            "maxPlayers": meta.max_players,
                            "hasPassword": !meta.password_hash.is_empty(),
                        }));
                    }
                }
                let resp = serde_json::json!({"type":"room-list","from":"server","room":"","ts":0,"payload":{"rooms":list}}).to_string();
                let _ = stream.write_all(&encode_ws_text(&resp));
                continue;
            }
            if ty == "join" {
                if !valid_id(from, 100) || !valid_id(room, 80) || map.get(&id).is_some_and(|c| !c.room.is_empty()) || map.values().any(|c| c.room == room && c.peer_id == from) { break; }
                let current_count = map.values().filter(|c| c.room == room).count();
                let mut host_id = from.to_string();
                let mut denied: Option<String> = None;
                if let Ok(mut rmap) = rooms.lock() {
                    let mut just_created = false;
                    if current_count == 0 || !rmap.contains_key(room) {
                        let lobby = pkt.pointer("/payload/lobby");
                        let rname = lobby.and_then(|l| l.get("name")).and_then(|v| v.as_str()).unwrap_or(room).chars().take(60).collect::<String>();
                        let rgame = lobby.and_then(|l| l.get("game")).and_then(|v| v.as_str()).unwrap_or("").chars().take(60).collect::<String>();
                        let max_p = lobby.and_then(|l| l.get("maxPlayers")).and_then(|v| v.as_u64()).map(|n| (n as usize).clamp(2, 32)).unwrap_or(32);
                        let pw_hash = lobby.and_then(|l| l.get("password")).and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(|s| sha256_hex(s.as_bytes())).unwrap_or_default();
                        let is_public = lobby.and_then(|l| l.get("public")).and_then(|v| v.as_bool()).unwrap_or(true);
                        rmap.insert(room.to_string(), RoomMeta {
                            name: rname, game: rgame, max_players: max_p,
                            password_hash: pw_hash, public: is_public, creator: from.to_string(),
                        });
                        just_created = true;
                    }
                    if let Some(meta) = rmap.get(room) {
                        host_id = meta.creator.clone();
                        if current_count >= meta.max_players {
                            denied = Some(serde_json::json!({"type":"join-denied","from":"server","room":room,"ts":0,"payload":{"reason":"full","maxPlayers":meta.max_players}}).to_string());
                        } else if !meta.password_hash.is_empty() && !just_created {
                            let supplied = pkt.pointer("/payload/password").and_then(|v| v.as_str()).unwrap_or("");
                            if sha256_hex(supplied.as_bytes()) != meta.password_hash {
                                denied = Some(serde_json::json!({"type":"join-denied","from":"server","room":room,"ts":0,"payload":{"reason":"password"}}).to_string());
                            }
                        }
                    }
                }
                if let Some(deny_pkt) = denied {
                    let _ = stream.write_all(&encode_ws_text(&deny_pkt));
                    break;
                }
                let name = pkt.pointer("/payload/name").and_then(|v| v.as_str()).unwrap_or(from).chars().take(60).collect::<String>();
                if let Some(client) = map.get_mut(&id) { client.peer_id = from.into(); client.room = room.into(); client.name = name; }
                let announced = serde_json::json!({"type":"join","from":from,"room":room,"ts":0,"payload":{"name":map.get(&id).map(|c| c.name.as_str()).unwrap_or(from),"webrtc":pkt.pointer("/payload/webrtc").and_then(|v| v.as_bool()).unwrap_or(false)}}).to_string();
                broadcast_to_room(&mut map, room, &announced, id, None);
                send_roster(&mut map, room, &host_id);
                continue;
            }
            let registered = map.get(&id).is_some_and(|c| !c.room.is_empty() && c.peer_id == from && c.room == room);
            if !registered || !matches!(ty, "leave" | "ping" | "pong" | "rpc" | "snapshot" | "world-state" | "chat" | "signal") { break; }
            if ty == "leave" { break; }
            let to = pkt.get("to").and_then(|v| v.as_str());
            let outgoing = pkt.to_string();
            broadcast_to_room(&mut map, room, &outgoing, id, to);
        } else { break; }
    }
    remove_client(id, &clients, &rooms);
}

#[command]
pub fn lan_start_server(
    port: Option<u16>,
    room: Option<String>,
    game_name: Option<String>,
) -> Result<String, String> {
    let mut slot = server_slot().lock().map_err(|_| "Lock error".to_string())?;
    if let Some(existing) = slot.as_ref() {
        if existing.running.load(Ordering::Relaxed) {
            return Ok(existing.info.to_json(false));
        }
    }

    let bind_port = port.unwrap_or(8765);
    let room_name = room.unwrap_or_else(|| "lobby-1".to_string());
    let gname = game_name.unwrap_or_else(|| "Miniforge Game".to_string());
    let listener = TcpListener::bind(("0.0.0.0", bind_port))
        .map_err(|e| format!("Failed to bind LAN port {}: {}", bind_port, e))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let bind_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    if !valid_id(&room_name, 80) { return Err("Invalid LAN room name".into()); }

    let local_ip = detect_local_ip();
    let info = LanServerInfo {
        url: format!("ws://{}:{}", local_ip, bind_port),
        local_ip: local_ip.clone(),
        port: bind_port,
        room: room_name.clone(),
        game_name: gname.clone(),
    };

    let running = Arc::new(AtomicBool::new(true));
    let clients: ClientMap = Arc::new(Mutex::new(HashMap::new()));
    let rooms: RoomMap = Arc::new(Mutex::new(HashMap::new()));

    let run_tcp = running.clone();
    let clients_tcp = clients.clone();
    let rooms_tcp = rooms.clone();
    thread::spawn(move || {
        let mut next_id: usize = 1;
        while run_tcp.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _addr)) => {
                    let cid = next_id;
                    next_id += 1;
                    let c_clone = clients_tcp.clone();
                    let rm_clone = rooms_tcp.clone();
                    let r_clone = run_tcp.clone();
                    thread::spawn(move || handle_client(stream, cid, c_clone, rm_clone, r_clone));
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(25));
                }
                Err(_) => break,
            }
        }
    });

    let run_udp = running.clone();
    let clients_udp = clients.clone();
    let info_udp = info.clone();
    thread::spawn(move || {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            let _ = sock.set_broadcast(true);
            while run_udp.load(Ordering::Relaxed) {
                let count = clients_udp.lock().map(|m| {
                    m.values().filter(|client| client.room == info_udp.room).count()
                }).unwrap_or(0);
                let payload = format!(
                    "MF_LAN|{}|{}|{}|{}|{}",
                    info_udp.local_ip, info_udp.port, info_udp.room, info_udp.game_name.replace('|', " "), count
                );
                let _ = sock.send_to(payload.as_bytes(), ("255.255.255.255", DISCOVERY_PORT));
                thread::sleep(Duration::from_millis(1200));
            }
        }
    });

    let json = info.to_json(true);
    *slot = Some(ServerHandle { running, info });
    Ok(json)
}

#[command]
pub fn lan_stop_server() -> Result<bool, String> {
    let mut slot = server_slot().lock().map_err(|_| "Lock error".to_string())?;
    if let Some(handle) = slot.take() {
        handle.running.store(false, Ordering::Relaxed);
        return Ok(true);
    }
    Ok(false)
}

#[command]
pub fn lan_discover(timeout_ms: Option<u64>) -> Result<String, String> {
    let wait = Duration::from_millis(timeout_ms.unwrap_or(1400).clamp(250, 5000));
    let sock = UdpSocket::bind(("0.0.0.0", DISCOVERY_PORT))
        .map_err(|e| format!("LAN discovery bind failed: {}", e))?;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(120)));
    let start = std::time::Instant::now();
    let mut found: HashMap<String, String> = HashMap::new();
    let mut buf = [0u8; 512];
    while start.elapsed() < wait {
        if let Ok((n, src)) = sock.recv_from(&mut buf) {
            let msg = String::from_utf8_lossy(&buf[..n]);
            let parts: Vec<&str> = msg.split('|').collect();
            if parts.len() >= 6 && parts[0] == "MF_LAN" {
                let ip = if parts[1].is_empty() {
                    src.ip().to_string()
                } else {
                    parts[1].to_string()
                };
                let port: u16 = parts[2].parse().unwrap_or(8765);
                let players: usize = parts[5].parse().unwrap_or(1);
                let key = format!("{}:{}", ip, port);
                let entry = serde_json::json!({
                    "hostIp": ip, "port": port, "url": format!("ws://{}:{}", ip, port),
                    "room": parts[3], "gameName": parts[4], "players": players,
                }).to_string();
                found.insert(key, entry);
            }
        }
    }
    let items: Vec<String> = found.into_values().collect();
    Ok(format!("[{}]", items.join(",")))
}
