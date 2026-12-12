// Memilih penghubung model menurut pengaturan (readAssistant di config.js):
// Gemini, atau layanan lain yang memakai format chat completions OpenAI.
import { createGeminiModel } from './gemini.js';
import { createOpenAiCompatibleModel } from './kompatibel-openai.js';

export { ModelError } from './panggil.js';

// options menimpa pengaturan (onAttempt, dan fetch saat test).
export function createModel(settings, options = {}) {
  const create = settings.provider === 'openai-kompatibel' ? createOpenAiCompatibleModel : createGeminiModel;
  return create({ ...settings, ...options });
}
