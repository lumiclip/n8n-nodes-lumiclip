import type { INodeProperties } from 'n8n-workflow';

import {
	CLIP_FIELDS,
	PROJECT_FIELDS,
	SIMPLIFIED_CLIP_FIELDS,
	SIMPLIFIED_PROJECT_FIELDS,
} from './GenericFunctions';

const fieldLabel = (field: string): string =>
	field
		.split('_')
		.map((part) => {
			if (part === 'id') return 'ID';
			if (part === 'url') return 'URL';
			if (part === '720p' || part === '1080p') return part;
			return part.charAt(0).toUpperCase() + part.slice(1);
		})
		.join(' ');

const fieldOptions = (fields: readonly string[]): INodeProperties['options'] =>
	fields
		.map((field) => ({
			name: fieldLabel(field),
			value: field,
		}))
		.sort((left, right) => left.name.localeCompare(right.name));

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'Account',
			value: 'account',
			description: 'Plan and credit balance',
		},
		{
			name: 'Clip',
			value: 'clip',
			description: 'Generate clips or fetch one clip',
		},
		{
			name: 'Project',
			value: 'project',
			description: 'Check status or list projects',
		},
	],
	default: 'clip',
};

export const accountOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['account'],
			},
		},
		options: [
			{
				name: 'Check Usage',
				value: 'checkUsage',
				action: 'Check usage',
				description: 'See the plan and remaining credits',
			},
		],
		default: 'checkUsage',
	},
];

export const clipOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['clip'],
			},
		},
		options: [
			{
				name: 'Generate',
				value: 'generate',
				action: 'Generate clips',
				description: 'Start clip generation from a YouTube URL',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get clip',
				description: 'Retrieve full details and export URLs for one clip',
			},
		],
		default: 'generate',
	},
];

export const projectOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['project'],
			},
		},
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get project status',
				description: 'Check progress and retrieve clips when they are ready',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many projects',
				description: 'Retrieve projects with status and clip counts',
			},
		],
		default: 'get',
	},
];

const outputProperty = (resource: 'clip' | 'project'): INodeProperties => ({
	displayName: 'Output',
	name: 'output',
	type: 'options',
	noDataExpression: true,
	displayOptions: {
		show: {
			resource: [resource],
			operation: ['get'],
		},
	},
	options: [
		{
			name: 'Raw',
			value: 'raw',
			description: 'Return every field from the API',
		},
		{
			name: 'Selected Fields',
			value: 'selected',
			description: 'Return only the fields chosen below. ID is always included.',
		},
		{
			name: 'Simplified',
			value: 'simplified',
			description: 'Return the fields most workflows need',
		},
	],
	default: 'simplified',
	description: 'How much of the API response to keep',
});

const selectedFieldsProperty = (
	resource: 'clip' | 'project',
	fields: readonly string[],
	defaults: readonly string[],
): INodeProperties => ({
	displayName: 'Fields',
	name: 'fields',
	type: 'multiOptions',
	displayOptions: {
		show: {
			resource: [resource],
			operation: ['get'],
			output: ['selected'],
		},
	},
	options: fieldOptions(fields),
	default: [...defaults],
	description: 'Fields to include. ID is always included.',
});

export const clipFields: INodeProperties[] = [
	{
		displayName:
			'LumiClip starts processing immediately and returns a project ID. Poll Project: Get every 10–15 seconds until status is completed, or set a callback URL to receive the finished clips.',
		name: 'generateNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['clip'],
				operation: ['generate'],
			},
		},
	},
	{
		displayName: 'YouTube URL',
		name: 'url',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. https://www.youtube.com/watch?v=AeKizzQpPpY',
		description: 'Full YouTube video URL',
		displayOptions: {
			show: {
				resource: ['clip'],
				operation: ['generate'],
			},
		},
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['clip'],
				operation: ['generate'],
			},
		},
		options: [
			{
				displayName: 'Callback URL',
				name: 'callbackUrl',
				type: 'string',
				default: '',
				placeholder: 'e.g. https://example.com/webhook/lumiclip',
				description:
					'Webhook URL that receives a POST when every clip has been exported. Sent as callback_url.',
			},
			{
				displayName: 'End Time',
				name: 'endTime',
				type: 'number',
				typeOptions: {
					minValue: 0,
					numberPrecision: 2,
				},
				default: 0,
				description:
					'End of the segment in seconds. Omit this field to process through the end of the video. Sent as end_time.',
			},
			{
				displayName: 'Start Time',
				name: 'startTime',
				type: 'number',
				typeOptions: {
					minValue: 0,
					numberPrecision: 2,
				},
				default: 0,
				description:
					'Start of the segment in seconds. Omit this field to process from the beginning. Sent as start_time.',
			},
		],
		description: 'Optional segment bounds and webhook URL',
	},
	{
		displayName: 'Clip ID',
		name: 'clipId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 32538b9c-8ac6-4579-9625-0ad7f0f9db0b',
		description: 'Clip ID from a project clips list',
		displayOptions: {
			show: {
				resource: ['clip'],
				operation: ['get'],
			},
		},
	},
	outputProperty('clip'),
	selectedFieldsProperty('clip', CLIP_FIELDS, SIMPLIFIED_CLIP_FIELDS),
];

export const projectFields: INodeProperties[] = [
	{
		displayName: 'Project ID',
		name: 'projectId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 43dbe622-8ac6-4579-9625-0ad7f0f9db0b',
		description: 'Project ID returned by Generate',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['get'],
			},
		},
	},
	outputProperty('project'),
	selectedFieldsProperty('project', PROJECT_FIELDS, SIMPLIFIED_PROJECT_FIELDS),
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['getAll'],
			},
		},
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: {
			minValue: 1,
			maxValue: 100,
		},
		default: 50,
		description: 'Max number of results to return',
		hint: 'LumiClip accepts at most 100',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},
	{
		displayName: 'Offset',
		name: 'offset',
		type: 'number',
		typeOptions: {
			minValue: 0,
		},
		default: 0,
		description: 'Number of projects to skip. Sent as offset.',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		default: 'all',
		description: 'Filter by project status. All leaves the status query parameter off.',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['getAll'],
			},
		},
		options: [
			{
				name: 'All',
				value: 'all',
				description: 'Do not filter by status',
			},
			{
				name: 'Completed',
				value: 'completed',
				description: 'Projects that finished with clips',
			},
			{
				name: 'Completed No Clips',
				value: 'completed_no_clips',
				description: 'Projects that finished without any clips',
			},
			{
				name: 'Failed',
				value: 'failed',
				description: 'Projects that stopped before export',
			},
			{
				name: 'Pending',
				value: 'pending',
				description: 'Projects that are queued',
			},
			{
				name: 'Processing',
				value: 'processing',
				description: 'Projects that are still running',
			},
		],
	},
	{
		displayName: 'Split Into Items',
		name: 'splitIntoItems',
		type: 'boolean',
		default: true,
		description:
			'Whether to output each project as its own item. When off, the node returns the API object with projects, total, limit, and offset.',
		displayOptions: {
			show: {
				resource: ['project'],
				operation: ['getAll'],
			},
		},
	},
];
