# fp16ai-mcp

Zero-dependency MCP (Model Context Protocol) server for the WUXIAN AI (fp16ai) OpenAI-compatible API. Node.js 18+; no npm install required.

## Tools

- `list_models` — list model IDs, plans and snapshot prices
- `get_pricing` — input / output / cached-input prices (CNY per 1M tokens), optional `model` filter
- `chat_completion` — call `https://www.fp16ai.com/v1/chat/completions` (requires `FP16AI_API_KEY`)

## Setup

```bash
git clone https://github.com/kenfwa/fp16ai-mcp.git
cd fp16ai-mcp
export FP16AI_API_KEY="sk-..."
node index.js
```

The server speaks JSON-RPC 2.0 over stdio (one JSON message per line), which is the standard MCP stdio transport.

### Claude Desktop

```json
{
  "mcpServers": {
    "fp16ai": {
      "command": "node",
      "args": ["/absolute/path/to/fp16ai-mcp/index.js"],
      "env": {
        "FP16AI_API_KEY": "sk-..."
      }
    }
  }
}
```

### OpenCode

```json
{
  "mcp": {
    "fp16ai": {
      "type": "local",
      "command": ["node", "/absolute/path/to/fp16ai-mcp/index.js"],
      "enabled": true,
      "environment": {
        "FP16AI_API_KEY": "sk-..."
      }
    }
  }
}
```

## Example `tools/call`

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"chat_completion","arguments":{"model":"deepseek-v4.1-flash-1214-cyber","messages":[{"role":"user","content":"Hello"}]}}}
```

## Links

- Website: https://www.fp16ai.com/
- Docs: https://www.fp16ai.com/docs/
- Pricing: https://www.fp16ai.com/pricing.html
- OpenAPI spec: https://github.com/kenfwa/fp16ai-openapi

## Data retention

ZRD zero retention: prompts and model outputs are not stored; short-lived metadata is kept for billing and troubleshooting. See https://www.fp16ai.com/legal/data-processing.html.

## License

MIT
