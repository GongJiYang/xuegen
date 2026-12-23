import { describe, expect, it } from "vitest";
import { assertUrlAllowed, isPrivateAddress, normalizeArxivUrl } from "./url-check.js";

describe("isPrivateAddress", () => {
  it("flags the private IPv4 and IPv6 ranges", () => {
    for (const address of [
      "10.0.0.1",
      "10.255.255.255",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "127.0.0.1",
      "127.9.8.7",
      "169.254.1.1",
      "::1",
      "0:0:0:0:0:0:0:1",
      "fc00::1",
      "fd12:3456::1",
      "::ffff:127.0.0.1",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("allows public IPv4 and IPv6 addresses", () => {
    for (const address of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "93.184.216.34", "2001:4860:4860::8888"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe("normalizeArxivUrl", () => {
  it("turns abs and html links into pdf links", () => {
    expect(normalizeArxivUrl("https://arxiv.org/abs/1234.5678")).toBe("https://arxiv.org/pdf/1234.5678");
    expect(normalizeArxivUrl("https://arxiv.org/html/1234.5678v2")).toBe("https://arxiv.org/pdf/1234.5678v2");
    expect(normalizeArxivUrl("https://www.arxiv.org/abs/1234.5678")).toBe("https://www.arxiv.org/pdf/1234.5678");
    expect(normalizeArxivUrl("https://example.com/abs/1234.5678")).toBe("https://example.com/abs/1234.5678");
  });
});

describe("assertUrlAllowed", () => {
  const publicLookup = () => Promise.resolve(["93.184.216.34"]);

  it("accepts http and https URLs on public hosts", async () => {
    const url = await assertUrlAllowed("https://example.com/path", publicLookup);
    expect(url.toString()).toBe("https://example.com/path");
    const plain = await assertUrlAllowed("http://93.184.216.34/a", publicLookup);
    expect(plain.protocol).toBe("http:");
  });

  it("rejects non-http schemes, localhost, private literals and DNS names resolving to private addresses", async () => {
    for (const raw of [
      "ftp://example.com/a",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "http://localhost/a",
      "http://LOCALHOST./a",
      "http://127.0.0.1/a",
      "http://10.1.2.3/a",
      "http://172.20.0.1/a",
      "http://192.168.1.5/a",
      "http://169.254.0.1/a",
      "http://[::1]/a",
      "http://[fc00::1]/a",
    ]) {
      await expect(assertUrlAllowed(raw, publicLookup), raw).rejects.toThrow("这个网址不能放");
    }
    await expect(
      assertUrlAllowed("https://internal.example.com/a", () => Promise.resolve(["10.0.0.8"])),
    ).rejects.toThrow("这个网址不能放");
  });

  it("strips user info before returning the URL", async () => {
    const url = await assertUrlAllowed("https://user:pass@example.com/a", publicLookup);
    expect(url.username).toBe("");
    expect(url.password).toBe("");
  });
});
