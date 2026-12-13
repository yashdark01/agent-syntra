# ADR 011: Agent Runtime Loop

## Status
Accepted

## Context
`ChatSession` previously streamed single request-response turns directly from `LLMProvider`. Supporting multi-step tool calls requires an iterative loop bounded against infinite recursion and duplicate invocations.

## Decision
1. `AgentRuntime` (`packages/core/src/agent/agent-runtime.ts`) owns the iterative `LLMProvider.stream()` -> `ToolExecutor.execute()` loop.
2. Runs are bounded by `maxTurns` (default `20`), `maxToolCallsPerTurn` (default `8`), and `DuplicateCallDetector` (key-order-independent argument signature tracking).
3. Intermediate `response.completed` events with pending tool calls are consumed by the runtime so downstream UI renderers only close the response once the final turn completes.

## Consequences
- `ChatSession` remains thin and provider-agnostic while gaining full multi-turn tool execution.
