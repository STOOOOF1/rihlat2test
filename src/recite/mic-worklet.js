class RecitationCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = new Float32Array(Math.round(sampleRate / 20));
    this.length = 0;
    this.port.onmessage = () => {
      if (this.length) this.flush();
      this.port.postMessage(null);
    };
  }

  flush() {
    const audio = this.batch.slice(0, this.length);
    this.length = 0;
    this.port.postMessage(audio, [audio.buffer]);
  }

  process(inputs) {
    const audio = inputs[0]?.[0];
    if (!audio) return true;
    for (let offset = 0; offset < audio.length;) {
      const n = Math.min(audio.length - offset, this.batch.length - this.length);
      this.batch.set(audio.subarray(offset, offset + n), this.length);
      this.length += n;
      offset += n;
      if (this.length === this.batch.length) this.flush();
    }
    return true;
  }
}

registerProcessor('rihlat-recite-capture', RecitationCapture);
