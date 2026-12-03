import { pipeline, env } from '@huggingface/transformers';

// Allow browser CacheStorage for model weights
env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL_ID = 'onnx-community/whisper-tiny.en';

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>;

let transcriber: AsrPipeline | null = null;
let loadingPromise: Promise<AsrPipeline> | null = null;

async function getTranscriber(): Promise<AsrPipeline> {
  if (transcriber) return transcriber;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    self.postMessage({ type: 'status', status: 'loading' });
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;

    try {
      const pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'q8',
        device: hasWebGpu ? 'webgpu' : 'wasm',
      });
      transcriber = pipe as unknown as AsrPipeline;
      self.postMessage({ type: 'status', status: 'ready', device: hasWebGpu ? 'webgpu' : 'wasm' });
      return transcriber;
    } catch (err) {
      if (hasWebGpu) {
        // Fallback to WASM if WebGPU initialization fails on this hardware
        const pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
          dtype: 'q8',
          device: 'wasm',
        });
        transcriber = pipe as unknown as AsrPipeline;
        self.postMessage({ type: 'status', status: 'ready', device: 'wasm' });
        return transcriber;
      }
      throw err;
    }
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

self.addEventListener('message', async (event: MessageEvent) => {
  const { type, audio, id, isFinal } = event.data || {};

  if (type === 'load') {
    try {
      await getTranscriber();
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'Failed to load Whisper model',
      });
    }
    return;
  }

  if (type === 'transcribe' && audio instanceof Float32Array) {
    try {
      const pipe = await getTranscriber();
      const result = await pipe(audio, {
        language: 'english',
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const rawText = Array.isArray(result) ? result[0]?.text : result?.text;
      const text = (rawText || '').trim();
      self.postMessage({ type: 'transcript', id, text, isFinal: !!isFinal });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err instanceof Error ? err.message : 'Whisper transcription failed',
      });
    }
  }
});
