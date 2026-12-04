import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { fetchImageBytes } from "../lib/photo-migrate";

const ALLOWED = "https://img.alicdn.com/imgextra/a.jpg";
const ALLOWED_B = "https://img.alicdn.com/imgextra/b.jpg";
const DISALLOWED = "https://evil.example.com/a.jpg";
const MIB = 1024 * 1024;
const CAP = 8 * MIB;

const realFetch = globalThis.fetch;

type FetchCall = { url: string; init: RequestInit | undefined };

function mockFetch(
  handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>,
): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

function streamOf(chunks: Uint8Array[], onCancel?: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index];
      if (!chunk) {
        controller.close();
        return;
      }
      index += 1;
      controller.enqueue(chunk);
    },
    cancel() {
      onCancel?.();
    },
  });
}

describe("fetchImageBytes guard", () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("rejects a disallowed host without calling fetch", async () => {
    const calls = mockFetch(() => new Response("nope", { status: 200 }));

    await assert.rejects(fetchImageBytes(DISALLOWED), /image host or redirect not allowed/);
    assert.equal(calls.length, 0);
  });

  test("follows a same-host https redirect and returns the bytes", async () => {
    const calls = mockFetch((url) => {
      if (url === ALLOWED) {
        return new Response(null, { status: 302, headers: { location: ALLOWED_B } });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    });

    const result = await fetchImageBytes(ALLOWED);

    assert.deepEqual([...result.bytes], [1, 2, 3]);
    assert.equal(result.contentType, "image/jpeg");
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.init?.redirect, "manual");
    assert.equal(calls[1]?.init?.redirect, "manual");
  });

  test("follows exactly two same-host https redirect hops", async () => {
    const ALLOWED_C = "https://img.alicdn.com/imgextra/c.jpg";
    const calls = mockFetch((url) => {
      if (url === ALLOWED) {
        return new Response(null, { status: 302, headers: { location: ALLOWED_B } });
      }
      if (url === ALLOWED_B) {
        return new Response(null, { status: 302, headers: { location: ALLOWED_C } });
      }
      return new Response(new Uint8Array([4, 5, 6]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    });

    const result = await fetchImageBytes(ALLOWED);

    assert.deepEqual([...result.bytes], [4, 5, 6]);
    assert.equal(result.contentType, "image/jpeg");
    assert.equal(calls.length, 3);
  });

  test("rejects a redirect to an http URL", async () => {
    mockFetch(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://img.alicdn.com/imgextra/b.jpg" },
        }),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /image host or redirect not allowed/);
  });

  test("rejects more than two redirect hops", async () => {
    const next: Record<string, string> = {
      [ALLOWED]: ALLOWED_B,
      [ALLOWED_B]: "https://img.alicdn.com/imgextra/c.jpg",
      "https://img.alicdn.com/imgextra/c.jpg": "https://img.alicdn.com/imgextra/d.jpg",
    };
    mockFetch(
      (url) => new Response(null, { status: 302, headers: { location: next[url] ?? url } }),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /image host or redirect not allowed/);
  });

  test("cancels a streamed body that exceeds the cap despite a small content-length", async () => {
    let cancelled = false;
    const chunks = Array.from({ length: 10 }, () => new Uint8Array(MIB));
    mockFetch(
      () =>
        new Response(
          streamOf(chunks, () => {
            cancelled = true;
          }),
          { status: 200, headers: { "content-type": "image/jpeg", "content-length": "10" } },
        ),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /too large/);
    assert.equal(cancelled, true);
  });

  test("rejects a declared content-length above the cap and cancels the body", async () => {
    let cancelled = false;
    mockFetch(
      () =>
        new Response(
          streamOf([new Uint8Array(1)], () => {
            cancelled = true;
          }),
          {
            status: 200,
            headers: { "content-type": "image/jpeg", "content-length": String(CAP + 1) },
          },
        ),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /too large/);
    assert.equal(cancelled, true);
  });

  test("accepts a body of exactly 8 MiB", async () => {
    mockFetch(
      () =>
        new Response(streamOf([new Uint8Array(CAP)]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
    );

    const result = await fetchImageBytes(ALLOWED);

    assert.equal(result.bytes.length, CAP);
  });

  test("rejects a body one byte over 8 MiB", async () => {
    mockFetch(
      () =>
        new Response(streamOf([new Uint8Array(CAP), new Uint8Array(1)]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /too large/);
  });

  test("rejects a 404 on an allowed host", async () => {
    mockFetch(() => new Response("missing", { status: 404 }));

    await assert.rejects(fetchImageBytes(ALLOWED), /fetch failed \(404\)/);
  });

  test("cancels the body of a 404 on an allowed host", async () => {
    let cancelled = false;
    mockFetch(
      () =>
        new Response(
          streamOf([new Uint8Array(1)], () => {
            cancelled = true;
          }),
          { status: 404 },
        ),
    );

    await assert.rejects(fetchImageBytes(ALLOWED), /fetch failed \(404\)/);
    assert.equal(cancelled, true);
  });
});
