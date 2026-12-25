/* Voice Duel — capture.
   Opens the microphone and records one take as raw samples, then hands them
   over. Same worklet as the mic check, same settings: no echo cancellation,
   no noise suppression, no automatic gain, because every one of those changes
   the signal the score is read from.

   The two steps are separate on purpose. Phase two swaps `openMicrophone()`
   for a peer connection's remote stream and keeps `recordFrom()` exactly as
   it is: the duel scores whatever stream it is given. */

const WORKLET = `
class Recorder extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.i = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.buf[this.i++] = ch[k];
      if (this.i === this.buf.length) {
        const out = this.buf;
        this.buf = new Float32Array(2048);
        this.i = 0;
        this.port.postMessage(out, [out.buffer]);
      }
    }
    return true;
  }
}
registerProcessor('recorder', Recorder);
`;

export async function openMicrophone() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  if (ctx.state === 'suspended') await ctx.resume();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  return { ctx, stream };
}

/* Level of one block, in dBFS, and the same number mapped to 0..1 for the meter. */
function blockLevel(block) {
  let sum = 0;
  for (let i = 0; i < block.length; i++) sum += block[i] * block[i];
  const d = 10 * Math.log10(sum / block.length + 1e-12);
  return { db: d, norm: Math.min(1, Math.max(0, (d + 62) / 62)) };
}

/**
 * @param {{ctx: AudioContext, stream: MediaStream}} input
 * @param {{maxSeconds?: number, tailSeconds?: number, onFrame?: Function}} opts
 * @returns {Promise<{pcm: Float32Array, rate: number, seconds: number}>}
 */
export function recordFrom({ ctx, stream }, opts = {}) {
  const maxSeconds = opts.maxSeconds || 10;
  const tailSeconds = opts.tailSeconds || 1.8;
  const onFrame = opts.onFrame || (() => {});

  const source = ctx.createMediaStreamSource(stream);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  sink.connect(ctx.destination);

  const chunks = [];
  let floor = -70;          // running estimate of the quietest block so far
  let speechAt = -1;        // audio-clock time the voice started
  let quietSince = -1;
  const t0 = ctx.currentTime;

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const pcm = new Float32Array(total);
      let off = 0;
      for (const c of chunks) { pcm.set(c, off); off += c.length; }
      resolve({ pcm, rate: ctx.sampleRate, seconds: ctx.currentTime - t0 });
    };

    const onChunk = (chunk) => {
      chunks.push(chunk);
      const { db, norm } = blockLevel(chunk);
      const now = ctx.currentTime - t0;

      if (db < floor) floor = Math.max(floor, db) * 0.9 + db * 0.1;
      const gate = Math.max(floor + 8, -52);
      const speaking = db > gate;

      if (speaking) {
        if (speechAt < 0) speechAt = now;
        quietSince = -1;
      } else if (speechAt >= 0 && quietSince < 0) {
        quietSince = now;
      }

      onFrame({ now, db, norm, speaking, speechAt });

      const heard = speechAt >= 0;
      const tailed = heard && quietSince > 0 && now - quietSince >= tailSeconds;
      if (now >= maxSeconds || (tailed && now >= 2.2)) finish();
    };

    (async () => {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        node.port.onmessage = (e) => onChunk(e.data);
        source.connect(node);
        node.connect(sink);
      } catch (err) {
        // Older Safari without AudioWorklet.
        const node = ctx.createScriptProcessor(4096, 1, 1);
        node.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
        source.connect(node);
        node.connect(sink);
      }
    })();

    // Backstop. The take ends on the audio clock in the frame loop above, but a
    // phone that locks its screen stops that loop dead, and the worklet keeps
    // delivering samples. This ends the take whatever the page is doing.
    setTimeout(finish, (maxSeconds + 1.5) * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && ctx.currentTime - t0 > 1.5) finish();
    }, { once: true });
  });
}

export function closeCapture({ ctx, stream }) {
  try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { ctx && ctx.close(); } catch (e) {}
}
