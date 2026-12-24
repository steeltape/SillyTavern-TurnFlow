# TurnFlow 1.8.9: handover for review

Date: December 23, 2026. Author: steeltape. Written by Claude, who made the 1.7.2 changes.

**Task for the reviewer:** review this code and these prompts for bugs, regressions and anything that still steers the story. Report findings first, with file and function. Please don't rewrite the extension.

## What TurnFlow is

A SillyTavern group-chat extension. After each user message it asks the model who should speak, then generates each chosen character as a separate message from that character's own card.

### The owner's rules

1. **TurnFlow only decides which card speaks next.** Story, tone and events belong to the preset, cards and model. Negative reactions matter as much as friendly ones. Example: the user tells Julia "I love you", and Claire, who also loves the user, should get the chance to be upset.
2. **One character per message.** A card must never speak for another character.
3. **Low token use.** No extra AI requests without a strong reason.
4. Must work with any preset and model, including presets that write their own status header.
5. One status header per round, unless attendance changes.
6. Remote status (call or text) must end by itself.
7. TurnFlow must not invent people ("Unknown Visitor", a guard nobody mentioned) for the cast list. New people come from the story.
8. Manual overrides and mute always win. No unnecessary settings.
9. The model and preset may bring in anyone: surprise arrivals, new NPCs, spontaneous events. TurnFlow passively recognizes them once the story establishes who they are, in any language, and never influences how often they happen. It does not require the user to introduce them, and it does not invent them.

## Files

| File | Role |
| --- | --- |
| `index.js` | UI, settings, turn loop (`runTurn`), generation (`triggerSpeaker`, `triggerVirtual`), reply cleanup (`cleanEcho`, `wrongVoice`) |
| `core.mjs` | Header parsing, attendance (`readAttendance`), planner prompts, `parsePlan`, reply rules (`ONE_VOICE`, `lengthRule`), `stripEcho` |
| `channels.mjs` | Calls and texts: `direct`, `route`, `reconcile`, `endedBy` |
| `economy.mjs` | Economy Mode prompt, planner requests, `headerRule`, `tidyHeader` |
| `npc.mjs` | Lorebook and cardless NPC discovery and replies |
| `voice.mjs` | New. `voiceCheck` detects speech tagged as another character's. It never edits text |
| `tests/` | Fourteen Node test files |

`CHANGELOG.md` lists every 1.7.2 change. There is no git history.

## How a turn works

1. `onSent` or **Run last turn** calls `runTurn`.
2. `currentAttendance` reads the newest header, then `reconcile` applies saved calls and texts, endings and inactivity.
3. Optional NPC discovery. It is a separate request in Standard Mode and part of the plan in Economy Mode.
4. The planner returns JSON with speakers, attendance updates and call or text changes. `parsePlan` and `route` validate it. The model judges meaning. The code checks structure: a verbatim quote, the person's name in it (`mentionAt`), a stated `basis` (`event`, `reveal` or `group`), overrides and mute.
5. Optional review in the panel.
6. `triggerSpeaker` rechecks attendance, injects a note at depth 0 and generates with the forced card.
7. Cleanup removes pasted blocks (`stripEcho`) and a repeated header (`tidyHeader`). `voiceCheck` then warns about mixed voices or pauses the queue for a wholly wrong voice.
8. Optional follow-up reaction check, which is one more planning request. It also reads attendance changes from the round's replies. `namedAbsent` passes it excerpts about absent people the replies name.

### Paused queue (1.8.2)

`pauseAfter` is the limit. `runTurn` stores the rest in `pending` in the chat metadata (`hold`). **Continue queue** and a newly sent message (`runSent`) both call `runTurn` with that state. Each call starts with `run.sent` at zero, and only a finished reply raises it. A message that arrives during a run with a limit sets `run.next` and is answered when that run ends. There are two paths:

- **No new user message:** `pickUp` runs the saved queue without a planning request.
- **New user message** (index or date differs from `pending.asked`): the normal planning step runs once, with `withPaused` naming who is waiting and who already replied. `withoutRepeats` removes anyone who already replied unless the plan quotes the new message for them. If planning fails, `pickUp` runs instead and `asked` stays as it was, so the next Continue tries again.

`applySent` applies calls and hang-ups from messages before the latest one. `pendingOf` drops anyone who has replied since the current message. `earlier` lists people who replied to previous messages in the same paused queue; follow-up checks leave them out.

## What changed in 1.7.2

- **Remote status:** newer headers, hang-up wording, or another character hanging up now end a call or text. Silence does not. Each ending applies to the call it refers to. Copied "remote" lines are ignored after an ending.
- **Attendance:** being left out of `Present:` no longer removes someone already tracked as present. Changes are read by the planner in any language and checked structurally.
- **Headers:** one per round, enforced after generation. TurnFlow's own header adds time and date and drops extra fields.
- **Planner:** neutral wording (`NEUTRAL`, `PARTICIPATION`).
- **Reply note:** the "keep action brief", "minimal action" and "no unnecessary internal monologue" rules were removed. `ONE_VOICE` replaced them. Since 1.8.4 it says what a turn may contain (dialogue, actions, thoughts, surroundings) instead of listing what is forbidden. On a local Qwen model this gave replies at least as long as the old wording; GLM was not tested. 1.8.6 made the ban on writing for others firm again after a card replied entirely as someone else.
- **Blank replies:** removed and skipped, with a warning.
- **NPCs:** placeholder people are not listed, unidentified voices and knocks are left open, and **Contextual NPC entrances** is off by default in new chats.
- **Review mode:** the panel scrolls to the queue.

## Already tried and withdrawn

| Attempt | Result |
| --- | --- |
| Telling each reply to "keep the story moving" while removing the brief-action rules | One card narrated and spoke for everyone |
| "Character initiative" line and planner "event beats" | Removed. The owner considers this directing the story |
| Retrying a blank reply with the note sent as a user message | The likely cause of Aida speaking on Lisa's card. Not confirmed, because the chat was deleted |
| `ONE_VOICE` limited to "own dialogue, actions and thoughts" | Could suppress narration and events. Now allows both |
| Matching an unidentified voice to a character, and inventing NPC names | Removed after review. It assigned identities the story had not established |
| Ending quiet calls after 3 user messages | Removed after review. Silence is not a disconnection |
| Deleting speech tagged as another character's | Removed after review. It also deleted the speaker's own actions |
| English phrase lists for arrivals and reveals | Replaced. They missed ordinary phrasing and did not work in other languages |
| Telling replies that surprises and new people are welcome | Removed. The owner wants no influence on how often events happen |

## Known limits

1. **A quiet call can stay open.** It ends when the story, a status line or the user says so. If a preset keeps copying "remote by text", use **End** in the panel.
2. **Voice detection is partial.** It needs a name next to an English speech verb. `Nodoka looked up. "I knew that," she said.` is not detected.
3. **Attendance relies on the planner's reading.** The code cannot tell a wish from an event if the model labels it wrongly. A weak planning model can make mistakes. English hang-up patterns, call shortcuts and the voice check remain as optional extras. Header labels and status words must be English.
4. **Silent departures are missed.** Someone dropped from `Present:` without "left" or similar stays eligible.
5. **Clock changes of up to 5 minutes** in one round count as a repeated header. Larger changes keep it.
6. **With the compact header on**, only time, date, Present and Cast status are kept, at the owner's request. With it off, custom fields stay.
7. **Limited planner context:** 600 characters of a card's description, 350 of personality and 250 of scenario. A relationship described later in a card can be missed.
8. **Adaptive length** sends no instruction since 1.8.3, by the owner's decision. The bundled preset still has its own pacing text, which was left alone.
9. **Cardless minor NPCs** is still on by default. Saved choices are preserved.
10. Swipes and manual regenerations skip the cleanup and voice check.

## Testing

All fourteen suites passed on Node 24 with a simulated SillyTavern. `tests/review.test.mjs` covers the independent review, changes told by the AI, and 16 languages (142 cases). These tests check TurnFlow's handling of planner answers, not how well a model understands each language.

There are no new kinds of AI request and no retries. The optional follow-up check can run in a round that would have skipped it when a reply names an absent group member. New people without a card are recognized on the next user turn, not in the same round.

**Not verified in a real SillyTavern:** streaming, the active swipe after cleanup, the saved chat after a reload, and behavior with a live model.
