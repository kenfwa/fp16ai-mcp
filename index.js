#!/usr/bin/env node
'use strict';

/**
 * fp16ai MCP server (zero dependencies).
 *
 * Exposes:
 *   - list_models: model IDs and snapshot prices
 *   - get_pricing: pricing summary for public models
 *   - chat_completion: call https://www.fp16ai.com/v1/chat/completions
 *
 * Transport: JSON-RPC 2.0 over stdio, one JSON message per line.
 * Required env for chat_completion: FP16AI_API_KEY.
 */

const fs = require('fs');
const path = require('path');

const API_BASE = process.env.FP16AI_API_BASE || 'https://www.fp16ai.com/v1';
const API_KEY = process.env.FP16AI_API_KEY || '';
const MODELS = JSON.parse(fs.readFileSync(path.join(__dirname, 'models.json'), 'utf8')).models;

const TOOLS = [
  {
    name: 'list_models',
    description: 'List fp16ai model IDs, plans and snapshot prices (CNY per 1M tokens).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'get_pricing',
    description: 'Get input, output and cached-input prices for fp16ai models (CNY per 1M tokens).',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Optional model ID filter.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'chat_completion',
    description: 'Send an OpenAI-compatible chat completion request to fp16ai. Requires FP16AI_API_KEY.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID, e.g. deepseek-v4.1-flash-1214-cyber' },
        messages: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string' },
              content: { type: 'string' }
            },
            required: ['role', 'content']
          }
        },
        max_tokens: { type: 'integer', minimum: 1 },
        temperature: { type: 'number', minimum: 0, maximum: 2 }
      },
      required: ['messages'],
      additionalProperties: false
    }
  }
];

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function pricingFor(model) {
  return MODELS
    .filter((m) => !model || m.id === model)
    .map((m) => ({
      id: m.id,
      name: m.name,
      plan: m.plan,
      context: m.context,
      input_cny_per_1m: m.input,
      output_cny_per_1m: m.output,
      cache_read_cny_per_1m: m.cache_read
    }));
}

async function handle(message) {
  const { id, method, params } = message || {};
  if (method === undefined) return;
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;

  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: (params && params.protocolVersion) || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'fp16ai-mcp', version: '0.1.0' }
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS });

  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    try {
      if (name === 'list_models') {
        return reply(id, { content: [{ type: 'text', text: JSON.stringify(MODELS, null, 2) }] });
      }
      if (name === 'get_pricing') {
        const rows = pricingFor(args.model);
        if (!rows.length) return reply(id, { isError: true, content: [{ type: 'text', text: 'Unknown model: ' + args.model }] });
        return reply(id, { content: [{ type: 'text', text: JSON.stringify(rows, null, 2) }] });
      }
      if (name === 'chat_completion') {
        if (!API_KEY) {
          return reply(id, { isError: true, content: [{ type: 'text', text: 'FP16AI_API_KEY is not set.' }] });
        }
        if (!Array.isArray(args.messages) || !args.messages.length) {
          return reply(id, { isError: true, content: [{ type: 'text', text: 'messages must be a non-empty array.' }] });
        }
        const body = {
          model: args.model || 'deepseek-v4.1-flash-1214-cyber',
          messages: args.messages,
          stream: false
        };
        if (args.max_tokens) body.max_tokens = args.max_tokens;
        if (typeof args.temperature === 'number') body.temperature = args.temperature;
        const res = await fetch(API_BASE + '/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + API_KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body)
        });
        const text = await res.text();
        if (!res.ok) {
          return reply(id, { isError: true, content: [{ type: 'text', text: 'HTTP ' + res.status + ': ' + text.slice(0, 2000) }] });
        }
        let out = text;
        try {
          const data = JSON.parse(text);
          out = data.choices && data.choices[0] && data.choices[0].message
            ? data.choices[0].message.content
            : text;
        } catch (_) { /* return raw text */ }
        return reply(id, { content: [{ type: 'text', text: String(out) }] });
      }
      return fail(id, -32601, 'Unknown tool: ' + name);
    } catch (error) {
      return reply(id, { isError: true, content: [{ type: 'text', text: String(error && error.message || error) }] });
    }
  }

  if (id !== undefined) fail(id, -32601, 'Method not found: ' + method);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch (error) {
      fail(null, -32700, 'Parse error');
      continue;
    }
    Promise.resolve(handle(message)).catch((error) => {
      if (message && message.id !== undefined) fail(message.id, -32603, String(error && error.message || error));
    });
  }
});
