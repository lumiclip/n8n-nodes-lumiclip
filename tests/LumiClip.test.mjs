import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LumiClipApi } from "../credentials/LumiClipApi.credentials";
import {
  ENDPOINTS,
  LUMICLIP_API_ORIGIN,
  LIST_PAGE_SIZE,
  SIMPLIFIED_CLIP_FIELDS,
  buildGenerateBody,
  buildListProjectsQuery,
  shapeRecord,
  validateLimit,
  validateSegment,
  validateYouTubeUrl
} from "../nodes/LumiClip/GenericFunctions";
import { LumiClip } from "../nodes/LumiClip/LumiClip.node.ts";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function createHarness(params, respond, options) {
  const calls = [];
  const node = new LumiClip();
  const itemCount = options?.items ?? 1;
  const context = {
    getInputData: () => Array.from({ length: itemCount }, () => ({ json: {} })),
    getNodeParameter(name, _itemIndex, fallback) {
      return Object.prototype.hasOwnProperty.call(params, name) ? params[name] : fallback;
    },
    getNode: () => ({
      id: "lumiclip-test",
      name: "LumiClip",
      type: "n8n-nodes-lumiclip.lumiClip",
      typeVersion: 1,
      position: [0, 0],
      parameters: params
    }),
    continueOnFail: () => options?.continueOnFail ?? false,
    helpers: {
      async httpRequestWithAuthentication(credentialType, requestOptions) {
        calls.push({ credentialType, requestOptions });
        return await respond(requestOptions);
      }
    }
  };
  return {
    calls,
    run: () => node.execute.call(context)
  };
}
test("credential sends a bearer API key and tests the usage endpoint", () => {
  const credential = new LumiClipApi();
  const headers = credential.authenticate.properties.headers;
  const request = credential.test.request;
  assert.equal(credential.name, "lumiClipApi");
  assert.equal(headers.Authorization, "=Bearer {{$credentials.apiKey}}");
  assert.equal(credential.properties[0]?.name, "apiKey");
  assert.equal(credential.properties[0]?.typeOptions?.password, true);
  assert.equal(request.baseURL, LUMICLIP_API_ORIGIN);
  assert.equal(request.url, ENDPOINTS.usage);
  assert.equal(request.method, "GET");
});
test("generate body keeps only the fields the MCP server sends", () => {
  assert.deepEqual(buildGenerateBody(" https://www.youtube.com/watch?v=AeKizzQpPpY ", {}), {
    url: "https://www.youtube.com/watch?v=AeKizzQpPpY"
  });
  assert.deepEqual(
    buildGenerateBody("https://www.youtube.com/watch?v=AeKizzQpPpY", {
      startTime: 0,
      endTime: 120,
      callbackUrl: " https://example.com/hook "
    }),
    {
      url: "https://www.youtube.com/watch?v=AeKizzQpPpY",
      start_time: 0,
      end_time: 120,
      callback_url: "https://example.com/hook"
    }
  );
});
test("list query matches list_projects and adds the OpenAPI offset", () => {
  assert.deepEqual(buildListProjectsQuery({ limit: 20, offset: 0, status: "all" }), {
    limit: 20,
    offset: 0
  });
  assert.deepEqual(buildListProjectsQuery({ limit: 100, offset: 40, status: "completed" }), {
    limit: 100,
    offset: 40,
    status: "completed"
  });
});
test("simplified clip and project shapes stay inside the documented fields", () => {
  const clip = shapeRecord(
    {
      id: "clip-1",
      project_id: "project-1",
      title: "Hook",
      duration: 41.83,
      score: 90,
      reason: "Strong hook",
      export_status: "completed",
      export_quality: "1080p",
      is_exported: true,
      video_url: "https://cdn.lumiclip.ai/clip.mp4",
      video_url_720p: "https://cdn.lumiclip.ai/clip-720.mp4",
      video_url_1080p: "https://cdn.lumiclip.ai/clip-1080.mp4",
      thumbnail_url: "https://cdn.lumiclip.ai/thumb.jpg",
      created_at: "2026-03-15T02:29:10.954Z",
      updated_at: "2026-03-15T02:30:43.907Z"
    },
    "simplified",
    SIMPLIFIED_CLIP_FIELDS,
    void 0
  );
  assert.deepEqual(Object.keys(clip).sort(), [...SIMPLIFIED_CLIP_FIELDS].sort());
  assert.equal(clip.video_url_720p, void 0);
  const project = shapeRecord(
    {
      id: "project-1",
      name: "Video Title",
      status: "completed",
      step: "done",
      error: null,
      expected_clips: 2,
      duration: 639,
      created_at: "2026-03-15T02:21:46.226Z",
      clips: [
        {
          id: "clip-1",
          title: "Hook",
          duration: 41.83,
          score: 90,
          reason: "Strong hook",
          clip_status: "completed",
          download_url: "https://cdn.lumiclip.ai/clip.mp4",
          quality: "1080p",
          thumbnail_url: "https://cdn.lumiclip.ai/thumb.jpg",
          created_at: "2026-03-15T02:29:10.954Z",
          updated_at: "2026-03-15T02:30:43.907Z"
        }
      ]
    },
    "simplified",
    ["id", "name", "status", "step", "error", "expected_clips", "duration", "created_at", "clips"],
    void 0,
    {
      key: "clips",
      fields: ["id", "title", "score", "clip_status", "download_url"]
    }
  );
  const clips = project.clips;
  assert.deepEqual(clips[0], {
    id: "clip-1",
    title: "Hook",
    score: 90,
    clip_status: "completed",
    download_url: "https://cdn.lumiclip.ai/clip.mp4"
  });
  const selected = shapeRecord(
    { id: "clip-1", title: "Hook", score: 90 },
    "selected",
    SIMPLIFIED_CLIP_FIELDS,
    ["title"]
  );
  assert.deepEqual(selected, { id: "clip-1", title: "Hook" });
});
test("validation rejects a bad URL, a reversed segment, and a limit above 100", () => {
  assert.match(validateYouTubeUrl("not a url") ?? "", /full URL/);
  assert.equal(validateYouTubeUrl("https://www.youtube.com/watch?v=AeKizzQpPpY"), void 0);
  assert.match(validateSegment(30, 10) ?? "", /later than Start Time/);
  assert.equal(validateSegment(0, 120), void 0);
  assert.match(validateLimit(101) ?? "", /1 to 100/);
  assert.equal(validateLimit(20), void 0);
});
test("generate clips posts only the YouTube URL when optional fields are unset", async () => {
  const harness = createHarness(
    {
      resource: "clip",
      operation: "generate",
      url: "https://www.youtube.com/watch?v=AeKizzQpPpY",
      additionalFields: {}
    },
    () => ({
      project_id: "43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
      status: "processing",
      poll_url: "/api/v1/projects/43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
      estimated_minutes: 5,
      message: "Processing started."
    })
  );
  const [items] = await harness.run();
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.calls[0]?.credentialType, "lumiClipApi");
  assert.equal(harness.calls[0]?.requestOptions.method, "POST");
  assert.equal(
    harness.calls[0]?.requestOptions.url,
    `${LUMICLIP_API_ORIGIN}${ENDPOINTS.generateClips}`
  );
  assert.deepEqual(harness.calls[0]?.requestOptions.body, {
    url: "https://www.youtube.com/watch?v=AeKizzQpPpY"
  });
  assert.equal(items[0]?.json.project_id, "43dbe622-8ac6-4579-9625-0ad7f0f9db0b");
});
test("generate clips sends start_time, end_time, and callback_url when they are set", async () => {
  const harness = createHarness(
    {
      resource: "clip",
      operation: "generate",
      url: "https://youtu.be/AeKizzQpPpY",
      additionalFields: {
        startTime: 15,
        endTime: 90,
        callbackUrl: "https://example.com/webhook/lumiclip"
      }
    },
    () => ({ project_id: "project-1", status: "processing" })
  );
  await harness.run();
  assert.deepEqual(harness.calls[0]?.requestOptions.body, {
    url: "https://youtu.be/AeKizzQpPpY",
    start_time: 15,
    end_time: 90,
    callback_url: "https://example.com/webhook/lumiclip"
  });
});
test("get project status requests the project path and can return the raw payload", async () => {
  const payload = {
    id: "43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
    name: "Video Title",
    status: "completed",
    step: "done",
    error: null,
    expected_clips: 1,
    duration: 639,
    created_at: "2026-03-15T02:21:46.226Z",
    clips: [
      {
        id: "clip-1",
        title: "Hook",
        duration: 41.83,
        score: 90,
        reason: "Strong hook",
        clip_status: "completed",
        download_url: "https://cdn.lumiclip.ai/clip.mp4",
        quality: "1080p",
        thumbnail_url: "https://cdn.lumiclip.ai/thumb.jpg",
        created_at: "2026-03-15T02:29:10.954Z",
        updated_at: "2026-03-15T02:30:43.907Z"
      }
    ]
  };
  const harness = createHarness(
    {
      resource: "project",
      operation: "get",
      projectId: "43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
      output: "raw"
    },
    () => payload
  );
  const [items] = await harness.run();
  assert.equal(harness.calls[0]?.requestOptions.method, "GET");
  assert.equal(
    harness.calls[0]?.requestOptions.url,
    `${LUMICLIP_API_ORIGIN}${ENDPOINTS.project("43dbe622-8ac6-4579-9625-0ad7f0f9db0b")}`
  );
  assert.equal(items[0]?.json, payload);
});
test("get clip requests /api/v1/clips/{id} and simplifies the export fields", async () => {
  const harness = createHarness(
    {
      resource: "clip",
      operation: "get",
      clipId: "32538b9c-8ac6-4579-9625-0ad7f0f9db0b",
      output: "simplified"
    },
    () => ({
      id: "32538b9c-8ac6-4579-9625-0ad7f0f9db0b",
      project_id: "project-1",
      title: "Hook",
      duration: 41.83,
      score: 90,
      reason: "Strong hook",
      export_status: "completed",
      export_quality: "1080p",
      is_exported: true,
      video_url: "https://cdn.lumiclip.ai/clip.mp4",
      video_url_720p: "https://cdn.lumiclip.ai/720.mp4",
      video_url_1080p: "https://cdn.lumiclip.ai/1080.mp4",
      thumbnail_url: "https://cdn.lumiclip.ai/thumb.jpg",
      created_at: "2026-03-15T02:29:10.954Z",
      updated_at: "2026-03-15T02:30:43.907Z"
    })
  );
  const [items] = await harness.run();
  assert.equal(
    harness.calls[0]?.requestOptions.url,
    `${LUMICLIP_API_ORIGIN}${ENDPOINTS.clip("32538b9c-8ac6-4579-9625-0ad7f0f9db0b")}`
  );
  assert.equal(items[0]?.json.video_url, "https://cdn.lumiclip.ai/clip.mp4");
  assert.equal(items[0]?.json.video_url_720p, void 0);
  assert.equal(items[0]?.json.is_exported, void 0);
});
test("list projects sends limit, offset, and status, then splits projects into items", async () => {
  const harness = createHarness(
    {
      resource: "project",
      operation: "getAll",
      returnAll: false,
      limit: 20,
      offset: 5,
      status: "completed",
      splitIntoItems: true
    },
    () => ({
      projects: [
        { id: "p1", name: "One", status: "completed" },
        { id: "p2", name: "Two", status: "completed" }
      ],
      total: 2,
      limit: 20,
      offset: 5
    })
  );
  const [items] = await harness.run();
  assert.equal(harness.calls[0]?.requestOptions.method, "GET");
  assert.equal(harness.calls[0]?.requestOptions.url, `${LUMICLIP_API_ORIGIN}${ENDPOINTS.projects}`);
  assert.deepEqual(harness.calls[0]?.requestOptions.qs, {
    limit: 20,
    offset: 5,
    status: "completed"
  });
  assert.deepEqual(
    items.map((item) => item.json.id),
    ["p1", "p2"]
  );
});
test("list projects can return the API page unchanged", async () => {
  const page = {
    projects: [{ id: "p1", status: "pending" }],
    total: 8,
    limit: 20,
    offset: 0
  };
  const harness = createHarness(
    {
      resource: "project",
      operation: "getAll",
      returnAll: false,
      limit: 20,
      offset: 0,
      status: "all",
      splitIntoItems: false
    },
    () => page
  );
  const [items] = await harness.run();
  assert.deepEqual(harness.calls[0]?.requestOptions.qs, { limit: 20, offset: 0 });
  assert.equal(items.length, 1);
  assert.equal(items[0]?.json, page);
});
test("return all pages with limit 100 until total is reached", async () => {
  const harness = createHarness(
    {
      resource: "project",
      operation: "getAll",
      returnAll: true,
      status: "processing",
      splitIntoItems: true
    },
    (request) => {
      const offset = Number(request.qs?.offset ?? 0);
      if (offset === 0) {
        return {
          projects: Array.from({ length: LIST_PAGE_SIZE }, (_, index) => ({
            id: `p${index}`,
            status: "processing"
          })),
          total: LIST_PAGE_SIZE + 1,
          limit: LIST_PAGE_SIZE,
          offset: 0
        };
      }
      return {
        projects: [{ id: "last", status: "processing" }],
        total: LIST_PAGE_SIZE + 1,
        limit: LIST_PAGE_SIZE,
        offset
      };
    }
  );
  const [items] = await harness.run();
  assert.equal(harness.calls.length, 2);
  assert.equal(harness.calls[0]?.requestOptions.qs?.limit, LIST_PAGE_SIZE);
  assert.equal(harness.calls[0]?.requestOptions.qs?.status, "processing");
  assert.equal(harness.calls[1]?.requestOptions.qs?.offset, LIST_PAGE_SIZE);
  assert.equal(items[0]?.json.id, "p0");
  assert.equal(items[items.length - 1]?.json.id, "last");
  assert.equal(items.length, LIST_PAGE_SIZE + 1);
});
test("check usage calls the account usage endpoint and returns the body unchanged", async () => {
  const usage = {
    plan: "pro",
    credits_remaining: 450,
    credits_total: 500,
    period_start: "2026-03-01T00:00:00.000Z",
    period_end: "2026-04-01T00:00:00.000Z"
  };
  const harness = createHarness(
    {
      resource: "account",
      operation: "checkUsage"
    },
    () => usage
  );
  const [items] = await harness.run();
  assert.equal(harness.calls[0]?.requestOptions.method, "GET");
  assert.equal(harness.calls[0]?.requestOptions.url, `${LUMICLIP_API_ORIGIN}${ENDPOINTS.usage}`);
  assert.equal(harness.calls[0]?.requestOptions.body, void 0);
  assert.deepEqual(items[0]?.json, usage);
});
test("an unknown operation fails before any HTTP call", async () => {
  const harness = createHarness(
    {
      resource: "clip",
      operation: "delete"
    },
    () => {
      throw new Error("should not be called");
    }
  );
  await assert.rejects(harness.run(), (error) => {
    assert.equal(error.name, "NodeOperationError");
    assert.match(error.message, /delete/);
    return true;
  });
  assert.equal(harness.calls.length, 0);
});
test("HTTP failures become a node API error and can be continued", async () => {
  const failing = createHarness(
    {
      resource: "account",
      operation: "checkUsage"
    },
    () => {
      throw new Error("Unauthorized");
    }
  );
  await assert.rejects(failing.run(), (error) => {
    assert.equal(error.name, "NodeApiError");
    assert.equal(error.context.itemIndex, 0);
    return true;
  });
  const continued = createHarness(
    {
      resource: "account",
      operation: "checkUsage"
    },
    () => {
      throw new Error("Unauthorized");
    },
    { continueOnFail: true, items: 1 }
  );
  const [items] = await continued.run();
  assert.equal(items[0]?.json.message, "Unauthorized");
});
test("the node marks itself usable as an AI tool", () => {
  const node = new LumiClip();
  assert.equal(node.description.usableAsTool, true);
  assert.equal(node.description.credentials?.[0]?.name, "lumiClipApi");
  assert.equal(node.description.name, "lumiClip");
});
test("package.json has no runtime dependencies and declares the n8n manifest", () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(manifest.dependencies, void 0);
  assert.deepEqual(manifest.peerDependencies, { "n8n-workflow": "*" });
  for (const keyword of ["n8n-community-node-package", "lumiclip", "video-clipping", "ai"]) {
    assert.ok(manifest.keywords.includes(keyword), keyword);
  }
  assert.equal(manifest.n8n.n8nNodesApiVersion, 1);
  assert.deepEqual(manifest.n8n.credentials, ["dist/credentials/LumiClipApi.credentials.js"]);
  assert.deepEqual(manifest.n8n.nodes, ["dist/nodes/LumiClip/LumiClip.node.js"]);
});
test("node and credential sources do not touch the filesystem, environment, or HTTP clients", () => {
  const forbidden = [
    /from ['"]axios['"]/,
    /from ['"]node-fetch['"]/,
    /from ['"]fs['"]/,
    /from ['"]node:fs['"]/,
    /require\(['"]fs['"]\)/,
    /process\.env/,
    /child_process/,
    /httpRequest(?!WithAuthentication)/
  ];
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory)) {
      const fullPath = path.join(directory, entry);
      if (statSync(fullPath).isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (fullPath.endsWith(".ts")) {
        files.push(fullPath);
      }
    }
  };
  walk(path.join(ROOT, "nodes"));
  walk(path.join(ROOT, "credentials"));
  assert.ok(files.length >= 3);
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const pattern of forbidden) {
      assert.equal(pattern.test(source), false, `${file} matched ${pattern}`);
    }
  }
  const client = readFileSync(path.join(ROOT, "nodes/LumiClip/GenericFunctions.ts"), "utf8");
  assert.match(client, /httpRequestWithAuthentication/);
  assert.doesNotMatch(client, /from ['"]axios['"]/);
});
