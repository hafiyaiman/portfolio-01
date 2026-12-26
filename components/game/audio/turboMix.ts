type Induction = {
  /** 0 to 1. The small turbo of the S70 is at 1 from about 2,000 rpm on. */
  boost: number;
  load: number;
  rpm: number;
  /** 0 while the gearbox shifts. */
  cut: number;
};

/** The turbo's whistle and the hiss of air it draws in. A `quiet` car has a stock airbox and turbo: hardly heard over its engine. */
export function turboMix({ boost, load, rpm, cut }: Induction, quiet: boolean) {
  return {
    whistle: Math.pow(boost, 1.3) * (0.05 + load * 0.07) * (quiet ? 0.08 : 1),
    whistleTone: 1600 + boost * 3200,
    intake: (quiet ? 0.003 + load * 0.035 + boost * 0.01 : 0.01 + load * 0.16 + boost * 0.12) * cut,
    intakeTone: 400 + rpm * 0.22 + boost * (quiet ? 200 : 1400),
  };
}
