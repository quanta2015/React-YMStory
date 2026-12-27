/**
 * Pure-browser 16kHz Mono 16-bit PCM WAV recorder.
 * Produces standard .wav files compatible with /api/student/submission & Aiscore
 * across desktop Chrome/Edge/Safari/Firefox and mobile iOS Safari / Android WebViews.
 */

const TARGET_SAMPLE_RATE = 16000;

function mergeBuffers(chunks, totalLength) {
  const result = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function downsampleBuffer(buffer, inputSampleRate, outputSampleRate) {
  if (outputSampleRate >= inputSampleRate) {
    return buffer;
  }
  const ratio = inputSampleRate / outputSampleRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, "WAVE");

  // fmt sub-chunk
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate = SampleRate * NumChannels * BitsPerSample/8
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample

  // data sub-chunk
  writeString(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([view], { type: "audio/wav" });
}

export function isRecordingSupported() {
  return Boolean(
    typeof window !== "undefined" &&
      navigator?.mediaDevices?.getUserMedia &&
      (window.AudioContext || window.webkitAudioContext)
  );
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export class WavRecorder {
  constructor({ onLevel } = {}) {
    this.onLevel = onLevel;
    this.stream = null;
    this.audioCtx = null;
    this.source = null;
    this.processor = null;
    this.analyser = null;
    this.chunks = [];
    this.totalLength = 0;
    this.sampleRate = 44100;
    this.isRecording = false;
    this.isPaused = false;
    this.rafId = null;
  }

  async start() {
    if (!isRecordingSupported()) {
      const isSecure = window.isSecureContext;
      throw new Error(
        isSecure
          ? "当前浏览器不支持直接录音，请使用「上传音频文件」提交。"
          : "浏览器仅允许在 HTTPS 或本地环境调用麦克风，请改用「上传音频文件」提交。"
      );
    }

    this.chunks = [];
    this.totalLength = 0;
    this.isPaused = false;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (err) {
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        throw new Error("未获得麦克风权限，请在浏览器地址栏或系统设置中允许访问麦克风。");
      }
      if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        throw new Error("未检测到可用的麦克风设备，请检查设备连接。");
      }
      throw new Error("无法启动麦克风，请检查权限设置或改用「上传音频文件」。");
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }
    this.sampleRate = this.audioCtx.sampleRate || 44100;

    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;

    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      if (!this.isRecording || this.isPaused) return;
      const input = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.chunks.push(copy);
      this.totalLength += copy.length;
    };

    // Route through a muted gain node so mic audio doesn't echo out of speakers
    const silentGain = this.audioCtx.createGain();
    silentGain.gain.value = 0;

    this.source.connect(this.analyser);
    this.source.connect(this.processor);
    this.processor.connect(silentGain);
    silentGain.connect(this.audioCtx.destination);

    this.isRecording = true;
    this._startMeter();
  }

  _startMeter() {
    if (!this.analyser || !this.onLevel) return;
    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    const tick = () => {
      if (!this.isRecording) return;
      if (this.isPaused) {
        this.onLevel(0);
      } else {
        this.analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          const v = (dataArray[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        this.onLevel(Math.min(1, rms * 3.8));
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  pause() {
    if (this.isRecording) {
      this.isPaused = true;
      if (this.onLevel) this.onLevel(0);
    }
  }

  resume() {
    if (this.isRecording) {
      this.isPaused = false;
    }
  }

  stop(filenamePrefix = "云美故事录音") {
    this.isRecording = false;
    this.isPaused = false;

    const merged = mergeBuffers(this.chunks, this.totalLength);
    const downsampled = downsampleBuffer(merged, this.sampleRate, TARGET_SAMPLE_RATE);
    const durationSec = downsampled.length / TARGET_SAMPLE_RATE;
    const blob = encodeWav(downsampled, TARGET_SAMPLE_RATE);

    this._cleanup();

    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(
      2,
      "0"
    )}${String(now.getSeconds()).padStart(2, "0")}`;
    const safePrefix = String(filenamePrefix || "云美故事录音").replace(/[\\/:*?"<>|]/g, "");
    const file = new File([blob], `${safePrefix}_${stamp}.wav`, { type: "audio/wav" });

    return { blob, file, durationSec };
  }

  cancel() {
    this.isRecording = false;
    this.isPaused = false;
    this.chunks = [];
    this.totalLength = 0;
    this._cleanup();
  }

  _cleanup() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.onLevel) {
      this.onLevel(0);
    }
    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch {
        // ignore
      }
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
  }
}
