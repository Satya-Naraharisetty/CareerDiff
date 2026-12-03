/**
 * Local in-browser Whisper speech-to-text recognizer using @huggingface/transformers
 * running in a dedicated Web Worker (WebGPU with automatic WASM fallback).
 * Zero API keys, zero external speech server calls.
 */

const SAMPLE_RATE = 16000;
const MIN_SAMPLES_FOR_INFERENCE = SAMPLE_RATE * 0.4; // 0.4s minimum speech audio
const INFERENCE_INTERVAL_MS = 650;
const SPEECH_RMS_GATE = 0.008;

export class LocalWhisperRecognizer {
  private worker: Worker | null = null;
  private isListening = false;
  private isInferring = false;
  private hasDetectedSpeech = false;
  private lastInferenceAt = 0;
  private chunks: Float32Array[] = [];
  private totalSamples = 0;
  private latestTranscript = '';
  private requestId = 0;
  private onPartialCallback: ((text: string) => void) | null = null;
  private onStatusCallback: ((status: string) => void) | null = null;

  isActive(): boolean {
    return this.isListening;
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/whisperWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent) => {
        const { type, text, status, error } = event.data || {};
        if (type === 'status') {
          this.onStatusCallback?.(status);
        } else if (type === 'transcript') {
          this.isInferring = false;
          if (typeof text === 'string' && text.trim() && this.isListening) {
            this.latestTranscript = text.trim();
            this.onPartialCallback?.(this.latestTranscript);
          }
        } else if (type === 'error') {
          this.isInferring = false;
          console.warn('[LocalWhisper] Worker notice:', error);
        }
      };
    }
    return this.worker;
  }

  preload(onStatus?: (status: string) => void): void {
    if (onStatus) this.onStatusCallback = onStatus;
    try {
      const worker = this.ensureWorker();
      worker.postMessage({ type: 'load' });
    } catch (err) {
      console.warn('[LocalWhisper] Preload notice:', err);
    }
  }

  start(onPartial: (text: string) => void, onStatus?: (status: string) => void): void {
    this.onPartialCallback = onPartial;
    if (onStatus) this.onStatusCallback = onStatus;
    this.chunks = [];
    this.totalSamples = 0;
    this.latestTranscript = '';
    this.isInferring = false;
    this.hasDetectedSpeech = false;
    this.lastInferenceAt = 0;
    this.isListening = true;
    this.ensureWorker().postMessage({ type: 'load' });
  }

  pushPcm16(pcmBuffer: ArrayBuffer): void {
    if (!this.isListening || pcmBuffer.byteLength === 0) return;

    const int16 = new Int16Array(pcmBuffer);
    const float32 = new Float32Array(int16.length);
    let sumSq = 0;
    for (let i = 0; i < int16.length; i++) {
      const sample = int16[i] / 32768.0;
      float32[i] = sample;
      sumSq += sample * sample;
    }

    if (!this.hasDetectedSpeech) {
      const rms = Math.sqrt(sumSq / Math.max(1, int16.length));
      if (rms < SPEECH_RMS_GATE) {
        return;
      }
      this.hasDetectedSpeech = true;
    }

    this.chunks.push(float32);
    this.totalSamples += float32.length;

    const now = Date.now();
    if (
      !this.isInferring &&
      this.totalSamples >= MIN_SAMPLES_FOR_INFERENCE &&
      now - this.lastInferenceAt >= INFERENCE_INTERVAL_MS
    ) {
      this.triggerInference(false);
    }
  }

  private triggerInference(isFinal: boolean): void {
    if (this.totalSamples === 0) return;

    const merged = new Float32Array(this.totalSamples);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    this.isInferring = true;
    this.lastInferenceAt = Date.now();
    const id = ++this.requestId;

    this.ensureWorker().postMessage(
      { type: 'transcribe', audio: merged, id, isFinal },
      [merged.buffer]
    );
  }

  stop(): string {
    this.isListening = false;
    this.isInferring = false;
    const text = this.latestTranscript.trim();
    this.chunks = [];
    this.totalSamples = 0;
    this.latestTranscript = '';
    return text;
  }

  dispose(): void {
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
