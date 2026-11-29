import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class LumiClipApi implements ICredentialType {
	name = 'lumiClipApi';

	displayName = 'LumiClip API';

	documentationUrl = 'https://app.lumiclip.ai/developers';

	icon: Icon = {
		light: 'file:../nodes/LumiClip/lumiclip.svg',
		dark: 'file:../nodes/LumiClip/lumiclip.dark.svg',
	};

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'sk_live_...',
			description:
				'LumiClip API key from the developer page. Sent as Authorization: Bearer followed by this key.',
		},
	];

	// The leading "=" marks an n8n expression. The header value sent on the wire is
	// "Bearer " plus the API key, which is the scheme lumiclip-mcp-server uses.
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// Read-only usage endpoint so the credential test button does not start a render.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.lumiclip.ai',
			url: '/api/v1/account/usage',
			method: 'GET',
		},
	};
}
