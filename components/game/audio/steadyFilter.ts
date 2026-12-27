/** A filter whose pitch glides is worked out again for every sample, 48,000 times a second. Once per 128 samples sounds the same. */
export function steadyFilter(context: BaseAudioContext) {
  const filter = context.createBiquadFilter();
  // Older browsers keep some of these fixed.
  for (const param of [filter.frequency, filter.Q, filter.gain, filter.detune]) try { param.automationRate = "k-rate"; } catch {}
  return filter;
}
