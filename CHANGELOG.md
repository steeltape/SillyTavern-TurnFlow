# Changelog

## 1.7.2 (December 21, 2026)

### Added
- **Time and date in the compact header.** With **Inject compact cast header** on, the header line is now `[ 🕰️ time | 🗓️ date | 👥 Present | 👤 Cast status ]`. The model continues the clock from the previous header and advances it only as story time passes. Still one line per round, with no extra request.
- **One header per round with your preset's header too.** With **Inject compact cast header** off, every reply used to repeat the preset's header. Now the first speaker writes it and later speakers in the same round skip it, unless someone arrives, leaves, or a call or text starts or ends. TurnFlow adds no header format of its own in this mode.
- **One header per round is enforced after generation.** Some presets tell every reply to write the header, which overrode the skip instruction. TurnFlow now removes a header from a later reply in the same round when attendance hasn't changed. Name order, first names, and "none" versus "all present" don't count as changes. A header showing a real change (someone arriving, leaving, a call starting or ending) is kept. A reply is never emptied.
- **Compact header stays compact.** With **Inject compact cast header** on, extra fields a preset adds (weather, location, day phase) are trimmed to time, date, Present and Cast status. With it off, your preset's fields are left as they are.

### Changed
- **TurnFlow only chooses who speaks.** The planner's instructions listed mostly friendly reactions (amusement, teasing, affectionate banter), which could favor pleasant speakers over upset ones. They are now neutral: hurt, jealous, angry or disruptive reactions count the same as friendly ones, and the planner is told not to steer the plot. The story-progress instructions from earlier 1.7.2 builds are removed from both planning and replies.
- **Your preset controls the writing style.** The per-reply "keep action brief", "minimal action" and "no unnecessary internal monologue" instructions are gone. Reply length settings still apply.
- **One character per message is checked in code.** After each reply, speech explicitly tagged as another cast member's (`"..." Ben said`, `Ben said, "..."`, `Ben: ...`) is removed from the saved message, with no extra request. Removed text is stored in the message's `extra.turnflowRemoved` in the chat file. If the whole reply is in someone else's voice, it is kept and a warning is shown. Untagged speech and non-English speech tags are not detected.
- **Contextual NPC entrances** is off by default in new chats, so TurnFlow does not introduce new people on its own. Existing chats keep their saved choice.

### Fixed
- **Remote characters stayed active after a call ended.** Saved call and text connections overrode every status line written by a character reply. Only a header inside a user message could end a connection. With **Inject compact cast header** off, the preset's status line, which is always written in replies, could therefore never end a call. A newer Cast status or Remote line (from TurnFlow or the preset) that no longer lists the person as remote now ends the connection. The round in which the call started is protected, so a reply that forgets the caller on the first exchange does not drop a brand-new call.
- **Copied status lines revived ended calls.** After a hang-up, a reply that copied the old "remote by phone" line made the character eligible again. Remote status from a header is now ignored for a character whose connection ended, until the messages since show new contact with them.
- **More hang-up wording is recognised**: "end the phone call", "ended the calls", "the line goes dead", "disconnect the call". Status clauses such as "phone call ended", "hung up" or "off the phone" now read as absent instead of remote.
- **Replies that hang up on someone else** now end that connection, for example a local character who takes the phone and hangs up on the caller.
- **Only two people spoke in larger groups.** A reply's header that listed only some people under Present marked everyone else absent. The rest of the queue was then skipped silently, and those people stayed ineligible on later turns. Being left out of Present no longer counts as leaving for someone TurnFlow already tracks as here. They leave when a header or Cast status says so (departed, left, walked out, went home and similar) or the planner reports it with evidence. The first header of a chat is still authoritative.
- **Group arrivals were ignored.** "Everyone comes to the lab" names nobody, and planner updates required a quote that names each person, so arrivals were rejected and only the people already there could speak. A group-arrival sentence now counts as evidence for each person the planner lists as arriving. Manual overrides still win, and a group mention without an arrival verb changes nothing.
- **Quiet texts and calls never expired.** A text exchange rarely "ends" in words, so the person stayed remote indefinitely. A connection now lapses after 3 of your messages with no reply from that person, no mention of them by you, and no contact with them narrated by another character. This also applies when only the status line says remote. Afterwards a copied "remote by text" line is ignored until new contact appears. A manual Remote override keeps them connected.
- **Replies that start with the previous speaker's lines.** Some models (older DeepSeek models, for example) begin a reply by repeating the last lines of the previous character's message. TurnFlow now removes leading lines copied word for word from the replies just before it, then saves the cleaned message. Only whole copied lines at the start are removed, at least 30 characters in total, and a reply is never emptied. Quotes inside the character's own sentences stay.
- **New NPCs were called "Unknown Visitor".** Discovery now asks for a plausible name with a role, such as "Aiko (Receptionist)", or a specific role such as "Security Guard", inferred from the scene. If a model still returns a placeholder, TurnFlow uses the role from the NPC's profile instead. An unnamed arrival such as "a voice behind Lisa" is accepted as evidence for that new NPC.
- **Unidentified voices match existing characters first.** "A voice came from behind Lisa" is now first matched to an existing character or known NPC who plausibly fits the scene. That person can enter and reply in the same turn. A new NPC is created only if nobody fits. One unnamed voice brings in at most one person, and manual overrides still win.
- **Blank replies.** A reply that comes back empty (or with only a header) is removed instead of left in the chat. That speaker is skipped, the rest of the queue continues, and the queue status names who was skipped. There's no automatic retry: an early test build retried, and the forced second attempt sometimes came out in another character's voice, which also wasted a request. When the model was reasoning, the note suggests raising Max Response Length.
- **Review before replies** now scrolls the panel to the speaker queue when it opens, instead of leaving it at the top of the settings.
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
