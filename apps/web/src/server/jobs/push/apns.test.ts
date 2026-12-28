import { generateKeyPairSync } from "node:crypto";
import http2 from "node:http2";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { decodeProtectedHeader, importSPKI, jwtVerify } from "jose";
import { apnsConfig, forgetProviderToken, providerToken, sendAll, type ApnsConfig } from "./apns";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const config: ApnsConfig = { keyId: "KEY123", teamId: "TEAM456", privateKey: pem, bundleId: "se.joelsanden.nomnom" };

afterEach(() => {
  forgetProviderToken();
  for (const name of ["APNS_KEY_ID", "APNS_TEAM_ID", "APNS_PRIVATE_KEY", "APNS_BUNDLE_ID"]) delete process.env[name];
});

describe("apns config", () => {
  it("is null until key, team and private key are set, and accepts a .p8 with literal \\n", () => {
    expect(apnsConfig()).toBeNull();
    process.env.APNS_KEY_ID = "KEY123";
    process.env.APNS_TEAM_ID = "TEAM456";
    expect(apnsConfig()).toBeNull();
    process.env.APNS_PRIVATE_KEY = pem.trim().replace(/\n/g, "\\n");
    expect(apnsConfig()).toEqual({ ...config, privateKey: pem.trim() });
    process.env.APNS_BUNDLE_ID = "se.example.other";
    expect(apnsConfig()?.bundleId).toBe("se.example.other");
  });
});

describe("provider token", () => {
  it("is an ES256 JWT with kid, iss and iat, reused for 50 minutes", async () => {
    const now = Date.now();
    const token = await providerToken(config, now);
    expect(decodeProtectedHeader(token)).toEqual({ alg: "ES256", kid: "KEY123" });
    const spki = publicKey.export({ type: "spki", format: "pem" }).toString();
    const { payload } = await jwtVerify(token, await importSPKI(spki, "ES256"), { issuer: "TEAM456" });
    expect(payload.iat).toBe(Math.floor(now / 1000));

    expect(await providerToken(config, now + 49 * 60_000)).toBe(token);
    expect(await providerToken(config, now + 51 * 60_000)).not.toBe(token);
  });
});

describe("sendAll", () => {
  it("posts each push over HTTP/2 and reads APNs' status and reason", async () => {
    const seen: { path: string; headers: http2.IncomingHttpHeaders; body: string }[] = [];
    const server = http2.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        seen.push({ path: req.url, headers: req.headers, body });
        if (req.url.endsWith("/dead")) {
          res.writeHead(410, { "content-type": "application/json" });
          res.end(JSON.stringify({ reason: "Unregistered" }));
        } else {
          res.writeHead(200);
          res.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      const results = await sendAll(origin, "jwt", [
        { deviceToken: "abc123", payload: { aps: { alert: "hi" } }, headers: { "apns-topic": "se.joelsanden.nomnom" } },
        { deviceToken: "dead", payload: {}, headers: {} },
      ]);
      expect(results).toEqual([{ status: 200, reason: undefined }, { status: 410, reason: "Unregistered" }]);
      const first = seen.find((s) => s.path === "/3/device/abc123")!;
      expect(first.headers.authorization).toBe("bearer jwt");
      expect(first.headers["apns-topic"]).toBe("se.joelsanden.nomnom");
      expect(JSON.parse(first.body)).toEqual({ aps: { alert: "hi" } });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns an Error per push when the host can't be reached", async () => {
    const results = await sendAll("http://127.0.0.1:1", "jwt", [{ deviceToken: "a", payload: {}, headers: {} }]);
    expect(results[0]).toBeInstanceOf(Error);
  });
});
