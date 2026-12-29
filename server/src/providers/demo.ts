import sharp from 'sharp'
import type { Sharp } from 'sharp'
import { sha256 } from '../lib/crypto.js'
import type { Request, Output } from './common.js'

function poster({ input }: Request, index: number) {
  const [x, y] = (input.aspect || '1:1').split(':').map(Number)
  const edge = ({ '1K': 1024, '2K': 2048, '4K': 4096 })[input.imageSize!] || (x === y ? 1024 : 1200)
  const [width, height] = input.size && input.size !== 'auto' ? input.size.split('x').map(Number)
    : [x, y].map(side => Math.round(edge * side / Math.max(x, y)))
  const seed = parseInt(sha256(input.prompt + index).slice(0, 4), 16)
  const sunX = 320 + seed % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#1e3158"/><stop offset=".58" stop-color="#fea77f"/><stop offset="1" stop-color="#ffe7ac"/></linearGradient>
    <linearGradient id="sea" x2=".3" y2="1"><stop stop-color="#ffc29b"/><stop offset="1" stop-color="#115062"/></linearGradient></defs>
    <rect width="1000" height="1000" fill="url(#sky)"/>
    <circle cx="${sunX}" cy="442" r="168" fill="#fff6cc"/>
    <circle cx="${sunX}" cy="442" r="193" stroke="#fff6cc" fill="none" opacity=".65"/>
    <path fill="#875977" d="M0 315L248 506L374 446L596 590L790 425L1000 272V700H0Z"/>
    <path fill="#153853" d="M0 476L169 500L452 616L791 516L1000 370V700H0Z"/>
    <rect y="607" width="1000" height="393" fill="url(#sea)"/>
    ${Array.from({ length: 48 }, (_, i) => `<path stroke="#fff2bc" stroke-width="${1 + i % 3}" d="M${sunX - 130 + i * 79 % 180} ${609 + i * 5}h${18 + i * 71 % 128}"/>`).join('')}
    <path fill="#0b2638" d="M0 575L263 710L156 740L350 824L1000 955V1000H0Z"/>
  </svg>`
  return sharp(Buffer.from(svg)).modulate({ hue: seed % 360 })
}

export async function demo(request: Request) {
  const { input, mask, images, count } = request
  const output: Output[] = []
  for (let index = 0; index < count; index++) {
    let image: Sharp
    if (input.op === 'create') image = poster(request, index)
    else if (mask) {
      const { data, info } = await sharp(images[0]).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const alpha = await sharp(mask).resize(info.width, info.height, { fit: 'fill', kernel: 'nearest' })
        .ensureAlpha().extractChannel('alpha').raw().toBuffer()
      for (const [i, painted] of alpha.entries()) {
        if (!painted) continue
        const offset = i * 4
        data[offset] = 255 - Math.floor(data[offset] / 3)
        data[offset + 1] = Math.floor(data[offset + 1] / 3)
        data[offset + 2] = 255 - Math.floor(data[offset + 2] / 2)
        data[offset + 3] = 255
      }
      image = sharp(data, { raw: info })
    } else image = sharp(images[0]).modulate({ hue: 32, saturation: 1.28, brightness: 1.08 })
    output.push({ data: await image.toFormat(input.format || 'png', { quality: input.compression ?? 94 }).toBuffer() })
  }
  return output
}
