export type User = { id: number; email: string; name: string; role: 'fan' | 'admin' };
export type Session = { token: string; user: User };
export type Score = { innings: number; runs: number; wickets: number; overs: string; runRate: number };
export type Players = { striker: string; nonStriker: string; bowler: string };
export type Match = { id: number | 'demo'; teamA: string; teamB: string; status: string; auto: boolean; result: string | null; score: Score[]; players?: Players | null };
export type Ball = {
  seq: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runsBat: number;
  playerOut: string | null;
  commentary: string | null;
  extraRuns: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicket: boolean;
};

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, token?: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(data?.error ?? 'Cannot reach the server.', res.status);
  return data as T;
}

export type ChatMessage = { id: number; userId: number; name: string; text: string };
