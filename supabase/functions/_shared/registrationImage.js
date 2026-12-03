// Sample local contrast so a blank photo, glare or a dark frame cannot reach OCR.
export function hasRegistrationImageDetail({ data, width, height }) {
  if (Math.min(width, height) < 240) return false;

  const luminance = (x, y) => {
    const offset = (y * width + x) * 4;
    return (77 * data[offset] + 150 * data[offset + 1] + 29 * data[offset + 2]) / 256;
  };
  let detail = 0;
  let samples = 0;
  const step = Math.max(2, Math.floor(Math.min(width, height) / 400));
  for (let y = step; y < height - step; y += step) {
    for (let x = step; x < width - step; x += step) {
      const current = luminance(x, y);
      if (Math.abs(current - luminance(x + step, y)) >= 22 ||
          Math.abs(current - luminance(x, y + step)) >= 22) {
        detail++;
      }
      samples++;
    }
  }
  return detail / samples >= 0.008;
}
