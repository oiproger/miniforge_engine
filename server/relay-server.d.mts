import type { Server } from 'node:http'

export function createRelayServer(options?: { token?: string; maxPeersPerRoom?: number }): Server
