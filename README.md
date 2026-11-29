# n8n-nodes-lumiclip

n8n community node for [LumiClip](https://www.lumiclip.ai). Submit a YouTube URL and LumiClip returns ranked, captioned vertical clips for TikTok, Reels, and YouTube Shorts.

The node talks to `https://api.lumiclip.ai` with `Authorization: Bearer <api key>`. Every route and field is taken from [`lumiclip/lumiclip-mcp-server`](https://github.com/lumiclip/lumiclip-mcp-server) (`src/server.ts` and `openapi.yaml`). The package has no runtime dependencies.

## Install

In n8n: **Settings → Community nodes → Install**, then enter:

```text
n8n-nodes-lumiclip
```

On a self-hosted instance you can also install into `~/.n8n/nodes` (or the nodes directory you configured) and restart n8n:

```bash
cd ~/.n8n/nodes
npm install n8n-nodes-lumiclip
```

Restart n8n after installing. Verified nodes show up in the nodes panel once n8n lists this package. Until then, install it as a community node.

## Credentials

1. Create an API key at [app.lumiclip.ai/developers](https://app.lumiclip.ai/developers). Keys look like `sk_live_...`.
2. In n8n, create a **LumiClip API** credential.
3. Paste the key into **API Key**. The field is masked.
4. Use **Test**. n8n calls `GET https://api.lumiclip.ai/api/v1/account/usage`. A successful test means the key was accepted. This read does not start a render.

The credential adds this header to every request:

```http
Authorization: Bearer sk_live_...
```

In the credential definition that header is the n8n expression `=Bearer {{$credentials.apiKey}}`. The leading `=` is n8n's expression marker. The value on the wire is `Bearer` plus the key, which is what the LumiClip MCP server sends.

## Operations

| Resource | Operation | What it does | HTTP |
| --- | --- | --- | --- |
| Clip | Generate | Start clip generation. Returns a `project_id` immediately. | `POST /api/v1/clips/generate` |
| Project | Get | Check progress and return clips, highest score first. | `GET /api/v1/projects/{project_id}` |
| Project | Get Many | List projects, newest first. | `GET /api/v1/projects` |
| Clip | Get | Full details for one clip, including export URLs. | `GET /api/v1/clips/{clip_id}` |
| Account | Check Usage | Plan and credit balance. | `GET /api/v1/account/usage` |

These are the five tools in the MCP server: `generate_clips`, `get_project_status`, `list_projects`, `get_clip`, and `check_usage`.

The node can also be used as an AI Agent tool (`usableAsTool`).

### Clip: Generate

Required body field:

| Node field | API field | Notes |
| --- | --- | --- |
| YouTube URL | `url` | Full video URL |

Optional fields are sent only when you add them under **Additional Fields**:

| Node field | API field | Notes |
| --- | --- | --- |
| Start Time | `start_time` | Seconds. Omit to start at the beginning. |
| End Time | `end_time` | Seconds. Omit to run through the end. End Time must be later than Start Time. |
| Callback URL | `callback_url` | LumiClip POSTs here when every clip is exported. |

A typical response:

```json
{
  "project_id": "43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
  "status": "processing",
  "poll_url": "/api/v1/projects/43dbe622-8ac6-4579-9625-0ad7f0f9db0b",
  "estimated_minutes": 5,
  "message": "Processing started. Poll GET /api/v1/projects/:id every 10-15 seconds until status is \"completed\"."
}
```

Processing is asynchronous. Poll **Project: Get** every 10–15 seconds, or pass your n8n Webhook URL as **Callback URL** and let LumiClip call you.

Project status moves `pending` → `processing` → `completed`, or ends as `completed_no_clips` or `failed`.

Steps: `queued` → `DOWNLOADING_VIDEO` → `EXTRACTING_AUDIO` → `TRANSCRIBING` → `DETECTING_HIGHLIGHTS` → `CUTTING_CLIPS` → `EXPORTING_CLIPS` → `done`.

### Project: Get

Pass the `project_id` from Generate. The node calls `GET /api/v1/projects/{id}`.

**Output** defaults to **Simplified** (the fields most workflows need, with each nested clip reduced to `id`, `title`, `score`, `duration`, `clip_status`, `download_url`, `thumbnail_url`, `quality`, and `reason`). Choose **Raw** for the full JSON body, or **Selected Fields** to pick columns. **ID** is always kept in Selected Fields.

`download_url` is present once `clip_status` is `completed`. Clip status moves `pending` → `exporting` → `completed` or `failed`.

### Project: Get Many

`GET /api/v1/projects`.

| Node field | API query | Notes |
| --- | --- | --- |
| Return All | `limit` + `offset` | Pages with `limit=100` until `total` is reached |
| Limit | `limit` | Used when Return All is off. Default 50, which is the n8n convention. The API accepts 1 to 100. |
| Offset | `offset` | Used when Return All is off. Documented on this route in `openapi.yaml`. |
| Status | `status` | `pending`, `processing`, `completed`, `completed_no_clips`, `failed`. **All** omits the parameter, which is what `list_projects` does when the filter is unset. |

**Split Into Items** (default on) outputs one n8n item per project. Turn it off to keep the API object (`projects`, `total`, `limit`, `offset`).

The MCP tool `list_projects` sends `limit` and `status`. `offset` is part of the same GET in `openapi.yaml` and is what Return All uses to request the next page.

### Clip: Get

`GET /api/v1/clips/{clip_id}`. Use a clip `id` from a project's `clips` array.

**Output** works the same way as Project: Get. Simplified keeps `id`, `title`, `score`, `duration`, `reason`, `export_status`, `video_url`, `thumbnail_url`, `project_id`, and `export_quality`. Raw also includes `is_exported`, `video_url_720p`, `video_url_1080p`, `created_at`, and `updated_at` when the API sends them.

### Account: Check Usage

`GET /api/v1/account/usage`. The node returns the JSON body unchanged.

The MCP server describes `plan`, `credits_remaining`, `credits_total`, `period_start`, and `period_end`. The OpenAPI document in the same repository describes `credits_remaining`, `plan`, and `email`. Whichever of those the API includes are passed through. Call this before Generate when you want to see that credits remain.

### Errors the API returns

| Status | Meaning |
| --- | --- |
| 400 | The YouTube URL or another field was rejected |
| 401 | The API key was missing or rejected |
| 402 | Not enough credits (`required` and `available` come back with the message) |
| 404 | That project or clip does not exist |
| 429 | Rate limit. Wait, then run the node again. |

n8n surfaces these as node API errors. Turn on **Continue On Fail** in the node settings if a later branch should handle them.

## Example: generate, then poll

1. **Manual Trigger** (or any trigger that supplies a YouTube URL).
2. **LumiClip** → Clip / Generate. YouTube URL: `{{ $json.url }}` or a fixed URL.
3. **Wait** 15 seconds.
4. **LumiClip** → Project / Get. Project ID: `{{ $json.project_id }}`. Output: Raw, so you can read `status`.
5. **IF** `{{ $json.status }}` is `completed` or `completed_no_clips` or `failed`.
   - True: use `{{ $json.clips[0].download_url }}` (clips are sorted by score, best first).
   - False: loop back to Wait.

## Example: webhook instead of polling

1. Add a **Webhook** node and copy its production URL.
2. **LumiClip** → Clip / Generate. Add **Callback URL** and paste the webhook URL.
3. When export finishes, LumiClip POSTs `project.completed` or `project.failed` to that webhook. The body includes `project_id`, `status`, and `clips`.

LumiClip retries the callback up to 3 times. Optional signature checks use the `X-Lumiclip-Signature` header documented in the MCP server README. This node does not verify that signature; do that in a Code node if you need it.

## Develop

Requires Node.js 20 or newer.

```bash
npm install
npm run lint
npm test
npm run build
```

`npm run dev` starts n8n with this node loaded so you can click through it.

Linting uses `n8n-node lint` (`@n8n/node-cli` and `@n8n/eslint-plugin-community-nodes`). That is the check n8n's Creator Portal expects. The older `eslint-plugin-n8n-nodes-base` package is not a dependency of current `@n8n/node-cli`.

The node is programmatic because Get Many has to page (`limit` / `offset` until `total`) and Generate must omit optional body fields the user did not set. Both need more than one declarative request mapping.

## Publish to npm

n8n only accepts verified community nodes that were published by GitHub Actions with provenance (required since 1 May 2026). Do not run `npm publish` from a laptop for the submission build.

The workflow is [`.github/workflows/publish.yml`](.github/workflows/publish.yml). It runs on tags that start with `v`, then executes:

```bash
npm publish --provenance --access public
```

The job sets `id-token: write` so GitHub can sign the provenance statement.

### One-time npm and GitHub setup

1. Create a public GitHub repository `lumiclip/n8n-nodes-lumiclip` and push this project to it. `package.json` `repository.url` must stay `git+https://github.com/lumiclip/n8n-nodes-lumiclip.git`. n8n checks that the npm package and the public GitHub repo point at each other.
2. Confirm the npm name `n8n-nodes-lumiclip` is still free, and that the npm user who publishes is an owner you want listed on the package. The `author` field is LumiClip (`info@lumiclip.ai`).
3. Choose one authentication method:
   - **Token.** On npmjs.com create a granular access token that can publish `n8n-nodes-lumiclip`. In the GitHub repo, add an Actions secret named `NPM_TOKEN`.
   - **Trusted publisher (no long-lived token).** On the npm package, add a GitHub Actions trusted publisher: owner `lumiclip`, repository `n8n-nodes-lumiclip`, workflow `publish.yml`. Leave `NPM_TOKEN` unset.
4. The package version in `package.json` for the first release is `0.1.0`. Update `CHANGELOG.md` if you bump it.

### Ship 0.1.0

On the commit you want to publish:

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions lints, tests, and publishes. `npm publish` runs `prepublishOnly`, which builds `dist/` before the tarball is packed. When the job is green, the npm version page should show a provenance badge.

Later releases: bump `version`, update `CHANGELOG.md`, commit, then tag `vX.Y.Z` and push the tag. Do not reuse a version.

## Submit to the n8n Creator Portal

After the provenance publish succeeds:

1. Open [creators.n8n.io/nodes](https://creators.n8n.io/nodes).
2. Submit `n8n-nodes-lumiclip`.
3. Use this repository as the public source, and this README as the docs.
4. The listing n8n reviews for [n8n.io/integrations](https://n8n.io/integrations) needs:
   - Package name starting with `n8n-nodes-`
   - Keyword `n8n-community-node-package`
   - `n8n` block in `package.json` (`n8nNodesApiVersion`, `credentials`, `nodes`)
   - No runtime `dependencies`
   - `peerDependencies` of `"n8n-workflow": "*"` only
   - MIT license
   - English UI copy
   - A GitHub Actions publish with provenance
   - No filesystem or environment-variable access in the node

n8n reviews the technical and UX checks. Publishing to npm does not by itself add the node to the integrations directory.

## API source

- MCP server: https://github.com/lumiclip/lumiclip-mcp-server
- OpenAPI: https://github.com/lumiclip/lumiclip-mcp-server/blob/main/openapi.yaml
- Product: https://www.lumiclip.ai
- API keys: https://app.lumiclip.ai/developers

## License

MIT. See [LICENSE](LICENSE).
