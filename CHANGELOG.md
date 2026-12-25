# Changelog

## 0.2.0

### Added

- **Plan Peek:** search with match count, highlighting and next/previous; All, Requests, Warnings and Changes filters; and expand or collapse all.
- **Inspector:** details grouped into cards, with copy buttons, masked secrets, links to where a variable is defined, and pending review changes.
- **Element actions:** right-click an element to edit it in the XML, mention it in chat, enable or disable it, or copy its URL or path.
- **Layout:** resize the panel and the inspector, and pin the panel open. The element the agent is working on is highlighted.
- **Fix with AI:** broken tags and invalid values in `.jmx` files are underlined. A fix goes through the Feather Wand chat and opens as a diff, and nothing changes until you apply it. Likely passwords and tokens are masked before anything is sent.
- **Update plugin:** a prompt offers the latest Feather Wand plugin when the installed one is too old.

### Requirements

- Feather Wand plugin 4.1.1 or newer for the Warnings filter, deep search, enable/disable and full inspector details.

## 0.1.1

- Republish of the initial release so VS Code updates installs that had a pre-release 0.1.0 build; no functional changes.

## 0.1.0

- Initial release of Feather Wand for VS Code.
