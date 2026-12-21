# Changelog

## 1.7.2 (December 21, 2026)

### Added
- **Time and date in the compact header.** With **Inject compact cast header** on, the header line is now `[ 🕰️ time | 🗓️ date | 👥 Present | 👤 Cast status ]`. The model continues the clock from the previous header and advances it only as story time passes. Still one line per round, with no extra request.

### Changed
- **The planner no longer leaves the scene silent** when your message is an opening, such as an action, waiting, travel or a short reply. It picks the character best placed to move things on. The per-reply instruction is unchanged from 1.7.1, so each reply still speaks only as its own character.

### Fixed
- **Remote characters stayed active after a call ended.** Saved call and text connections overrode every status line written by a character reply. Only a header inside a user message could end a connection. With **Inject compact cast header** off, the preset's status line, which is always written in replies, could therefore never end a call. A newer Cast status or Remote line (from TurnFlow or the preset) that no longer lists the person as remote now ends the connection. The round in which the call started is protected, so a reply that forgets the caller on the first exchange does not drop a brand-new call.
- **Copied status lines revived ended calls.** After a hang-up, a reply that copied the old "remote by phone" line made the character eligible again. Remote status from a header is now ignored for a character whose connection ended, until the messages since show new contact with them.
- **More hang-up wording is recognised**: "end the phone call", "ended the calls", "the line goes dead", "disconnect the call". Status clauses such as "phone call ended", "hung up" or "off the phone" now read as absent instead of remote.
- **Replies that hang up on someone else** now end that connection, for example a local character who takes the phone and hangs up on the caller.
- **Only two people spoke in larger groups.** A reply's header that listed only some people under Present marked everyone else absent. The rest of the queue was then skipped silently, and those people stayed ineligible on later turns. Being left out of Present no longer counts as leaving for someone TurnFlow already tracks as here. They leave when a header or Cast status says so (departed, left, walked out, went home and similar) or the planner reports it with evidence. The first header of a chat is still authoritative.
- **Group arrivals were ignored.** "Everyone comes to the lab" names nobody, and planner updates required a quote that names each person, so arrivals were rejected and only the people already there could speak. A group-arrival sentence now counts as evidence for each person the planner lists as arriving. Manual overrides still win, and a group mention without an arrival verb changes nothing.
- **Stale queue entries**: a queued remote speaker whose connection ended earlier in the same round is skipped instead of generated.

### Unchanged
- No new requests, settings, buttons or prompt text. Detection is deterministic and runs on the existing plan.
- Manual attendance overrides and group mute still take priority. Run last turn, Review before replies, Stop queue, duplicate-reply protection and Economy Mode behave as before.

### Tests
- New `remote.test.mjs` covers the remote lifecycle against the real turn loop, with the compact header on and off, with and without preset status lines.

## 1.7.1
- Run last turn runs directly from the chat bar without opening the panel. Review before replies still opens the approval panel.

## 1.7.0
- Optional compact cast/status header injection, on by default, with a per-chat switch for presets that already provide one.
