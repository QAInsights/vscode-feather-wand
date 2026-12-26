# Changelog

## Unreleased

### Changed

- Chat messages look like the JMeter plugin's: your messages are rounded bubbles on the right, and each message shows who sent it and when. New replies also show the model and mode.

### Added

- **Edit** and **Copy** on your own messages. Edit puts the message back in the message box.

### Fixed

- Code in chat replies uses a monospace font even when the font set for the editor is not installed.
- Links in chat replies are clickable instead of showing as `[text](url)`.
- Inline code in chat replies is readable in the High Contrast Light theme.
- In a narrow panel, the Workload designer shows the JMeter command and the Correlation finder shows its **Correlate** button.
- Commands, variables, tool names and proxy addresses use a monospace font. Counts and prices use the normal one.
- Hint text, message actions and disabled test plan elements are easier to read.

## 0.2.0

### Added

- **Plan Peek:** search with match count, highlighting and next/previous; All, Requests, Warnings and Changes filters; and expand or collapse all.
- **Inspector:** details grouped into cards, with copy buttons, masked secrets, links to where a variable is defined, and pending review changes.
- **Element actions:** right-click an element to edit it in the XML, mention it in chat, enable or disable it, or copy its URL or path.
- **Layout:** resize the panel and the inspector, and pin the panel open. The element the agent is working on is highlighted.
- **Fix with AI:** broken tags and invalid values in `.jmx` files are underlined. A fix goes through the Feather Wand chat and opens as a diff, and nothing changes until you apply it. Likely passwords and tokens are masked before anything is sent.
- **JMeter status:** an indicator in the Agent View and the status bar shows whether JMeter is ready, starting or needs attention, with its versions, a restart button and the log.
- **Startup steps:** the Agent View shows each step while JMeter starts or downloads. If a step fails, it says what went wrong and what to do.
- **Early messages:** a message sent while JMeter is starting waits and is sent when JMeter is ready.
- **Choose Java:** pick a Java installation from the Agent View when the one found is too old.
- **Update plugin:** a prompt offers the latest Feather Wand plugin when the installed one is too old.

### Changed

- The starting message no longer appears when JMeter is already running.
- If JMeter stops unexpectedly, it stays stopped until you restart it.

### Requirements

- Feather Wand plugin 4.1.1 or newer for the Warnings filter, deep search, enable/disable and full inspector details.

## 0.1.1

- Republish of the initial release so VS Code updates installs that had a pre-release 0.1.0 build; no functional changes.

## 0.1.0

- Initial release of Feather Wand for VS Code.
