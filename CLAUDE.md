# Project rules for Claude

## What this is

DuckRace is a new repository, hosted at
[SeppPenner/DuckRace](https://github.com/SeppPenner/DuckRace) with the default branch `main`. It
holds no code yet, only `README.md`, `AGENTS.md` and this file. Describe the project here as soon
as it takes shape: what it is, what it delivers, how the solution and the folders are laid out.

`README.md` follows the layout of the Serilog sink repositories of the same owner: title, short
description, badges, then the sections `## Available for`, `## Basic usage`, `## Install`,
`Change history` and `## Contributors`. Add those sections once there is something to put in them,
do not fill them with placeholders.

## Build

There is nothing to build yet. Once there is code, record the exact build and test commands here,
together with the target frameworks and anything a build needs from the machine.

- Never claim a test run happened without running it.

## Code conventions

None defined yet. Follow the surrounding code once there is some, and write every rule that is not
obvious from the code into this section instead of keeping it in your head.

## Git

- **Never amend a commit.** No `git commit --amend`, not for a typo in the message, not to add a
  forgotten file, not even when the commit is still local. Write a follow-up commit instead.
- **Never `git add -A` or `git add .` in this repository.** Working notes live untracked in
  `tim_local/`, which is ignored through the local `.git/info/exclude` only. Stage the files you
  changed by name.

## Writing style

- Commit messages are written **in English only**: short, precise subject line, explanatory body
  when needed.
- Code comments and comments in project files such as `.csproj` are **always English**, regardless
  of the language used in the conversation.
- **No em dashes or en dashes** (`—`, `–`), neither in prose, commit messages, code comments nor
  documentation. Use a regular hyphen, comma, colon, parentheses or a separate sentence.
- German texts (documentation, chat replies) always use real umlauts and ß, never ASCII
  transliterations such as `ae`, `oe`, `ue` or `ss`. Identifiers, file names and configuration keys
  stay unchanged where umlauts are technically undesirable.
