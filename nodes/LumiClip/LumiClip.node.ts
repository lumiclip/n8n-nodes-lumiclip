import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	accountOperations,
	clipFields,
	clipOperations,
	projectFields,
	projectOperations,
	resourceProperty,
} from './LumiClipDescription';
import {
	ENDPOINTS,
	LIST_PAGE_SIZE,
	SIMPLIFIED_CLIP_FIELDS,
	SIMPLIFIED_PROJECT_CLIP_FIELDS,
	SIMPLIFIED_PROJECT_FIELDS,
	asObjectArray,
	buildGenerateBody,
	buildListProjectsQuery,
	lumiClipApiRequest,
	shapeRecord,
	validateCallbackUrl,
	validateId,
	validateLimit,
	validateOffset,
	validateSegment,
	validateYouTubeUrl,
	type GenerateOptions,
	type OutputMode,
} from './GenericFunctions';

/**
 * Programmatic node. Declarative routing cannot page Get Many (each page
 * depends on the previous total) or drop optional generate fields that the
 * user left unset. Output shaping for the AI-tool mode is applied here too.
 *
 * HTTP calls match lumiclip/lumiclip-mcp-server src/server.ts:
 * POST /api/v1/clips/generate, GET /api/v1/projects/:id, GET /api/v1/projects,
 * GET /api/v1/clips/:id, GET /api/v1/account/usage.
 */
export class LumiClip implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'LumiClip',
		name: 'lumiClip',
		icon: {
			light: 'file:lumiclip.svg',
			dark: 'file:lumiclip.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Turn YouTube videos into captioned vertical clips with LumiClip',
		defaults: {
			name: 'LumiClip',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'lumiClipApi',
				required: true,
			},
		],
		properties: [
			resourceProperty,
			...accountOperations,
			...clipOperations,
			...projectOperations,
			...clipFields,
			...projectFields,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const resource = this.getNodeParameter('resource', itemIndex) as string;
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				const results = await runOperation.call(this, resource, operation, itemIndex);

				for (const json of results) {
					returnData.push({
						json,
						pairedItem: { item: itemIndex },
					});
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							message: error instanceof Error ? error.message : 'The LumiClip request could not be completed',
						},
						pairedItem: { item: itemIndex },
					});
					continue;
				}

				if (error instanceof NodeOperationError) {
					if (error.context) {
						error.context.itemIndex = itemIndex;
					}
					throw new NodeOperationError(this.getNode(), error, { itemIndex });
				}

				if (error instanceof NodeApiError && error.context) {
					error.context.itemIndex = itemIndex;
				}

				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
			}
		}

		return [returnData];
	}
}

function operationError(
	this: IExecuteFunctions,
	message: string,
	itemIndex: number,
): NodeOperationError {
	return new NodeOperationError(this.getNode(), message, { itemIndex });
}

async function runOperation(
	this: IExecuteFunctions,
	resource: string,
	operation: string,
	itemIndex: number,
): Promise<IDataObject[]> {
	if (resource === 'clip' && operation === 'generate') {
		return [await generateClips.call(this, itemIndex)];
	}

	if (resource === 'clip' && operation === 'get') {
		return [await getClip.call(this, itemIndex)];
	}

	if (resource === 'project' && operation === 'get') {
		return [await getProject.call(this, itemIndex)];
	}

	if (resource === 'project' && operation === 'getAll') {
		return await listProjects.call(this, itemIndex);
	}

	if (resource === 'account' && operation === 'checkUsage') {
		return [await lumiClipApiRequest.call(this, 'GET', ENDPOINTS.usage)];
	}

	throw operationError.call(
		this,
		`The operation "${operation}" is not available for the ${resource} resource.`,
		itemIndex,
	);
}

async function generateClips(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const url = this.getNodeParameter('url', itemIndex) as string;
	const urlProblem = validateYouTubeUrl(url);
	if (urlProblem) {
		throw operationError.call(this, urlProblem, itemIndex);
	}

	const additionalFields = this.getNodeParameter('additionalFields', itemIndex, {}) as GenerateOptions;
	const callbackProblem = validateCallbackUrl(additionalFields.callbackUrl);
	if (callbackProblem) {
		throw operationError.call(this, callbackProblem, itemIndex);
	}

	const hasStart = Object.prototype.hasOwnProperty.call(additionalFields, 'startTime');
	const hasEnd = Object.prototype.hasOwnProperty.call(additionalFields, 'endTime');
	const startTime = hasStart ? additionalFields.startTime : undefined;
	const endTime = hasEnd ? additionalFields.endTime : undefined;
	const segmentProblem = validateSegment(startTime, endTime);
	if (segmentProblem) {
		throw operationError.call(this, segmentProblem, itemIndex);
	}

	const body = buildGenerateBody(url, {
		startTime,
		endTime,
		callbackUrl: additionalFields.callbackUrl,
	});

	return await lumiClipApiRequest.call(this, 'POST', ENDPOINTS.generateClips, body);
}

async function getClip(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const clipId = this.getNodeParameter('clipId', itemIndex) as string;
	const idProblem = validateId(clipId, 'Clip ID');
	if (idProblem) {
		throw operationError.call(this, idProblem, itemIndex);
	}

	const clip = await lumiClipApiRequest.call(this, 'GET', ENDPOINTS.clip(clipId.trim()));
	return applyOutput.call(this, clip, 'clip', itemIndex);
}

async function getProject(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const projectId = this.getNodeParameter('projectId', itemIndex) as string;
	const idProblem = validateId(projectId, 'Project ID');
	if (idProblem) {
		throw operationError.call(this, idProblem, itemIndex);
	}

	const project = await lumiClipApiRequest.call(this, 'GET', ENDPOINTS.project(projectId.trim()));
	return applyOutput.call(this, project, 'project', itemIndex);
}

async function listProjects(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject[]> {
	const returnAll = this.getNodeParameter('returnAll', itemIndex) as boolean;
	const status = this.getNodeParameter('status', itemIndex) as string;
	const splitIntoItems = this.getNodeParameter('splitIntoItems', itemIndex) as boolean;

	if (returnAll) {
		const collected = await listAllProjects.call(this, status, itemIndex);
		if (!splitIntoItems) {
			return [collected];
		}
		return collected.projects as IDataObject[];
	}

	const limit = this.getNodeParameter('limit', itemIndex) as number;
	const offset = this.getNodeParameter('offset', itemIndex) as number;
	const limitProblem = validateLimit(limit);
	if (limitProblem) {
		throw operationError.call(this, limitProblem, itemIndex);
	}
	const offsetProblem = validateOffset(offset);
	if (offsetProblem) {
		throw operationError.call(this, offsetProblem, itemIndex);
	}

	const response = await lumiClipApiRequest.call(
		this,
		'GET',
		ENDPOINTS.projects,
		undefined,
		buildListProjectsQuery({ limit, offset, status }),
	);

	if (!splitIntoItems) {
		return [response];
	}

	return asObjectArray(response.projects);
}

async function listAllProjects(
	this: IExecuteFunctions,
	status: string,
	itemIndex: number,
): Promise<IDataObject> {
	const projects: IDataObject[] = [];
	let offset = 0;
	let total = Number.POSITIVE_INFINITY;
	let hitPageCap = false;
	const maxPages = 100;

	for (let page = 0; page < maxPages && projects.length < total; page++) {
		const response = await lumiClipApiRequest.call(
			this,
			'GET',
			ENDPOINTS.projects,
			undefined,
			buildListProjectsQuery({ limit: LIST_PAGE_SIZE, offset, status }),
		);
		const batch = asObjectArray(response.projects);

		if (typeof response.total === 'number') {
			total = response.total;
		}

		projects.push(...batch);

		if (batch.length === 0 || batch.length < LIST_PAGE_SIZE) {
			break;
		}

		offset += batch.length;

		if (page === maxPages - 1 && projects.length < total) {
			hitPageCap = true;
		}
	}

	if (hitPageCap && Number.isFinite(total)) {
		throw operationError.call(
			this,
			`Stopped after ${projects.length} of ${total} projects. Filter by status to narrow the list.`,
			itemIndex,
		);
	}

	return {
		projects,
		total: Number.isFinite(total) ? total : projects.length,
		limit: LIST_PAGE_SIZE,
		offset: 0,
	};
}

function applyOutput(
	this: IExecuteFunctions,
	record: IDataObject,
	resource: 'clip' | 'project',
	itemIndex: number,
): IDataObject {
	const mode = this.getNodeParameter('output', itemIndex) as OutputMode;
	const selected =
		mode === 'selected' ? (this.getNodeParameter('fields', itemIndex) as string[]) : undefined;

	if (resource === 'clip') {
		return shapeRecord(record, mode, SIMPLIFIED_CLIP_FIELDS, selected);
	}

	return shapeRecord(record, mode, SIMPLIFIED_PROJECT_FIELDS, selected, {
		key: 'clips',
		fields: SIMPLIFIED_PROJECT_CLIP_FIELDS,
	});
}
