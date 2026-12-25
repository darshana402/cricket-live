import { useEffect, useRef, useState } from 'react';

// Speech recognition is built into Chrome, Edge and Safari. TypeScript has no types for it.
type Recognition = {
  lang: string;
  onresult: (event: { results: { 0: { transcript: string } }[] }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  abort: () => void;
};

const WHY: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser, or type your question.',
  'no-speech': 'I did not hear anything. Try again.',
  'audio-capture': 'No microphone was found.',
};

export const speak = (text: string) => {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'en-IN' }));
};

export function useVoice(onHeard: (text: string) => void, onProblem: (message: string) => void) {
  const [listening, setListening] = useState(false);
  const current = useRef<Recognition | null>(null);
  const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

  // Leaving the page turns the microphone and the voice off.
  useEffect(() => () => {
    current.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  function toggle() {
    if (listening) return current.current?.abort();
    window.speechSynthesis?.cancel();
    const recognition: Recognition = new Speech();
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => onHeard(event.results[0]![0].transcript.slice(0, 200));
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') onProblem(WHY[event.error] ?? 'Voice did not work. Type your question instead.');
    };
    recognition.onend = () => setListening(false);
    current.current = recognition;
    setListening(true);
    recognition.start();
  }

  return { supported: Boolean(Speech), listening, toggle };
}
