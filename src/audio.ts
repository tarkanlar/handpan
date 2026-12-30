// The three strongest modes of a handpan tone field are tuned to the
// fundamental, octave and twelfth. The shell and split modes vary by instrument.
const steels = [
  // Ring duration in seconds, mode splitting and cavity resonance in Hz.
  { octave: 0.46, twelfth: 0.24, ring: 5.3, split: 0.83, brightness: 1.0, cavity: 84 },
  { octave: 0.33, twelfth: 0.16, ring: 6.1, split: 0.55, brightness: 0.76, cavity: 76 },
  { octave: 0.56, twelfth: 0.34, ring: 7.4, split: 1.2, brightness: 1.26, cavity: 92 },
  { octave: 0.37, twelfth: 0.11, ring: 3.8, split: 1.6, brightness: 0.6, cavity: 70 },
]

const unit = (value: number) => Math.min(1, Math.max(0, value))
const noise = () => Math.random() * 2 - 1
// Web Audio clips a waveshaper's input at ±1. Leave headroom for chords.
const headroom = 3

// A short, decorrelated stereo room. The high end dies away before the bass.
function makeImpulse(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const impulse = ctx.createBuffer(2, Math.floor(2.3 * rate), rate)
  let seed = 7241
  const falloff = Math.exp(-3.2 / rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    let filtered = 0,
      energy = 0,
      decay = 1
    for (let i = Math.floor(0.018 * rate); i < data.length; i++) {
      // Keep the room response consistent across sessions and devices.
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      const t = i / rate
      filtered += (seed / 2147483648 - filtered) * (0.65 / (1 + t * 5))
      data[i] = filtered * Math.min(1, (t - 0.018) * 28) * decay
      energy += data[i] * data[i]
      decay *= falloff
    }
    const scale = 0.8 / Math.sqrt(energy)
    for (let i = 0; i < data.length; i++) data[i] *= scale
    data[Math.floor(rate * (0.012 + 0.005 * ch))] = 0.42
    data[Math.floor(rate * (0.032 - 0.008 * ch))] = -0.28
  }
  return impulse
}

function makeRoom(ctx: AudioContext, impulse: AudioBuffer, output: AudioNode, level: number) {
  const room = ctx.createConvolver()
  room.normalize = false
  room.buffer = impulse
  const wet = ctx.createGain()
  wet.gain.value = level * 0.64
  room.connect(wet).connect(output)
  return { room, wet, played: false }
}

function makeGraph(ctx: AudioContext, volume: number, reverb: number) {
  const master = ctx.createGain()
  master.gain.value = volume / headroom
  // Soft knee above 0.65, without a lookahead compressor's extra latency.
  const limiter = ctx.createWaveShaper()
  limiter.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = ((i - 1024) / 1024) * headroom
    return Math.abs(x) < 0.65 ? x : Math.sign(x) * (0.65 + 0.33 * Math.tanh((Math.abs(x) - 0.65) / 0.33))
  })
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 4096
  master.connect(limiter).connect(analyser).connect(ctx.destination)
  const friction = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
  const samples = friction.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = noise()
  const impulse = makeImpulse(ctx)
  const ambience = makeRoom(ctx, impulse, master, reverb)
  return { ctx, master, analyser, friction, impulse, ambience }
}

type Voice = { midi: number; damp: (seconds: number) => void }

export class HandpanAudio {
  private graph?: ReturnType<typeof makeGraph>
  private voices = new Set<Voice>()
  private volume = 0.8
  private reverb = 0.3
  private sustain = 0.65
  private waveform = new Float32Array(4096)

  async unlock(): Promise<void> {
    if (!this.graph) {
      const ctx = new AudioContext({ latencyHint: 'interactive' })
      const started = ctx.resume()
      this.graph = makeGraph(ctx, this.volume, this.reverb)
      await started
    } else if (this.graph.ctx.state !== 'running') {
      await this.graph.ctx.resume()
    }
  }

  hit(
    midi: number,
    velocity: number,
    timbre: number,
    pan = 0,
  ): ((strength: number) => void) | undefined {
    if (!Number.isFinite(midi) || !Number.isFinite(velocity) || velocity <= 0) return
    if (!this.graph || this.graph.ctx.state !== 'running') void this.unlock()
    if (!this.graph) return
    const { ctx, master, ambience, friction } = this.graph
    const steel = steels[timbre] ?? steels[0]
    const v = unit(velocity)
    const pitch = 440 * 2 ** ((midi - 69) / 12)
    const ring =
      steel.ring * (0.16 + 1.3 * this.sustain) * Math.min(1.16, (196 / pitch) ** 0.25) * (0.94 + 0.1 * v)
    const split = steel.split * (pitch / 196) ** 0.6
    const hardness = (0.45 + v * 0.7) * (1 + 0.07 * noise())
    const edge = hardness * steel.brightness
    const t = ctx.currentTime

    // A second strike absorbs energy from the same field. Preserve a little
    // sympathetic ring, but cap the number of resonators in a fast roll.
    for (const voice of this.voices) if (voice.midi === midi) voice.damp(0.16)
    if (this.voices.size >= 16) this.voices.values().next().value?.damp(0.055)
    const position = ctx.createStereoPanner()
    position.pan.value = Math.max(-1, Math.min(1, pan))
    const gain = ctx.createGain()
    position.connect(gain)
    const scale = Math.SQRT2 * 0.37 * (1 + 0.035 * noise())
    const level = scale * v ** 0.85
    gain.gain.setValueAtTime(level * (1 + v * 0.26), t)
    gain.gain.setTargetAtTime(level, t, 0.034)
    gain.connect(master)
    gain.connect(ambience.room)
    ambience.played = true
    const sources: AudioScheduledSourceNode[] = []
    const voice: Voice = {
      midi,
      damp: (seconds) => {
        const now = ctx.currentTime
        gain.gain.setTargetAtTime(0, now, seconds / 6)
        for (const source of sources) source.stop(now + seconds)
        this.voices.delete(voice)
      },
    }
    this.voices.add(voice)

    const excite = (source: AudioNode, amplitude: number, attack: number, duration: number) => {
      const env = ctx.createGain()
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(amplitude, t + attack)
      env.gain.exponentialRampToValueAtTime(amplitude * 0.0005, t + attack + duration)
      source.connect(env).connect(position)
    }
    const mode = (hz: number, amplitude: number, attack: number, duration: number, bend = 0.006) => {
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(hz * (1 + v * v * bend), t)
      osc.frequency.setTargetAtTime(hz, t, 0.018)
      excite(osc, amplitude, attack, duration)
      osc.start(t)
      osc.stop(t + attack + duration)
      sources.push(osc)
      return osc
    }

    // Slightly split partners give the ringing steel its slow beating sound.
    const fundamental = mode(pitch, 0.9, 0.004, ring)
    mode(pitch + split, 0.17, 0.024, ring * 0.88)
    mode(pitch * 2, steel.octave * hardness, 0.002, ring * 0.72)
    mode(pitch * 2 - split * 1.8, steel.octave * 0.29 * hardness, 0.018, ring * 0.48)
    mode(pitch * 3, steel.twelfth * hardness, 0.002, ring * 0.52)
    mode(pitch * 3 + split * 2.7, steel.twelfth * 0.32 * hardness, 0.014, ring * 0.38)

    // Inharmonic shell modes, air resonance and the short finger contact.
    mode(pitch * 1.49, 0.067 * edge, 0.002, 0.52, 0.022)
    mode(pitch * 4.17, 0.102 * edge, 0.0014, 0.44, 0.012)
    mode(pitch * 6.34, 0.057 * edge * edge, 0.001, 0.24, 0.014)
    mode(steel.cavity, 0.18, 0.008, 0.62, 0.025)
    mode(steel.cavity * 2.62, 0.28 * hardness, 0.0018, 0.095, 0.23)
    const contact = ctx.createBufferSource()
    contact.buffer = friction
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = (600 + pitch * 1.8) * edge
    filter.Q.value = 0.72
    excite(contact.connect(filter), 0.94 * edge, 0.0008, 0.056)
    contact.start(t, Math.random() * 0.1)
    contact.stop(t + 0.06)
    sources.push(contact)
    fundamental.onended = () => {
      gain.disconnect()
      this.voices.delete(voice)
    }

    // The pressure sensor can peak several frames after first contact. Raise
    // this voice smoothly without restarting its transient or resonators.
    return (strength) => {
      if (!this.voices.has(voice)) return
      const now = ctx.currentTime
      const next = scale * unit(strength) ** 0.85
      gain.gain.setTargetAtTime(next, now, 0.002)
    }
  }

  setVolume(value: number): void {
    this.volume = unit(value)
    this.graph?.master.gain.setTargetAtTime(this.volume / headroom, this.graph.ctx.currentTime, 0.012)
  }

  setReverb(value: number): void {
    this.reverb = unit(value)
    this.graph?.ambience.wet.gain.setTargetAtTime(this.reverb * 0.64, this.graph.ctx.currentTime, 0.02)
  }

  setSustain(value: number): void {
    this.sustain = unit(value)
  }

  silence(): void {
    if (!this.graph?.ambience.played) return
    for (const voice of this.voices) voice.damp(0.065)
    // Fade and retire the room too, so no old tails reappear on the next hit.
    const { ctx, master, impulse, ambience } = this.graph
    ambience.wet.gain.setTargetAtTime(0, ctx.currentTime, 0.01)
    setTimeout(() => ambience.wet.disconnect(), 100)
    this.graph.ambience = makeRoom(ctx, impulse, master, this.reverb)
  }

  readWaveform(data: Float32Array): void {
    if (!this.graph) return void data.fill(0)
    this.graph.analyser.getFloatTimeDomainData(this.waveform)
    const count = Math.min(data.length, this.waveform.length)
    data.set(this.waveform.subarray(this.waveform.length - count))
    data.fill(0, count)
  }

  dispose(): void {
    this.voices.clear()
    void this.graph?.ctx.close()
    this.graph = undefined
  }
}
