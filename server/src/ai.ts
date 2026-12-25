// The only file that talks to the AI provider.
export async function generateJson<T>(instructions: string, input: string, schema: object, timeoutMs = 4000): Promise<T | null> {
  // If the first model is busy or slow, try a second one.
  const models = [process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  for (const model of models) {
    const result = await ask<T>(model, instructions, input, schema, timeoutMs);
    if (result !== null) return result;
  }
  return null; // callers must work without the AI
}

async function ask<T>(model: string, instructions: string, input: string, schema: object, timeoutMs: number): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json()) as any;
    if (!res.ok) {
      console.warn(`AI request failed: ${res.status} ${data.error?.status ?? ''}`);
      return null;
    }
    return JSON.parse(data.candidates[0].content.parts.map((p: any) => p.text ?? '').join('')) as T;
  } catch (error) {
    console.warn(`AI unavailable: ${(error as Error).message}`);
    return null;
  }
}
