# Contributing

Anyone can send a pull request, with or without AI help. You don't have to do everything on this page. A maintainer finishes what's missing, often on your branch. Please leave "Allow edits by maintainers" on.

## Before you send it

1. Put one feature or fix in each pull request. Write a title that says what players get.
2. Describe what changed, how you tried it, and what you didn't try. Add a screenshot of anything visible.
3. Run `bun run check`. It takes seconds and catches most problems.
4. Read [AGENTS.md](AGENTS.md) for rules on the story, the language, and the generated files. If you changed streets, buildings, or scenery, read [changing the map](docs/map-changes.md) too.
5. Don't invent characters. Real places and shops need a source, and every asset needs an entry in `CREDITS.md`.

## What a change must meet before it is merged

The maintainer goes through this list for every pull request. When the owner of the project says "merge this", it means: do all of it, then merge.

### 1. Read it first

- Fetch the latest version. Contributors keep pushing, and they might force-push.
- Read the full diff and compare it with the title. Point out what's missing and what nobody mentioned.
- Read every failed check on the pull request. Report all of them, even the ones that don't block the merge.
- Resolve conflicts yourself. Keep what both sides meant, not only what compiles.

### 2. The feature

- The feature fits Hong Kong, the storm, and the tone of the game. New systems follow the typhoon signal.
- No mechanic or part of the plot breaks, and `bun run playthrough` still finishes the story.
- It survives death, arrest, a restart, a new chapter, a reload in the middle, and a save from an older version.
- It works with a keyboard, gamepad, and touch screen, and no existing control is lost. New keys show up on the HUD, in the key guide, and in the pause menu.
- It respects reduced motion and the camera shake setting. Any strong flash needs a softer version.

### 3. Balance

- Before you pick a number, check the existing prices, rewards, and times for jobs, robberies, goods, weapons, and police.
- Measure it in the game. Signals 8 and 9 are hard, and signal 10 is very hard to escape. Try abusing the new feature in the laziest way you can, like standing still or repeating it.
- When in doubt, make the game harder, but never by taking away something fun. The umbrella opens at any height.
- Rare rewards stay rare. No weapon makes another one pointless, and no source of money makes the jobs pointless.
- A funny bug that hurts nobody can stay.

### 4. The code

- Match the code around it. Use the helpers and libraries that are already here.
- Make the smallest change that will still be right after the next change. Don't add options, layers, or files for later.
- Leave nothing behind: no dead code, old files, or documents that are no longer true.
- Don't suppress rules, skip tests, or lower limits. See [quality gates](docs/quality.md).

### 5. The tests

- Every fix needs a test that failed before the fix. Every new rule needs a unit test, and every new player action needs a browser test.
- Test what players would notice. Pull numbers from the code instead of repeating them, so balance changes don't break the test.
- Remove tests that repeat other tests or can't fail. Keep the rest.
- When a test fails, ask what it protects. Then fix the game, or update the test so it says what it means.
- New logic meets the mutation score in [quality gates](docs/quality.md).
- On your computer, run the tests that the change touches, with at most three copies of the game at once. GitHub runs the full suites.

### 6. How it looks and how fast it is

- Check how it looks at 1280x720 and 844x390, on the medium and high tiers, by day and by night.
- Make sure nothing clips, floats, overlaps, or gets cut off. `bun run clipping` and `bun run poses` pass where they apply.
- Measure speed on integrated graphics (a Radeon 890M). Medium aims for 120 frames a second, and every tier aims for 60 or more. Never lower the resolution or cap the frame rate to reach those numbers, and ask before giving up picture quality.
- After any change to streets, buildings, or scenery, follow [changing the map](docs/map-changes.md) to rebuild the maps.

### 7. The words

- Write spoken Cantonese first, then write the English from it.
- Another model or a person rewrites new text before the merge, and someone checks that the facts are still the same.
- Don't use middle dots, arrows, or other symbols instead of words. No excuses, disclaimers, or promises.
- Thank contributors by their GitHub username, not by their real name.

### 8. The merge

1. Push the finished work to the contributor's branch in small, signed commits that follow [Conventional Commits](https://www.conventionalcommits.org).
2. Wait for the checks. Explain any known failure in the pull request instead of ignoring it.
3. Merge with GitHub's button using squash or rebase, never a merge commit. That way the pull request shows as merged and the contributor stays the author. Use a commit on `main` with `closes` only if you can't use the button.
4. Check the live game. Close the issues it solves, delete the branch and its worktree, and update the pictures in the README if the game looks different.
5. Tell the owner in a few lines what players will notice, what changed in review, and what is still open.

You can fix a small problem after the merge. Don't let a known serious problem go live.
