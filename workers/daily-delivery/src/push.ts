// Web Push helpers: VAPID key import + JWT signing (RFC 8292), payload encryption
// (RFC 8291, aes128gcm) and the push-service allowlist. No dependencies, so the tests
// can run them under Node's WebCrypto.

// Hosts of the browser push services. Subscriptions pointing anywhere else are never
// POSTed to. Keep in step with mq_push_endpoint_allowed() in supabase/migrations/009.
const PUSH_HOSTS = new Set([
    "fcm.googleapis.com", // Chrome, Edge (Chromium), Opera, Brave, Samsung Internet
    "jmt17.google.com", // Chromium's other FCM send host (push_messaging_constants.cc)
    "updates.push.services.mozilla.com", // Firefox
    "web.push.apple.com", // Safari 16+ on macOS, iOS/iPadOS 16.4+ home-screen apps
]);
const PUSH_HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"]; // WNS (legacy Edge), Apple

/** True only for https URLs on a known push service, default port, no user info. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
    let url: URL;
    try {
        url = new URL(endpoint);
    } catch {
        return false;
    }
    if (url.protocol !== "https:" || url.username || url.password) return false;
    if (url.port && url.port !== "443") return false;
    const host = url.hostname.toLowerCase();
    return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

// ── VAPID ────────────────────────────────────────────────────────────────

const keyCache = new Map<string, Promise<CryptoKey>>();

/**
 * Imports the VAPID signing key. Accepts either
 *  - the raw base64url private key from `web-push generate-vapid-keys` (32 bytes), with
 *    x/y taken from VAPID_PUBLIC_KEY (raw uncompressed P-256 point, 65 bytes), or
 *  - a JWK JSON string {"kty":"EC","crv":"P-256","d","x","y"}.
 * Either way the key must match VAPID_PUBLIC_KEY, because that is what the browser
 * subscribed with and what goes in the `k=` header.
 */
export function importVapidPrivateKey(privateKey: string, publicKey: string): Promise<CryptoKey> {
    const cacheKey = `${privateKey}\n${publicKey}`;
    let p = keyCache.get(cacheKey);
    if (!p) {
        p = loadVapidKey(privateKey, publicKey);
        p.catch(() => keyCache.delete(cacheKey));
        keyCache.set(cacheKey, p);
    }
    return p;
}

async function loadVapidKey(privateKey: string, publicKey: string): Promise<CryptoKey> {
    let pub: Uint8Array;
    try {
        pub = b64urlDecode(publicKey.trim());
    } catch {
        pub = new Uint8Array();
    }
    if (pub.length !== 65 || pub[0] !== 0x04) {
        throw new Error("VAPID_PUBLIC_KEY must be the base64url uncompressed P-256 public key (65 bytes, starts with 0x04).");
    }
    const x = b64url(pub.subarray(1, 33));
    const y = b64url(pub.subarray(33, 65));

    const raw = privateKey.trim();
    let d: string;
    if (raw.startsWith("{")) {
        let jwk: JsonWebKey;
        try {
            jwk = JSON.parse(raw) as JsonWebKey;
        } catch {
            throw new Error("VAPID_PRIVATE_KEY looks like JSON but does not parse.");
        }
        if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.d !== "string") {
            throw new Error("VAPID_PRIVATE_KEY JWK must have kty EC, crv P-256 and d.");
        }
        if ((jwk.x && jwk.x !== x) || (jwk.y && jwk.y !== y)) {
            throw new Error("VAPID_PRIVATE_KEY JWK does not belong to VAPID_PUBLIC_KEY.");
        }
        d = jwk.d;
    } else {
        d = raw;
    }
    let dLen = 0;
    try {
        dLen = b64urlDecode(d).length;
    } catch { /* reported below */ }
    if (dLen !== 32) throw new Error("VAPID private key must be 32 bytes (base64url).");

    let key: CryptoKey;
    try {
        key = await crypto.subtle.importKey(
            "jwk",
            { kty: "EC", crv: "P-256", d, x, y, ext: false },
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["sign"],
        );
    } catch {
        // Some runtimes check d against x/y on import.
        throw new Error("VAPID_PRIVATE_KEY does not belong to VAPID_PUBLIC_KEY (or is not a P-256 key).");
    }

    // WebCrypto does not always check that d matches x/y, so sign and verify once.
    const verifyKey = await crypto.subtle.importKey("raw", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const probe = new TextEncoder().encode("vapid-key-check");
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, probe);
    if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, sig, probe))) {
        throw new Error("VAPID_PRIVATE_KEY does not belong to VAPID_PUBLIC_KEY.");
    }
    return key;
}

/** ES256 JWT for the `Authorization: vapid t=…, k=…` header. */
export async function signVapidJwt(
    claims: { aud: string; exp: number; sub: string },
    privateKey: string,
    publicKey: string,
): Promise<string> {
    const header = b64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const body = b64url(new TextEncoder().encode(JSON.stringify(claims)));
    const unsigned = `${header}.${body}`;
    const key = await importVapidPrivateKey(privateKey, publicKey);
    // WebCrypto ECDSA output is already the raw r||s form JWS wants.
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
    return `${unsigned}.${b64url(new Uint8Array(sig))}`;
}

// ── Payload encryption (RFC 8291, aes128gcm) ───────────────────────────────

export async function encryptPayload(payload: string, p256dhB64Url: string, authB64Url: string): Promise<Uint8Array> {
    const clientPublicRaw = b64urlDecode(p256dhB64Url); // 65 bytes, uncompressed EC point
    const authSecret = b64urlDecode(authB64Url); // 16 bytes
    if (clientPublicRaw.length !== 65 || authSecret.length < 16) throw new Error("bad subscription keys");
    const plaintext = new TextEncoder().encode(payload);

    const serverKeyPair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const serverPublicRaw = new Uint8Array((await crypto.subtle.exportKey("raw", serverKeyPair.publicKey)) as ArrayBuffer);

    const clientPublicKey = await crypto.subtle.importKey("raw", clientPublicRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdhSecret = new Uint8Array(
        await crypto.subtle.deriveBits({ name: "ECDH", public: clientPublicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, serverKeyPair.privateKey, 256),
    );

    // PRK_key = HMAC(auth, ecdh); IKM = HKDF-Expand(PRK_key, "WebPush: info\0" || ua_pub || as_pub, 32)
    const keyInfo = concat([new TextEncoder().encode("WebPush: info\0"), clientPublicRaw, serverPublicRaw]);
    const ikm = await hkdfExpand(await hmacSha256(authSecret, ecdhSecret), keyInfo, 32);

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const prk = await hmacSha256(salt, ikm);
    const cek = await hkdfExpand(prk, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdfExpand(prk, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);

    const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
    const padded = concat([plaintext, new Uint8Array([0x02])]); // last-record delimiter
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded));

    // Header: salt(16) | rs(4) = 4096 | idlen(1) = 65 | keyid = server public key
    const header = new Uint8Array(16 + 4 + 1 + 65);
    header.set(salt, 0);
    header[18] = 0x10;
    header[20] = 65;
    header.set(serverPublicRaw, 21);
    return concat([header, ciphertext]);
}

export async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** Single-block HKDF-Expand (length <= 32). */
export async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
    return (await hmacSha256(prk, concat([info, new Uint8Array([0x01])]))).slice(0, length);
}

// ── base64url ────────────────────────────────────────────────────────────

export function b64url(b: Uint8Array): string {
    let bin = "";
    for (const x of b) bin += String.fromCharCode(x);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
    if (!/^[A-Za-z0-9_\-+/]*={0,2}$/.test(s)) throw new Error("not base64url");
    const t = s.replace(/=+$/, "");
    const b = (t + "=".repeat((4 - (t.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

export function concat(arrs: Uint8Array[]): Uint8Array {
    let n = 0;
    for (const a of arrs) n += a.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const a of arrs) {
        out.set(a, o);
        o += a.length;
    }
    return out;
}
