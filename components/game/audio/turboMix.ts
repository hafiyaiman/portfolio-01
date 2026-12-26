type Induction = {
  /** 0 to 1. */
  boost: number;
  load: number;
  rpm: number;
  /** Below 1 while the gearbox shifts. */
  cut: number;
};

/** The turbo's whistle and the hiss of air it draws in. A `quiet` car has a stock airbox, and nobody behind it hears either. */
export function turboMix({ boost, load, rpm, cut }: Induction, quiet: boolean) {
  return {
    whistle: quiet ? 0 : Math.pow(boost, 1.3) * (0.05 + load * 0.07),
    whistleTone: 1600 + boost * 3200,
    intake: quiet ? 0 : (0.01 + load * 0.16 + boost * 0.12) * cut,
    intakeTone: 400 + rpm * 0.22 + boost * 1400,
  };
}
