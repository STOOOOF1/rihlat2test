/** Capture in batches and let the Tilawa session resample and drain them at the end. */
export async function listenToMicrophone(session, workletURL, { prepared, onLevel, onError }) {
  const { context, stream } = prepared;
  let source, capture, mute, flush;
  try {
    const media = await stream;
    if (session.state !== 'active') throw new Error('Recitation session was closed');
    if (context.state !== 'running') await context.resume();
    source = context.createMediaStreamSource(media);
    mute = context.createGain();
    mute.gain.value = 0;

    const consume = (audio) => {
      if (session.state !== 'active') return;
      let energy = 0;
      for (const sample of audio) energy += sample * sample;
      onLevel?.(10 * Math.log10(energy / audio.length + 1e-12));
      void session.pushAudio(audio, context.sampleRate).catch((error) => {
        if (session.state !== 'disposed') onError?.(error);
      });
    };

    try {
      await context.audioWorklet.addModule(workletURL);
      capture = new AudioWorkletNode(context, 'rihlat-recite-capture', { channelCount: 1 });
      let acknowledge;
      capture.port.onmessage = ({ data }) => {
        if (data === null) acknowledge?.();
        else consume(data);
      };
      flush = () => new Promise((resolve) => {
        const timer = setTimeout(resolve, 250);
        acknowledge = () => { clearTimeout(timer); resolve(); };
        capture.port.postMessage('flush');
      });
    } catch {
      capture = context.createScriptProcessor(2048, 1, 1);
      capture.onaudioprocess = ({ inputBuffer }) => consume(inputBuffer.getChannelData(0).slice());
    }

    source.connect(capture).connect(mute).connect(context.destination);
  } catch (error) {
    prepared.release();
    throw error;
  }

  let stopping;
  return {
    stop() {
      stopping ??= (async () => {
        try {
          if (session.state === 'active') await flush?.();
        } finally {
          source.disconnect();
          if (capture.port) capture.port.close();
          else capture.onaudioprocess = null;
          capture.disconnect();
          mute.disconnect();
          prepared.release();
        }
        if (session.state !== 'disposed') await session.end();
      })();
      return stopping;
    },
  };
}
