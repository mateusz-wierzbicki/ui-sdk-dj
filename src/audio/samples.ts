type SampleDefinition = { name: string; seconds: number; render: (t: number, sampleRate: number) => number }

function envelope(t: number, attack: number, decay: number) {
  return t < attack ? t / attack : Math.exp(-(t - attack) / decay)
}

let noiseSeed = 1
function noise() {
  noiseSeed = (noiseSeed * 16807) % 2147483647
  return (noiseSeed / 2147483647) * 2 - 1
}

const SAMPLE_BANKS: SampleDefinition[][] = [
  [
    {
      name: "Air horn",
      seconds: 1.4,
      render: (t) => {
        const gate = t < 0.18 || (t > 0.24 && t < 0.42) || (t > 0.48 && t < 1.3) ? 1 : 0
        const tone = [415, 523, 622].reduce((sum, f) => sum + Math.sign(Math.sin(2 * Math.PI * f * t * (1 + 0.004 * Math.sin(30 * t)))), 0)
        return gate * tone * 0.16 * Math.min(1, (1.3 - t) * 8)
      },
    },
    {
      name: "Kick",
      seconds: 0.6,
      render: (t) => Math.sin(2 * Math.PI * (45 * t + 90 * (1 - Math.exp(-t * 28)) / 28)) * envelope(t, 0.002, 0.18) * 0.9,
    },
    {
      name: "Clap",
      seconds: 0.45,
      render: (t) => {
        const bursts = [0, 0.011, 0.022, 0.034].reduce((sum, start) => sum + (t >= start ? Math.exp(-(t - start) * (start === 0.034 ? 14 : 180)) : 0), 0)
        return noise() * bursts * 0.45
      },
    },
    {
      name: "Riser",
      seconds: 3,
      render: (t) => {
        const f = 200 * Math.pow(12, t / 3)
        return (noise() * 0.25 + Math.sin(2 * Math.PI * f * t) * 0.2) * (t / 3) * Math.min(1, (3 - t) * 20)
      },
    },
  ],
  [
    {
      name: "Laser",
      seconds: 0.5,
      render: (t) => Math.sin(2 * Math.PI * (2400 * t - 2000 * t * t)) * envelope(t, 0.002, 0.12) * 0.4,
    },
    {
      name: "Snare",
      seconds: 0.4,
      render: (t) => (noise() * 0.6 + Math.sin(2 * Math.PI * 190 * t) * 0.4) * envelope(t, 0.001, 0.09) * 0.6,
    },
    {
      name: "Siren",
      seconds: 2,
      render: (t) => Math.sin(2 * Math.PI * (700 * t + (120 / (2 * Math.PI * 3)) * Math.sin(2 * Math.PI * 3 * t))) * 0.3 * Math.min(1, (2 - t) * 6, t * 30),
    },
    {
      name: "Impact",
      seconds: 2.5,
      render: (t) => (Math.sin(2 * Math.PI * 38 * t) * 0.8 + noise() * 0.3 * Math.exp(-t * 6)) * envelope(t, 0.003, 0.7),
    },
  ],
]

function renderSample(context: BaseAudioContext, definition: SampleDefinition) {
  const length = Math.floor(definition.seconds * context.sampleRate)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  noiseSeed = 7
  for (let i = 0; i < length; i++) data[i] = definition.render(i / context.sampleRate, context.sampleRate)
  return buffer
}

export { SAMPLE_BANKS, renderSample }
