# Can T3 Code work with Claude Duet?

Checked 2026-12-24. **Not directly. A bridge through Remote Control looks possible, but nobody has shown it with T3 Code.**

- Claude Duet is Anthropic's agent app. It works with [claude.ai projects, Claude Code sessions and Cowork tasks](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet).
- It reaches a session on your own PC through Claude Code's Remote Control, according to [a third-party guide quoting Anthropic](https://vanja.io/claude-duet/).
- T3 Code 0.1.17 has no Remote Control code for Claude, so its threads do not show up in Duet.
- The same guide says Duet has no API or SDK, so T3 Code cannot show Duet's chats either.
- Duet needs a Pro, Max, Ultra or Team plan. There is a web app (claude.ai/duet); no Windows app is mentioned.

## What could work

Run `claude remote-control` in the vault as an "inbox" session. Duet messages that session, and the session writes tasks where T3 can see them, such as a file in `~/.t3/scratch`. Untested. It would also let a cloud agent start work on this PC, so it should keep asking for permission.
