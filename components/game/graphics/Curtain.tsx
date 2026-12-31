"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { drawPicture } from "./picture";
import { compileAhead, shadersReady } from "./compileAhead";

/** Frames drawn behind the loading picture: the textures go to the graphics card, and the car gets its first reflection, of which "basic" draws one of six sides every fourth frame. */
const HIDDEN_FRAMES = 26;

/** Put this in a scene while a loading picture covers it. It draws nothing until all of the scene is there with its shaders. Then come a few frames, and the picture may go: take this away in `onOpen`. Lighting waits until `onDraw`. */
export function Curtain({ loaded, onDraw, onOpen }: { loaded: boolean; onDraw: () => void; onOpen: () => void }) {
  const drawn = useRef(-1), fence = useRef<WebGLSync | null>(null);
  // A frame with a priority above zero draws instead of React Three Fiber.
  useFrame(({ gl, scene, camera, invalidate }, dt) => {
    // A paused canvas only goes on when asked.
    invalidate();
    // Also between the hidden frames: the car's first live reflection changes its shaders.
    compileAhead(gl, scene, camera);
    if (!shadersReady(gl)) return;
    if (drawn.current < 0) {
      if (!loaded) return;
      drawn.current = 0;
      onDraw();
    }
    const context = gl.getContext() as WebGL2RenderingContext;
    // The graphics card may be far behind. Shown before it is done, the first picture would stand still.
    if (fence.current && context.getSyncParameter(fence.current, context.SYNC_STATUS) !== context.SIGNALED) return;
    context.deleteSync(fence.current);
    fence.current = null;
    if (drawn.current === HIDDEN_FRAMES) return onOpen();
    drawPicture(gl, scene, camera, dt);
    drawn.current++;
    fence.current = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    context.flush();
  }, 1);
  return null;
}
