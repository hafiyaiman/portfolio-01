/** Downsample on the GPU and download only after the fence signals. */
export function replayReadback(gl: WebGLRenderingContext | WebGL2RenderingContext, width: number, height: number) {
  if (!("fenceSync" in gl)) return;
  const attributes = gl.getContextAttributes();
  // The game uses a single-sample drawing buffer. A multisampled buffer cannot
  // resolve and resize in the same blit.
  if (!attributes || attributes.antialias) return;
  const target = gl.createFramebuffer(), color = gl.createRenderbuffer(), pixels = gl.createBuffer();
  let fence: WebGLSync | null = null, at = 0;
  const dispose = () => {
    if (fence) gl.deleteSync(fence);
    gl.deleteFramebuffer(target);
    gl.deleteRenderbuffer(color);
    gl.deleteBuffer(pixels);
  };
  if (!target || !color || !pixels) { dispose(); return; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.bindRenderbuffer(gl.RENDERBUFFER, color);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
  gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
  const complete = gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!complete) { dispose(); return; }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixels);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height * 4, gl.STREAM_READ);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);

  return {
    dispose,
    // Called after Three.js draws to the default framebuffer. Restore both bindings.
    queue(now: number) {
      const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
      if (fence || !w || !h) return false;
      const wide = Math.floor(Math.min(w, h * width / height)), high = Math.floor(wide * height / width);
      if (!wide || !high) return false;
      const left = Math.floor((w - wide) / 2), bottom = Math.floor((h - high) * 0.42);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(left, bottom, left + wide, bottom + high, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixels);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      at = now;
      return !!fence;
    },
    take(buffer: () => Uint8Array) {
      if (!fence) return;
      const ready = gl.clientWaitSync(fence, 0, 0);
      if (ready === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(fence);
      fence = null;
      if (ready === gl.WAIT_FAILED) return;
      const rgba = buffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixels);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rgba);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return { at, rgba };
    },
  };
}
