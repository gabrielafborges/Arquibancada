/**
 * "Pix copia e cola" no formato EMV do Banco Central (BR Code), com CRC16.
 * A chave é fictícia: o código só é aceito pelo banco de teste deste projeto.
 */

const tlv = (id: string, value: string) => `${id}${value.length.toString().padStart(2, '0')}${value}`;

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(payload, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export const PIX_TEST_KEY = 'pix-teste@arquibancada.dev';

export function buildBrCode(txid: string, amountCents: number): string {
  const body =
    tlv('00', '01') +
    tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', PIX_TEST_KEY)) +
    tlv('52', '0000') +
    tlv('53', '986') +
    tlv('54', (amountCents / 100).toFixed(2)) +
    tlv('58', 'BR') +
    tlv('59', 'ARQUIBANCADA TESTE') +
    tlv('60', 'SAO PAULO') +
    tlv('62', tlv('05', txid)) +
    '6304';
  return body + crc16(body);
}

function readTlv(data: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < data.length) {
    const id = data.slice(i, i + 2);
    const len = Number(data.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(len) || i + 4 + len > data.length) throw new Error('BR Code malformado.');
    out.set(id, data.slice(i + 4, i + 4 + len));
    i += 4 + len;
  }
  return out;
}

/** O que um app de banco faz ao ler o QR: confere o CRC e extrai chave, valor e txid. */
export function parseBrCode(code: string): { key: string; amountCents: number; txid: string } {
  const trimmed = code.trim();
  if (trimmed.length > 512 || !trimmed.endsWith(crc16(trimmed.slice(0, -4)))) throw new Error('Código Pix inválido.');
  const fields = readTlv(trimmed);
  const account = readTlv(fields.get('26') ?? '');
  const extra = readTlv(fields.get('62') ?? '');
  const amount = fields.get('54');
  const txid = extra.get('05');
  if (!amount || !/^\d+\.\d{2}$/.test(amount) || !txid) throw new Error('Código Pix sem valor ou identificador.');
  return { key: account.get('01') ?? '', amountCents: Math.round(Number(amount) * 100), txid };
}
