export const groundNotReady = () => false;

/** Whether collision is loaded around a position, in world metres. StreamedWorld
 * replaces `ready` while it runs; until then the car must wait. */
export const worldGround: { ready: (x: number, z: number) => boolean } = { ready: groundNotReady };
