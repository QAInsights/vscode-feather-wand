<p align="center"><img src="media/icon.png" width="128" alt="Feather Wand logo"></p>

# Feather Wand for VS Code

Feather Wand Agent View brings AI-assisted Apache JMeter test-plan authoring, debugging, correlation, recording with Manual Proxy and AI Browser, live plan review, and headless smoke execution directly inside VS Code.

> Powered by the headless daemon in [`QAInsights/jmeter-ai`](https://github.com/QAInsights/jmeter-ai).

## Features

- **3-pane Agent View (`*.jmx` custom editor):**
  - **Chats sidebar:** search sessions, switch between `Active`, `Done`, and `Trash`, group chats by test plan, pin/archive/delete/restore.
  - **Chat and Agent transcript:** streaming Markdown replies with copyable code blocks, collapsible **Thoughts** and **Tool activity** drawers, inline **Smoke Run** cards (error rate, p50/p95/p99, per-sampler latency bars, transactions), **Plan Review** diff cards with selective Accept / Accept all / Reject / Undo, **Question** cards, **Confirm** prompts, and quick-reply chips.
  - **Live Test plan Peek panel:** recursive JMeter element tree with category icons, redacted inline summaries, disabled styling, live diff badges (`ADDED`, `CHANGED`, `REMOVED`, `MOVED`), and bottom element inspector (HTTP method/URL, assertions, variable confidence pills, raw properties).
  - **Fix with AI:** broken tags and invalid values in `.jmx` text are underlined, and a quick fix or the panel banner sends the problem to the Feather Wand chat. The suggested fix opens as a diff before anything changes, and you can ask for a different one in the chat. Likely passwords and tokens are masked before the affected lines are sent.
- **Two-way `.jmx` synchronization & `Agent | XML` switcher:** edit visually via Feather Wand or switch to raw XML with SHA-256 echo suppression.
- **Native JSR223 Groovy/JS editing:** click **Edit Groovy Script** on any JSR223 element to open it in a full VS Code editor tab backed by a virtual filesystem (`feather-wand-groovy:/`) that saves directly back into the live plan.
- **Dual runtime support:**
  - Use an existing local Apache JMeter 5.6.3+ directory (`featherWand.jmeterHome` or `JMETER_HOME`).
  - Or click **Bootstrap JMeter 5.6.3** to download and SHA-512-verify Apache JMeter 5.6.3 and the latest `jmeter-agent-*.jar` into `~/.jmeter-ai/runtime`.
  - When the plugin is too old for this extension, **Update plugin** downloads the latest release there. The copy in JMeter's `lib/ext` is left as it is.
- **Built-in headless MCP server:** exposes Feather Wand's JMeter tools over loopback Streamable HTTP (`/mcp`) with Bearer token auth, auto-registered with VS Code's MCP provider API plus one-click copy configs for VS Code, Cursor, and Claude Code.
- **Theme-reactive H3 design system:** automatically adapts to Dark, Light, and High-Contrast VS Code themes with vector SVG icons only, tabular mono metrics, and `prefers-reduced-motion` support.
- **Recording:** capture browser traffic with Manual Proxy or AI Browser and turn it into JMeter samplers.

**Supported AI providers:** Feather Wand Free, Anthropic Claude, OpenAI, Google Gemini, DeepSeek, Grok, Meta, OpenRouter, OpenCode, Codex, Claude Code, Ollama, Apple On-Device.

## Requirements

- **VS Code** 1.96.0 or newer
- **Java 17+** (auto-detected via `featherWand.javaPath`, `JAVA_HOME`, `PATH`, and standard JVM directories)
- Either an existing **Apache JMeter 5.6.3+** installation with `jmeter-agent-*.jar`, or network access to bootstrap them on first open

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `featherWand.jmeterHome` | `""` | Path to an existing Apache JMeter 5.6.3+ directory. Empty uses `JMETER_HOME` or `~/.jmeter-ai/runtime/apache-jmeter-5.6.3`. |
| `featherWand.daemonJarPath` | `""` | Optional path to a local `jmeter-agent-*.jar`. Empty uses the newer of `$JMETER_HOME/lib/ext` and `~/.jmeter-ai/runtime/feather-wand`. |
| `featherWand.javaPath` | `""` | Optional path to a Java 17+ executable. |
| `featherWand.autoBootstrap` | `false` | Automatically download and SHA-512-verify JMeter 5.6.3 and the Feather Wand JAR when missing. |
| `featherWand.defaultReviewMode` | `"review"` | Default Agent Mode approval policy (`review`, `auto-edits`, or `full-auto`). |
| `featherWand.enableMcpServer` | `true` | Register the daemon's loopback Streamable HTTP MCP endpoint with VS Code. |
| `featherWand.releaseRepo` | `"QAInsights/jmeter-ai"` | GitHub `owner/repo` used when bootstrapping the Feather Wand JAR. |

## Security Notes

- The headless daemon binds exclusively to `127.0.0.1` on an ephemeral port with a freshly generated Bearer token.
- The Bearer token stays strictly inside the Extension Host and is never exposed to the Webview or printed to Output Channel logs.
- The daemon runs with `--watch-stdin` and shuts down cleanly when VS Code closes.

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
npm run package
```

## License

MIT: see [LICENSE](LICENSE).
