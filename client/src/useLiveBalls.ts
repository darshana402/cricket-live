import { useEffect, useState } from 'react';
import type { Ball, ChatMessage } from './api';

// Keeps one match's balls up to date. After a dropped connection it asks only for what it missed.
// `watch` is true for fans: the match plays while one of them has it open.
export function useLiveBalls(matchId: number | 'demo', watch: boolean) {
  const [auto, setAuto] = useState<boolean>(); // unknown until the server says
  const [balls, setBalls] = useState<Ball[]>([]);
  const [connected, setConnected] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [round, setRound] = useState(0); // goes up each time the match starts again

  useEffect(() => {
    let last = 0;
    let innings = 0;
    const newRound = () => {
      innings = 0;
      setBalls([]);
      setChat([]);
      setRound((n) => n + 1);
    };
    let stopped = false;
    let attempts = 0;
    let timer: number | undefined;
    let socket: WebSocket;
    setBalls([]);
    setAuto(undefined);
    setChat([]);

    const open = () => {
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${scheme}://${location.host}/ws?matchId=${matchId}&since=${last}${watch ? '&watch=1' : ''}`);
      socket.onopen = () => {
        attempts = 0;
        setConnected(true);
      };
      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'auto') return setAuto(data.on);
        if (data.type === 'reset') return newRound();
        if (data.type === 'chat') return setChat((old) => [...old, data]);
        if (data.type === 'commentary')
          return setBalls((old) => old.map((b) => (b.seq === data.seq ? { ...b, commentary: data.commentary } : b)));
        if (data.type !== 'ball' || data.seq <= last) return;
        last = data.seq;
        // Back to the first innings means a new game began while we were disconnected.
        if (data.innings < innings) newRound();
        innings = data.innings;
        setBalls((old) => [...old, data]);
      };
      socket.onclose = () => {
        if (stopped) return;
        setConnected(false);
        // Wait a little longer after each failure, up to 10 seconds.
        timer = window.setTimeout(open, Math.min(10_000, 500 * 2 ** attempts++));
      };
    };

    open();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      socket.close();
    };
  }, [matchId, watch]);

  return { balls, chat, auto, connected, round };
}
