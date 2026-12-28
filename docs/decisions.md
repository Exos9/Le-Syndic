# Decisions

What Max approved on 28 December 2026 on top of `SPEC.md`. Where the two differ, this file is newer.

## Changes to the spec

- **No hidden tasks.** Personal tasks are visible to the whole house, newcomers included. This replaces "or to people the owner picks" and "existing personal tasks stay hidden from them" in section 2. Floor tasks are still visible to that floor only.
- **No deployment until Max says so.** Phase 1 ends ready to deploy. The Docker and backup files wait until the stacks on erebus have been inspected.

## Rules the spec left open

- Only the owner finishes a personal task. Anyone can add one for them.
- The 24-hour price clock starts when a task is created and restarts at each counter-offer.
- Undoing a finish works for 10 minutes from the Done tap. It is refused when the current balance is smaller than the points being taken back.
- The person who set or agreed a price can take it back for 10 minutes, unless it has been paid.
- Today's order: can't-wait tasks, then due by today, then undated, then due later, oldest first in each. "Do first" and "Not this one" last until 04:00.
- A date that has passed is not shown. Nothing is ever called late.
- Repeats run on chosen weekdays, or a number of days after the last finish. The next copy opens at 04:00 on its day.
- Away ends at 04:00 on the return date.
- Everyone sees balances, lifetime scores and today's counts. Reasons in the points history go to their owner only.
- Residents are matched by Authentik subject, never by email.
- The Shop, Play and Groceries keep their places and say that they are not ready. The SOS button is left out until it works.

## Technical choices

- TypeScript 6.0: the Next.js lint preset does not accept 7 yet.
- Prisma 7: version 8 came out on 22 December 2026 and is a redesign. Version 7 is supported until June 2028.
- PostgreSQL 18, tested with 18.7.
- No queue library. The worker reads what is due from the database once a minute, so running twice changes nothing and a restart catches up.
