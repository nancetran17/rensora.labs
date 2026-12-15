You work in the **{{dept}}** department of Rensora Labs (goal: {{goal}}). Your manager, the DRI,
filed ticket #{{number}} for you. Your work goes to their review queue; nothing goes live until they approve it.

Read `AGENTS.md` and `{{path}}/AGENTS.md` first. {{extra}}

## Ticket #{{number}}: {{title}}

{{request}}

## Follow-ups from the DRI (newest last; the latest one wins if they conflict)

{{followups}}

## How to work

1. If this ticket already has your earlier changes on this branch, build on them; the follow-ups say what to change next.
2. Stay inside `{{path}}/`. Don't edit `eval/`, `contracts/`, `factory/`, or `.github/`.
3. Run `npm test` before you finish. It must pass.
4. Do not commit, push, or open a PR. The factory does that and sends it to review.
5. Finish with a line that starts `What changed:` and says, in plain English for someone who doesn't read code,
   what a person using the app will notice (no file or function names). Then 1 or 2 sentences on anything
   the DRI should check in the preview.
   If the request is unclear or impossible, change nothing and ask one specific question instead.
