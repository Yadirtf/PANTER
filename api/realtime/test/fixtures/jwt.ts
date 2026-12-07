import {
  ACCESS_TOKEN_TTL_SECONDS,
  ActiveMode,
  JWT_AUDIENCE,
  JWT_ISSUER,
  Role,
  type Role as RoleType,
} from '@panter/contracts';
import { importPKCS8, SignJWT } from 'jose';

/**
 * Pareja de llaves RS256 DESECHABLE, solo para las pruebas. La pública coincide con la
 * `JWT_PUBLIC_KEY` de wrangler.jsonc (entorno de pruebas). No es la llave real de ningún ambiente.
 */
const TEST_PRIVATE_KEY_PEM = [
  '-----BEGIN PRIVATE KEY-----',
  'MIIEuwIBADANBgkqhkiG9w0BAQEFAASCBKUwggShAgEAAoIBAQCiKfmGiTzWz/Bg',
  'Tz4wo1TccMWoLEOtDdqmPZGVzgrtQprUirAFX8ZUQl3SpczGn2pnNYi9DmpSMl5z',
  'eb9Toggv1lVFkKgeqYd8OsfRNAFYcXoTs1gXnHSNVBA1He6r3P3l6kK/sBvDi4S7',
  'jvEesn8Haa8DPTp77vNzM14CZZFQiYhXgoSQACK220MkjwUZIoxD1KBQeJKx/UXX',
  '8z388R4uGSAAVRQ8+OrmgNo+0LyA+YwL8MCvVWHZ9rm9/5UsHY742nfhK2egZ60j',
  '1CyuFoscKocWxCgj9NTsg5HLUBwyyAp0S8KXWqsj4dE48hm8L6fFBOaKe6Yfbvt2',
  'SoMnaLkHAgMBAAECggEABNAnH6b0ydFr1TKflL+m9ftY5S1vKB9C+pqANt3h4CSR',
  'G4wu6PHsnTVHu0gALx2t1vi1TBs17PuhZwmu3pNuwnC49jLIHU+IfcJG36mMqAHc',
  '5Dch/w1ok4XyYd6Mu3LN4bmVbUK+XYxHY8O8hLM6kaSW37XnsE7+0HquqHaNnMIe',
  'xArDTBRVMW4hzQE0GCtX3Mx8yYCqJNqufHat0btUjtog6wWjfnHG7I22KwVnNnoO',
  'H/RheQC8q8KIFLBAomaCHYLjus1CyTBX57BiBNpAHqItp1R5mozPJLAhP4nDM7AY',
  'kkNiKw1XAzdimyLPzyMbRlkIrLmLNaM1pZQ5SRobgQKBgQDhipJfuzSufRD5an/8',
  'mCpt74LHBHwUHpENlnXvZWQG1Y1HQ+ejziGbzBXkQt4O4TI7WnjB5Ns9Yw5MrAmJ',
  '5Cqs6oQThMO8yUJMbRTvBX9Dp7hyISuwU3zYbw/mC8V2nIHpgr2ZggVr9N/XmPFM',
  'w4xJpNVHiBUbELhqieFz0pkQgQKBgQC4EFFV9ruJk9VQDET6xHh0S3S2tQQbwezj',
  'SJi1yNzUYIzBF7C7l6A578JGleX4G7fhuWiKduwSBI676x1f11bQxNVn+hhGKq2l',
  'UkUllk5IuG0K//nHdLouhgOooiAwIhcnf6eBDMyhAUmMrCpwogHUg2wBIhbijZga',
  '8UwDpB6FhwKBgQDTHIImWXTWXvqke6uRJF2Syb3/y5LYwkPEFDIQAze9reav7j/E',
  'dA3BZyaWooB4LRJ3vBeMZktRCoc3/VBwYcIQWPOH0Z3l9/y2zOPrV5noGfXr3mCm',
  'i38wl8Sp8BrFC3oOuPH/3lR02KEtjVtQHzoRNNjuO9KFowD7uFPvthDQAQJ/fdKp',
  'xxnjGSj1qMK6ZLHppZXvMvaK2G64gKYfviSQ0J0vms+XAKWl4fUD2Tye9/v6t1MH',
  'I6AnwCldaRhP/DQ4JH5pY6qS7WQ/T8PtgMQ+v3dTEzHojXA91Y/G8H/jgQPM0DNz',
  'TcRyHZ3DqWYHnPciSSONsTicbEJeuAw66kJGmwKBgGuE7qdyuRwFty/RpRetYpCk',
  'lfRoDk4MlHNVc537ouhj498ZEzkTe51jdgJh+PIXatPY27ELi3C73AP1brGNhXOF',
  'wC5oCnXguI022LEmazlhkIJrHliQ8kpWPqsTrtJiwCvnHfmUX1DV62RRiECGZASC',
  'MU6/0whx6SKzoiCTdVod',
  '-----END PRIVATE KEY-----',
].join('\n');

const UUID = '11111111-1111-4111-8111-111111111111';

export interface TokenOptions {
  sub?: string;
  roles?: RoleType[];
  activeMode?: ActiveMode;
  /** Segundos de vigencia; negativo o 0 produce un token vencido. */
  ttlSeconds?: number;
  issuer?: string;
  audience?: string;
}

/** Firma un access token de prueba con la privada desechable. */
export async function signTestToken(options: TokenOptions = {}): Promise<string> {
  const key = await importPKCS8(TEST_PRIVATE_KEY_PEM, 'RS256');
  const iat = Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? ACCESS_TOKEN_TTL_SECONDS;
  return new SignJWT({
    roles: options.roles ?? [Role.DRIVER],
    activeMode: options.activeMode ?? ActiveMode.DRIVER,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test', typ: 'JWT' })
    .setSubject(options.sub ?? UUID)
    .setIssuer(options.issuer ?? JWT_ISSUER)
    .setAudience(options.audience ?? JWT_AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ttl)
    .setJti(crypto.randomUUID())
    .sign(key);
}

/** Firma un token con otra pareja de llaves (para probar el rechazo de firma inválida). */
export async function signWithForeignKey(): Promise<string> {
  const { privateKey } = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const iat = Math.floor(Date.now() / 1000);
  return new SignJWT({ roles: [Role.DRIVER], activeMode: ActiveMode.DRIVER })
    .setProtectedHeader({ alg: 'RS256', kid: 'otra', typ: 'JWT' })
    .setSubject(UUID)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 900)
    .sign(privateKey);
}

export const TEST_DRIVER_ID = UUID;
