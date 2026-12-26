// What a picture is, by its own first bytes: never by its name.
/** `{ kind, width, height }`, or null for bytes that are no picture known here. */
export function pictureFacts(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) return { kind: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const mark = b[i + 1];
      if (mark === 0xff) {
        i++;
        continue;
      }
      if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd9)) {
        i += 2;
        continue;
      }
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
        return { kind: 'jpeg', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      i += 2 + b.readUInt16BE(i + 2);
    }
    return { kind: 'jpeg', width: 0, height: 0 };
  }
  const word = (o, n = 4) => b.toString('latin1', o, o + n), none = (kind) => ({ kind, width: 0, height: 0 });
  if (word(0) === 'RIFF' && word(8) === 'WEBP') return none('webp');
  if (word(4) === 'ftyp') return none(/avi[fs]/.test(word(8)) ? 'avif' : 'heic');
  if (word(1, 3) === 'KTX') return none('ktx');
  if (word(0) === 'DDS ') return none('dds');
  if (word(0, 3) === 'GIF') return none('gif');
  if (word(0, 2) === 'BM') return none('bmp');
  if (word(0) === 'II*\0' || word(0) === 'MM\0*') return none('tiff');
  return null;
}
/** A picture as the workshop holds it. A kind without a sign of its own at its start (TGA) goes by the name's ending. */
export function pictureOf(bytes, name, file = '') {
  const ending = /\.(tga|psd)$/i.exec(file)?.[1].toLowerCase();
  return { name, bytes, ...(pictureFacts(bytes) ?? { kind: ending ?? 'unknown', width: 0, height: 0 }) };
}
