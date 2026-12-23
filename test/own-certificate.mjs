// A certificate made on the spot and signed by itself, for a test's own https server: no key is kept in the tree, and
// no other program is needed to make one.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const der = (tag, ...parts) => {
  const body = Buffer.concat(parts), n = body.length;
  return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
};
const hex = (text) => Buffer.from(text, 'hex');

/** `{ key, cert }` (PEM) for `host`, good from last year's start to the end of the next. */
export function ownCertificate(host) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), year = new Date().getUTCFullYear();
  const ecdsaSha256 = der(0x30, hex('06082a8648ce3d040302')), day = (y) => der(0x18, Buffer.from(`${y}0101000000Z`));
  const name = der(0x30, der(0x31, der(0x30, hex('0603550403'), der(0x0c, Buffer.from(host)))));
  const altName = der(0x30, hex('0603551d11'), der(0x04, der(0x30, der(0x82, Buffer.from(host)))));
  const body = der(0x30, der(0xa0, der(0x02, hex('02'))), der(0x02, hex('01'), randomBytes(8)), ecdsaSha256, name,
    der(0x30, day(year - 1), day(year + 2)), name, publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, der(0x30, altName)));
  const cert = der(0x30, body, ecdsaSha256, der(0x03, hex('00'), sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n` };
}
