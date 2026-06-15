// Azure OpenAI GPT-4o caller.
// Uses REST API so we don't need an SDK.

const axios = require('axios');

/**
 * @param {{
 *  azureOpenAIEndpoint: string,
 *  azureOpenAIApiKey: string,
 *  azureOpenAIDeployment: string,
 *  systemPrompt: string,
 *  userPrompt: string,
 *  timeoutMs?: number
 * }} opts
 */
async function callAzureOpenAIChatJson({
  azureOpenAIEndpoint,
  azureOpenAIApiKey,
  azureOpenAIDeployment,
  systemPrompt,
  userPrompt,
  timeoutMs = 15000
}) {
  if (!azureOpenAIEndpoint || !azureOpenAIApiKey || !azureOpenAIDeployment) {
    throw new Error('Azure OpenAI configuration missing (endpoint/apiKey/deployment).');
  }

  const url = `${azureOpenAIEndpoint.replace(/\/+$/, '')}/openai/deployments/${azureOpenAIDeployment}/chat/completions?api-version=2024-02-15-preview`;

  const body = {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.2,
    // Ask for JSON only (best-effort). We still validate/parse strictly.
    response_format: { type: 'json_object' }
  };

  const resp = await axios.post(url, body, {
    headers: {
      'Content-Type': 'application/json',
      'api-key': azureOpenAIApiKey
    },
    timeout: timeoutMs
  });

  const content = resp?.data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Azure OpenAI returned empty content.');
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    // Sometimes model returns JSON wrapped in text; try to extract.
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw e;
    parsed = JSON.parse(match[0]);
  }

  return parsed;
}

module.exports = { callAzureOpenAIChatJson };

