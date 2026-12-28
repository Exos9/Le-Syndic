# Le Syndic: product and build spec

A private phone web app for two best friends who live on two floors of the same house. Their roommate and girlfriend may join later. People earn points for chores, spend them on surprises, lazy days and help days, share lists, and play small games that get things done. Le Syndic, a pompous and powerless building manager, is the voice of the app.

`prototype.html` in this folder is the reference for look, layout and flow. It shows two people only. Where it disagrees with this file, this file wins.

## 1. Principles

The two founding users have mild ADHD and autism. These rules outrank any feature.

1. **One thing at a time.** Today shows one main task and at most two more.
2. **No punishment.** No penalties, broken streaks, overdue counters or red badges. A missed task just waits.
3. **Points only go down when spent.** An undo reverses its own entry and nothing else.
4. **Predictable.** Buttons stay in place and wording is literal. Surprises happen only inside games that everyone taking part has switched on.
5. **Low effort.** Finishing a task takes one tap from opening the app. Adding one needs only a title.
6. **Help is free.** SOS never costs points, asks for a reason, has a limit or shows a count.
7. **Forgiving.** Actions offer Undo in place of a confirmation dialog.

## 2. People

- The house has two floors. Each floor has one or more **residents**.
- Launch with two: one Upstairs, one Downstairs. One more person per floor is likely later.
- Build the schema, permissions, pricing and ledger for any number of residents from Phase 1, and test them with four. The screens for inviting people come in Phase 5.
- Display names are editable. Upstairs' founding resident is a pilot and is often away for days, so **Away mode** is a core feature.

### Joining and leaving

- Any resident can invite someone to a floor with a single-use link that expires after 7 days. The founders both approve before the person gets in.
- New residents start at 0 points and set their no-go topics first. They join no game until they choose to.
- Someone who leaves is archived. Their history stays, their open personal tasks close, and their open redemptions are cancelled and refunded.

### Who sees what

- A task or grocery item belongs to a **person**, a **floor** or the **whole house**. Hide the floor option while that floor has one resident.
- Floor items are visible to that floor only. House items are visible to everyone.
- Personal tasks are visible to everyone by default, or to people the owner picks. At least one other person must see a task to price it.
- When someone joins, existing personal tasks stay hidden from them until the owner shares them.

### Away mode

- Each person switches it on or off, with an optional return date.
- Tasks have a `needsHome` flag, on by default. While someone is away, `needsHome` tasks disappear from their Today and are not assigned to them.
- Shared tasks stay visible to whoever is home, and whoever finishes one earns the points as usual.
- If the helper is away, SOS and help days offer remote help instead: order food, make a phone call, do an online errand, keep company on a call.
- The 15-minute race works from anywhere.

## 3. Points

### Starter grid

| Effort | Points | Examples |
|---|---|---|
| Tiny | 2 | dishwasher, bins |
| Medium | 5 | cooking, dog walk, groceries |
| Big | 10 | deep clean, admin |
| Dreaded | +5 | the call avoided for weeks |

The grid is editable. A change takes effect when one other resident agrees, and everyone is told.

### Who sets the price

- **Personal task:** anyone else who can see it sets the price. The first price stands. Owners never price their own tasks.
- **Floor or house task:** one person proposes, and any other person who shares it agrees or counters. This repeats until agreed.
- **Unpriced for 24 hours:** a personal task takes 5 points so it never blocks anyone. A shared task takes the last proposal, or 5 if there is none.
- **Finishing an unpriced task is allowed.** Points arrive when it is priced.
- **Recurring tasks** keep their agreed price until someone reopens it.

### Ledger rules

- `PointEntry` is append-only. Never update or delete a row.
- Balance is the sum of all entries.
- Lifetime score is the sum of earned entries, including reversals of earned entries. Spending never changes it.
- Undo is available for 10 minutes and writes a linked reversal. If those points are already spent, refuse with a plain explanation.
- Finishing and redeeming run in database transactions with an idempotency key. A double tap, a retry or several people finishing the same shared task pays exactly once.
- A balance can never go below zero.

## 4. Screens

Bottom navigation: **Today, Lists, Shop, Play**. Settings opens from the header.

### Today

- The house: two floors, with each resident's balance, tasks done today and lit windows. Residents of one floor sit side by side. Never show floor totals. In the prototype, tapping a floor switches person. In the real app, tapping a resident opens their read-only summary.
- One main task with a large Done button and "Not this one", which moves it to the back without comment.
- Up to two further tasks, each with "Do first".
- A quiet prompt when prices need this person.
- "Send an SOS", always at the bottom, in the same place.
- A day ends at 04:00 Europe/Paris.

### Lists

- Switch between Tasks and Groceries, then Mine, Theirs and Ours. With more than two residents, Theirs has a person picker and Ours splits into My floor and House.
- A task has a title, plus optional notes, due date, repeat rule, topic and `needsHome`.
- A task can be marked **can't wait**, such as walking the dog or giving medicine to a pet. It is off by default.
- Repeats are either on fixed days or a number of days after the last completion. Only one open copy exists at a time, so missed ones never pile up.
- Groceries give no points. Ticked items drop to a "Bought" group and clear after 24 hours.
- Groceries must work offline: cache the list, queue changes, sync on reconnect. If several people change one item, the latest change wins, and a tick is never lost.

### Shop

| Reward | Cost | What happens |
|---|---|---|
| Small surprise | 40 | Someone else secretly picks from the buyer's wishlist |
| Lazy day | 120 | The buyer does nothing productive. Nobody else takes on anything |
| Help day | 200 | The buyer chills and a helper is the productive one |
| Big wish | 300 | One large thing, planned together |

Costs are editable by agreement.

**Lazy day**

- The buyer picks a date, today included. Nobody has to approve it.
- That day their Today is one calm screen. Tasks, prices and task notifications wait until tomorrow, with nothing marked late.
- Nobody else gets extra tasks. Floor and house tasks stay open for anyone.
- The buyer's own "can't wait" tasks still show, in a small separate list. Mention them when the date is picked, so someone can offer to take them.

**Help day**

- The buyer picks a helper and a date. The helper accepts, suggests another date or declines. Points are taken only on acceptance.
- The two agree the task list beforehand. It starts with dinner, dishes and the dog, plus any of the buyer's tasks they add.
- That day the buyer gets the same calm screen, and the tasks appear in the helper's Today.
- The helper earns normal points for each task.

**All rewards**

- **Surprise:** the buyer picks who chooses, or "anyone". The buyer sees only "On its way", never which wish was picked. The giver marks it delivered.
- Undelivered rewards and days that have not started can be cancelled for a full refund.
- A buyer can end a lazy day or help day early. There is no refund after it starts.
- Points history shows a plain reason for every entry.

### Play

One featured game a week, chosen by Le Syndic from games at least two people have enabled. The rest stay available. People opt in to each game, and nobody is told who declined.

- **15-minute race:** shared timer, any chore, anywhere. Each finisher gets 5 bonus points. There is no loser.
- **Boss fight:** a horrible shared chore with 6 health. Each 10-minute session takes 1. Everyone who landed a hit gets 15 at zero.
- **Mystery task:** a real chore worth a random 3 to 12, revealed on completion. The server draws the value at creation.
- **Secret mission:** get a chosen player to do something harmless without noticing. Only people who switched missions on can be targets. Claiming it reveals the mission to them, and 5 points arrive when they tap "Fair, you got me". One active mission each.

### Fair play

- Each person edits their own list of no-go topics. Everyone they play with can see it.
- Missions and mystery tasks carry topics and are never drawn from the no-go list of anyone involved. For a custom mission, show the list and ask the writer to confirm.
- Anyone can pause all games for themselves at once, with no reason given.

### SOS

- One tap, then Undo. Everyone at home is notified straight away, at any hour.
- With two residents, the other person gets dinner, dishes and dog tasks at normal points. The task set is editable.
- With more, the same tasks are offered to everyone at home, and each goes to the first person who taps "I've got it". If a task is unclaimed after 30 minutes, remind them once, then tell the sender plainly what is covered and what is not.
- The sender can limit who gets their SOS in Settings.
- The sender's Today becomes one calm screen with nothing expected of them.
- It ends when the sender taps "I'm okay again", or at the end of the day. It can be sent again the next day.

## 5. Le Syndic

He treats a two-flat house like a 200-unit residence. He has a clipboard and no authority.

**Vocabulary:** avis (notification), procès-verbal (points history), convocation (game invitation), assemblée générale (weekly review), travaux (big tasks).

**Rules**

- State the plain fact first, then the joke. A message must make sense with the joke removed.
- He mocks himself, the building or the bins. Never a person, their pace or an unfinished task.
- No guilt, sarcasm about effort or fake urgency.
- During an SOS, a lazy day or a help day he never hints that anyone should be doing something.
- During an SOS he drops the act and is brief and kind.
- A **Plain mode** setting per person removes the jokes and keeps the facts.

**Sample lines**

- Task done: "Dishwasher emptied, +2. Le Syndic has recorded this in triplicate."
- Price needed: "One task needs your price. Le Syndic has opinions but no vote."
- Reward bought: "Lazy day booked. Le Syndic was not consulted, which he will mention."
- Lazy day itself: "Nothing to do today. Le Syndic has cancelled his inspection."
- All done: "Nothing left today. The building stands."
- SOS, to the sender: "Downstairs has dinner, dishes and the dog. Nothing is needed from you."

Write at least 8 variants per event and never repeat one twice in a row. Keep them in one content file so we can add our own. No AI calls at runtime.

### Assemblée générale

A weekly 5-minute review, Sunday 18:00 by default. It shows what got done together, any prices or costs to adjust, and next week's game. It can be skipped without comment. Never rank people or floors against each other.

## 6. Notifications

- Use the existing ntfy server on atlas, with one unguessable topic and access token per person.
- iPhones may need `upstream-base-url` set on a self-hosted ntfy for prompt delivery. Check the current ntfy docs and the live config, and ask before changing it.
- Events: price needed, counter-offer, reward bought, help day request, SOS, game invitation, weekly review.
- Send everything immediately, 24/7. There are no quiet hours in the app. People use their phone's own Do Not Disturb.
- Combine several events of the same type within 5 minutes into one message. Never delay an SOS.
- On a lazy day or help day, the buyer gets no task or price notifications. An SOS still arrives.
- Each event type can be switched off separately.

## 7. Technical design

- **App:** TypeScript, Next.js App Router, Prisma, PostgreSQL, pnpm. Use current stable versions and check their docs. A single app, not a monorepo.
- **PWA:** installable on iOS and Android, with an app icon and offline groceries.
- **Sign-in:** Authentik over OIDC, limited to approved residents. Every request checks membership and item visibility on the server.
- **Live updates:** server-sent events, with a refetch on reconnect and on focus.
- **Scheduled work:** repeats, reminders, price fallback and the weekly review. Jobs must be safe to run twice and must catch up after a restart.
- **Hosting:** erebus, in `/opt/stacks/le-syndic/compose.yaml`, with variables in `.env` and an `.env.example`. Public traffic goes through Caddy on atlas, over Tailscale. PostgreSQL is not exposed.
- **Health:** a `/api/health` endpoint for Uptime Kuma.
- **Backups:** nightly `pg_dump`, kept 14 days, with a tested restore command in the README.
- **Language:** English UI, all text in a translation file so French can be added.
- **Accessibility:** 44 px targets, visible focus, screen reader labels, light and dark themes, reduced motion respected.

**Secrecy is enforced on the server.** The API must never send anyone else a chosen surprise, an unrevealed mystery value or an active secret mission, and must never send the buyer the wish chosen for them. The same goes for floor items and restricted personal tasks. Hiding these in the UI is not enough.

### Data model

- `Household`: name, timezone, day start, settings
- `Floor`: household, name
- `Player`: household, floor, name, OIDC subject, founder, status (invited, active, archived), away status, preferences
- `Invite`: floor, token hash, invited by, approvals, expires, used
- `Task`: title, notes, scope (person, floor, house), owner or floor, visible to, status, agreed points, due date, `needsHome`, `cantWait`, topic, source (normal, SOS, help day, game), repeat rule
- `PriceProposal`: task, proposer, points, status
- `PointEntry`: player, amount, kind, reason, source reference, reversed entry, idempotency key
- `GridRule` and `Reward`: values, plus a pending change awaiting agreement
- `WishlistItem`: player, title, note, link, size
- `Redemption`: buyer, helper or giver, reward, cost at purchase, date, status, chosen wish
- `GroceryItem`: title, scope, owner or floor, bought at, updated at
- `Sos`: sender, started, ended
- `Game`: type, status, state, participants
- `NoGoTopic`: player, topic
- `Notification`: player, event, status, sent at

## 8. Build phases

Stop after each phase, show it running, and wait for our go-ahead. We will use each phase for real before the next.

1. **Core:** sign-in, tasks, repeats, pricing, ledger, undo, Today, house scoreboard, Away mode, deployment, backups
2. **Sharing:** groceries with offline support, wishlist, Shop, lazy days, help days, live updates
3. **Care:** SOS, notifications, Le Syndic's full voice, Plain mode
4. **Play:** race first, then boss fight, mystery task, secret mission, fair play, weekly review
5. **New residents:** invites, approval, floor lists, person picker, shared SOS claims, leaving. Start this only when someone is ready to join

### Must be true before a phase is finished

- Two simultaneous "Done" requests on one shared task pay once.
- Two simultaneous purchases cannot overspend a balance.
- Undo after spending is refused and changes nothing.
- The pricing fallback, 04:00 day change and repeats work across both clock changes.
- API responses for one player contain none of the other's secrets.
- An Authentik account that is not an approved resident cannot sign in.
- With four test residents on two floors, nobody receives an item they should not see.
- A lazy day creates no tasks for anyone. A help day takes points only once the helper accepts.
- Groceries ticked offline appear on the other phone after reconnecting.
- Each screen works at 360 px wide, in light and dark.

Cover the ledger, pricing, permissions and secrecy with automated tests. Add one end-to-end test per phase using two signed-in players, and four in Phase 5.

## 9. Out of scope

More than one house or two floors, quiet hours, native apps, AI features, calendar sync, photo proof, leaderboards, public sign-up. Do not add features that are not in this file. Suggest them at the end of a phase instead.
