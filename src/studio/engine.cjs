const path = require("node:path");
const asset = (f) => path.join(process.cwd(),"src","studio",f);
const fs = require("node:fs"),
  sharp = require("sharp"),
  ort = require("onnxruntime-node"),
  detect = require("./plates.cjs");
const W = 1600,
  H = 1200,
  N = W * H;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b));
const q = (xs, t) => xs.sort((a, b) => a - b)[Math.floor(t * (xs.length - 1))];
const svg = (body) =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">' +
      body +
      "</svg>",
  );
const raw = (b, c = 4) =>
  sharp(b, { raw: { width: W, height: H, channels: c } });
const logo = fs
  .readFileSync(asset("opportunity.svg"), "utf8")
  .split('<g id="Vrstva_1">')[1]
  .split("</svg>")[0];
function plate(b, rgb, brand) {
  const x = b.x * W,
    y = b.y * H,
    w = b.w * W,
    h = b.h * H;
  // Estimate inclination from the strongest pair of long horizontal edges.
  let slope = 0,
    best = -Infinity,
    top = -h * 0.46,
    bottom = h * 0.46;
  const lum = (i) => rgb[i + 1] * 0.6 + rgb[i] * 0.3 + rgb[i + 2] * 0.1;
  for (let k = -75; k <= 75; k += 2) {
    let edges = [-Infinity, -Infinity],
      ys = [];
    for (let dy = -Math.ceil(h * 0.62); dy <= h * 0.62; dy += 2) {
      if (Math.abs(dy) < h * 0.13) continue;
      let sum = 0;
      for (let dx = -w * 0.36; dx < w * 0.36; dx += 3) {
        const i =
          4 * (Math.round(x + dx) + W * Math.round(y + dy + (k * dx) / 100));
        sum += lum(i + W * 8) - lum(i - W * 8);
      }
      const side = dy > 0 ? 1 : 0,
        s = sum * (side ? -1 : 1);
      if (s > edges[side]) {
        edges[side] = s;
        ys[side] = dy;
      }
    }
    if (edges[0] + edges[1] > best) {
      best = edges[0] + edges[1];
      slope = k / 100;
      top = ys[0];
      bottom = ys[1];
    }
  }
  const half = Math.max(h * 0.31, (h - Math.abs(slope) * w) * 0.51);
  const pts = [
    [-1, Math.min(top, -half) - h * 0.10],
    [1, Math.min(top, -half) - h * 0.10],
    [1, Math.max(bottom, half) + h * 0.10],
    [-1, Math.max(bottom, half) + h * 0.10],
  ];
  const height = pts[2][1] - pts[0][1];
  const factor = Math.min((0.91 * w) / 1719, (0.79 * height) / 241);
  const mark = brand
    ? '<g transform="matrix(' +
      [
        factor,
        slope * factor,
        0,
        factor,
        x - 859 * factor,
        y + (pts[2][1] + pts[0][1]) / 2 - 120 * factor - 859 * slope * factor,
      ].join(" ") +
      ')" fill="#ffd500"><g>' +
      logo +
      "</g>"
    : "";
  return (
    '<polygon fill="#17191e" stroke="#101216" stroke-width="2" points="' +
    pts
      .map(([s, t]) =>
        [x + s * w * 0.56, y + t + s * w * 0.56 * slope].join(","),
      )
      .join(" ") +
    '"/>' +
    mark
  );
}
async function render(file, mask, net, opts) {
  const img = await sharp(file).ensureAlpha().raw().toBuffer();
  let lo = [],
    hi = [];
  for (let i = 0; i < N; i += 47) {
    const u = (i % W) / W,
      v = i / N;
    if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) lo.push(mask[i]);
    if (u > 0.39 && u < 0.61 && v > 0.44 && v < 0.61) hi.push(mask[i]);
  }
  const a = q(lo, 0.5),
    b = q(hi, 0.5);
  if (b - a < 8) throw Error("Insufficient mask contrast");
  let left = W,
    right = 0,
    top = H,
    bottom = 0;
  const base = new Int32Array(W);
  for (let i = 0; i < N; i++) {
    const alpha = clamp(((mask[i] - a) / (b - a) - 0.37) * 4);
    img[4 * i + 3] = 255 * alpha;
    if (alpha > 0.6) {
      const x = i % W,
        y = Math.floor(i / W);
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      base[x] = y;
    }
  }
  const boxes = (await detect(net, file)).filter(
    (t) =>
      t.score > 0.6 && t.w >= 0.06 &&
      img[4 * (Math.round(t.x * W) + W * Math.round(t.y * H)) + 3] > 128,
  );
  const polys = boxes.map((t) => plate(t, img, opts.brand)).join("");
  // White paint only: correct neutral midtones without clipping highlights.
  const levels = [];
  for (let i = 0; i < N; i += 17) {
    let [r, g, b] = img.subarray(4 * i, 4 * i + 3);
    if (
      img[4 * i + 3] > 220 &&
      g > 122 &&
      g < 241 &&
      Math.max(r, g, b) - Math.min(r, g, b) < 48
    )
      levels.push(g);
  }
  const gain = !opts.white
    ? 1
    : clamp(197 / (q(levels, 0.52) || 197), 0.91, 1.22);
  for (let i = 0; i < img.length; i += 4) {
    if (!img[i + 3]) continue;
    let r = img[i],
      g = img[i + 1],
      b = img[i + 2],
      gray = (r + 2 * g + b) / 4;
    const p = !opts.white
      ? 0
      : clamp((gray - 62) / 65) *
        clamp((78 - Math.max(r, g, b) + Math.min(r, g, b)) / 42) *
        clamp((255 - gray) / 32);
    for (let j = 0; j < 3; j++)
      img[i + j] = clamp(
        Math.round(
          img[i + j] + p * (gray * (gain - 1) + 0.77 * (gray - img[i + j])),
        ),
        0,
        255,
      );
  }
  if (opts.glass) glass(img, { left, right, top, bottom });
  const cut = await raw(img)
    .composite([{ input: svg(polys) }])
    .png()
    .toBuffer();
  const pixels = await sharp(cut).raw().toBuffer();
  const mirror = Buffer.alloc(4 * N),
    shadow = Buffer.alloc(N),
    contact = Buffer.alloc(N);
  for (let x = left; x <= right; x++) {
    if (!base[x]) continue;
    const foot = base[x],
      depth = bottom - foot;
    // Soil contact follows the tire envelope, not every contour of the bumper.
    let plane = foot;
    for (let j = Math.max(left, x - 380); j <= Math.min(right, x + 380); j++)
      plane = Math.max(plane, base[j] - 0.0014 * (x - j) ** 2);
    const gap = plane - foot;
    for (let y = foot; y < H; y++) {
      const d = y - foot,
        fade = clamp((H - y) / 78) * clamp((W - x) / 66) * clamp(x / 66);
      const j = W * y + x;
      shadow[j] = Math.round(240 * fade * Math.exp(-((d + 3) ** 2) / 1960));
      contact[j] = Math.round(
        255 * fade * Math.exp((-d * d) / 105) * Math.exp(-gap / 45),
      );
      const sy = foot - Math.round((d - gap * 2) * 1.12);
      if (sy < 0 || sy >= H) continue;
      const si = 4 * (sy * W + x);
      for (let k = 0; k < 3; k++) mirror[4 * j + k] = pixels[si + k];
      mirror[4 * j + 3] = Math.round(
        pixels[si + 3] * opts.reflection * fade * Math.exp(-d / 135),
      );
    }
  }
  const layers = [{ input: await raw(mirror).blur(6).png().toBuffer() }];
  for (const [m, blur, strength] of [
    [shadow, 56, 0.85],
    [shadow, 16, 0.91],
    [contact, 4, 1],
  ]) {
    const alpha = await raw(m, 1)
      .greyscale()
      .blur(blur)
      .linear(strength * opts.shadow)
      .raw()
      .toBuffer();
    layers.push({
      input: await sharp({
        create: { width: W, height: H, channels: 3, background: "#100f16" },
      })
        .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } })
        .png()
        .toBuffer(),
    });
  }
  layers.push({ input: cut });
  const all = await sharp({
    create: { width: W, height: H, channels: 4, background: "#00000000" },
  })
    .composite(layers)
    .png()
    .toBuffer();
  const scale = Math.min(
    (W * 0.86) / (right - left + 1),
    (H * 0.8) / (bottom - top + 1),
  );
  const dx = Math.round(W / 2 - ((left + right) * scale) / 2),
    dy = Math.round(H / 2 - ((top + bottom) * scale) / 2);
  const width = Math.round(W * scale),
    height = Math.round(H * scale);
  const scaled = await sharp(all)
    .resize(width, height)
    .ensureAlpha()
    .raw()
    .toBuffer();
  for (let i = 3; i < scaled.length; i += 4) {
    const y = Math.floor(i / (4 * width));
    if (y > bottom * scale)
      scaled[i] *= clamp(
        (height - y - 1) / Math.max(1, (height - bottom * scale) * 0.64),
      );
  }
  const resized = await sharp(scaled, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
  const input = await sharp(resized)
    .extract({
      left: Math.max(0, -dx),
      top: Math.max(0, -dy),
      width: Math.min(W, dx + width) - Math.max(0, dx),
      height: Math.min(H, dy + height) - Math.max(0, dy),
    })
    .png()
    .toBuffer();
  const result = await sharp(asset(opts.classic ? "bg.png" : "showroom.jpg"))
    .resize(W, H)
    .composite([{ input, left: Math.max(0, dx), top: Math.max(0, dy) }])
    .jpeg({ quality: 96, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return { result, plates: boxes.length };
}
// Restrict treatment to light patches enclosed by dark glazing. Preserve pillars and highlights.
function glass(img, { left, right, top, bottom }) {
  const w = right - left,
    h = bottom - top;
  const lum = new Uint8Array(N),
    m = new Uint8Array(N);
  for (let i = 0; i < N; i++)
    lum[i] = img[4 * i + 3] > 200 ? img[4 * i + 1] : 255;
  for (let y = top + Math.floor(h * 0.07); y < top + h * 0.39; y++) {
    for (let x = left + Math.floor(w * 0.12); x < right - w * 0.12; x++) {
      const j = y * W + x,
        L = lum[j];
      if (L < 38 || L > 190) continue;
      let dark = 0;
      for (const [step, max] of [
        [1, w * 0.12],
        [-1, w * 0.12],
        [W, h * 0.09],
        [-W, h * 0.09],
      ]) {
        let streak = 0;
        for (let d = 1; d < max; d += 3) {
          const t = lum[j + d * step];
          if (t > 219) break;
          streak = t < 51 ? streak + 1 : 0;
          if (streak >= 3) {
            dark++;
            break;
          }
        }
      }
      if (dark === 4) m[j] = 1;
    }
  }
  for (let j = 0; j < N; j++)
    if (m[j]) {
      const i = j * 4,
        t = clamp((lum[j] - 38) / 29) * clamp((190 - lum[j]) / 32) * 0.87;
      for (let k = 0; k < 3; k++)
        img[i + k] = Math.round(
          img[i + k] * (1 - t) + (53 + k * 4 + lum[j] * 0.07) * t,
        );
    }
}
let models;
async function init(){
 const open=f=>ort.InferenceSession.create(asset(f),{intraOpNumThreads:2,enableCpuMemArena:false})
 return [await open('small.onnx'),await open('plate.onnx')]
}
async function processPhoto(bytes, options = {}, cached) {
  const opts = {
    white: !!options.white,
    brand: options.brand !== false,
    glass: options.glass !== false,
    classic: !!options.classic,
    shadow: clamp(Number(options.shadow ?? 1), 0.3, 1.3),
    reflection: clamp(Number(options.reflection ?? 0.31), 0, 0.55),
  };
  const [seg, net] = await (models ??= init().catch(e=>{models=null;throw e}));
  const photo = sharp(bytes, { limitInputPixels: 50000000 })
    .rotate()
    .flatten({ background: "#eee" })
    .toColourspace("srgb");
  const file = await photo
    .resize(W, H, { fit: "contain", background: "#cccccc" })
    .png()
    .toBuffer();
  let mask = cached;
  if (!mask) {
    const rgb = await sharp(file)
      .resize(320, 320, { fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer();
    const n = 320 ** 2,
      data = new Float32Array(3 * n);
    for (let i = 0; i < data.length; i++)
      data[(i % 3) * n + Math.floor(i / 3)] =
        (rgb[i] / 255 - [0.485, 0.456, 0.406][i % 3]) /
        [0.229, 0.224, 0.225][i % 3];
    const out = seg.outputNames[0];
    const values = (
      await seg.run(
        {
          [seg.inputNames[0]]: new ort.Tensor(
            "float32",
            data,
            [1, 3, 320, 320],
          ),
        },
        [out],
      )
    )[out].data;
    let min = Infinity,
      max = -Infinity;
    for (const x of values) {
      min = Math.min(x, min);
      max = Math.max(x, max);
    }
    if (!(max > min)) throw Error("Missing mask");
    mask = await sharp(
      Buffer.from(
        values.map((x) => Math.round(((x - min) * 255) / (max - min))),
      ),
      { raw: { width: 320, height: 320, channels: 1 } },
    )
      .resize(W, H, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();
  }
  return { ...(await render(file, mask, net, opts)), mask };
}
module.exports = processPhoto;
