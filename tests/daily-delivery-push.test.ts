import { hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { b64url, b64urlDecode, encryptPayload, importVapidPrivateKey, isAllowedPushEndpoint, signVapidJwt } from "../workers/daily-delivery/src/push";

async function vapidKeys() {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    // `web-push generate-vapid-keys` gives exactly these two strings.
    return { pair, jwk, publicKey, rawPrivate: jwk.d as string };
}

async function verifyJwt(jwt: string, pub: CryptoKey) {
    const [h, b, s] = jwt.split(".");
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64urlDecode(s), new TextEncoder().encode(`${h}.${b}`));
    return { ok, header: JSON.parse(new TextDecoder().decode(b64urlDecode(h))), claims: JSON.parse(new TextDecoder().decode(b64urlDecode(b))) };
}

describe("VAPID key import", () => {
    const claims = { aud: "https://fcm.googleapis.com", exp: 1_900_000_000, sub: "mailto:test@example.com" };

    it("signs with the raw base64url private key from web-push generate-vapid-keys", async () => {
        const k = await vapidKeys();
        const jwt = await signVapidJwt(claims, k.rawPrivate, k.publicKey);
        const v = await verifyJwt(jwt, k.pair.publicKey);
        expect(v.ok).toBe(true);
        expect(v.header).toEqual({ typ: "JWT", alg: "ES256" });
        expect(v.claims).toEqual(claims);
    });

    it("signs with the JWK JSON form", async () => {
        const k = await vapidKeys();
        const jwt = await signVapidJwt(claims, JSON.stringify({ kty: "EC", crv: "P-256", d: k.jwk.d, x: k.jwk.x, y: k.jwk.y }), k.publicKey);
        expect((await verifyJwt(jwt, k.pair.publicKey)).ok).toBe(true);
    });

    it("accepts a full exported JWK with extra fields and surrounding whitespace", async () => {
        const k = await vapidKeys();
        await expect(importVapidPrivateKey(`  ${JSON.stringify(k.jwk)}\n`, `${k.publicKey}\n`)).resolves.toBeTruthy();
    });

    it("refuses a private key that does not belong to the public key", async () => {
        const a = await vapidKeys();
        const b = await vapidKeys();
        await expect(importVapidPrivateKey(a.rawPrivate, b.publicKey)).rejects.toThrow(/does not belong/);
        await expect(importVapidPrivateKey(JSON.stringify(a.jwk), b.publicKey)).rejects.toThrow(/does not belong/);
    });

    it("explains a malformed key instead of crashing in atob", async () => {
        const k = await vapidKeys();
        await expect(importVapidPrivateKey("{not json", k.publicKey)).rejects.toThrow(/does not parse/);
        await expect(importVapidPrivateKey(k.rawPrivate, "short")).rejects.toThrow(/VAPID_PUBLIC_KEY/);
    });
});

describe("push payload encryption (RFC 8291)", () => {
    it("decrypts with the subscriber's keys", async () => {
        const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
        const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
        const auth = crypto.getRandomValues(new Uint8Array(16));
        const message = JSON.stringify({ title: "Quran 2:286", body: "Allah does not burden a soul beyond that it can bear." });

        const body = await encryptPayload(message, b64url(uaPub), b64url(auth));

        const salt = body.slice(0, 16);
        const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
        const idlen = body[20];
        const asPub = body.slice(21, 21 + idlen);
        expect(rs).toBe(4096);
        expect(idlen).toBe(65);

        const asKey = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
        const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
        const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]);
        const ikm = Buffer.from(hkdfSync("sha256", ecdh, auth, keyInfo, 32));
        const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
        const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
        const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
        const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.slice(21 + idlen)));

        expect(plain[plain.length - 1]).toBe(0x02);
        expect(new TextDecoder().decode(plain.slice(0, -1))).toBe(message);
    });
});

describe("push endpoint allowlist", () => {
    it.each([
        "https://fcm.googleapis.com/fcm/send/abc:APA91b",
        "https://fcm.googleapis.com/wp/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
        "https://web.push.apple.com/QGuQ",
        "https://wns2-par02p.notify.windows.com/w/?token=x",
        "https://FCM.googleapis.com:443/fcm/send/x",
    ])("allows %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(true));

    it.each([
        "http://fcm.googleapis.com/fcm/send/x",
        "https://fcm.googleapis.com.evil.example/x",
        "https://evil.example/fcm.googleapis.com",
        "https://user@fcm.googleapis.com/x",
        "https://fcm.googleapis.com:8443/x",
        "https://notify.windows.com/x",
        "https://169.254.169.254/latest/meta-data",
        "https://localhost/x",
        "not a url",
    ])("refuses %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(false));
});
