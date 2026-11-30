import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';

/**
 * Paths below are the ones `lumiclip/lumiclip-mcp-server` `src/server.ts` calls
 * through `apiCall()` (`${base}/api/v1${path}`), with the list query parameters
 * that same file sends (`limit`, `status`). `offset` is the pagination query
 * parameter declared on `GET /api/v1/projects` in that repository's openapi.yaml.
 */
export const LUMICLIP_API_ORIGIN = 'https://api.lumiclip.ai';

export const ENDPOINTS = {
	generateClips: '/api/v1/clips/generate',
	projects: '/api/v1/projects',
	project: (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}`,
	clip: (clipId: string) => `/api/v1/clips/${encodeURIComponent(clipId)}`,
	usage: '/api/v1/account/usage',
} as const;

export const LIST_PAGE_SIZE = 100;

/** Fields on GET /api/v1/clips/{id}, from openapi.yaml and the get_clip tool. */
export const CLIP_FIELDS = [
	'id',
	'project_id',
	'title',
	'duration',
	'score',
	'reason',
	'export_status',
	'export_quality',
	'is_exported',
	'video_url',
	'video_url_720p',
	'video_url_1080p',
	'thumbnail_url',
	'created_at',
	'updated_at',
] as const;

/** Ten fields most workflows need from a single clip. */
export const SIMPLIFIED_CLIP_FIELDS = [
	'id',
	'title',
	'score',
	'duration',
	'reason',
	'export_status',
	'video_url',
	'thumbnail_url',
	'project_id',
	'export_quality',
] as const;

/** Fields on GET /api/v1/projects/{id}. */
export const PROJECT_FIELDS = [
	'id',
	'name',
	'status',
	'step',
	'error',
	'expected_clips',
	'duration',
	'created_at',
	'clips',
] as const;

export const SIMPLIFIED_PROJECT_FIELDS = [
	'id',
	'name',
	'status',
	'step',
	'error',
	'expected_clips',
	'duration',
	'created_at',
	'clips',
] as const;

/** Clip objects nested in a project use clip_status and download_url, not the get-clip export fields. */
export const SIMPLIFIED_PROJECT_CLIP_FIELDS = [
	'id',
	'title',
	'score',
	'duration',
	'clip_status',
	'download_url',
	'thumbnail_url',
	'quality',
	'reason',
] as const;

export const PROJECT_STATUSES = [
	'pending',
	'processing',
	'completed',
	'completed_no_clips',
	'failed',
] as const;

export type OutputMode = 'raw' | 'simplified' | 'selected';

export interface GenerateOptions {
	startTime?: number;
	endTime?: number;
	callbackUrl?: string;
}

export interface ListProjectsOptions {
	limit?: number;
	offset?: number;
	status?: string;
}

export function validateYouTubeUrl(url: string): string | undefined {
	const trimmed = url.trim();
	if (!trimmed) {
		return 'The YouTube URL is empty. Enter a full video URL such as https://www.youtube.com/watch?v=AeKizzQpPpY.';
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return 'The YouTube URL must be a full URL, including https://.';
	}

	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		return 'The YouTube URL must start with http:// or https://.';
	}

	return undefined;
}

export function validateCallbackUrl(callbackUrl: string | undefined): string | undefined {
	if (callbackUrl === undefined || callbackUrl === '') {
		return undefined;
	}

	let parsed: URL;
	try {
		parsed = new URL(callbackUrl);
	} catch {
		return 'Callback URL must be a full URL, including https://.';
	}

	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		return 'Callback URL must start with http:// or https://.';
	}

	return undefined;
}

export function validateSegment(
	startTime: number | undefined,
	endTime: number | undefined,
): string | undefined {
	if (startTime !== undefined && (!Number.isFinite(startTime) || startTime < 0)) {
		return 'Start Time must be a number of seconds, zero or greater.';
	}

	if (endTime !== undefined && (!Number.isFinite(endTime) || endTime < 0)) {
		return 'End Time must be a number of seconds, zero or greater.';
	}

	if (startTime !== undefined && endTime !== undefined && endTime <= startTime) {
		return 'End Time must be later than Start Time. Both values are seconds from the beginning of the video.';
	}

	return undefined;
}

export function validateLimit(limit: number): string | undefined {
	if (!Number.isInteger(limit) || limit < 1 || limit > LIST_PAGE_SIZE) {
		return 'Limit must be a whole number from 1 to 100.';
	}

	return undefined;
}

export function validateOffset(offset: number): string | undefined {
	if (!Number.isInteger(offset) || offset < 0) {
		return 'Offset must be a whole number, zero or greater.';
	}

	return undefined;
}

export function validateId(value: string, label: string): string | undefined {
	if (!value.trim()) {
		return `${label} is empty. Paste the ID returned by LumiClip.`;
	}

	return undefined;
}

/**
 * Body for POST /api/v1/clips/generate.
 * Optional keys are included only when the user set them, matching JSON.stringify
 * in the MCP server (undefined fields are dropped).
 */
export function buildGenerateBody(url: string, options: GenerateOptions): IDataObject {
	const body: IDataObject = { url: url.trim() };

	if (options.startTime !== undefined) {
		body.start_time = options.startTime;
	}

	if (options.endTime !== undefined) {
		body.end_time = options.endTime;
	}

	if (options.callbackUrl) {
		body.callback_url = options.callbackUrl.trim();
	}

	return body;
}

/**
 * Query string for GET /api/v1/projects.
 * `status` is omitted for "all", which is how list_projects skips an unset filter.
 */
export function buildListProjectsQuery(options: ListProjectsOptions): IDataObject {
	const query: IDataObject = {};

	if (options.limit !== undefined) {
		query.limit = options.limit;
	}

	if (options.offset !== undefined && options.offset > 0) {
		query.offset = options.offset;
	}

	if (options.status && options.status !== 'all') {
		query.status = options.status;
	}

	return query;
}

function pick(record: IDataObject, fields: Iterable<string>): IDataObject {
	const output: IDataObject = {};

	for (const field of fields) {
		if (Object.prototype.hasOwnProperty.call(record, field)) {
			output[field] = record[field];
		}
	}

	return output;
}

export function shapeRecord(
	record: IDataObject,
	mode: OutputMode,
	simplifiedFields: readonly string[],
	selectedFields: string[] | undefined,
	nested?: { key: string; fields: readonly string[] },
): IDataObject {
	if (mode === 'raw') {
		return record;
	}

	if (mode === 'selected') {
		return pick(record, new Set(['id', ...(selectedFields ?? [])]));
	}

	const simplified = pick(record, simplifiedFields);

	if (nested && Array.isArray(record[nested.key])) {
		simplified[nested.key] = (record[nested.key] as IDataObject[]).map((item) => {
			if (typeof item !== 'object' || item === null) {
				return item;
			}

			return pick(item as IDataObject, nested.fields);
		});
	}

	return simplified;
}

export function asObjectArray(value: unknown): IDataObject[] {
	if (!Array.isArray(value)) {
		return [];
	}

	return value.filter((item): item is IDataObject => typeof item === 'object' && item !== null);
}

export async function lumiClipApiRequest(
	this: IExecuteFunctions,
	method: 'GET' | 'POST',
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
): Promise<IDataObject> {
	const requestOptions: IHttpRequestOptions = {
		method,
		url: `${LUMICLIP_API_ORIGIN}${path}`,
		json: true,
	};

	if (body) {
		requestOptions.body = body;
	}

	if (qs && Object.keys(qs).length > 0) {
		requestOptions.qs = qs;
	}

	const response: unknown = await this.helpers.httpRequestWithAuthentication.call(
		this,
		'lumiClipApi',
		requestOptions,
	);

	if (typeof response !== 'object' || response === null || Array.isArray(response)) {
		throw new Error('LumiClip returned a response that is not a JSON object.');
	}

	return response as IDataObject;
}
