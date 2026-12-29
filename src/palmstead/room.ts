import type { Room } from './sky';

const W = 16, H = 9;
/** Looks at a tiny copy of the camera picture to see how bright the room is, what colour its light is and where it comes from. */
export class RoomLight {
  private g: CanvasRenderingContext2D;
  constructor(private video: HTMLVideoElement) { const c = document.createElement('canvas'); c.width = W; c.height = H; this.g = c.getContext('2d', { willReadFrequently: true })!; }
  read(): Room | null {
    if (this.video.readyState < 2) return null;
    this.g.drawImage(this.video, 0, 0, W, H);
    const d = this.g.getImageData(0, 0, W, H).data, n = W * H, sum = [0, 0, 0];
    let left = 0, right = 0;
    for (let i = 0; i < n; i++) {
      const v = d[i * 4] * .2126 + d[i * 4 + 1] * .7152 + d[i * 4 + 2] * .0722, x = i % W;
      for (let k = 0; k < 3; k++) sum[k] += d[i * 4 + k];
      if (x < W / 2) right += v; else left += v;   // the picture on screen is mirrored
    }
    const [r, g, b] = sum.map((s) => s / n);
    return { r, g, b, level: (r * .2126 + g * .7152 + b * .0722) / 255, side: (right - left) / Math.max(right + left, 1) * 2.5 };
  }
}
