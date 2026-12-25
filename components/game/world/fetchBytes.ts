/** Downloads a file, giving up only when no data arrives for `stallMs`. A total
 * time limit would never let a slow but working connection finish. */
export async function fetchBytes(url: string, signal: AbortSignal, stallMs = 15_000): Promise<ArrayBuffer> {
  const stall = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const moving = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stall.abort(new Error(`${url} stopped downloading`)), stallMs);
  };
  const abort = () => stall.abort(signal.reason);
  signal.addEventListener("abort", abort);
  if (signal.aborted) abort();
  moving();
  try {
    const response = await fetch(url, { signal: stall.signal });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const progress = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        moving();
        controller.enqueue(chunk);
      },
    });
    return await new Response(response.body?.pipeThrough(progress)).arrayBuffer();
  } finally {
    clearTimeout(timer!);
    signal.removeEventListener("abort", abort);
    // Frees the connection of an error response whose body nobody reads.
    stall.abort();
  }
}
