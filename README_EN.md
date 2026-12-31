# 智群 AgentTeam · Desktop (Electron + Vue)

[简体中文](README.md) | English

A locally deployed desktop client: an Electron window hosting a Vue 3 front end (under `web/`, merged via git subtree) that automatically launches the [agent-team-server](https://github.com/guyu0327/agent-team-server) backend (SQLite single-file database). Zero external dependencies, ready to use out of the box.

![Screenshot](docs/img.png)

## Download

Download the latest Windows installer (bundled JRE, no Java required) from the [**Releases**](https://github.com/guyu0327/agent-team-desktop/releases) page.

## Documentation

- [User manual](https://guyu0327.github.io/agent-team-desktop/): read online (GitHub Pages, published from this repo's `docs/` directory; the page is generated from [`docs/manual.md`](docs/manual.md) by [`scripts/build-manual.mjs`](scripts/build-manual.mjs) — rerun `npm run build:manual` after editing the manual)

## Related Repositories

- [agent-team-server](https://github.com/guyu0327/agent-team-server): Spring Boot backend (orchestration, conversations, messages, SSE)
- [agent-team-web](https://github.com/guyu0327/agent-team-web): Vue 3 front end (chat-app layout) — merged into this repository under `web/`; the original repository is archived

## Key Features

### Agents & Models

- **Models & Image Generation**
  - Supports OpenAI-compatible / Anthropic / Gemini chat protocols and DashScope / OpenAI Images / SiliconFlow image-generation protocols
  - **Preset model lists**: one preset = a provider connection + an ordered model list — fetch available models from the provider API in one click (adapted per chat protocol, Anthropic / Gemini included), add/remove manually and drag to reorder, pick the default model (falls back to the first item when unset), with automatic migration of old data; API URLs uniformly handle bare domains, version prefixes, arbitrary business/multi-level prefixes and pasted full endpoints, model lists derive from the same normalized prefix, and custom models auto-fill the model list URL after entering the API URL (still editable) and can set an advanced OpenAI-compatible chat endpoint path override
  - **Model catalog**: a models.dev snapshot is available from the Models page; the catalog lists model ID, reasoning modes, input modalities, context, maximum output, tool use, temperature labels, thinking budget, prices and release date, with filtering and refresh/reset controls. Its facts also constrain reasoning choices, unsupported parameters, vision input and context compression/limits.
  - **Agent-level model selection (tree dropdown)**: model selection in agent edit, one-sentence generation and built-in roles uses a single tree dropdown — one panel shows providers (level 1) and their models (level 2) as a tree; providers expand/collapse, clicking a model completes the choice, and the field reads "provider - model". An agent can store its own specific model (empty = follow the preset default); built-in roles store provider + model together; lists, detail pages and the chat switcher consistently show "provider - model", and the chat switcher resolves conversation pick > agent pick > preset default
  - **Models page and API endpoints**: the page also exposes the model catalog and connection testing; API URLs handle bare domains, version/business prefixes, multi-level paths and pasted full endpoints, with separate calibration for OpenAI-compatible chat endpoint, model-list URL and advanced path override.
  - Chat models support a configurable "reasoning effort" (low/medium/high/xhigh/max; some providers do not return thinking content by default and need it enabled explicitly — leave empty to omit the parameter)
  - One-click "Test Connection": sends a real message to verify connectivity, shows round-trip time and the echoed reply on success, and the failure reason otherwise (when editing, leaving the key empty reuses the stored key; chat models only)
  - "Apply to Agents in Bulk": via list context menu or detail page, rebind multiple agents in one go (chat model → chat model, image model → image model)
  - One-sentence agent creation: describe the agent you want in one sentence, pick an existing provider and model via the tree dropdown, and name/avatar/group/bio/system prompt/temperature are auto-filled (still editable; skills remain manual; remembers the last generation model used successfully)
  - Agent avatars support custom text and background color: click the avatar area on the edit page to change (auto color palette available); non-customized avatars materialize the hash-derived color of the creation-time name into the database on creation (clone included) and keep it across renames (existing rows migrate on load); a custom color always wins; legacy avatar values such as group-creation emojis render as the emoji on a hash color
  - Agent context menu "Clone": a full copy of everything but the id (avatar/group/description/model & image presets/system prompt/temperature/reply length range/skill bindings), only the name becomes "original-Clone", and the clone sorts right below its source (local anchor keeps the placement across restarts)
  - Deleting an agent shows its impact first: when it still takes part in chats, the confirm dialog lists the counts ("still in N private chats, M groups") and consequences (private chats deleted with history, agent removed from groups); with no chats left the generic copy stays; groups dropping under 2 members dissolve automatically (with chat history, archived as usual) and a toast names the dissolved groups afterwards
- **Agent Skills**
  - Write skill documents in Markdown on the "Skills" page (Agent Skills open standard: folder + SKILL.md frontmatter name/description + body, optional auxiliary files with one-click "open folder"), enable globally or per agent (checkboxes synced in the edit form); skill changes take effect immediately without restart
  - The canonical skill library lives in `~/.agents/skills/` (vendor-neutral location) and automatically scans vendor directories such as `~/.claude/skills/`, `~/.cursor/skills/`, `~/.gemini/skills/` (only if present) — skills from all four roots appear on the Skills page and are available to agents; non-canonical skills carry a source badge, and same-name skills shadow each other by priority (canonical wins)
  - In conversation, agents can self-install via `install_skill` (approval card, enabled for themselves by default), fix existing ones via `update_skill`, delete via `delete_skill` (each gets its own approval card), and `list_skills` to see installed skills with "includes you / excludes you" binding notes
  - Works across all three paths: 1:1 chat members, group members, coordinator, and delegated collaborators
- **Agent Long-term Memory**
  - Agents decide on their own to remember user preferences and important facts (the `recordToMemory` tool); stored in SQLite, effective across sessions, automatically injected into the system prompt every round
  - Agent detail page "More → Memory Data" to view all memories and manually add, edit, delete, or clear them
  - **Retrieval upgrade**: injection is now pinned entries in full plus a relevant Top-K within a 4000-character budget — a SQLite FTS5 trigram index retrieves memories relevant to the current conversation (long Chinese keywords split into sliding three-character windows), accumulating hit counts, filtering and lazily cleaning expired entries, and protecting pinned entries from trimming; importance 1-5, pinning and expiry are supported
  - **Governance**: agents can use `update_memory` / `forget_memory` (low-frequency high-risk standalone approval cards, excluded from smart review); the Memory Data modal supports search, pin stars, importance selection and hit/expiry metadata badges
- **Reply Length Range**
  - The agent edit page can set a per-reply length range (default 0–120 characters, soft guidance rather than hard truncation): the prompt asks for concise replies that stop when the point is made; set the upper limit to 0 for unlimited
  - When content is long, agents automatically split one reply into multiple messages: streaming output is split in real time on standalone `---` separators, and chat bubbles appear one by one
- **Built-in System Agents**
  - The "Built-in" fixed group in Contacts (always at the bottom) hosts five system roles: **Tool Approval Reviewer** (smart-review adjudication), **Reply Reviewer** ("all talk, no action" detection), **Context Compactor** (context summarization), **Discussion Moderator** (free-discussion speaker selection), and **Conversation Namer** (automatic titles for archived conversations) — previously invisible roles borrowing the session model, now visible and manageable
  - Name, description, and role persona are fixed in the system (same source as the actual runtime prompts); only the **model** is configurable: "Auto (follow session model)" is the default borrow logic, takes effect the next round once pinned (scheduled-task background rounds included), and falls back to auto automatically if the pinned model is deleted
  - The Tool Approval Reviewer card carries a global switch "Enable smart review for new sessions by default": affects only newly created sessions; existing sessions keep their own setting
  - Regular agents cannot use the "Built-in" group name (validated on both front end and back end)

### Conversation & Collaboration

- **1:1 & Group Chat**
  - **Coordinator is a conversation role; anyone can spin up a team**: in 1:1 chat, any agent that needs help automatically runs `create_team`; in passive group chat the "coordinator" divides up the work — groups are created as passive with a coordinator (default: first checked member, changeable in the popover), and the "Coordinator" tag under a member in the group menu swaps it anytime; with no coordinator set, everyone replies in turn; switch to free discussion in the group menu (everyone relays in turn, coordinator role sleeps; switching back to passive restores it). Whoever spins up the team becomes its coordinator by default. The old global "Coordinator" identity on agents is retired
  - Group chat supports free discussion, coordinator collaboration, member @-mentions and pinning; while a reply is streaming, the send button becomes "Stop" to cut it off anytime (collaboration/discussion stop via the top banner)
  - **Messages sent mid-reply queue by default, and can be edited or sent as an immediate interjection**: while an agent round is running, sent messages enter the queue panel above the input box and are sent automatically one by one after the current round ends; multiple messages can be queued with three visible rows per scroll page. Each row has edit and forward-arrow buttons — edit removes the message from the queue and restores it to the input box (keeping attachments and quotes), while the forward arrow sends it immediately using the interjection flow: it is persisted and shown immediately, and once the current member finishes the reply in progress the remaining plan is voided and the interjection becomes the new trigger — same agent continues in 1:1 chat, passive groups re-select responders based on the interjection (whoever is @-mentioned answers), free discussion re-selects the next speaker; interjections can stack, and the input box shows "Enter to queue" during a reply
  - **Show earlier messages**: the message area loads only the latest 50 at first; a "Show earlier messages" button at the top pages back by cursor (50 at a time, viewport anchored on prepend so nothing jumps) and hides itself once everything is loaded; the task chat page shares the same behavior
  - **Quote reply**: right-click any message and pick "Quote" to render a quoted block inside the reply bubble (sender + original text snapshot persisted with the message; later renames/deletions don't affect the display); the model receives the quoted context too, so it knows which message you're responding to
  - The 1:1 chat top banner shows "Executing task" by state and switches to "Coordinating team" the moment a team is actually created (create_team); switching pages/re-entering restores the banner per current mode
  - Clicking an agent message's avatar opens its detail page (except yourself and QQ external members), with the contacts tree auto-locating and highlighting the agent's group; right-click an avatar inside a group for the @-mention menu; the group title "(N members)" is clickable for the member list (coordinator badge and first, identical for regular groups and task groups)
  - Group avatars in the conversation list mosaic like WeChat: up to 9 member avatars in a grid (2/3 per row, 4 in a 2×2, 5+ in 3×3); deleted members don't occupy cells; fewer than 2 members falls back to the group icon; QQ/WeChat channel groups keep the channel icon
  - Group chat menu supports resetting a conversation: the old group is archived into history and a new one is rebuilt in one click with the same name/members/chat mode
  - The final summary of orchestrated collaboration is first posted in full to the project group (when one was created), then sent back to the initiating conversation — a collaboration group spun up from 1:1 chat no longer ends with a dangling "as follows —"; collaborations started inside a group don't duplicate the summary
- **Live Thinking Stream**
  - For reasoning models (DeepSeek-R1 / GLM / Qwen etc.), thinking text streams in character by character: in the thinking strip for 1:1/coordinator, inside the bubble for delegated collaborators
  - As soon as thinking finishes, a "Thinking Process" collapsible appears above the bubble (between name and bubble in groups when names are shown); the full thinking text is persisted with the reply (separate field — not in the bubble body, not in conversation context), viewable later and included in chat export
  - Gaps between tool executions are indicated by tool bubbles; the thinking strip returns with content only while the next segment is brewing; when the thinking strip or web/browse/tool tip bars appear or grow, the window auto-scrolls to follow
  - Non-reasoning models have no thinking output and are unaffected
- **"All Talk, No Action" Guard**
  - When AI claims "done" without calling any tool all round, it is auto-detected and a correction is appended: first verify actual state with tools, then actually finish, then report again based on results
  - Every round, the system appends an 【Action Record】 to the tail of injected history (per round: "said what → actually executed what", with zero-execution clearly marked) so the AI checks its real execution list before reporting — no longer treating its own claims as accomplished facts
  - Context compression summaries preserve execution evidence too
- **AI Asks You Questions**
  - For costly ambiguities, the AI no longer guesses blindly: a "question" card consolidates the decisions it needs — the card sits above the input box (without interrupting the AI at work), each question offers up to 3 candidate options + free-form "Other", answers advance question by question, and the AI continues seamlessly once all are answered
  - Questions from delegated members go to the coordinator first for a lightweight answer, and only escalate to you when it can't; scheduled-task background rounds and WeChat rounds allow no questions
- **Plan Approval**: per-conversation switch (in the "Collaboration" group of the Tool Grants popover; default off = a plan card pops before every team-up) — when collaboration is needed, the agent first submits an execution plan via `submit_plan` (what / who / expected output) and a plan card pops in the chat for your approval; only after approval does it actually create the group and delegate; rejection or timeout (5 minutes) cancels; scheduled-task triggered rounds are unaffected — complex tasks no longer sprawl without your say-so
- **Interrupted-turn recovery and continue**: turn lifecycle state and tool execution journal persist in SQLite (running / waiting_approval / interrupted / completed / stopped / failed); when a crash, kill or restart leaves a turn unfinished, startup marks it interrupted, and the top banner on the chat and task chat pages lists tools executed before the interruption with a Continue button; clicking creates a hidden continuation message (with the unfinished tool records) and starts a new turn, without showing the system continuation text in the visible message flow or history
- **Task list and progress**: agents maintain the current task list with `update_todo` (text, status pending/in_progress/done, owner); the chat page, task chat page and history detail show a collapsible task bar above the input (progress, status icons, owner chips; collapsed by default, auto-collapsing when all done, with a trash button to clear); for team collaboration the list is shown only on the project group side and not in the initiating 1:1 conversation (migrated into the project group on team creation, origin cleared), while personal tasks keep it in the origin conversation; with plan confirmation enabled, creating or editing the list is blocked until the plan is approved
- **Custom slash commands**: put Markdown command templates in global `~/.agents/commands/` and project workspace `.agents/commands/` (frontmatter: name / description / argument-hint; project overrides global on same name); typing `/` at the start of the chat input pops a candidate palette (arrow keys / Enter / Esc / click), and sending expands `$ARGUMENTS` and `$1..$9` (arguments appended at the end when no placeholder exists)
- **Conversation Forking**: right-click any message → "Fork from here" to clone the conversation at that boundary into a brand-new one (source preserved; grants and other settings inherited); history detail supports whole-conversation forking. Fork names carry hierarchical numbering (Fork 1 / Fork 1-1 / Fork 1-1-1…), bubbles and lists show a "Forked from XXX" badge linking back to the source
- **Round Stats**: after each reply, a small line at the bubble tail shows "4 tool calls this round · 1 denied · took 3m12s"; stats persist with the message and are shown in history detail too
- **Message Markdown rendering with local paths/images**: bare body paths (Windows drive paths including single-segment files, double-quoted paths with spaces, UNC paths, multi-segment POSIX absolute paths) and `file://` links become clickable local links (click opens with the system default handler; code blocks/inline code and URL ranges are excluded, and dates/ratios, half paths cut at unquoted spaces, CJK prose glued after an extension, and glob wildcards are left unlinked); Markdown image and link destinations accept local paths, `file://`, spaces/parentheses/backslashes and `:line`/`#L` suffixes (local images render inline via /api/fs/content, image syntax pointing at a non-image file degrades to a file link, local links render as clickable file links); relative and unknown-scheme links never navigate the app window (http(s)/mailto/tel are handed to the OS)
- **Context Compression**
  - The injected total prefers the provider-measured value (every model call overwrites the conversation anchor with the real injected total from usage, refreshed live during tool loops; without a measurement it falls back to the formula: CJK chars × 0.6 + others × 0.25, images ≈ 1200 tokens each, the DeepSeek official estimate, same order for GLM/Qwen); at 90% of budget it auto-summarizes in a rolling fashion: executed in the background without blocking the reply (this round truncates history to budget first; the new summary takes effect next round); compression is always on with no switch; images degrade to text notes after the first round; after compression, image consumption, or clearing the conversation the old anchor resets to estimation and is re-measured on the next model call
  - The chat page (bottom-left of input) and task page (header) have a context ring: ring progress + percentage; clicking opens a detail panel — "context used N%", "used / budget (click the budget to jump to settings; estimate carries a ~ prefix, dropped once measured, with segments scaled proportionally)", a segmented usage bar colored by component (system prompt amber / tool definitions blue / conversation green, widths proportional) with a matching legend; recalculated on page entry/refresh and after every round, and overwritten on the spot when a model call measures a larger value
  - During compression the ring spins along; on failure the spinner turns into a red exclamation you can click for the reason; on success it disappears and refreshes the injection size on the spot
  - Budget is adjustable in Settings (default 100K tokens, range 50K–1000K, in K tokens)
- **Idle Timeout**: round-duration and per-reply caps are removed (agents can work through long tasks); Settings keeps only the idle timeout (default 5 minutes, range 1-60) for every reply round (collaboration, 1:1 and group chats): a turn aborts when the event gap exceeds the cap with no tool running, preventing indefinite hangs

### Tools & Controlled Execution

- **Document attachment parsing and preview**: uploaded PDF / DOCX / XLSX / PPTX / CSV / TXT / Markdown attachments are parsed and cached by SHA-256 in the workspace attachments directory; PDF extracts text per page with page markers and detects scanned documents (selected pages can be rendered as images for vision models), DOCX extracts paragraphs and tables, XLSX extracts cells per worksheet, PPTX extracts text per slide; agents can read on demand with `read_attachment` by path/page/keyword/character limit (authorized roots only); clicking a bubble attachment chip opens the in-app preview dialog (text formats show extracted content, PDF is page-browsable, other types can open the original file)
- **Lifecycle hooks**: configure local command hooks in global `~/.agents/hooks.json` or the conversation project workspace's `.agents/hooks.json` (event / matcher / command / timeoutMs) for preToolUse, postToolUse, toolError, sessionStart, sessionEnd and preCompact; commands receive a JSON event payload on stdin with cwd at the workspace root; exit code 0 allows, 2 blocks (preToolUse blocking skips the original tool and returns the stderr reason to the model; preCompact blocking skips this round's compression), other exit codes are only logged, and timeouts kill the process tree; a project hook file pops a standalone trust confirmation card on first load or content change (no session-level grant, excluded from smart review, project hooks skipped in background rounds) — approving remembers the file SHA-256 and denying suppresses it for this run; the run log adds a Hook type with command, exit code, duration and full output
- **Precise Line-Range File Reading**: agents reading a text file get numbered output by default (`cat -n` style, each line "line number→content"), reading only the first 2000 lines of a long file by default; for a specific range use `offset` (1-based start line) and `limit` (line count, at most 2000 per call) — locate line numbers with `grep_files` first and read only the relevant lines instead of the whole file; single lines over 2000 characters are truncated with their original length marked, total output is capped at 100000 characters (a footer gives the shown range, total lines and the next `offset`), images guide to `view_image`, binaries and directories return explicit errors, invalid UTF-8 suggests transcoding; `edit_file`'s `old_string` must use the original file text without the line-number prefix
- **MCP Servers**: the "MCP" page in Contacts connects external MCP servers as agent tools — local commands (stdio; child processes auto-started/stopped with the app; on Windows npx/npm batch commands work directly via automatic cmd /c) and remote SSE / Streamable HTTP transports; env vars and headers often contain tokens and are DPAPI-encrypted, left unchanged when editing leaves them blank; an optional "Usage Notes" injects into the system prompt so agents know each server's boundaries and recommended usage. Auto-connects on app start and after config save/start-stop (async in the background — slow or hung connections don't block startup); the list shows live connection status, tool counts and failure reasons; start/stop, edit and manual reconnect anytime; "Import JSON" accepts standard mcpServers format (compatible with common desktop clients) for bulk onboarding; tools mount onto 1:1 chat, group members, coordinator and delegated collaborators (not WeChat rounds) with server-name prefixes to avoid collisions; every call pops an approval card, and per-server allowances are grantable in "Tool Grants"
- **Web Access**: built-in `web_search` (AnySearch) and `fetch_webpage` (page text fetch) read-only tools, usable across 1:1/group chat and orchestrated collaboration; anonymous zero-config usage, with an AnySearch API Key in Settings for higher quota; all direct-egress Java requests (search/fetch, image generation, chat models, remote MCP, QQ-WeChat-ASR channels) go through the Settings "Network proxy" three-mode switch — direct / follow-system (default) / manual; applies immediately, intranet always direct; search/fetch activity streams live in the chat page with a "Web Activity" collapsible under the bubble
- **AI Operates Web Pages**
  - Drives the system-installed Edge/Chrome via Playwright (no browser downloads); 12 tools cover opening pages, clicking, filling inputs, selecting dropdowns, scrolling, screenshotting, back, refresh, listing & switching tabs, closing — pages needing login, clicks, pagination, forms or JS rendering are all handled; stuck pages can refresh-retry, and newly opened tabs are followed automatically
  - Content images inside page snapshots get auto numbering (with sizes); the AI can screenshot a specific image by number (auto-scrolled into view first), so image-heavy communities like Tieba don't need full-page screenshots
  - Built-in anti-detection (hides automation marks) and humanized throttling (random intervals); optional "Remember browser login state"
  - Opening a page pops an approval card (Allow once / Allow this session / Deny / Add domain to whitelist); the domain whitelist (subdomains included) in Settings opens whitelisted domains across all sessions without asking; http/https only, local/intranet blocked
  - Live activity in the chat page; the "Browse Activity" collapsible under the bubble keeps auto screenshot thumbnails (click to view in-app with wheel zoom and drag panning)
  - Settings toggle watch mode (default: a real browser window shows what the AI does, so it doesn't look stuck) vs headless mode (silent background)
- **Local Keyboard & Mouse**
  - Agents can directly operate this computer's keyboard & mouse, reaching desktop apps and system dialogs beyond the browser; every click/key/type pops an approval card by default, or you can enable session auto-allow in "Tool Grants" (a confirmation dialog spells out three things first: it takes over your keyboard/mouse focus, typing pastes via clipboard overwriting it, and full-screen screenshots can capture private content on screen)
  - Flow: full-screen screenshot first (auto-scaled to a tier the vision model won't recompress, resolution annotated) to estimate rough position → for small controls, grab an original-resolution zoomed crop of that region (two coordinate systems auto-converted) to pinpoint before clicking, hover-pause then press → an 1:1 zoomed verification crop around the landing point comes back (see at a glance whether the click hit, no full screenshot needed)
  - Screenshots are read-only and never pop cards; scheduled-task background rounds and WeChat rounds have no access
- **Background Tasks**: agents can detach long-running or resident commands (anything likely over ~30 seconds is cross-guided by the tool descriptions) to the background with `run_in_background`; even when an agent uses the ordinary synchronous terminal call, commands that run past 30 seconds are adopted into the background task system with their captured output instead of being killed as a timeout — it returns the task ID immediately without blocking the round; companion tools `read_background` (output tail), `stop_background` (stop) and `list_background` (list) are available to all agents (1:1 / group members / orchestrated collaboration); task output streams to a log file (`data/bgtasks/`, auto-compacted head+tail when oversized — open the file for the full log); when a task exits on its own the conversation is woken automatically and the agent reports the result with an output tail (merged into the next round when busy; manual stops never wake), and the end-of-task notice never enters the message flow; a task chip sits at the input box top-right corner (running count + pulsing dot; also in the task chat header) — click for the task list (description/status/duration/exit code) with per-row stop, stop-all and one-click open of the full log; finished tasks stay visible until you send your next message (10-minute fallback), running ones are unaffected; archiving/deleting/emptying a conversation stops its background tasks, and tasks still running at app restart are marked interrupted
- **Full Tool Visibility**: file read/write, terminal commands, image generation, skills, scheduled tasks and other tool calls show live "reading file / executing command…" tip bars; the "Tool Calls" collapsible under the bubble expands to per-call target details and outcomes — file/directory rows show only the file name and extension (hover for the full path; click opens with the system default handler), read_file rows append the line range actually read this call (e.g. 12-34) at the row end, and command/name entries show a summary; run-command entries are expandable cards — a one-line intent from the model plus an exit-code badge (red when non-zero) flush right, clicking reveals the complete command block and raw output (truncated, scroll-capped), collapsed by default; write/edit entries expand to a colored diff on row click (+/- line badge flush right, zero parts hidden; new files show as full additions); records persist with messages and are viewable in history; fully covered for 1:1 and group collaboration (coordinator & delegated members)
- **Controlled Operation Approval**
  - Before writing/modifying files, running commands, opening pages, keyboard/mouse, or MCP tools, a card asks (Allow once / Allow this session / Deny; opening pages also offers "Add to whitelist"); "Allow this session" batch-allows similar pending requests; cards show an mm:ss countdown (turning red in the last 10 seconds; on zero they are auto-denied)
  - **Smart Review**: the "Smart Review" switch at the top of the Tool Grants popover (per conversation, default off, coexists with group grants) — enabled, applications not auto-allowed are first adjudicated by the "Tool Approval Reviewer": relevant & low-risk ones are approved directly, suspicious/destructive ones denied (counted as denied), and uncertain ones still pop a card for you. The reviewer is a dedicated approval model independent of agents (no dialogue, no memory, no tools; visible in the "Built-in" contacts group, model pinnable); it defaults to the conversation's chat model (1:1 uses the chat agent's, groups the coordinator's; a pinned model wins) plus recent conversation context; order: domain whitelist > session grants > reviewer > card; approve/deny/escalate are logged (new "Smart Review" log type with reason & duration); the review process and verdict show as a tool-style collapsible — first line label & target, second line verdict badge (approve green / deny red / escalate orange) + reason + duration, persisted and viewable; scheduled-task background rounds also go through the reviewer (uncertain falls back to task-level auto-allow), and irreversible red lines (delete files/skills, task/MCP changes) are still flatly denied in background rounds
  - Low-frequency high-risk categories confirm once each: skill install/update/delete, scheduled task create/update/delete, file delete, and MCP server create/update/delete cards only offer "Allow once / Deny" with no session-level allowance; agents can manage MCP servers on your behalf via list/add/update/remove_mcp_server (the stdio card spells out the risk of running local commands)
  - The chat page "Session Grants" splits into "File Grants" and "Tool Grants" popovers: File Grants lists open paths with revoke; Tool Grants groups by "Files / Terminal / Web / Keyboard & mouse / Collaboration (plan approval) / MCP servers" with one switch per row (high-frequency work categories only; MCP pinned to the bottom — servers keep growing and shouldn't push other groups down) — on = auto-allow for this session without cards, off = cards again, effective immediately
  - Scheduled-task background rounds and the WeChat channel always refuse irreversible operations (delete files/skills, task/MCP changes) — no openings for permanent changes when nobody is watching

### External Channels

- **WeChat**
  - Scan via the sidebar phone icon to connect the WeChat iLink Bot, then chat with agents directly from phone WeChat
  - Messages land in real time in "微信ClawBot-xxxx" conversations (crayfish avatar, suffixed per contact, read-only on desktop)
  - Switch the handling agent anytime (a system note is inserted; prior dialogue is not inherited by the new handler) and reset conversations (old ones archive to history for viewing; contact bindings migrate seamlessly)
  - Images/files/videos and voice transcription are handled; replies stream live on desktop and push to WeChat segment by segment (paragraphs go out as they settle; collaboration summaries never dropped)
- **QQ Bot**
  - The sidebar QQ icon lets you bind the official QQ Open Platform bot by scanning (or fill appId/AppSecret manually); QQ friend DMs and group @-mentions both wake the agent
  - Desktop conversations show as "QQ · tail" / "QQ群 · tail" (penguin avatar); group bubbles show sender nickname and full fixed ID above (owner/admin badges), and your own messages align right
  - Security boundary: only the owner's (binder's) turns mount tools; other group members can chat but have zero tools (can't touch this computer); private/group response policies and allowlists are separately configurable
  - Local images in agent replies (within granted dirs) are auto-extracted and uploaded to QQ; handling agent, reply length and round timeout settings save instantly

### Scheduled Tasks & History

- **Scheduled Tasks**
  - The sidebar "Scheduled Tasks" page manages task conversations: once/daily/weekly/fixed-interval triggers, missed-run catch-up, run now, pause/resume and bulk operations
  - Two kinds: "Normal tasks" (the executor works alone) and "Collaboration tasks" (the lead spins up a task group; any agent can lead); deleting archives to history with one-click restore
  - In conversation, agents can also schedule, modify and delete tasks for you via `schedule_task` etc. (each with its own approval card)
- **Background Auto-Allow for Tasks**
  - When scheduled tasks fire in the background nobody answers approval cards, so task-level "background auto-allow" applies: file writes default-allow, commands & page opens default-deny (both switchable); irreversible operations (delete files/skills, task changes) are flatly denied, and allows/denies are logged
  - Manual runs in conversation are unaffected and still go through human approval; if a triggered round only talks without acting, a corrective retry round is appended automatically
- **History**
  - Deleted/dissolved/reset/new-session chats auto-archive into "History": grouped by date (collapsible, latest expanded by default), searchable, fully viewable, resumable or permanently deletable
  - Deleted scheduled tasks archive here in bulk (tagged "Scheduled Tasks"); reset/deleted WeChat conversations archive too (view-only; chat history not recoverable)
- **Chat Export**
  - Every message area — 1:1/group, tasks, history — exports to a Markdown file (conversation info, per-message content and task tags; attachments noted by path), via the system "Save As" dialog
  - List context menu and top-right "⋯" menu stay in sync, sorted by "non-destructive → data-updating → destructive" with destructive items in red

### UI & Experience

- **Multilingual UI**: Chinese / English one-click switch; all interface copy is i18n-wired, and agent reply language follows the UI language
- **Themes**: Follow system (default) / Dark / Light — in follow-system mode the app reskins live when the OS switches appearance, Windows custom title bar colors refresh in sync, choice remembered across restarts
- **Resizable left list panel**: on Messages, Contacts, Tasks, History, Skills, MCP and Models pages, drag the right edge of the left list panel to resize it (200–480px, always leaving at least 360px for the content area); the edge lights up while hovered/dragged, double-click restores the default 260px, and the width is remembered across pages and restarts while the content area adapts
- **Onboarding Tour**: first launch auto-plays a sidebar spotlight tour — a welcome card explains "configure model → create agent → start chatting", then spotlights Model, Contacts, Messages, Tasks and Settings one by one with one-line hints; watched or dismissed both count as seen (replayable in Settings → System); card colors follow the theme
- **Question Navigator & Music Dance**
  - In chat and history pages, a column of fine ticks hugs the scrollbar at the message area's right edge: one tick per "question I sent" — click to glide to that bubble; ticks covered by the viewport highlight
  - Hovering a tick opens a preview panel listing nearby questions; moving the mouse along the ticks or inside the panel scrolls the content wheel-style (panel pinned, content moves); the panel's wheel scrolls too; the gap between ticks and panel is invisibly bridged so slow mouse crossings don't dismiss it
  - Settings → System enables Music Dance: chat ticks bounce like a spectrum bar with the sound your computer is playing (Windows loopback capture, no microphone), with faint filler bars when questions are sparse; state survives restarts
- **Real-time Voice Transcription**: hold the microphone and watch words appear (iFlytek streaming dictation)

### System Management

- **File Management & Primary Workspace Migration**: Settings → Data & Workspace "Primary workspace" row's "Manage" opens the file management dialog — category breakdown of workspace disk usage (browser cache / computer cache / generated artifacts / agent files / QQ received / WeChat received / browser login state), sorted by size, all cleanable (login state is a one-click clean with reveal-in-folder; others support per-category checkboxes or by-time/by-file fine-grained cleanup), scans run in parallel with cached results shown instantly, plus direct "open workspace"; "Auto clean" checks daily and clears expired browser screenshots / computer screenshots / generated artifacts (agent files and QQ/WeChat received are work products, manual only); changing the primary workspace directory optionally migrates existing data — full move in the background with a live progress bar (dialog locked against misclicks), references rewritten afterwards (failed files keep pointing at the old location, never broken), cross-drive moves supported; legacy QQ/WeChat received dirs auto-move up to the workspace root
- **Runtime Logs**: Settings → "Data & Workspace" views key backend logs (types sorted by severity), filterable by type/time range; background-task interruptions and completions are recorded under a dedicated "Background task" type (with the full command and exit code, distinct from scheduled tasks); "Collection Settings" toggles capture and a type whitelist (unchecked types skip the DB), "Clean Logs" supports manual cleanup by type & range; logs auto-expire after 30 days
- **System Settings**: launch at login, dark/light theme, language; workspace files and granted dirs open with system defaults in one click
- **App Update**: every launch automatically checks GitHub Releases (silent on failure); a newly found version pops a global update dialog showing the release notes with two buttons — "Download page" opens the system browser for a manual install (dialog stays open), or "Update now" downloads the installer in app (immediate starting feedback, live progress bar, cancellable back to a retryable state, closing the dialog keeps the download running); once downloaded the dialog asks "quit the app and install now?" and only a confirmation hands over to the system installer — never auto-installs; with a pending update the sidebar settings entry and the About nav item show a red dot, with a red "New version" tag beside the version number (click to reopen the dialog); a failed download shows a red retry note in the dialog; update downloads follow the system proxy by default; the dialog wraps long paths and code, and release notes are baked into latest.yml by electron-builder at packaging time from build/release-notes.md (kept identical to the GitHub Release body; a release uploads the installer + latest.yml + delta blockmap together)

## Architecture

```
agent-team-desktop (this project, Electron shell)
├── main.js               Main process: launch/monitor backend, boot splash, single-instance lock, local access token, dual-platform self-drawn title bar and window buttons, system settings (theme / launch at login)
├── update-service.js     App update service: launch & manual checks against GitHub Releases, state pushes for the global dialog and settings page, in-app download and quit-to-install (shared by main and the self-test shell)
├── preload.js            Injects window.agentTeam into the renderer (apiBase + token, native file pickers, pathForFile drag resolution, clipboard image saving, shell openPath / showItemInFolder)
├── boot.html             Boot splash before the backend is ready
├── web/                  Vue 3 front-end source (git subtree; built output web/dist is not committed)
└── resources/            Backend & JRE artifacts (not committed; see "Artifact Sync" below)
    ├── server/           Backend fat jar (Spring Boot, SQLite by default)
    └── jre/              jlink-trimmed JRE (win/ and mac/ subdirectories; see scripts/build-jre.cmd and build-jre.sh)
```

## Run Modes

| Command | Mode | Behavior |
| --- | --- | --- |
| `npm start` | Desktop | Shows boot splash → picks a free port → spawns `java -jar resources/server/agent-team-server.jar` (SQLite, data in user dir) → health check `/api/user` → switches to the built-in front end; closing the window pops an in-app confirm (minimize to tray or exit) |
| `npm run dev` | Development | Loads only the Vite dev server `http://localhost:5173`, no backend; run `npm run dev:web` first (web/ dev server proxying to 8080) and start agent-team-server yourself (bare, no token check) |

### Data & Security

- **Data directory**: desktop-mode data lives in `%APPDATA%/agent-team-desktop/` (`data/agent_team.db` + `workspace/` + `token`), fully isolated from the app directory
- **Access token**: the main process generates a random token for the backend (`app.security.token`) and injects it into the front end; all API requests carry it, preventing other local processes or web pages from reading/writing the local API
- **Backup/Restore**: Settings → "Data & Workspace" exports backups (DB snapshot + `workspace/` copy to a chosen folder) and restores from backup (overwrites all data, then the app restarts automatically); the data directory can be opened directly

## Desktop Interactions

### Tray & Close Behavior

- The app lives in the system tray: left-click recalls the main window, right-click menu (show main window / quit)
- Clicking close (window buttons are self-drawn on both Windows and macOS) pops an in-app confirm: minimize to tray (backend keeps running) or quit (stops the backend); check "Don't ask again" to apply directly thereafter
- Settings → System → "When closing the window" changes it anytime (ask every time / minimize to tray / quit; shares the same preference as the confirm)
- External http(s) links (e.g. model consoles) and mailto/tel are handed to the OS; the in-window navigation guard allows only the app page itself, blocking relative paths, file: and unknown schemes so the app window can never be hijacked

### Custom Title Bar

- Both platforms hide the native title bar for a custom-drawn one
- Windows: the top-right min/max/close buttons and the title strip (icon + name + version) are all drawn by the front end — buttons have a standard 46×32 hit area, hover brightens, the close button turns red on hover, and the maximize icon switches to "restore" (driven by main-process state pushes); colors sync with theme switches
- macOS: `hiddenInset` hides the native bar; traffic lights (close/min/zoom) are custom-drawn in the sidebar, and areas like the top search bar are marked `drag-region`

### App Icon

- `build/icon.ico` / `build/icon.png` are the single source: rcedit embeds them into the exe; dev window/taskbar icons and the tray icon (packaged via extraResources into install-dir resources) all read from here
- Windows tray uses ico; macOS tray doesn't support ico and uses the same-source png (auto-scaled to menu bar size)
- To change the icon, replace `build/icon.png` and run `node scripts/build-icon.js` to regenerate the multi-size hi-res ico (already committed; no manual upkeep)

## Artifact Sync

`resources/` and `web/dist` are build artifacts and not committed. After cloning, sync first, then `npm start`:

```bash
# 1. Front-end build output (web/ subdirectory of this repo, Vue 3 + Vite)
npm --prefix web install
npm run build:web           # → web/dist

# 2. Backend jar
cd ../agent-team-server && ./mvnw -DskipTests package
cp target/agent-team-server-0.0.1-SNAPSHOT.jar ../agent-team-desktop/resources/server/agent-team-server.jar

# 3. Trim the bundled JRE (run on the target platform; jar prefers the source repo's build output, falls back to this repo's synced copy)
scripts\build-jre.cmd      # Windows → resources/jre/win
./scripts/build-jre.sh     # macOS   → resources/jre/mac

# 4. App icon (after replacing build/icon.png, regenerates multi-size hi-res build/icon.ico)
node scripts/build-icon.js
```

## Packaging & Distribution

Prerequisites: finish "Artifact Sync" and JRE trimming, then run on the target platform (Windows packages build on Windows only; mac packages on Mac only):

```bash
npm run dist         # Windows NSIS installer → dist/agent-team-desktop-setup-x.y.z.exe
npm run dist:dir     # Windows unpacked build → dist/win-unpacked/ (for packaged-mode debugging)
npm run dist:mac     # macOS dmg → dist/ (Mac only)
npm run dist:mac:dir # macOS unpacked .app → dist/mac-*/ (for packaged-mode debugging)
```

- The installer bundles a JRE — no Java needed on the target machine; extraResources packs only the target platform's JRE via the `${os}` macro (`resources/jre/win|mac/`), and `main.js` looks it up by the same-named directory at runtime
- macOS defaults to the current machine architecture (Apple Silicon or Intel); for both, use `npx electron-builder --mac --x64 --arm64`
- Neither platform is code-signed: Windows shows a SmartScreen prompt on first run; macOS needs right-click → "Open", or `xattr -cr /Applications/AgentTeam.app` to bypass Gatekeeper
- The electron-builder toolchain is configured with China mirrors (`.npmrc`)
- Runtime data lives uniformly in `%APPDATA%/agent-team-desktop/`, independent of install location; the single-instance lock focuses the existing window on repeated launches

### Requirements

- Node.js 20.19+ (for building the web/ front end and the Electron shell)
- JDK 21+ for building the JRE and backend jar; **running the packaged app needs no Java** (trimmed JRE bundled)
- The Electron binary is configured with China mirrors (`.npmrc`); `npm install` works out of the box
