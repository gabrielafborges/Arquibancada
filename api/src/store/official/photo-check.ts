import sharp from 'sharp';

/**
 * Diz se a foto mostra só a peça (camisa, calça, boné...) em fundo de estúdio, sem modelo vestindo e
 * sem cenário. A loja mistura os dois tipos; a vitrine fica igual usando só o primeiro.
 *
 * - Fundo: a moldura da foto tem de ser de uma cor só, clara e neutra (branco, cinza claro). Cena de rua
 *   e close do tecido (a "moldura" é o próprio tecido colorido) não passam.
 * - Pele: a área com tom de pele tem de ser pequena e, principalmente, o alto do objeto não pode ser
 *   pele: numa foto com modelo ali fica o rosto; numa peça sozinha, a gola. Pele é medida em YCbCr, que
 *   separa bem o vermelho das camisas (Cr alto demais) do tom de pele.
 * - Enquadramento: o objeto não pode encostar nas bordas (close, textura) nem ser pequeno demais
 *   (detalhe minúsculo).
 * - Silhueta: alta, estreita e com o topo bem mais fino que o resto é uma pessoa de corpo inteiro (a
 *   cabeça), mesmo quando a pele não aparece na medida de cor. Calça também é alta e estreita, mas o
 *   cós em cima é largo.
 * - Preenchimento e contorno: a peça é um bloco que ocupa boa parte do retângulo em volta dela. Tabela
 *   de medidas e desenho técnico (linhas finas e texto) quase não preenchem e são quase só contorno.
 */
export interface PhotoCheck {
  productOnly: boolean;
  /** Parte da moldura com a cor do fundo (0 a 1). */
  plainBorder: number;
  /** Fundo claro e sem cor. */
  studioBackground: boolean;
  /** Parte da foto com tom de pele (0 a 1). */
  skin: number;
  /** Retângulo em volta do objeto, em fração da largura e da altura da foto. */
  box: { width: number; height: number };
  /** Parte do retângulo em volta do objeto que é objeto (0 a 1). */
  fill: number;
  /** Parte do objeto que é contorno (0 a 1): alto em linhas e texto. */
  outline: number;
  /** Parte do objeto com tom de pele (0 a 1). */
  skinInObject: number;
  /** Parte do alto-centro do objeto com tom de pele (0 a 1): o rosto, numa foto com modelo. */
  headSkin: number;
  /** Largura do topo do objeto (8% de cima) em relação à parte mais larga (0 a 1). */
  topWidth: number;
}

const SIDE = 160;
const RING = 7;
const MIN_PLAIN_BORDER = 0.9;
const MAX_SKIN = 0.03;
const MAX_HEAD_SKIN = 0.12;
const MIN_FILL = 0.12;
/** Objeto que ocupa mais que isso da largura e da altura é close, não foto da peça inteira. */
const MAX_BOX_SIDE = 0.97;
/** Área mínima do retângulo do objeto (fração da foto). */
const MIN_BOX_AREA = 0.16;
const MAX_OUTLINE = 0.6;
/** Pele em relação ao objeto: pega detalhe de pele num objeto pequeno (patch, rosto). */
const MAX_SKIN_IN_OBJECT = 0.15;
/** Silhueta de pessoa em pé: largura/altura abaixo disso e topo mais fino que isso. */
const PERSON_ASPECT = 0.5;
const PERSON_TOP = 0.45;

export async function checkPhoto(bytes: Buffer): Promise<PhotoCheck> {
  const px = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize(SIDE, SIDE, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const at = (x: number, y: number) => {
    const i = (y * SIDE + x) * 3;
    return [px[i], px[i + 1], px[i + 2]] as const;
  };

  const ring: (readonly [number, number, number])[] = [];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) if (x < RING || y < RING || x >= SIDE - RING || y >= SIDE - RING) ring.push(at(x, y));
  const median = (c: 0 | 1 | 2) => ring.map((p) => p[c]).sort((a, b) => a - b)[ring.length >> 1];
  const bg = [median(0), median(1), median(2)];
  const near = (p: readonly number[]) => Math.max(Math.abs(p[0] - bg[0]), Math.abs(p[1] - bg[1]), Math.abs(p[2] - bg[2])) <= 28;
  const plainBorder = ring.filter(near).length / ring.length;
  const studioBackground = Math.min(...bg) >= 110 && Math.max(...bg) - Math.min(...bg) <= 40;

  const isObject = new Uint8Array(SIDE * SIDE);
  const isSkin = new Uint8Array(SIDE * SIDE);
  let skin = 0;
  let solid = 0;
  let [x0, y0, x1, y1] = [SIDE, SIDE, -1, -1];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [r, g, b] = at(x, y);
      if (near([r, g, b])) continue;
      isObject[y * SIDE + x] = 1;
      solid++;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      const yy = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
      if (yy > 60 && cb >= 80 && cb <= 125 && cr >= 136 && cr <= 170 && r > g && g > b && r - b > 30) {
        skin++;
        isSkin[y * SIDE + x] = 1;
      }
    }
  let edge = 0;
  for (let y = 1; y < SIDE - 1; y++)
    for (let x = 1; x < SIDE - 1; x++) {
      const p = y * SIDE + x;
      if (isObject[p] && (!isObject[p - 1] || !isObject[p + 1] || !isObject[p - SIDE] || !isObject[p + SIDE])) edge++;
    }
  const outline = solid ? edge / solid : 1;
  // Alto-centro do objeto: quinto de cima, metade do meio.
  let head = 0;
  let headSkinPx = 0;
  if (x1 >= 0) {
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    for (let y = y0; y < y0 + Math.max(1, Math.round(bh * 0.2)); y++)
      for (let x = x0 + Math.round(bw * 0.25); x <= x0 + Math.round(bw * 0.75); x++) {
        if (!isObject[y * SIDE + x]) continue;
        head++;
        headSkinPx += isSkin[y * SIDE + x];
      }
  }
  const headSkin = head ? headSkinPx / head : 0;
  const box = x1 < 0 ? { width: 0, height: 0 } : { width: (x1 - x0 + 1) / SIDE, height: (y1 - y0 + 1) / SIDE };
  let topWidth = 0;
  if (x1 >= 0) {
    const span = (y: number) => {
      let a = -1;
      let z = -1;
      for (let x = x0; x <= x1; x++)
        if (isObject[y * SIDE + x]) {
          if (a < 0) a = x;
          z = x;
        }
      return a < 0 ? 0 : z - a + 1;
    };
    const widths = Array.from({ length: y1 - y0 + 1 }, (_, i) => span(y0 + i));
    const top = widths.slice(0, Math.max(1, Math.round(widths.length * 0.08)));
    topWidth = Math.max(...top) / Math.max(...widths);
  }
  const person = box.height > 0 && box.width / box.height < PERSON_ASPECT && topWidth < PERSON_TOP;
  const skinInObject = solid ? skin / solid : 0;
  skin /= SIDE * SIDE;
  const fill = x1 < 0 ? 0 : solid / ((x1 - x0 + 1) * (y1 - y0 + 1));

  return {
    productOnly:
      plainBorder >= MIN_PLAIN_BORDER &&
      studioBackground &&
      skin <= MAX_SKIN &&
      skinInObject <= MAX_SKIN_IN_OBJECT &&
      headSkin <= MAX_HEAD_SKIN &&
      !person &&
      fill >= MIN_FILL &&
      outline <= MAX_OUTLINE &&
      box.width * box.height >= MIN_BOX_AREA &&
      !(box.width >= MAX_BOX_SIDE && box.height >= MAX_BOX_SIDE),
    plainBorder,
    studioBackground,
    skin,
    box,
    fill,
    outline,
    skinInObject,
    headSkin,
    topWidth,
  };
}
