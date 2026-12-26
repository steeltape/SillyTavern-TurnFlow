# Changelog

## 1.10.0

- Review mode now waits in the chat bar instead of automatically opening settings. Approve or cancel directly; open Queue to inspect, reorder, remove or add speakers. The same compact tray works for paused and running queues. Settings remain available manually.

## 1.9.9

- Treat equivalent grouped/individual Cast status lists as the same attendance; keep genuine changes.
- When compact header is enabled, align identifiable seven-field preset formatting instructions in outgoing Chat Completion requests, not saved presets. Other instructions and preset-controlled mode remain unchanged.

## 1.9.8 (December 26, 2026)

### Fixed
- Parse a preset’s actual attendance list when its header also uses “Present” for the clock.
- Restore the complete compact header instructions for later speakers; keep the inner-monologue guidance.
- A newly confirmed arrival in the main scene clears a stale private-text connection, including within a round. A genuinely new text to a person already present is not cleared by that rule. The display no longer keeps the previous channel label when the finished header confirms physical presence and no active channel.

## 1.9.7 (December 26, 2026)

### Changed
- Explicitly supports private thoughts, unspoken feelings and silent character turns using the preset’s existing narrative format. Dialogue is optional. Adaptive length and speaker selection are unchanged.
- After the first scene header in a round, use a shorter header instruction instead of repeating the full compact header template. Meaningful scene changes still permit an updated header.

### Fixed
- Cardless NPC prompts now resolve every character-name placeholder.

## 1.9.6 (December 25, 2026)

### Changed
- **Standard Mode finds NPCs in the same request that plans the speakers**, as Economy Mode does. That is one request fewer per turn.
- **Follow-up checks no longer repeat the replies** in a second list, and send only lore the current messages mention.
- **Absent characters get a short profile while the story involves them** (named in the last 30 messages, in the header, or on the card of someone in the scene). Other absent characters are listed by name. People on a call or in the group chat keep their full profile.
- Empty profile fields and duplicate cast entries are left out. The reply note names absent people once instead of giving each a status.

### Added
- **Token usage** in the panel: requests, input, cached and uncached input, output, thinking, planning and replies, local and online. It reads the usage your provider already sends. Estimates are marked "about". No extra requests.

## 1.9.5 (December 24, 2026)

### Fixed
- **A character's header can describe their own place, alone or with others, without changing the user's scene.** If it says the user is remote, the people it lists are no longer counted as being with the user, and stay in touch.
- After such a header, the next speaker in the scene can write the scene's header again.
- **The communication label follows the finished reply.** A header that shows the writer texting or calling sets the label, also without a recorded connection. A plan that quotes a reply as remote contact labels it too.

## 1.9.4 (December 24, 2026)

### Added
- **Communication display (optional, off by default).** Labels and lightly frames replies by group text, private text, phone or video call, with a combined label for someone who is also in the scene. Message text, presets and prompts are not touched.

### Changed
- **Manual Absent is now only about the scene.** That character can still be called, texted, or write in a group chat. Mute still excludes a character everywhere.

## 1.9.3 (December 24, 2026)

### Added
- **Edit a paused queue in any mode.** Reorder, remove or add speakers, then continue.
- **Pause queue** while a turn is running. It finishes the current reply and keeps everyone who is waiting. **Stop queue** still clears the queue, and now says who did not speak.
- After an error, the remaining speakers stay in a paused queue instead of being listed but lost.

### Fixed
- **Group chat members no longer join conversations they cannot hear.** The planner says whether the moment is in person, in the chat, or both. Members elsewhere stay in the group and are asked again when the chat resumes. One of them can still send a new message when the story gives a reason.
- Writing in a group chat no longer marks an absent member as present in the scene.
- **Clear manual overrides** can no longer be undone by a running turn, and **Forget absent dynamic NPCs** also works for NPC types that are switched off. Both say what changed.

## 1.9.2 (December 24, 2026)

### Fixed
- **"Absent" and "remote" now only mean "not in the scene the user is in".** Characters and the planner are told that people stay where the story last placed them, alone or together, until the story moves them.
- People at another place can act and talk face to face there while they write in a group chat, text or call.
- A scene header that a character writes about their own location no longer changes who is with the user.
- TurnFlow no longer tells group chat members how to fill in the preset's scene header.

## 1.9.1 (December 24, 2026)

### Changed
- **Group chat members count as present in their chat.** The planner now sees them that way and applies the same participation rules as to people in the room. Their attendance in the scene is still separate.
- Someone added to the chat during a reply can join in the same round, through the existing follow-up check.
- A character who is both in the room and in the chat is told they know both and can speak in either.

## 1.9.0 (December 24, 2026)

### Added
- **Group text chats.** When the story puts several characters in one text chat, all of them can reply by text, also when they are absent from the scene. Their location and attendance do not change. Nobody has to answer, and they can answer each other. Someone who is only talked about is not added. The panel shows who is in the chat, with an **End** button.

### Fixed
- **"No message generated" from the planner.** SillyTavern reports this when the model's answer is empty. The planner allowed 700 tokens, thinking included, so a thinking model could run out before answering. The ceiling is now up to 4000 tokens, or a quarter of the context if that is smaller. The message now explains what happened.
- Texting several people at once no longer makes every one of them reply.

## 1.8.9 (December 24, 2026)

### Changed
- **Run last turn** now chooses in this order: the person the latest reply is directed at, anyone with an open question or matter to respond to, then anyone directly involved in the conversation. Being mentioned is never a reason by itself. The planner names the recipient and anyone still waiting in the same request, and TurnFlow puts them first.
- If the planner names nobody, the previous participant in the conversation goes on, if they are still available. Names in the text no longer decide this.

### Fixed
- With **Pause after** on, a character could reply twice when you sent a message just as their reply finished. This started in 1.8.6.
- Carrying on now requires an actual press of **Run last turn**. A message sent while a reply is being written can never trigger it.

## 1.8.8 (December 24, 2026)

### Changed
- **Run last turn lets the characters carry on.** After everyone has answered, it goes by the latest reply instead of your last message, and characters answer each other. Press it again to keep the conversation going without writing anything. Someone other than the last speaker always replies, as long as anyone else in the scene is available.
- Automatic follow-ups may still end with nobody speaking.

## 1.8.7 (December 24, 2026)

### Fixed
- **Characters were still not coming back to answer each other.** The planner chose them, but TurnFlow discarded the choice because its answer format left out the quote it asked for. The format now includes it, and small differences in punctuation no longer matter.
- A remark that waits for an answer, such as "I wanted to ask you something", now counts like a question.
- **Run last turn** no longer needs an exact quote, since you asked for that turn yourself. If nobody has something to add, it says so.

## 1.8.6 (December 24, 2026)

### Fixed
- **A card replying entirely as another character went unnoticed.** The check gave up as soon as one line had no "Lisa said". It now follows who each paragraph is about, and ignores the card's own character being looked at or spoken to. Such a reply pauses the queue, does not count as that character's turn, and they are asked again on **Continue queue** unless you swipe it to a good one.
- The per-reply note again says plainly not to write dialogue or decisions for others. It names the character and still allows free narration.
- **Characters could not answer each other.** Anyone who had spoken was barred until your next message. They can now return when a later reply asks or tells them something new, which the planner must back with a quote from that reply.
- **Run last turn** also picks up a question between characters that is still open.

### Limits
- Each character returns at most once per run, with at most three follow-up checks per message. Later checks only run when a new reply names someone. **Pause after**, mute and the speaker limit still apply.

## 1.8.5 (December 23, 2026)

### Fixed
- **Remote characters narrating a room they are not in.** Someone on a call or texting is now told that they are elsewhere: their actions, thoughts and surroundings are their own, and they know only what reaches them through the call or messages. This also applies when only the cast status line says they are remote.

### Changed
- When choosing speakers, the planner now counts a meaningful action, thought, emotional reaction or narration as a turn, not only dialogue. It is also told that choosing nobody is right when the moment has reached a natural close. No extra requests.

## 1.8.4 (December 23, 2026)

### Changed
- **New wording for the one-character rule.** It now says that a reply can include the character's dialogue, actions, thoughts, emotions, body language and surroundings, as the preset calls for. Other characters still speak and decide in their own messages, and the user writes their own. It replaces three overlapping "only this character" instructions. Nothing else changed.

## 1.8.3 (December 23, 2026)

### Changed
- **Adaptive sends no length instruction.** Your preset, the card, the conversation and the model decide how long a reply is. Its old text suggested one-line answers and 80 to 250 words of dialogue for big moments.
- Removed the repeated instructions to stop or end the turn from every reply. The one-character-per-message rule is unchanged.
- The fixed options are sent as "Suggested length: up to N words. It does not need to be filled."

### Fixed
- A paused queue kept the word target from when it was planned. Changing Reply length or turning off **Share 260 words per round** during a pause now applies to the next reply.

## 1.8.2 (December 23, 2026)

### Fixed
- **The queue could pause before any reply.** If a paused queue was still saved in the chat, a new message was held for **Continue queue** and nothing was generated. Now sending a message updates the paused queue and starts replying right away, with the pause counter at zero. **Continue queue** is for going on without a message.
- A message sent while a queue with a pause limit is still running is answered once that run stops, instead of leaving the queue paused.
- When a failed request or text in the message box pauses the queue, TurnFlow now says so. Before, it looked like a normal pause.

## 1.8.1 (December 23, 2026)

### Changed
- **A message sent during a pause updates the remaining queue.** When you press **Continue queue** after writing, the planner looks at who is still waiting. It keeps speakers who are still relevant, drops those who are not and adds people your message involves. It is planned once, however many messages you wrote. Without a new message, continuing still makes no planning request.
- Someone who already replied can speak again only when your new message asks or tells them something new. The planner has to quote it.
- Attendance changes told in your message, such as someone walking out, now count before the queue continues.
- If that planning request fails, the queue continues as it was, and the next Continue tries again.

### Fixed
- In Standard mode, continuing a paused follow-up queue no longer runs the follow-up check a second time.

## 1.8.0 (December 23, 2026)

### Added
- **Pause & Continue Queue.** **Pause after** sets how many replies are generated before the queue waits for you. It is off by default and separate from **Speaker limit**. The remaining speakers are kept, also after a page reload.
- **Continue queue** and **Stop queue** in the chat bar while paused. You can continue with or without writing a message. Messages you send during a pause do not start a new plan and are included in the replies that follow.
- Pending speakers are checked again before they reply: attendance, calls and texts, mute, manual overrides, and whether they have already replied. Continuing sends no planning request.
- With pausing on, a draft in the message box, a message sent mid-reply or a failed request pauses the queue instead of discarding it.

### Changed
- When a reply is in the wrong character's voice, the remaining speakers are kept. Delete the reply to have that character try again, or continue without them.

## 1.7.2 (December 21, 2026)

### Added
- **Time and date in the compact header.** With **Inject compact cast header** on, the header line is now `[ 🕰️ time | 🗓️ date | 👥 Present | 👤 Cast status ]`. The model continues the clock from the previous header and advances it only as story time passes. Still one line per round, with no extra request.
- **One header per round with your preset's header too.** With **Inject compact cast header** off, every reply used to repeat the preset's header. Now the first speaker writes it and later speakers in the same round skip it, unless someone arrives, leaves, or a call or text starts or ends. TurnFlow adds no header format of its own in this mode.
- **One header per round is enforced after generation.** Some presets tell every reply to write the header. TurnFlow removes a later header in the same round only when it repeats the earlier one. A changed time, place, status or custom field keeps the header. The clock moving up to 5 minutes does not count as a change. A reply is never emptied.
- **Compact header stays compact.** With **Inject compact cast header** on, extra fields a preset adds (weather, location, day phase) are trimmed to time, date, Present and Cast status. With it off, your preset's fields are left as they are.

### Changed
- **TurnFlow only chooses who speaks.** The planner's instructions listed mostly friendly reactions (amusement, teasing, affectionate banter), which could favor pleasant speakers over upset ones. They are now neutral: hurt, jealous, angry or disruptive reactions count the same as friendly ones, and the planner is told not to steer the plot. The story-progress instructions from earlier 1.7.2 builds are removed from both planning and replies.
- **Your preset controls style and story.** The per-reply "keep action brief", "minimal action" and "no unnecessary internal monologue" instructions are gone. TurnFlow's reply rule only says whose message it is. It neither encourages nor limits events, arrivals or new people. Reply length settings still apply.
- **One character per message is checked in code, without editing the reply.** If a reply also contains dialogue tagged as another cast member's, TurnFlow shows a warning. If the whole reply is in another character's voice, the queue pauses so later replies do not build on it. No text is deleted, and there is no retry or extra request. Untagged speech and non-English speech tags are not detected.
- **Contextual NPC entrances** is off by default in new chats, so TurnFlow does not introduce new people on its own. Existing chats keep their saved choice.

### Fixed
- **Remote characters stayed active after a call ended.** Saved call and text connections overrode every status line written by a character reply. Only a header inside a user message could end a connection. With **Inject compact cast header** off, the preset's status line, which is always written in replies, could therefore never end a call. A newer Cast status or Remote line (from TurnFlow or the preset) that no longer lists the person as remote now ends the connection. The round in which the call started is protected, so a reply that forgets the caller on the first exchange does not drop a brand-new call.
- **Copied status lines revived ended calls.** After a hang-up, a reply that copied the old "remote by phone" line made the character eligible again. Remote status from a header is now ignored for a character whose connection ended, until the messages since show new contact with them.
- **More hang-up wording is recognised**: "end the phone call", "ended the calls", "the line goes dead", "disconnect the call". Status clauses such as "phone call ended", "hung up" or "off the phone" now read as absent instead of remote.
- **Endings apply to the right call.** A character who hangs up on the caller ends that connection. "Lisa hung up on Mira. Lewis was still on the other line." ends only Mira's call. Ending a shared speakerphone call ends it for everyone on it.
- **"Mira hung up" in a status line** now ends the call even in the round it started.
- **Only two people spoke in larger groups.** A reply's header that listed only some people under Present marked everyone else absent. The rest of the queue was then skipped silently, and those people stayed ineligible on later turns. Being left out of Present no longer counts as leaving for someone TurnFlow already tracks as here. They leave when a header or Cast status says so (departed, left, walked out, went home and similar) or the planner reports it with evidence. The first header of a chat is still authoritative.
- **Group arrivals were ignored.** "Everyone comes to the lab" names nobody, so arrivals were rejected. An explicit group arrival now counts for each person the planner lists.
- **Attendance follows the story in any language.** The planner reads arrivals, departures, reveals and other changes, and states what kind of change it found. TurnFlow checks that the quote is real, that it names the person (or describes a whole group), and that no manual override applies. There is no list of English arrival phrases. Names are matched in scripts without spaces and with common case endings. An unidentified knock, voice or call stays unidentified until the story reveals who it is.
- **Replies that start with the previous speaker's lines.** Some models paste the previous character's lines at the start of a reply. TurnFlow removes a pasted block of at least two whole consecutive lines, or one line of 120 characters or more. A single shorter repeated line or a quotation stays.
- **Changes told in a character's reply count too.** You don't need to name or introduce anyone. Earlier builds missed many of these, especially when the reply began with a header or the change came early in a long reply.
- **Same-round participation.** The existing follow-up check now also reads attendance changes from the round's replies, so someone who just arrived can answer. They are never forced to speak. With follow-ups off, the next turn picks them up.
- **"Unknown Visitor" in the cast list.** Placeholder people are no longer added or listed. Minor NPCs need a name or role the scene establishes, such as a receptionist you speak to.
- **Blank replies.** A reply that comes back empty (or with only a header) is removed instead of left in the chat. That speaker is skipped, the rest of the queue continues, and the queue status names who was skipped. There's no automatic retry: an early test build retried, and the forced second attempt sometimes came out in another character's voice, which also wasted a request. When the model was reasoning, the note suggests raising Max Response Length.
- **Review before replies** now scrolls the panel to the speaker queue when it opens, instead of leaving it at the top of the settings.
- **Stale queue entries**: a queued remote speaker whose connection ended earlier in the same round is skipped instead of generated.

### Unchanged
- No new kinds of AI request, settings or buttons. The optional follow-up check can run in a round that would have skipped it when a reply names an absent group member.
- Manual attendance overrides and group mute still take priority. Run last turn, Review before replies, Stop queue, duplicate-reply protection and Economy Mode behave as before.

### Tests
- New `remote.test.mjs`, `voice.test.mjs` and `review.test.mjs`. The last one covers an independent review of an earlier 1.7.2 build, including the actual speakers generated and the saved message text.

## 1.7.1
- Run last turn runs directly from the chat bar without opening the panel. Review before replies still opens the approval panel.

## 1.7.0
- Optional compact cast/status header injection, on by default, with a per-chat switch for presets that already provide one.
