const SIZE = 480;

/** A centred square crop as a JPEG data URL, mirrored like a selfie when asked. */
export function squareJpeg(
  source: CanvasImageSource,
  width: number,
  height: number,
  mirror: boolean,
) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const side = Math.min(width, height);
  if (mirror) {
    ctx.translate(SIZE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL("image/jpeg", 0.8);
}
