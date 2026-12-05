import sharp from 'sharp';

const [out, ...files] = process.argv.slice(2);
const W = 640,
  H = 400;
const comps = [];
for (const [i, f] of files.entries())
  comps.push({
    input: await sharp(f).resize(W, H).png().toBuffer(),
    left: (i % 2) * W,
    top: Math.floor(i / 2) * H,
  });
await sharp({
  create: {
    width: W * 2,
    height: H * Math.ceil(files.length / 2),
    channels: 3,
    background: '#fff',
  },
})
  .composite(comps)
  .png()
  .toFile(out);
