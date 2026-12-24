// Pinta los dibujitos del chat (public/wall-phone-*.svg) en imágenes a 3x sobre el color del fondo.
// Se corre a mano solo si cambia el dibujo o el color: node scripts/fondo.mjs
import { readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const SIDE = 560 // puntos que mide el cuadro que se repite (igual que .wall img en styles.css)
const BACK = { light: '#efeae2', dark: '#0b0b0b' } // --chat-bg
const dir = new URL('../public/', import.meta.url)
for (const [name, background] of Object.entries(BACK)) {
	const svg = await readFile(new URL(`wall-phone-${name}.svg`, dir))
	const png = await sharp(svg, { density: 72 * SIDE * 3 / 1000 }) // el dibujo mide 1000: sale directo a su tamaño, sin reescalar
		.resize(SIDE * 3, SIDE * 3).flatten({ background }).removeAlpha()
		.png({ palette: true, colours: 16, dither: 0, effort: 10, compressionLevel: 9 }).toBuffer()
	await writeFile(new URL(`wall-phone-${name}.png`, dir), png)
	console.log(name, png.length)
}
