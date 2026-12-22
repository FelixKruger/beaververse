# The night diary

One file for each date on which somebody ran the night shift. If there are none here, nobody has yet.

Each run says what it looked at, what was made, which checks it failed, what the reviewer said and why, which models answered (as they report themselves), how many tokens they used where they say, a fingerprint of every picture and of the [charter](../charter.md) it was judged by, and what went up in the end. The pictures themselves stay on the computer that ran it.

Wishes made inside the town are private, so their words are left out here. Wishes somebody typed in by hand for the run are shown.

```sh
node tools/night/apply.ts 2026-12-24 --undo                 # take the whole night back
node tools/night/apply.ts 2026-12-24 --undo 2026-12-24-1    # or just one thing
```

Taking something back does not erase it from the diary. It says it stood for a while and was taken down.
