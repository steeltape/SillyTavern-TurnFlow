# TurnFlow for SillyTavern

**Let characters chime in when they have something to add. Jump in between replies whenever you want.**

TurnFlow is a group chat extension by **steeltape**. It uses your connected AI model to choose who responds and in what order. Each selected character gets a separate message. You can keep the whole cast in the group without manually muting everyone who should stay quiet.

## What a turn looks like

Eight characters are in the room. You ask a question.

> **You** — “Lisa, where’s your dad’s office?”
>
> **Lisa** — “Thirty-first floor. Last door on the left.”
>
> **Claire** — “Hang on. Dad’s in a board meeting until three.”

Maya is next in the queue. With **Pause after** set to **2**, you can jump in before she gives you directions.

> **You** — “Actually, I just need to leave this envelope with someone.”
>
> **Maya** — “I’m heading upstairs. I can take it.”

TurnFlow reconsiders the waiting speakers using your new message. Maya still has a reason to reply. Someone who was only going to explain the route can stay quiet.

The lineup can change every turn. Sometimes one person answers. Sometimes several people react. A glance, a gesture or a moment of reflection can carry a whole reply. When the scene has reached a natural close, everyone can stay silent.

<img width="1734" height="907" alt="TurnFlow in a SillyTavern group chat" src="https://github.com/user-attachments/assets/223b534e-71ea-4b97-9102-30996e6ae035" />

## Get started

1. In SillyTavern, open **Extensions → Install extension** and paste `https://github.com/steeltape/SillyTavern-TurnFlow`. Install it and reload the page.
2. Open a group chat. Set **Reply Order → Manual** and **Group Generation Handling Mode → Swap Character Cards**. Turn off SillyTavern’s **Auto-mode** and any other extension that automatically selects speakers.
3. Open **TurnFlow** above the message box and switch on **Enable for this chat**. Choose **Automatic** to let TurnFlow run the queue, or **Review before replies** to see the lineup first.
4. Send a message as you normally would. Your current model can handle both speaker selection and character replies.

**Already using a preset with a cast header?** Turn off **Inject compact cast header** in TurnFlow’s **Turn settings**. TurnFlow can still read your preset’s attendance information. You can keep your existing preset.

## Decide when to step in

**Speaker limit** controls how many people may reply to your message. **Pause after** controls how many replies you see before you get a chance to step in.

| What you want | Speaker limit | Pause after |
| --- | --- | --- |
| Let the whole conversation play out | All eligible | Off |
| Step in after each reply and keep the queue | All eligible | 1 |
| Get two replies at a time | All eligible | 2 |
| Hear from at most two people in total | 2 | Off |

**All eligible** gives the planner the full cast to choose from. It can select fewer people than the limit. If eight people are eligible and three are queued, pausing after two leaves one waiting.

While paused, you can do any of the following.

- **Send a message** to change the conversation. TurnFlow reassesses who still has something to contribute. Someone who already replied can answer a new question.
- **Continue queue** to hear the next replies without writing anything or requesting a new speaker plan.
- **Stop queue** to discard the remaining lineup. A generation already in progress may still finish.

In **Review before replies**, the chat bar waits for you. Press **Run queue** to approve immediately or **Cancel** to discard it. Open **Queue (n)** to inspect the lineup, reorder speakers, remove someone or add an eligible speaker. The compact queue also works during pauses; the full settings panel only opens when you choose TurnFlow. **Run last turn** reconsiders your latest message and skips people who already answered it.

## Choose how often people join in

- **Reserved** favors direct answers. Useful for an interview or a private exchange in a crowded room.
- **Natural** weighs the question, the characters’ relationships and what each person witnessed. Someone with a personal stake can react even if you never said their name.
- **Lively** gives more room to interruptions and spontaneous comments.

In **Automatic** mode with **Natural** or **Lively**, **Check for follow-up reactions** lets TurnFlow consider whether someone else has a reason to react to what was just said. The speaker limit still applies.

## Keep track of who’s there

Group membership and scene attendance are separate. A character can stay in the group while they’re away, asleep or on the phone. Without a header or manual settings, TurnFlow initially treats unmuted group members as present.

By default, TurnFlow asks for one compact header at the start of a round; unchanged attendance is not repeated on subsequent replies. Actual scene changes can still receive a new header. In Chat Completion, compact mode aligns recognised conflicting seven-field formatting instructions in the outgoing request only; your saved preset is not edited. Custom wording or other backends may still produce redundant headers, which TurnFlow cleans up after generation.

The compact header looks like this.

```text
[ 🕰️ 8:15 PM | 🗓️ Fri, Oct 25 | 👥 Present: Danielle, Lisa, Claire | 👤 Cast status: Claire idle, Mira remote by text ]
```

Here Lisa can respond in person, Claire is in the room but disengaged, and Mira can text from elsewhere. Mira can describe her own surroundings and react to what reaches her through the conversation. She shouldn’t describe what’s happening in the room unless someone tells her.

- **Arrivals and departures** can come from your writing or a character’s narration. A knock can stay a mystery until the story reveals who’s there. Make departures explicit. Simply omitting a name from a later header can leave that person active.
- **Calls and texts** happen inside the story. Write “I call Mira,” “I put her on speaker,” or “I hang up.” Name the person when several connections are open. A quiet connection can stay active until it ends.
- **Manual attendance** lets you correct a missed change. Set someone to **Absent** to exclude them, or **Auto** to let the story update their status again. Group mute takes priority.

For custom headers, keep the labels `Present:` and `Cast status:`, the status words in English and the fields separated by `|`. Use full card names when two characters share a first name.

## Bring in characters without cards

**Lorebook characters** lets TurnFlow use relevant people from World Info. **Cardless minor NPCs** lets a receptionist, doctor or guild master answer when the story establishes their role. Both options start enabled. Turn them both off for a cards-only group.

Leave **Contextual NPC entrances** off if you want arrivals to come from the story. Enabling it allows the planner to suggest new minor characters when the situation calls for them.

These NPCs get named messages without creating permanent character cards. They use a separate generation prompt, so their formatting and swipe support can differ from regular cards.

## Control reply length

Start with **Adaptive** and leave **Share 260 words per round** off. TurnFlow adds no length guidance in this combination. A character can answer in a few words, narrate a longer moment, or contribute only a silent reaction or private reflection when the scene warrants it. Private thoughts follow the preset’s narrative format. Other characters get their own turns.

A fixed setting such as **300 words** suggests an upper target. The model can write less or exceed it. Enabling the shared budget divides a suggested 260 words across the round, even on Adaptive. With four equal shares, that’s about 65 words per character.

## Model requests and privacy

A typical turn uses one speaker plan and one generation per selected character. Standard mode can also make a separate NPC discovery request. **Economy Mode** combines discovery with planning and runs follow-up checks more selectively. A follow-up check can cost a request even when nobody else replies.

Your configured model provider can receive recent messages, card details and relevant lore. If you choose a separate **Planning profile**, its provider can receive planning context too. Attendance, settings and discovered NPCs can persist in chat metadata. Check exports before sharing them.

## Quick fixes

| What you see | What to check |
| --- | --- |
| Nobody replies to a direct question | Check **Enable for this chat**, the queue, group mute and attendance. In Review mode, press **Run queue**. |
| Two systems generate replies | Confirm **Manual** reply order and turn off native **Auto-mode** and competing speaker tools. |
| A character keeps responding after leaving | Set them to **Absent** or end their remote connection. Return them to **Auto** when tracking should resume. |
| Replies keep getting shorter | Check the shared budget and your preset’s length instructions. If replies cut off mid-sentence, check the response token limit. |
| Planning fails | In **Turn settings → Economy Mode**, use **Test planner**. If a separate profile fails, try **Current model**. |

[TurnFlow on GitHub](https://github.com/steeltape/SillyTavern-TurnFlow) · [SillyTavern group chat documentation](https://docs.sillytavern.app/usage/core-concepts/groupchats/)
