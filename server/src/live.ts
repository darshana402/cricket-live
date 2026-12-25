import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { ballsAfter, message } from './balls.js';
import type { Ball } from './cricket.js';
import { pool } from './db/pool.js';
import { resolveMatchRef } from './match-ref.js';

type Fan = { socket: WebSocket; matchId: number; last: number; busy: boolean; again: boolean; alive: boolean; watching: boolean };

const rooms = new Map<number, Set<Fan>>();

// Told how many fans have a match open in the app, each time that number may change.
let watchersChanged: (matchId: number, count: number) => void = () => {};
export function onWatchers(listener: typeof watchersChanged) {
  watchersChanged = listener;
}
const countWatchers = (matchId: number) => [...(rooms.get(matchId) ?? [])].filter((f) => f.watching).length;

function send(fan: Fan, ball: Ball) {
  if (fan.socket.readyState !== WebSocket.OPEN) return;
  fan.socket.send(JSON.stringify(message(ball)));
  fan.last = ball.seq;
}

// Sends everything after the fan's last ball, read from the database. Balls published while
// this is running set `again`, so they are read in the next pass and nothing is skipped.
async function catchUp(fan: Fan) {
  fan.busy = true;
  try {
    do {
      fan.again = false;
      for (const ball of await ballsAfter(pool, fan.matchId, fan.last)) send(fan, ball);
    } while (fan.again);
  } catch (error) {
    console.error(error);
    fan.socket.close(1011, 'Please reconnect');
  }
  fan.busy = false;
}

export function publish(matchId: number, ball: Ball) {
  for (const fan of rooms.get(matchId) ?? []) {
    if (fan.busy) fan.again = true;
    else if (ball.seq === fan.last + 1) send(fan, ball);
    else if (ball.seq > fan.last + 1) void catchUp(fan); // there is a gap, so fill it first
  }
}

// Scores are public match data, so the socket needs no token: /ws?matchId=1&since=0
export function attachLive(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });

  wss.on('connection', (socket, request) => {
    const query = new URL(request.url ?? '', 'http://localhost').searchParams;
    const matchRef = query.get('matchId') ?? '';
    const since = query.get('since') ?? '0';
    socket.on('error', () => socket.terminate());
    if (!/^\d{1,9}$/.test(since) || (!/^[1-9]\d{0,8}$/.test(matchRef) && matchRef !== 'demo')) {
      return socket.close(1008, 'Bad request');
    }
    void resolveMatchRef(matchRef).then((ref) => {
      if (!ref) return socket.close(1008, 'Match not found');
      const fan: Fan = { socket, matchId: ref.id, last: Number(since), busy: false, again: false, alive: true, watching: query.get('watch') === '1' };
      const room = rooms.get(fan.matchId) ?? new Set<Fan>();
      rooms.set(fan.matchId, room.add(fan));
      socket.on('pong', () => (fan.alive = true));
      socket.on('close', () => {
        room.delete(fan);
        if (!room.size) rooms.delete(fan.matchId);
        if (fan.watching) watchersChanged(fan.matchId, countWatchers(fan.matchId));
      });
      void catchUp(fan);
      if (fan.watching) watchersChanged(fan.matchId, countWatchers(fan.matchId));
    }).catch(() => socket.close(1011, 'Please reconnect'));
  });

  // Drop connections that have silently died.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values())
      for (const fan of room) {
        if (!fan.alive) fan.socket.terminate();
        else {
          fan.alive = false;
          fan.socket.ping();
        }
      }
  }, 30_000);
  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}

export const viewers = (matchId: number) => rooms.get(matchId)?.size ?? 0;

// For messages without a sequence number, such as chat.
export function broadcast(matchId: number, data: object) {
  const text = JSON.stringify(data);
  for (const fan of rooms.get(matchId) ?? []) if (fan.socket.readyState === WebSocket.OPEN) fan.socket.send(text);
}
