# ADR 006: Tool Registry and Canonical Tool Contract

## Status
Accepted

## Context
Phase 2 requires filesystem, search, patch, and shell tools that LLMs can invoke. Provider SDKs each describe tools differently (OpenAI functions, Anthropic tools, Gemini function declarations). The CLI must not invent a parallel schema.

## Decision
1. `@syntra/core` owns the canonical `Tool`, `ToolDefinition`, `ToolCall`, and `ToolResult` types.
2. `LLMRequest.tools` carries `ToolDefinition[]` so adapters can map to vendor APIs without importing the executor.
3. `LLMMessage` supports `role: 'tool'` with `toolCallId`, and assistant messages may include `toolCalls`.
4. Stream events include `tool.call` (model requested a tool), `tool.started`, and `tool.completed` (runtime executed it).
5. `ToolRegistry` indexes executable `Tool` instances by name (`createBuiltinTools()` registers the 9 workspace and shell tools). Adapters never execute tools.

## Consequences
- Provider adapters stay ignorant of workspace I/O; they only serialize definitions and parse tool calls.
- Adding a builtin tool does not require CLI command changes once `AgentRuntime` consumes the registry.
