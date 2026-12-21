# TurnFlow — AI Group Chat Director

**SillyTavern extension by steeltape · v1.5.0 · Formerly Scene Director**

TurnFlow uses your connected AI model to decide who has a reason to speak after your message. Each selected speaker gets a separate message. Someone can answer a question, a friend can chime in, and the rest of the room can stay quiet. You can also review the speaking order before anyone replies.

Works in **SillyTavern group chats**. Supports character cards, lorebook characters, occasional NPCs and fictional phone or text conversations.

[Install](#install) · [First conversation](#first-conversation) · [Economy Mode](#economy-mode) · [Turn controls](#turn-controls) · [Scene attendance](#scene-attendance) · [Remote replies](#remote-replies) · [Dynamic NPCs](#dynamic-npcs) · [Writing and length](#writing-and-length) · [Troubleshooting](#troubleshooting)

## Install

Use a SillyTavern build that supports group chats, third-party UI extensions and the `generateRaw` API. Connect a model that can follow instructions and return JSON for planning. TurnFlow uses your existing connection. No separate API key, build step or server plugin is required.

Only install extension code from a source you trust. Back up your chats and presets before upgrading.

### Updating TurnFlow 1.4

Stop the queue. Update the existing extension in place or replace the old folder with the extracted folder. Reload the page. Your settings carry over. Economy Mode starts off. Import the updated optional preset separately if you used the earlier preset and want fewer repeated headers. Back up custom edits first.

### Upgrading from Scene Director

1. Stop any running queue. Move the old Scene Director folder **outside** SillyTavern's extension directories or uninstall the old extension. Check both personal and shared installations.
2. Install TurnFlow using one method below. Never run both copies together.
3. Reload SillyTavern and reopen the same group **and chat**. TurnFlow reads the original chat metadata and NPC defaults. Check attendance overrides, reply length and the enable switch. An existing chat may still use Medium even though new chats use Adaptive.
4. Keep your existing preset or import the optional preset separately. The extension does not replace your preset.

### From a Git repository

If the download page provides a Git repository, open **Extensions → Install extension**, paste the repository's clone URL and install. Reload the page. Use the repository URL itself, not a release ZIP or a link to a file.

### From a ZIP

1. Extract the archive on the computer running the SillyTavern server. If you access that server from Android, install it on the server once.
2. Copy the extracted **SillyTavern-TurnFlow** folder into one of these locations under your SillyTavern installation.

| Scope | Expected manifest path |
| --- | --- |
| Personal | `data/<user-handle>/extensions/SillyTavern-TurnFlow/manifest.json` |
| Shared | `public/scripts/extensions/third-party/SillyTavern-TurnFlow/manifest.json` |

Replace `<user-handle>` with the actual account folder, often `default-user`. For a custom data root, use that location. Check for an accidental second nested folder. The manifest, JavaScript, modules and stylesheet must stay together.

3. Refresh SillyTavern and check the extension list. If necessary, restart the server and reload the browser. For future ZIP updates, replace the installed folder with the new one.

## First conversation

1. Create or open a group with at least two unmuted cards. For this example, use Nora and Sage or substitute your own names.
2. In group settings, set **Reply Order → Manual** and **Group Generation Handling Mode → Swap Character Cards**. Turn off native **Auto-mode** and other automatic speaker tools such as Vocalia. TurnFlow handles the order.
3. Tap **TurnFlow** above the message box or **Open TurnFlow** in Extensions. Turn on **Enable for this chat**. New chats start paused.
4. Choose **Review before replies**, **All eligible**, **Natural** and **Adaptive**. For a cards-only test, turn off Lorebook characters and Cardless minor NPCs. Check that both cards are Present.
5. Send a normal user message.

> I put the map on the table. “Nora, which route is safer? Sage, what supplies will we need?”

6. Inspect **Response queue**. Use the arrows to change the order, remove a speaker or use **Add eligible speaker**. Select **Run selected speakers**. Expect separate messages under each chosen name. **Cancel** discards the pending queue.
7. Switch to **Automatic** when you want the AI to run the queue without approval. Send another message addressing only one character and watch how the selection changes.

You can pause automatic turns and still use **Run last turn** manually. Opening the panel alone does not request a reply.

## Economy Mode

Open **TurnFlow → Turn settings → Economy Mode** in each group chat where you want to use it. Leave **Planning profile** on **Current model** for the simplest setup. You can keep both NPC sources enabled. Turn the switch off to restore standard planning.

- **One planning request** can discover new NPCs and select speakers together. Saved NPC profiles are reused in this chat. The planner sees shorter excerpts for known lore entries. It can miss details in long entries. Review the queue when trying a smaller model.
- **Selective reactions** apply in Automatic mode with Natural or Lively and follow-ups enabled. The extra check runs only if an eligible speaker remains, the limit allows it and someone names a remaining speaker or asks a recognized group question such as “Anyone else coming?” A mention can trigger a check without producing a reply. Subtle cues or group questions outside English may be missed. Initial speaker selection still considers spontaneous reactions.
- **Fewer headers** means planning copies omit repeated scene headings. When the first header is present, TurnFlow asks later speakers to skip unchanged headers during that round. A change of location, time or attendance can still warrant an update. This depends on model compliance. Saved messages are never rewritten. Use the bundled 1.5 preset or add “When a TurnFlow header override is active, omit an unchanged header” to your own header rules.
- **Optional lower-cost planner** uses a saved SillyTavern Connection Manager profile. Choose a profile with a model that can return JSON. The profile handles the combined plan and any follow-up check. Cards and virtual NPCs still use your current model. Profile selection is saved per chat in extension settings. Choose only a provider you trust with recent chat, character details and relevant lore. TurnFlow does not compare prices or change your active connection.

If the picker has no profiles, save a compatible profile and reopen the panel. If the planning service is missing, the profile is unavailable or JSON fails, select **Current model** and run the last turn. There is no automatic paid planning retry. A recognized direct call can still get a dialogue reply. Use standard mode if a model struggles with combined JSON.

### Example request counts

For two replies with NPC discovery enabled and a third eligible listener, these are example model requests from a simulated turn. A follow-up check in this example selects nobody.

| Stage | Standard | Economy, no cue | Economy, cue |
| --- | ---: | ---: | ---: |
| Separate NPC discovery | 1 | 0 | 0 |
| Speaker plan | 1 | 1 | 1 |
| Two replies | 2 | 2 | 2 |
| Follow-up check | 1 | 0 | 1 |
| **Total** | **5** | **3** | **4** |

Every additional speaker costs another generation. Request counts do not predict a fixed credit saving. Input length, generated tokens, caching and provider rates all matter. For a predictable ceiling use a numeric speaker limit and disable follow-up checks.

## Turn controls

**6 eligible · 2 replied** means six characters currently qualify to speak and two distinct speakers have replied since your latest message. **Total cast** includes unavailable characters. **Queued** shows the planned speaker list. Eligibility can change as the scene changes.

| Control | How to use it |
| --- | --- |
| Speaker limit | **All eligible** lets the planner choose any number, including zero. A number sets a maximum for the turn. Choose 4 if you want at most four voices. |
| Reserved | Favors direct answers and fewer interruptions. Useful for interviews. |
| Natural | Balances direct answers with reactions based on personality and context. The default. |
| Lively | Encourages more spontaneous comments. Useful for parties or heated debates. |
| Check for follow-up reactions | In Automatic with Natural or Lively, allows one extra planning pass after replies if other speakers and room remain. Off in Review and Reserved. |
| Run last turn / Plan last user message | Reconsiders the latest user message, skipping people who already answered and counting prior replies against a numeric limit. |
| Stop queue | Stops scheduling after the current request. A reply already in progress may still appear. |

Each speaker gets at most one TurnFlow reply per user turn. To get an exact lineup, use Review mode and edit the queue. To let a character speak again, send a new message.

## Scene attendance

Without a header, unmuted group members initially count as present. Set attendance manually or let your preset maintain a visible scene header. TurnFlow reads the **Present:** and **Cast status:** fields. The other fields help maintain story continuity.

```text
[ 🕰️ 8:15 PM | 🗓️ Mon, Jun 8, 2026 | ☀️ Night | 🌦️ Clear, 18°C | 📍 Guild hall | 👥 Present: Rowan, Nora, Sage, Ada | 👤 Cast status: Finn remote by phone; Ada idle ]
```

Here Rowan is the player. Ada is asleep in the room. Finn can speak over the phone. Use exact card names, especially when first names overlap. Keep the field labels and pipe separators. Separate different status groups with semicolons. Use `Cast status: all present` when there are no exceptions.

| State | Meaning |
| --- | --- |
| Present | In the scene and available, even if silent this turn. |
| Remote | Connected through an active call or message exchange. |
| Idle | Temporarily unavailable, for example asleep or disengaged. |
| Entering | Arriving now and able to speak. |
| Leaving | Can speak during departure. Mark absent once gone. |
| Absent | Away and disconnected. Excluded from ordinary replies. |

**Auto** lets the header and planner track changes. A manual choice persists for that chat until you return the character to Auto or press **Clear manual overrides**. Group mute takes priority. Mentioning someone's name or visiting their home does not establish a connection.

## Remote replies

Write the action and recipient clearly. Direct contact detection works best with explicit English wording.

> I call Finn. “Are you still at the station?”

> I text Nora. “We're outside. Can you open the gate?”

A detected contact gets priority. When the call ends, say so and update the header. A second person at the other end needs a reason to join, such as taking the phone.

For a missed call, open **Remote reply** after sending your message. Select an unanswered card or discovered NPC and tap **Phone reply** or **Text reply**. This requests one reply directly, even beyond the normal speaker limit. Muted characters and manual Idle or Absent overrides block selection. These are fictional chat messages. TurnFlow does not contact real people.

## Dynamic NPCs

All three options start enabled unless you change the defaults.

- **Lorebook characters** looks for relevant profiles in available World Info books. Give the entry a clear name, matching keywords, a short personality and enough context to know where the person is. Mention the name in the scene.
- **Cardless minor NPCs** lets the model play roles such as a receptionist, physician, salesperson, board member or guild master. Try “I walk up to the guild receptionist and ask about the missing caravan.”
- **Contextual NPC entrances** allows plausible new arrivals during discovery. Turn it off to keep tighter control over who appears. Turn off both discovery sources for a cards-only group.

Use **Use NPC options as global defaults** to apply those three choices to chats without saved choices. Existing chat settings take precedence. **Forget absent dynamic NPCs** removes absent virtual profiles from the roster and leaves chat messages intact.

Virtual NPCs get named messages without creating permanent cards. Their replies use a separate prompt, so formatting, avatars and native card features such as swipes may differ. For a recurring lead, create a card and add it to the group. Keep names consistent to reduce duplicates.

Discovery considers up to 32 books and 14 relevant entries, accepts up to four new NPCs per pass and stores up to 48 per chat. Its keyword and context matching can differ from SillyTavern's full World Info activation rules. Discovery and speaker selection depend on the model.

## Writing and length

Start with **Adaptive**. A joke can take one line. A difficult explanation can take several paragraphs, roughly 80–250 words when needed. Fixed options are Brief (35), Medium (65), Detailed (120), Extended (200) and Long (300). These are soft prose targets per speaker. The header is extra.

For a fast group exchange, enable **Share 260 words per round**. TurnFlow splits a soft budget across speakers. Four speakers might get about 65 words each, or less when reserving room for follow-ups. Disable sharing for longer individual answers. The model can exceed targets.

**Response tokens** limit how much the model can generate. Increasing that ceiling can help a cut-off reply finish. It does not force longer dialogue. **Context size** controls how much history and prompt material can fit. Leave room for the header, dialogue and any reasoning your provider counts toward the output limit.

### Optional Chat Completion preset

Back up your current preset. In SillyTavern's Chat Completion preset controls, import [TurnFlow - Adaptive.json](TurnFlow%20-%20Adaptive.json), select it and check your model settings. The file requests a 16,384-token context and 1,200 response tokens. Adjust both to your provider's limits. It requests a compact seven-field header on each new card reply by default and leaves character identity to cards and personas.

To keep your own preset, remove conflicting multi-speaker scripts and routing tags. Add this to your group instructions if you want header tracking.

```text
Begin each new reply with one compact header using the established scene facts.
[ time | date | phase | weather | location | Present: names | Cast status: exceptions ]
List physically present people under Present. Record remote, idle, entering, leaving or absent people under Cast status. Update only when the scene changes.
Write only for {{char}}. Favor dialogue, keep actions brief and leave {{user}}'s choices to the player. Finish the current thought and stop before another person replies.
```

## Requests and privacy

In standard mode a typical automatic turn can use one NPC discovery request, one planning request, one generation per selected speaker and one optional follow-up check plus any additional replies. For example, discovery, planning, two replies and a follow-up check with no further speakers total five requests. Review mode still spends requests on discovery and planning before you approve replies.

For fewer calls without Economy Mode, disable both NPC sources and follow-up checks, then set a small speaker limit. Check your provider's token pricing.

TurnFlow uses SillyTavern's configured model connection. Recent messages, card details and relevant lore excerpts can reach that provider. There is no separate TurnFlow account or hosted service. Attendance, overrides, settings and discovered NPC information can persist in chat metadata. Inspect exports before sharing them.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No bar or only a shadow on Android | Open a group, close the keyboard and try Extensions → Open TurnFlow. Check for duplicate installs, reload the tab and test with the default theme and custom CSS disabled. Clear cached assets if old styles persist. |
| Nothing happens after sending | Check the enable switch, API connection, Manual reply order and Swap Character Cards. Open Response queue for warnings. In Review mode, confirm the queue. |
| Only one or two people speak | Check mute, attendance and the speaker limit. Try Lively for more reactions or Review for a specific lineup. Run last turn skips prior speakers. |
| A character speaks under another name | Stop the queue, remove the wrong message and check card names, group membership, generation mode and competing extensions. Remove prompts that tell one card to write every role. |
| Header missing or stale | Check the selected preset and group nudge. Correct the latest header or use a manual attendance override. Clear the override when automatic tracking should resume. |
| Remote speaker missing | Name the recipient directly. Check that the card is in the group or the NPC has been discovered. Check overrides and use Remote reply if available. |
| NPC missing or duplicated | Check enabled books, entry keywords, aliases and NPC switches. Try the exact profile name. Mark obsolete NPCs absent and forget them. |
| Reply ends halfway | Check output tokens, stopping strings and provider limits. Continue or regenerate the affected card reply in SillyTavern. Run last turn will skip a nonempty reply. |
| Invalid JSON or planning error | Confirm the model connection works, try a model that follows JSON instructions and check context limits. Disable NPC discovery to isolate the planner. |
| Duplicate replies | Disable native Auto-mode, other directors and old extension copies. Avoid tapping native character buttons while TurnFlow runs. |

For a bug report, include the TurnFlow and SillyTavern versions, browser, device, model, queue mode, steps to reproduce, expected result and exact warning. Redact keys, private chats, lore and server addresses.

## Disable or remove

Stop the queue and turn off **Enable for this chat**. Restore your preferred SillyTavern reply order and preset. To uninstall, use the extension manager or remove the manually installed folder, then reload. Removing the extension leaves existing messages and saved chat metadata in place.

## Repository and tests

For Git installation, put the **contents** of the extracted folder at the repository root. Keep `manifest.json`, `index.js`, `core.mjs`, `npc.mjs`, `economy.mjs` and `style.css` together. Include the README, optional preset and tests. A ZIP alone at the repository root will not work with the extension installer.

Run the following from the project folder with Node.js 24 (the Economy test uses module hooks).

```sh
node core.test.mjs
node npc.test.mjs
node participation.test.mjs
node mobile.test.mjs
node economy.test.mjs
```

Tests exercise attendance, speaker identity, direct contact, NPC discovery, participation, reply targets and a simulated mobile viewport. Before publishing, repeat the first conversation with a connected model and open the panel on a physical phone.

### SillyTavern references

[Group chats](https://docs.sillytavern.app/usage/core-concepts/groupchats/) · [Extensions](https://docs.sillytavern.app/extensions/) · [Writing extensions](https://docs.sillytavern.app/for-contributors/writing-extensions/)
