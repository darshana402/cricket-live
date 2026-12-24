// Tests never call the AI: it is slow, uses quota and answers differently each time.
process.env.GEMINI_API_KEY = '';
process.env.GROQ_API_KEY = '';
