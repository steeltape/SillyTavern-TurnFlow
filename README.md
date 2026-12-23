# TurnFlow — AI Group Chat Director

**SillyTavern extension by steeltape · v1.8.5 · Formerly Scene Director**

TurnFlow uses your connected AI model to decide who has a reason to speak after your message. Each selected speaker gets a separate message. Someone can answer a question, a friend can chime in, and the rest of the room can stay quiet. You can also review the speaking order before anyone replies.

Works in **SillyTavern group chats**. Supports character cards, lorebook characters, occasional NPCs and fictional phone or text conversations.

> **No preset edit needed.** TurnFlow requests a [compact cast header](#compact-cast-header) by default. If your preset already provides one, switch off **Inject compact cast header**.

[Install](#install) · [Cast header](#compact-cast-header) · [First conversation](#first-conversation) · [Economy Mode](#economy-mode) · [Turn controls](#turn-controls) · [Scene attendance](#scene-attendance) · [Remote replies](#remote-replies) · [Dynamic NPCs](#dynamic-npcs) · [Writing and length](#writing-and-length) · [Troubleshooting](#troubleshooting)

## Install

**One connection is enough.** TurnFlow uses your current model for planning and dialogue by default in both Standard and Economy Mode. Planning is a separate AI request and can use credits on the same connection. Calls and texts are fictional events inside your chat.

### Updating from 1.7.1

Replace the extension folder and reload. Settings and presets stay the same. Ended calls and text chats now stay ended, also when your preset writes the status line and **Inject compact cast header** is off. A connection that was stuck in 1.7.1 clears itself at the next turn once the latest status line no longer lists that person as remote. See [CHANGELOG.md](CHANGELOG.md).

### Updating from 1.6.1

Replace the extension folder, reload SillyTavern and reopen your group chat. The new switch starts on in existing and new chats. If you already added the old README prompt or use the bundled Adaptive preset, turn it off in that chat to keep your original layout.

### Updating from 1.6.0

Replace the extension folder and reload. Your preset and chat settings stay the same. The planner and reaction check no longer request written explanations. The queue shows speaker progress and warnings.

### Updating from 1.5

Stop the queue, update the existing extension or replace its folder and reload SillyTavern. Keep your existing 1.5 preset and chat settings. The new communication logic runs in the existing planner. If you previously chose a separate planning profile, that choice stays active in Economy Mode. To use one connection, choose **TurnFlow → Turn settings → Planning profile → Current model**. The picker appears in Economy Mode when saved profiles exist or a previous selection needs attention.

Use a SillyTavern build that supports group chats, third-party UI extensions and the `generateRaw` API. Connect a model that can follow instructions and return JSON for planning. TurnFlow uses your existing connection. No separate API key, build step or server plugin is required.

Only install extension code from a source you trust. Back up your chats and presets before upgrading.

### Updating TurnFlow 1.4

Stop the queue. Update the existing extension in place or replace the old folder with the extracted folder. Reload the page. Your settings carry over. Economy Mode starts off. Review the [compact cast header](#compact-cast-header) setting. Back up custom edits first.

### Upgrading from Scene Director

1. Stop any running queue. Move the old Scene Director folder **outside** SillyTavern's extension directories or uninstall the old extension. Check both personal and shared installations.
2. Install TurnFlow using one method below. Never run both copies together.
3. Reload SillyTavern and reopen the same group **and chat**. TurnFlow reads the original chat metadata and NPC defaults. Check attendance overrides, reply length and the enable switch. An existing chat may still use Medium even though new chats use Adaptive.
4. Review [Compact cast header](#compact-cast-header).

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

## Compact cast header

In **TurnFlow → Turn settings**, use **Inject compact cast header**. This switch is saved per chat and works in Standard and Economy Mode.

- **On by default** — TurnFlow adds a short instruction to the replies it generates for cards and cardless NPCs. The first reply should show one line. It carries the in-story time and date, which the model continues from the previous header. Later speakers skip it unless the cast changes.
- **Off** — Your preset controls the format. TurnFlow only asks later speakers in a round to skip a header someone already wrote, unless attendance, time or place changes. A repeated header is removed after generation. Custom fields are left as they are. Use this with the bundled Adaptive preset or your own header. TurnFlow continues reading existing headers. Cardless NPCs use a separate prompt and receive no header instruction when off.

```text
[ 🕰️ 8:15 PM | 🗓️ Mon, Jun 8 | 👥 Present: Rowan, Nora, Sage, Ada | 👤 Cast status: Finn remote by video; Ada idle ]
```

Keep physically present people in Present, including anyone idle in the room. Here Ada is asleep in the room. If no exceptions apply, use `Cast status: none`. Older full headers and `[ 👥 Present: Rowan, Nora | 👤 Remote: Finn ]` are also recognized.

TurnFlow leaves saved presets and existing messages unchanged. Injection adds prompt tokens to the existing generation without making another API request. The model can still ignore the instruction or follow a conflicting preset. If two headers appear, turn off injection. If neither source provides attendance, set it manually under **Scene attendance**.

## First conversation

1. Create or open a group with at least two unmuted cards. For this example, use Nora and Sage or substitute your own names.
2. In group settings, set **Reply Order → Manual** and **Group Generation Handling Mode → Swap Character Cards**. Turn off native **Auto-mode** and other automatic speaker tools such as Vocalia. TurnFlow handles the order.
3. Tap **TurnFlow** above the message box or **Open TurnFlow** in Extensions. Turn on **Enable for this chat**. New chats start paused.
4. Choose **Review before replies**, **All eligible**, **Natural** and **Adaptive**. For a cards-only test, turn off Lorebook characters and Cardless minor NPCs. Check that both cards are Present.
5. Send a normal user message.

> I put the map on the table. “Nora, which route is safer? Sage, what supplies will we need?”

6. Inspect **Response queue**. Use the arrows to change the order, remove a speaker or use **Add eligible speaker**. Select **Run selected speakers**. Expect separate messages under each chosen name. **Cancel** discards the pending queue.
7. Switch to **Automatic** when you want the AI to run the queue without approval. Send another message addressing only one character and watch how the selection changes.

In Automatic mode, **Run last turn** runs directly from the chat bar without opening settings. Watch progress there or press **Stop queue**. In Review before replies, the panel opens when the speaker list is ready for approval. You can also run a turn manually while automatic turns are paused. Opening the panel alone does not request a reply.

## Economy Mode

Open **TurnFlow → Turn settings → Economy Mode** in each group chat where you want to use it. Leave **Planning profile** on **Current model** if the picker is visible. No setup is needed when it is hidden. You can keep both NPC sources enabled. Turn the switch off to restore standard planning.

- **One planning request** can discover new NPCs and select speakers together. Saved NPC profiles are reused in this chat. The planner sees shorter excerpts for known lore entries. It can miss details in long entries. Review the queue when trying a smaller model.
- **Selective reactions** apply in Automatic mode with Natural or Lively and follow-ups enabled. The extra check runs only if an eligible speaker remains, the limit allows it and someone names a remaining speaker or asks a recognized group question such as “Anyone else coming?” A mention can trigger a check without producing a reply. Subtle cues or group questions outside English may be missed. Initial speaker selection still considers spontaneous reactions.
- **Shorter planning history** omits repeated scene headings from planning copies. The compact header switch works independently of Economy Mode.
- **Optional lower-cost planner** uses a saved SillyTavern Connection Manager profile. Choose a profile with a model that can return JSON. The profile handles the combined plan and any follow-up check. Cards and virtual NPCs still use your current model. Profile selection is saved per chat in extension settings. Choose only a provider you trust with recent chat, character details and relevant lore. TurnFlow does not compare prices or change your active connection.

Only save another profile if you want a different planning model. If the planning service is missing, the profile is unavailable or JSON fails, select **Current model** and run the last turn. There is no automatic paid planning retry. A recognized direct call can still get a dialogue reply. Use standard mode if a model struggles with combined JSON.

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
| Pause after | **Off** runs the whole queue. A number pauses after that many new replies and keeps the remaining speakers. Skipped speakers and failed replies do not count. The count starts again with every message and every Continue. It does not change how many people are planned. |
| Continue queue | Appears in the chat bar while paused. It runs the next speakers without a message from you and plans nothing. If you send a message instead, there is no need to press it: the queue is planned once more and replies start. Relevant speakers stay, others drop out, and people you addressed can join. |
| Reserved | Favors direct answers and fewer interruptions. Useful for interviews. |
| Natural | Balances direct answers with reactions based on personality and context. The default. |
| Lively | Encourages more spontaneous comments. Useful for parties or heated debates. |
| Check for follow-up reactions | In Automatic with Natural or Lively, allows one extra planning pass after replies if other speakers and room remain. Off in Review and Reserved. |
| Run last turn / Plan last user message | Reconsiders the latest user message, skipping people who already answered and counting prior replies against a numeric limit. |
| Stop queue | Stops scheduling after the current request. A reply already in progress may still appear. While paused, it discards the remaining speakers. |

Each speaker gets at most one TurnFlow reply per user turn. To get an exact lineup, use Review mode and edit the queue. To let a character speak again, send a new message.

## Scene attendance

Without a header, unmuted group members initially count as present. Use the compact header, your preset or manual overrides. TurnFlow reads the **Present:** and **Cast status:** fields. The other fields help maintain story continuity.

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

Once TurnFlow tracks someone as here, a header that simply leaves them out of **Present:** does not remove them. Mark a departure explicitly, for example `Cast status: Nora departed`, or let the story say they left.

**Auto** lets the header and planner track changes. A manual choice persists for that chat until you return the character to Auto or press **Clear manual overrides**. Group mute takes priority. Mentioning someone's name or visiting their home does not establish a connection.

## Remote replies

**Write the call or message in your chat.** TurnFlow uses the existing speaker plan to interpret contact, including indirect references when recent context identifies the person. No extra model request is dedicated to detection. Each reply still uses its own generation and normal follow-up rules apply.

| Try writing | Intended behavior |
| --- | --- |
| I call Finn. “Are you awake?” | Finn gets priority for a phone reply. |
| Finn calls me. | The call can ring. You decide whether to answer. |
| I pick up. “Hello?” | Finn can speak on the call. |
| I put him on speaker. | People in the room can react to shared audio. |
| I take him off speakerphone. | The call continues privately. |
| I hang up. | End the call. Other ongoing text conversations can remain active. |
| I video call Nora. | Nora can reply over video from her own location. |
| I send Nora a picture on WhatsApp. | The model can write Nora’s text reply. Describe the picture in the chat. |
| I text the receptionist for my room number. | An established or newly discovered minor NPC can respond without a card. |
| I close the chat. | End the text exchange. Name the person if more than one conversation is open. |

TurnFlow remembers active connections in that group chat. A connection ends when you hang up or close the chat, when a reply hangs up (the caller's own, or another character's reply that names them), or when a newer **Cast status** or **Remote** line, from TurnFlow or your preset, no longer lists the person as remote. After a call ends, a status line that still says remote is treated as copied and ignored until the story shows new contact, such as a new call or text. This works the same with the compact header on or off. A header with only **Present:** cannot end a call. Silence never ends a connection. A status line that says the person hung up ends it immediately. When two calls are active, an ending applies to the person it refers to. Check **Active calls and messages** to see ringing, shared or private status. Use **End** to correct an outdated connection. A private channel gives the model instructions about what characters can perceive. It does not hide messages in the chat or remove them from model context.

The planner can propose an incoming contact when the story gives an offstage character a reason to reach out, such as a promised update. This happens on a user turn. It does not run in the background or contact real phone numbers, apps or people. For cardless characters enable the appropriate NPC source. Discovery still needs enough evidence to identify the person.

The model may misread pronouns, timing or who can hear a conversation. Attendance changes and calls can be told in any language. Use names as they appear on the cards where possible. A few instant shortcuts, such as ending a call the moment a reply says “hangs up”, are English only; in other languages the next planning step picks the change up. Keep the header labels **Present:** and **Cast status:** and status words such as “remote” in English. Avoid contradictory manual attendance overrides. When a call is missed, **Remote reply** lets you request **Phone reply**, **Text reply** or **Video reply** for an unanswered, unmuted character. This manual request can exceed the normal speaker limit. Set attendance to Auto or Remote first.

## Dynamic NPCs

Lorebook characters and cardless minor NPCs start enabled. Contextual NPC entrances starts off. You can change these defaults.

- **Lorebook characters** looks for relevant profiles in available World Info books. Give the entry a clear name, matching keywords, a short personality and enough context to know where the person is. Mention the name in the scene.
- **Cardless minor NPCs** lets the model play roles such as a receptionist, physician, salesperson, board member or guild master. Try “I walk up to the guild receptionist and ask about the missing caravan.”
- **Contextual NPC entrances** allows plausible new arrivals during discovery. Leave it off to let only your preset, model and messages bring people in. Turn off both discovery sources for a cards-only group.

Use **Use NPC options as global defaults** to apply those three choices to chats without saved choices. Existing chat settings take precedence. **Forget absent dynamic NPCs** removes absent virtual profiles from the roster and leaves chat messages intact.

Virtual NPCs get named messages without creating permanent cards. Their replies use a separate prompt, so formatting, avatars and native card features such as swipes may differ. For a recurring lead, create a card and add it to the group. Keep names consistent to reduce duplicates.

Discovery considers up to 32 books and 14 relevant entries, accepts up to four new NPCs per pass and stores up to 48 per chat. Its keyword and context matching can differ from SillyTavern's full World Info activation rules. Discovery and speaker selection depend on the model.

## Writing and length

Start with **Adaptive**. TurnFlow then sends no length instruction, so your preset, the card and the scene decide. If replies are too short or too long, change the length wording in your preset. Fixed options are Brief (35), Medium (65), Detailed (120), Extended (200) and Long (300). Each is a suggested maximum per speaker, not a quota, and TurnFlow does not enforce it.

For a fast group exchange, enable **Share 260 words per round**. It is off by default. While on, it also replaces Adaptive with a number. TurnFlow splits a soft budget across speakers. Four speakers might get about 65 words each, or less when reserving room for follow-ups. Disable sharing for longer individual answers. The model can exceed targets.

**Response tokens** limit how much the model can generate. Increasing that ceiling can help a cut-off reply finish. It does not force longer dialogue. **Context size** controls how much history and prompt material can fit. Leave room for the header, dialogue and any reasoning your provider counts toward the output limit.

## Requests and privacy

In standard mode a typical automatic turn can use one NPC discovery request, one planning request, one generation per selected speaker and one optional follow-up check plus any additional replies. For example, discovery, planning, two replies and a follow-up check with no further speakers total five requests. Review mode still spends requests on discovery and planning before you approve replies.

For fewer calls without Economy Mode, disable both NPC sources and follow-up checks, then set a small speaker limit. Check your provider's token pricing.

TurnFlow uses SillyTavern's configured model connection. Recent messages, card details and relevant lore excerpts can reach that provider. There is no separate TurnFlow account or hosted service. Attendance, overrides, settings and discovered NPC information can persist in chat metadata. Inspect exports before sharing them.

## Troubleshooting

### Test the planner

Open **TurnFlow → Turn settings → Economy Mode**. Choose the intended planning profile and press **Test planner** while the chat is idle. This sends one short JSON exercise through the selected planning route. TurnFlow supplies no chat history or character profiles in the sample. No chat message is created. The request may cost credits. Try **Current model** separately to compare.

- **Test passed** means a short request worked. A full plan can still exceed the model’s context or output limit.
- **HTTP 502** means a gateway failed to obtain a usable upstream response. Check the SillyTavern server terminal and the model server at the same time. Confirm the saved profile has the intended API type, endpoint, model and an existing preset. Try that profile directly in SillyTavern.
- **Received text but no complete JSON** means the model returned text. Check instruction formatting, reasoning output and truncation.
- **API request failed** can be all SillyTavern exposes. On desktop, open Developer Tools → Network → Fetch/XHR before testing. Inspect the generation request’s status and Response tab. A status labeled “Observed during request” is a browser timing hint and may belong to another extension.

The test reports available errors without saving a diagnostic log. Review messages for private information before sharing. Never post API keys, request headers or chat payloads.

| Symptom | What to check |
| --- | --- |
| No bar or only a shadow on Android | Open a group, close the keyboard and try Extensions → Open TurnFlow. Check for duplicate installs, reload the tab and test with the default theme and custom CSS disabled. Clear cached assets if old styles persist. |
| Nothing happens after sending | Check the enable switch, API connection, Manual reply order and Swap Character Cards. Open Response queue for warnings. In Review mode, confirm the queue. |
| Only one or two people speak | Check mute, attendance and the speaker limit. Try Lively for more reactions or Review for a specific lineup. Run last turn skips prior speakers. |
| A character speaks under another name | Stop the queue, remove the wrong message and check card names, group membership, generation mode and competing extensions. Remove prompts that tell one card to write every role. |
| Queue shows **Paused: check the last reply** | The whole reply appears to be in another character's voice. TurnFlow leaves it unchanged and stops there. Delete it and press Continue queue to have that character try again, or press Continue queue to move on. |
| Header missing or stale | Check [Inject compact cast header](#compact-cast-header), your preset and group nudge. Correct the latest header or use a manual attendance override. Clear the override when automatic tracking should resume. |
| Remote speaker missing | Name the recipient directly. Check that the card is in the group or the NPC has been discovered. Check overrides and use Remote reply if available. |
| NPC missing or duplicated | Check enabled books, entry keywords, aliases and NPC switches. Try the exact profile name. Mark obsolete NPCs absent and forget them. |
| Reply ends halfway | Check output tokens, stopping strings and provider limits. Continue or regenerate the affected card reply in SillyTavern. Run last turn will skip a nonempty reply. |
| Invalid JSON or planning error | Confirm the model connection works, try a model that follows JSON instructions and check context limits. Disable NPC discovery to isolate the planner. |
| Duplicate replies | Disable native Auto-mode, other directors and old extension copies. Avoid tapping native character buttons while TurnFlow runs. |

For a bug report, include the TurnFlow and SillyTavern versions, browser, device, model, queue mode, steps to reproduce, expected result and exact warning. Redact keys, private chats, lore and server addresses.

## Disable or remove

Stop the queue and turn off **Enable for this chat**. Restore your preferred SillyTavern reply order and preset. To uninstall, use the extension manager or remove the manually installed folder, then reload. Removing the extension leaves existing messages and saved chat metadata in place.

## Repository and tests

For Git installation, put the **contents** of the extracted folder at the repository root. Keep `manifest.json`, `index.js`, `core.mjs`, `npc.mjs`, `channels.mjs`, `economy.mjs`, `voice.mjs` and `style.css` together. Include the README, bundled preset and the `tests` folder. A ZIP alone at the repository root will not work with the extension installer.

Run the following from the project folder with Node.js 24 (the Economy test uses module hooks).

```sh
node tests/core.test.mjs
node tests/npc.test.mjs
node tests/participation.test.mjs
node tests/mobile.test.mjs
node tests/economy.test.mjs
node tests/channels.test.mjs
node tests/diagnostic.test.mjs
node tests/remote.test.mjs
node tests/voice.test.mjs
node tests/review.test.mjs
node tests/pause.test.mjs
node tests/pause-message.test.mjs
node tests/pause-count.test.mjs
node tests/length.test.mjs
```

Tests exercise attendance, speaker identity, direct contact, NPC discovery, participation, reply targets and a simulated mobile viewport. Before publishing, repeat the first conversation with a connected model and open the panel on a physical phone.

### SillyTavern references

[Group chats](https://docs.sillytavern.app/usage/core-concepts/groupchats/) · [Extensions](https://docs.sillytavern.app/extensions/) · [Writing extensions](https://docs.sillytavern.app/for-contributors/writing-extensions/)
