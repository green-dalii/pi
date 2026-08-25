import { anthropicMessagesApi } from "../api/anthropic-messages.lazy.ts";
import { openAICompletionsApi } from "../api/openai-completions.lazy.ts";
import { envApiKeyAuth } from "../auth/helpers.ts";
import { createProvider, type Provider } from "../models.ts";
import type { Model } from "../types.ts";
import { COMMANDCODE_MODELS } from "./commandcode.models.ts";

const COMMANDCODE_MODELS_URL = "https://api.commandcode.ai/provider/v1/models";
// The Anthropic Messages API implementation appends /v1/messages to the base URL.
const COMMANDCODE_ANTHROPIC_BASE_URL = "https://api.commandcode.ai/provider";
const COMMANDCODE_OPENAI_BASE_URL = "https://api.commandcode.ai/provider/v1";

interface CommandCodeModelListItem {
	id: string;
	name?: string;
	context_length?: number;
}

/** CommandCode routes Claude models through the Anthropic Messages endpoint and everything else through OpenAI Chat Completions. */
function commandCodeApiForModel(id: string): "anthropic-messages" | "openai-completions" {
	return id.startsWith("claude-") ? "anthropic-messages" : "openai-completions";
}

async function fetchCommandCodeModels(context: {
	signal?: AbortSignal;
}): Promise<Model<"anthropic-messages" | "openai-completions">[]> {
	const response = await fetch(COMMANDCODE_MODELS_URL, { signal: context.signal });
	if (!response.ok) throw new Error(`CommandCode models API returned ${response.status}`);
	const data = (await response.json()) as { data?: CommandCodeModelListItem[] };

	const models: Model<"anthropic-messages" | "openai-completions">[] = [];
	for (const model of data.data ?? []) {
		const api = commandCodeApiForModel(model.id);
		const contextWindow = model.context_length || 4096;
		models.push({
			id: model.id,
			name: model.name || model.id,
			api,
			provider: "commandcode",
			baseUrl: api === "anthropic-messages" ? COMMANDCODE_ANTHROPIC_BASE_URL : COMMANDCODE_OPENAI_BASE_URL,
			reasoning: false,
			input: model.id.startsWith("claude-") || model.id.startsWith("gpt-") ? ["text", "image"] : ["text"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow,
			maxTokens: Math.min(contextWindow, 64000),
		});
	}
	return models;
}

export function commandcodeProvider(): Provider<"anthropic-messages" | "openai-completions"> {
	return createProvider<"anthropic-messages" | "openai-completions">({
		id: "commandcode",
		name: "Command Code",
		auth: { apiKey: envApiKeyAuth("CommandCode API key", ["COMMANDCODE_API_KEY"]) },
		models: Object.values(COMMANDCODE_MODELS),
		api: {
			"anthropic-messages": anthropicMessagesApi(),
			"openai-completions": openAICompletionsApi(),
		},
		fetchModels: (context) => fetchCommandCodeModels(context),
	});
}
