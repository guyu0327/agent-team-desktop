/** English changelog (newest first, grouped by release version, entries by day). Chinese source: changelog.zh.ts — keep groups, dates & entry counts in sync.
 * The unreleased group (empty version) takes day entries during development; name it (version+date) on release and start a new one; v1.0.0-v1.0.9 history backfilled per GitHub release commit dates (v1.0.6 excepted: its tag was cut on draft day 11-11 at an old commit, mapped to publish date 11-24 by release-note feature matching) */
export const ENTRIES_EN: {
  version: string
  date: string
  entries: { date: string; items: string[] }[]
}[] = [
  {
    version: '',
    date: '',
    entries: [],
  },
  {
    version: 'v1.0.11',
    date: '2026-12-31',
    entries: [
      {
        date: '2026-12-31',
        items: [
          'App update experience: the update dialog no longer scrolls horizontally and wraps long paths and code; update notes now match the GitHub Release body instead of showing the dated changelog; downloads can be cancelled and return to a retryable state, the Update now button reacts immediately before the download starts, and update downloads follow the system proxy by default.',
          'Queued sending and immediate interjection: messages sent while an agent round is running now queue by default in a panel above the input box and are sent automatically one by one after the current round ends; multiple messages can be queued with three visible rows per scroll page. Each queued message has an edit button that removes it from the queue and restores it to the input box (keeping attachments and quotes), and a forward-arrow button that sends it immediately using the existing interjection flow (persisted and shown at once; after the current member finishes the reply in progress, the interjection becomes the new trigger); the input placeholder now says Enter queues.',
        ],
      },
      {
        date: '2026-12-30',
        items: [
          'Fixed Markdown image rendering: ![](local image path) is no longer broken into plain text or a broken image — path placeholder protection now skips Markdown image/link destination ranges so destinations are parsed by Markdown itself (local images still render inline via /api/fs/content); plain body paths only protect the actual path and keep brackets, quotes and trailing punctuation in place, no longer swallowing the closing parenthesis of image syntax.',
          'Tree model dropdown highlight narrowed: only the selected level-2 model row is highlighted (primary text + check); level-1 provider rows are no longer highlighted and show no check, only the expand arrow.',
          'Message path and link rendering gaps closed: raw body-path protection and clickable-link detection now share one classifier, and Markdown image/link destinations are swapped for ASCII placeholder tokens before rendering and restored after — fixing \\. being eaten by Markdown escaping, local image paths with spaces or parentheses, reference-style image definitions, file:// targets rendering as raw text, nested image-in-link destinations and :line/#L suffixes; raw file:// links and local Markdown links now render as clickable file links (image syntax pointing at a non-image file degrades to a file link), while relative links and unknown schemes no longer navigate the app window (the main process only allows the app page itself and hands http(s)/mailto/tel to the OS); also fixed Chinese punctuation or prose being swallowed into paths (D:\\a.txt，… / D:\\a.txt中), half paths cut at unquoted spaces, glob wildcards, single-segment drive files (D:/a.png) not being recognized, placeholder collisions with message text, paths right after a URL being swallowed, and Markdown link labels containing paths being broken.',
        ],
      },
      {
        date: '2026-12-29',
        items: [
          'Project skill visibility rule fix: project skill groups used to be generated from every conversation with a workspace (including archived/dissolved/reset groups), so groups lingered after a group was disbanded or its workspace changed, with no way to remove them. Groups now follow only active (non-archived) groups whose workspace directory actually exists: disbanding/resetting/changing the workspace hides the old group (skill files on disk are kept), and re-binding the same workspace later brings the group and its skills back; resetting a group chat now also keeps its workspace.',
          'Tree-style model dropdown: model selection in agent edit, one-sentence generation and built-in roles now uses a single tree dropdown — the panel shows providers (level 1) and their models (level 2) in one tree; providers expand/collapse, clicking a model completes selection, and the field displays "provider - model". Agents gain a model field (V49 migration), built-in roles store provider + model (legacy values compatible), auto-fill accepts a model, and model labels across the app show "provider - model".',
        ],
      },
      {
        date: '2026-12-28',
        items: [
          'Resume approved plans after interruption: a plan approval used to be in-memory state for the current turn only, so after a mid-run interruption (app exit, model error, etc.) “Continue” prompted the model to submit a brand new plan and ignored the approved plan, the created project group and the task list. Plans are now persisted (new conversation_plans table with pending / approved / cancelled / superseded / completed states) and bound to the turn. “Continue” now decides deterministically: when an approved plan from the interrupted turn is still valid (and its project group still exists), the original plan is resumed — no new plan card, plan gates pass automatically, the original project group is restored as the collaboration target, and the continue prompt carries the approved plan text, current todo progress and pre-interruption tool journal, instructing the model not to resubmit a plan; when there is no approved plan or the plan is no longer valid, the normal plan confirmation flow still applies. The interruption banner gains a “Replan” action (confirms, then supersedes the old plan and submits a new one for the new task) while the primary button remains “Continue” with an approved-plan summary beside it; sending a new message starts a fresh turn and supersedes any leftover plan.',
          'Context meter segment inflation fix: when the provider-measured total exceeded the estimate, the system prompt, tool definitions and conversation segments were scaled proportionally to match the measured total, so as the conversation grew the "system prompt" and "tool definitions" values grew with it (e.g. a 100k+ token conversation showed tool definitions at 70k+). Fixed segments now use their own estimates directly and the difference between the measured total and the estimate is absorbed by the compressible conversation segment (the three segments still sum to the measured total), restoring normal meter display.',
          'Round duration and per-reply caps removed: as AI capability improves, long tasks should no longer be cut off by fixed durations — the Settings section is now “Idle timeout” only, keeping the idle timeout (abort when the event gap exceeds it with no tool running) to prevent indefinite hangs; the round-duration watchdog, fixed orchestration/member round caps and free-discussion total-duration cap are all removed, leaving only the framework-level safety cap per single tool call (regular tools still have a 5-minute stall cap); legacy round-duration/per-reply fields in saved settings are ignored automatically, no reset needed.',
        ],
      },
      {
        date: '2026-12-25',
        items: [
          'Fix smart review missing ask_user answers: the tool approval reviewer built its requirement context from chat text messages only, while ask_user question→answer pairs are intentionally not persisted as normal messages — a clarification the user just made in a question card (for example switching to Java after learning no C compiler is installed) was invisible to the reviewer, which kept denying Java writes against the earlier C-language request. The reviewer context now carries an ask_user clarification block: in-flight answers are read immediately from an in-memory recent-digest cache (visible before the message is finalized), finished turns are backfilled from toolActivity ask_user entries, merged, deduplicated and capped to the latest 8; the reviewer prompt is updated too: the user\'s latest explicit answer overrides earlier original requirements, user answers override orchestrator proxy answers on conflict, prior denials are not a reason to deny, apparent mismatches must first be checked against clarifications, and unresolved cases should be judged uncertain for the user rather than denied; answered questions are also logged to the run log for audit',
          'Interrupted-turn recovery and continue: when an app crash, kill, or restart leaves a turn unfinished, previously you only saw half the output or an empty placeholder — turns now persist lifecycle state and a tool execution journal (running / waiting_approval / interrupted / completed / stopped / failed, with tool name, arguments, approval decision, end state and error text); on startup any unfinished turn is marked interrupted, and the top banner of the chat and task chat pages lists the tools executed before the interruption with a Continue button; clicking it creates a hidden continuation message (carrying the unfinished tool records and guidance) and starts a new turn, while the system continuation text stays out of the visible message flow and history',
          'Task list and progress: agents can maintain the current task list with update_todo (text, status pending/in_progress/done, owner), and a collapsible task bar now sits above the input area on the chat page, task chat page and history detail showing completion progress, status icons and owner chips; it is collapsed by default, auto-collapses when everything is done, and its trash button manually clears the list; for team collaboration the list is shown only on the project group side and not in the 1:1 conversation that initiated it (the list migrates into the project group on team creation and the origin side is cleared), while personal tasks keep the list in the origin conversation; when plan confirmation is enabled and the plan is not yet approved, creating or editing the list is blocked so progress never appears before approval',
          'Long-term memory retrieval upgrade and governance: memory injection changed from dumping everything to pinned entries in full plus a relevant Top-K within a 4000-character budget — adds a SQLite FTS5 trigram full-text index (long Chinese keywords queried via sliding three-character windows) and pinned/importance/last_used_at/hit_count/expires_at/source_conversation_id/updated_at fields; entries are retrieved against the current conversation with hit counts accumulated, expired memories filtered out and lazily cleaned, and pinned entries protected during trimming; new update_memory and forget_memory governance tools (low-frequency high-risk standalone approval cards, excluded from smart review, added to the retired red-line config); the Memory Data modal supports search, pin stars, importance selection and metadata badges for hits/expiry',
          'Document attachment parsing and preview: uploaded PDF, DOCX, XLSX, PPTX, CSV, TXT and Markdown attachments are parsed automatically and cached by SHA-256 in the workspace attachments directory so repeated use skips re-parsing; PDF extracts text per page with page markers and detects scanned documents (turning selected pages into images for vision models), DOCX extracts paragraphs and tables, XLSX extracts cells per worksheet, PPTX extracts text per slide; a new read_attachment tool reads on demand by path/page/keyword/character limit (confined to authorized roots), and the bubble attachment chip opens an in-app preview dialog (text formats show the extracted content, PDF is page-browsable, other types can open the original file)',
          'Lifecycle hooks: local command hooks can be configured in the global ~/.agents/hooks.json or a conversation project workspace .agents/hooks.json (event / matcher / command / timeoutMs) covering preToolUse, postToolUse, toolError, sessionStart, sessionEnd and preCompact; commands receive a JSON event payload on stdin (event, conversation, agent, tool name, call ID, arguments/result, workspace root) with the workspace root as cwd; exit code 0 allows, 2 blocks (for preToolUse the original tool does not run and stderr text is returned to the model as the reason; for preCompact the round context compression is skipped), other exit codes are only logged without blocking, and timeouts kill the process tree; a project hook file triggers a Confirm project hook trust card on first load or when its contents change (low-frequency standalone card, no session-level grant, excluded from smart review, project hooks always skipped in background rounds) — allowing remembers the file SHA-256 and denying suppresses it for the rest of the run; the run log adds a Hook log type recording command, exit code, duration and full stdout/stderr',
          'Custom slash commands: Markdown command templates can live in global ~/.agents/commands/ and the current conversation project workspace .agents/commands/ (frontmatter supports name/description/argument-hint; the body is a prompt template), with project commands overriding global ones of the same name; typing / at the start of the chat input pops a candidate palette showing command names and descriptions (arrow keys to move, Enter to fill, Esc to dismiss, mouse click to pick); choosing inserts /name  and sending expands $ARGUMENTS and $1..$9 placeholders in the template (with arguments appended at the end when no placeholder exists), falling back to plain text when parsing fails or no command matches',
          'Automated evaluation harness: adds a scripted fake model server and an isolated evaluation environment (temporary database, workspace, background-task directory, install directory, hooks directory and fixed test token) driving the real SSE/HTTP path across tool approval, smart review, ask-user cards, all-talk-no-action review, context compression, background and scheduled tasks, orchestrated collaboration and team membership validation, interrupted-turn recovery, task lists, long-term memory, document parsing, hooks and custom commands — 38 end-to-end scenarios run under ./mvnw test'
        ],
      },
      {
        date: '2026-12-24',
        items: [
          'Precise line-range file reading: reading a file used to start from the top, return bare text without line numbers, and leave long files both incomplete and impossible to target by line — read_file now returns numbered cat -n output (each line "absolute line number→content"), with offset switched to a 1-based start line and limit as the line count (default and per-call cap 2000), so any line range can be read; single lines over 2000 characters are truncated with their original length marked, total output is capped at 100000 characters (so one read cannot blow up the context), and a truncated result ends with "Showing lines a-b of total. Use offset=… to read more." for easy continuation; strict UTF-8 streaming line-by-line reading (never loading the whole file into memory), with images guiding to view_image and binaries/directories/out-of-sandbox paths returning explicit errors plus next-step advice; results come back as plain text (no longer re-serialized to JSON by the framework, which escaped newlines); action discipline and the tool description now cross-guide "locate line numbers with grep_files first, then read only the relevant lines with offset/limit; do not include the line-number prefix in edit_file\'s old_string"',
          'Compact file entries in tool calls: file and directory rows in the "Tool Calls" collapsible under a bubble no longer show a full absolute path (long paths blew out the row and made the file name hard to find) — they show just the file name and extension, with the full path on hover and click-to-open via the system default handler unchanged; read_file rows append the line range actually read this call (e.g. 12-34) at the row end, while failed rows and older records omit it',
          'Resizable left list panel: the left list panel was fixed-width on Messages, Contacts, Tasks, History, Skills, MCP and Models pages, leaving long names cramped when narrow and stealing chat space when wide — drag its right edge to resize (200–480px, always leaving at least 360px for the adaptive content area), with a themed edge line lighting up on hover/drag; double-click the edge to restore the default 260px; the width is remembered across pages and restarts',
          'Background-return freeze fix: with Music Dance enabled, coming back to the app after it sat in the background could freeze the window for a few seconds on the first click that resumes the dance — once the system cut the loopback audio track, restarting re-enumerated screen sources, which synchronously blocks the Electron main process for about 2 seconds and queues up clicks, keyboard input, window buttons and tray actions. Windows now skips source enumeration and returns a synthetic screen source just to open the system loopback capture (the renderer only keeps the audio for the spectrum and stops the video track immediately on receipt); the post-startup source prewarm is removed as well, so resuming Music Dance after returning from the background no longer blocks the main process',
          'Settings Music Dance switch wrongly shown off: leaving the Messages page pauses audio capture to save resources, but the Settings switch was bound to the capture state itself, so opening Settings on a non-message page (Contacts, Tasks, etc.) showed it off even though the enabled preference was still on, and it only appeared on again after re-entering a conversation — the switch now binds to the saved preference instead and stays correctly on from any page; turning it off still stops capture immediately and clears the preference, and turning it on resumes automatically when entering a conversation',
          'Model API URL compatibility: some providers expose subscription-plan chat endpoints with multi-level prefixes whose path does not end in a version segment (e.g. …/v2/tokenplan/personal); the old resolver guessed the version prefix from whether the URL ended in /vN, producing …/personal/v1/chat/completions and a 404, while model-list discovery truncated the path at the last /vN and queried the wrong place. A single URL resolver now drives chat calls, connection tests and model-list fetching: OpenAI-compatible root domains get /v1/chat/completions, any non-root prefix (version segment, business prefix, multi-level path) gets /chat/completions appended, and a pasted full /chat/completions URL is preserved exactly; Anthropic-compatible URLs keep any business prefix and strip duplicate trailing /v1 or /v1/messages, and Gemini strips a trailing /v1beta or a pasted full model endpoint. Model lists derive from the same normalized prefix (root OpenAI gets /v1/models, non-root paths get /models, Anthropic gets /v1/models, Gemini gets /v1beta/models). Custom models add a Model list URL field (auto-derived and filled after entering the API URL, editable to a full URL) and an advanced Chat endpoint path override for OpenAI-compatible models (relative path or full URL, saved with the preset) for the rare nonstandard endpoint, and URL placeholders now use generic domains',
        ],
      },
      {
        date: '2026-12-21',
        items: [
          'Long-command discipline fix: Fixed agents running long tasks (full-disk scans, bulk copies, installs, downloads) with a synchronous terminal command, blocking the round for 5 minutes until the watchdog killed it as a failure — investigation found the action-discipline clause "run possibly-blocking commands synchronously with a generous timeout" (written before background tasks existed) contradicted the tool-description guidance "prefer run_in_background beyond ~30 seconds", and the model obeyed the stronger, wrong one; the discipline now reads "always start long commands with run_in_background, treat any scan/traversal/install of uncertain duration as long, reserve execute for commands that return quickly" — verified with the same model: asked to ping 300 packets, it started a background task immediately, the round ended normally right away, and the agent will report automatically when the task finishes',
          'execute auto-converts 30s+ commands to background: a synchronous terminal command still running past 30 seconds is no longer force-killed as a timeout — it moves into the background task system together with its already-captured output (returning a task id, with the usual automatic wake-up report on exit), capping the synchronous wait at 30 seconds so a single command can no longer occupy the round for 4–5 minutes; the timeout parameter can only shorten the wait (fail fast), not extend it. Built on the framework sandbox extension point (AbstractSandboxFilesystem) with output format identical to the old execute; the execute and run_in_background tool descriptions now document the new behavior. Verified live: a 90-second ping auto-converted at second 31, the round wrapped up normally in 37 seconds (no polling), and when the task finished the wake-up round reported the packet-loss summary within 2 seconds',
          'Background-task output-tail mojibake fix: wake-up messages and read_background tails always decoded the log file as UTF-8, but the file holds the process\'s raw bytes (GBK on Chinese Windows), so any Chinese output turned to mojibake (models could only make sense of the numbers) — the tail is now decoded with native.encoding, the same source as terminal output',
          'Streamed replies no longer lost on failure: thinking and body text already streamed in a round could vanish when it errored out — the placeholder message was only backfilled at segment close, so a process crash / power loss / kill (e.g. restarting the installed app) left permanently empty rows; the client-disconnect path skipped the whole wrap-up; and a failed delegated-member round outright overwrote streamed text with the error message. Fixed on three fronts: streaming output is now persisted incrementally with 2-second throttling (an unexpected death loses at most the last second or two of tail, while normal and error wrap-ups still write the final content as before); the disconnect path persists before rethrowing (body + thinking + activity all kept); a failed member round now keeps already-streamed content the same way a manual stop does (bubble closes out normally) with the error reported as a separate message instead of overwriting it; the segment placeholder reference is also attached before reply_start is sent, so a failed send no longer strands an orphan empty row that can never be backfilled',
          'Link display fix: web URLs with multi-segment paths (direct image links and the like) rendered as one long, badly wrapped string — the in-text path detection mistook the path segment of "https://host/a/b" for a POSIX absolute path and carved it out, leaving only the "https:" prefix and the query string scattered through the text, and clicking it tried to open a local path that could never exist. URLs are now lifted out as whole ranges before path detection and nothing inside them counts as a local path any more (covering query values like ?redirect=/a/b and the path parts of file/ftp links, so links are never cut in half), and the full URL goes to link detection as a real clickable link (opening in the system browser); bare URLs longer than 64 characters render compacted as "host/…/tail" with the full address in the hover tooltip while click behavior stays unchanged, and both labeled "[text](url)" links and short URLs are untouched. Also closes two "half-recognition" gaps in path detection: Windows paths with spaces now link end to end in their quoted form (e.g. "C:\\Program Files\\x.exe", while the unquoted form stays unlinked rather than producing a fake half path), and UNC network paths (\\server\\share\\file, three segments minimum) are recognized; link wrapping also switched from "break even when it fits" to breaking only when a line genuinely cannot hold the link',
        ],
      },
    ],
  },
  {
    version: 'v1.0.10',
    date: '2026-12-18',
    entries: [
      {
        date: '2026-12-18',
        items: [
          'About page: added a User Guide entry and removed the blog link: a "User Guide" row now sits below "Source", opening the GitHub Pages manual site in the browser (published from the repo docs/ directory; takes effect once Pages is enabled); the previous "Blog" (CSDN project intro) entry was removed; the version row button now shares the padding of the two rows below, fixing the version number sitting 6px left of the icon column with a shorter row (root cause: the global button reset never cleared the browser default padding)',
          'List empty states split from fruitless searches: "the list has nothing in it" and "the search matched nothing" are two different situations, but they shared one line of copy (an empty contacts list read "No matching agents", a fruitless task search showed the "click New Task" guidance, and "No matching skills" was shown even when the skill list was truly empty) — every list page now splits them: a truly empty list reads "No ×× yet" with a dimmer creation hint below (contacts/skills/models point to the new-entry row above, MCP to "Add server", tasks to "New Task" at the top right, history explains archived conversations appear here), while a fruitless search only reads "No matching ××"; the skills project view previously showed nothing at all on a fruitless search, now fixed too; all empty states share one style (12px grey title, 11px dimmer hint line), and the model/skill picker dialogs follow the same rules',
          'MCP page search crash fix: searching rendered a blank page — some remote MCP servers have no local command field (command is null), so the search filter crashed calling toLowerCase on it; the filter now null-safes the fields and remote servers take part in searches by name and URL as expected',
          'Message-page empty-state guidance: an empty conversation list now reads "No conversations yet" instead of "No matching conversations", with a hint below — "Go to Contacts to pick an agent and start chatting" — where "Go to Contacts" is a clickable link straight to the contacts page; a fruitless search keeps the old "No matching conversations" copy',
          'Groups auto-dissolve when members run short, with notice: after deleting a group member, groups left with fewer than 2 members (empty included) no longer linger — the whole group dissolves automatically (chat history included); the delete confirm dialog lists the groups that will dissolve ("group chat(s) \\"X\\" will be dissolved due to insufficient members (including history)") up front, and a toast after deletion tells you which groups went with it; groups with 2+ members left are kept as usual, with the deleted member\'s tile simply removed from the group avatar',
          '"Unknown agent" renamed "Deleted agent": the sender fallback for deleted agents\' historical messages in group bubbles, history details and task chats now matches the wording already used by the single-chat sidebar and channel cards — it states the cause (this agent has been deleted) instead of a cryptic "unknown"',
          'Agent cloning in contacts: the agent context menu gains "Clone" under "Edit" — copies everything but the id (avatar, group, description, model & image presets, system prompt, temperature, reply length range, skill bindings) with only the name changed to "original-克隆" (clone), a toast confirms completion, and it goes through the same persistence path as the edit form; the clone is sorted right below its original (the backend returns the list by creation time so clones naturally land at the tail, hard to find — a local clone→original anchor hint re-inserts each clone after its original whenever the list loads, and it survives restarts)',
          'Free-discussion speaker-selection failure fallback and notice: fixes free discussions occasionally ending a round without anyone being picked — when the moderator model call fails (gateway hiccups, upstream cooldown and other transient faults) it used to silently end the whole discussion; now an in-conversation system note tells you "moderator selection failed (model temporarily unavailable), so X was auto-assigned to continue the discussion" and the least-recently-speaking member is picked as a fallback, keeping the discussion alive until the moderator recovers; likewise an "END" verdict before anyone has spoken is treated as a misjudgment and overridden to force a first speaker, guaranteeing every free-discussion round gets at least one reply (once people have spoken, an END verdict still works as before)',
          'Agent-deletion impact warning: before deleting an agent its existing single chats and groups are counted, and when any exist the confirm dialog lists them ("still has N single chat(s), M group chat(s)") with the consequences spelled out (single chats including history are permanently deleted; the agent is removed from groups); with no existing conversations the original generic confirmation stays; a backend usage endpoint powers the check, and a failed query silently falls back to the generic copy so the deletion flow is never blocked',
          'Avatar colors are pinned at creation: agents without a custom color now materialize the palette color hashed from their creation-time name into the avatar field (its color segment) at creation (clones included), so later renames no longer participate in color derivation; existing auto-colored agents migrate in one pass when the agent list loads, writing back their currently displayed color (visually identical — it just stops being recomputed), and any failed write is retried on the next load; "Edit color" still works anytime and propagates live everywhere as before',
          'History avatars now key their background to agent identity: fixes archived-conversation avatar colors shifting whenever the AI auto-names or regenerates a title, or a group is renamed — avatars without a custom color hash their display name into the palette, and history rows display the conversation title (mutable) while the message-list sidebar shows the agent name (stable), so the same agent could show mismatched colors in the two places; list rows now hash a stable identity key (single chats and task archives use the agent name, falling back to the conversation\'s agentId after deletion, groups use the conversation id) while titles remain display-only, keeping history permanently in sync with the sidebar; custom colors keep top priority and still propagate live everywhere after editing',
          'Custom-drawn window control buttons on Windows: the minimize/maximize/close trio at the titlebar top-right are now drawn by the app itself (previously system-drawn with fixed colors that could not follow the theme) — standard 46×32 hit targets, a subtle hover highlight, the close button hovers Windows red, and glyphs and tooltips follow the light/dark theme; the maximize icon switches to the double-square "restore" glyph while maximized (driven by main-process state pushes); closing still goes through the in-app confirm flow and the "when closing" preference, and double-click-to-maximize and drag-to-move are unchanged; the macOS traffic lights and the Linux native bar are unaffected',
        ],
      },
      {
        date: '2026-12-17',
        items: [
          'In-app update check: every launch runs one automatic check (silent when offline or network-restricted), and a newly found version pops a global update dialog showing the release notes with two buttons: "Download page" opens the system browser for a manual download while the dialog stays open (the manual path is always available), and "Update now" downloads the installer in app (progress bar and percentage; close the dialog anytime and the download continues in the background); a finished download never auto-installs — the dialog asks "The update package is ready — quit the app and install now?" and only a confirmation hands over to the system installer; "Later" keeps the app running and the install stays reachable from the settings entry; the standalone update section in settings is gone, folded into the About version row — with a pending update the settings entry in the sidebar and the About nav item show a red dot, a red "New version" tag appears beside the version number (click to reopen the update dialog; state lives in the main process so reopening loses nothing); a failed download shows a red note in the dialog with retry; the update source supports an environment variable pointing to a local server for joint debugging (a release must upload the installer + latest.yml + delta blockmap together)',
          'Release notes ride with each release: the notes shown in the update dialog are written into latest.yml by electron-builder at packaging time, read from the conventional build/release-notes.md (a new script, scripts/update-release-notes.mjs, generates that file from the Chinese changelog); at runtime latest.yml wins, falling back to aggregated GitHub Releases notes when missing; with no notes the dialog shows a placeholder',
          'Two-track version fusion: the UI and title bar now show the major version (the semver from package.json — the identity shared with the installer, GitHub Releases and update checks, injected into the frontend at build time), while the dev version folds into the changelog — restructured into two levels, release groups containing per-day dev entries, with the v1.0.0-v1.0.9 history backfilled into per-version groups by GitHub release commit dates; during development entries land in an "in development" group which gets named as the next major version wholesale on release; scripts/update-release-notes.mjs now aggregates every day entry of the release group into latest.yml, so the in-app update dialog shows all dev iterations accumulated in that version',
          'All-talk-no-action self-review fully logged: verdicts are logged in every outcome — passes log the judge reason, empty returns and missing structured data log too, so a shirking judge model can be traced from run logs',
          'Run logs now tell the task story: coordination start/end used to log bare "task started / task ended" lines with no hint of who worked, how long it took or how it finished — the start line now names the agent, and the end line adds the elapsed time and how things wrapped up (completed / stopped by user / overall-limit terminated / failed); the group-side "team collaboration start/end" lines get the same treatment',
          '"Show earlier messages" in the chat window: the message area loads only the latest 50 messages, so in long conversations nothing before that was reachable — a "Show earlier messages" button at the top of the message list now pages backwards via the before cursor (50 at a time), prepending with the viewport anchored so the messages you are reading stay put; the button hides itself once everything is loaded, and the task chat view gets the same treatment',
          'Native calendar popup follows the theme: the datetime picker popup now has its colors pinned per UI theme via the CSS color-scheme property (it used to follow the OS and stayed white under a dark UI on a light-mode system), taking effect on the custom time range in run logs and the date fields in the scheduled-task form alike',
        ],
      },
      {
        date: '2026-12-16',
        items: [
          'Group workspace: when creating a group chat you can optionally designate a dedicated workspace directory — the relative-path base and primary sandbox root of file tools and shell commands inside the group switch to that directory (the global main workspace and whitelist remain accessible by absolute path), and the file-tool prompt states the actual root per conversation; the group menu gains a "Workspace" manager — shows the current directory, lets you change it (system folder picker) and clear it (unlinks only, no files deleted, falling back to the global main workspace); name linking: an unnamed group takes the directory name at creation, groups not manually renamed follow the directory name when the workspace changes (manually renamed ones keep the user\'s naming), and AI auto-naming yields for groups with a workspace; forked groups inherit the source group\'s workspace',
          'Workspace instruction file: AGENTS.md in the conversation workspace root is injected into every turn as project collaboration instructions (shared by single chat, group members and delegated members on the orchestration path, with the orchestrator switching dynamically to the current collaboration target); conversations without a workspace read it from the global main workspace root; re-read every turn with no caching so edits apply instantly, over-long files are truncated head-first (original length logged), and the user\'s latest explicit request always takes precedence',
          'Workspace-level skills: skills under .agents/skills in the conversation workspace root automatically apply to all members of that conversation (zero configuration, mount details logged), same-name skills (frontmatter name) rank highest and shadow the .agents and vendor-directory global copies — project-specific skills work as soon as they are placed in the workspace; usage scope follows the same logic as global skills: switch on (default) = every member, switch off = effective for the selected members only — someone picked means it works, nobody picked means it doesn\'t, no enable/disable concept; the install-skill tool supports target=workspace to install a skill directly into the current conversation\'s workspace (enabled for all members by default), and the list-skills tool appends the workspace skill inventory annotated with whether each works for the asking agent; the file-tool prompt now guides agents that dropping a skill folder into the workspace\'s .agents/skills makes it a workspace skill (available next turn)',
          'Skills page global/project toggle: the skills page gains a "Global skills / Project skills" switch at the top (remembers the last choice) — the global view keeps the original flat list (source badges mark each skill\'s location); the project view groups by project workspace, one group per directory bound by group chats (header shows the directory name with the count chip beside it, a full-path subline and a hover hint of bound chats, and a "+" at the row end as the "Install from global library" entrance: a dialog with batch selection where skills already in the workspace are disabled and marked, with count and list refreshing right after install), listing skills under that workspace\'s .agents/skills; the detail page\'s "Usage scope" matches the global skill page (switch = all members, and once off, picking member chips makes it effective for them), and edit/delete operate on workspace skill files in place via workspace-encoded IDs; workspaces without skills show a placement hint, and search filters across both views',
          'Skill source labels now show the directory name: source badges and the detail "Source" field display the actual directory (.agents / .claude / .cursor / .gemini / .dsh) instead of internal naming like "canonical"',
          'Fixed Windows path rendering in message bodies: separators like \\. inside paths are no longer swallowed by Markdown escaping (D:\\ws\\.agents\\skills previously displayed as D:\\ws.agents\\skills with the link pointing to the wrong place) — paths are extracted verbatim before rendering and restored afterward, so emphasis, references and other Markdown rules never rewrite path text anymore; bracket-wrapped paths now end at the matching closing bracket without swallowing the prose after "）"; quote-wrapped and trailing punctuation still follow the original trimming rules, and paths inside code spans keep their code styling untouched',
        ],
      },
      {
        date: '2026-12-15',
        items: [
          'Per-conversation model & effort switching: the 1:1 chat input gains a model switcher — pick any model from the preset list or adjust the reasoning effort level (five levels, default = follow the preset); it applies from the very next round, the choice persists across restarts, and a picked model that is deleted or removed from the list falls back to the preset default automatically; effort rows dim based on model facts — unrecognized models and non-reasoning models dim the whole column, unsupported levels dim row by row (hover explains why; still selectable, the server clamps as a safety net)',
          'Reasoning-effort detection backed by the models.dev catalog: a slimmed snapshot of official first-party model capabilities ships with the app and auto-refreshes asynchronously on a 7-day TTL after startup — the fetch is bounded by a hard 60-second deadline (the JDK request timeout in practice only covers until response headers; a stalled body phase hangs forever), guarded by a CAS against concurrent refreshes, and failures silently keep the old data; the runtime snapshot lands in the user data dir with the built-in snapshot as a two-layer fallback; capability lookup prefers the catalog (exact match + suffix-stripping derived keys, so date-stamped variants hit), falling back to regex-based generation inference; Gemini 3/4 generations adapt via thinkingLevel levels (2.5 still uses thinkingBudget); the catalog now also carries context/max-output token limits, input modalities, tool-call, temperature annotations, release dates and official pricing (per million tokens, USD) — merge rules: limits take the max, modalities take the union, tool-call true wins, temperature false wins (hard constraint), release date takes the latest (pricing follows the latest-dated variant)',
          'Model specs library UI: the models page gains a "Model specs" entry at the bottom (icon redrawn after models.dev\'s M mark, no longer clashing with the nav icon); clicking opens the library directly in the models page right content area (no more popover) — entries render as a table with full Chinese/English column headers: model ID, reasoning levels (collapsed to an "N levels" pill, click to open a popover with the exact levels), context, max output, input modalities (an "N types" pill counting text, click to open a popover with the exact list), tool calls, temperature annotation (red cross = officially false), thinking budget, price (input/output per million tokens, USD), release date — sorted by release date descending by default (missing dates last); filterable by id with "Refresh now" and "Reset" for instant intervention (data from models.dev, clickable); provider console links fold into a collapsible section at the page bottom; the Settings modal "Model specs" page is removed accordingly',
          'Catalog facts drive outbound parameters: models officially marked as not accepting temperature (false) no longer receive the user temperature (official hard constraint — sending it means a 400 or it is silently ignored); the official max output lifts the framework default of 4096 (capped uniformly at 128K to keep exotic large values from tripping strict gateways; the Anthropic thinking branch takes the smaller of budget and raise, with a floor of "thinking budget + 1K" against official constraint conflicts); vision gating — models officially annotated as text-only automatically have image vision blocks stripped from the injection (the text annotations on attachments stay, and the model can still read them on demand via the view_image tool; models with no official modality data or absent from the catalog keep the old behavior and images flow as before), with the indicator bar and the actual injection sharing one stripping standard',
          'Compression budget auto-adapts to the model: the compression budget permanently takes the smaller of the user setting and the conversation model\'s official context window — with the user at 200K and a 1M model it triggers at 90% of 200K; a smaller-window model (e.g. 128K) triggers at 90% of the window, compacting earlier to avoid overflow; models not in the catalog trigger at the user value; the context indicator, compression trigger and retained-segment split all share one effective value, with no divergent standards',
          'Gateway-prefixed catalog lookup: when preset model lists carry gateway routing prefixes (e.g. gateway/deepseek-flash) the first segment is stripped before the catalog lookup (suffix cascade unchanged); the tolerant-vendor family check reads the tail after the prefix as well, so the conversation switcher grants all five levels to unrecognized tolerant families, aligned with the outbound passthrough; also fixes per-conversation model & effort picks having no effect on the orchestration path (the 1:1 main reply always goes through orchestration)',
        ],
      },
      {
        date: '2026-12-14',
        items: [
          'Preset model list redesign: one preset = one provider connection + an ordered model list — fetch available models from the provider API in one click (adapted per protocol for the three chat flavors: OpenAI-compatible / Anthropic / Gemini), with manual add/remove and drag-to-reorder; the default calling model changes from "list position convention" to an explicit pick (falls back to the first entry when unset); old data migrates automatically (V38/V39); the edit form and detail page are redesigned to match',
          'Task unread badge & list context menu: the sidebar "Scheduled tasks" nav gains an unread badge (task conversations live outside the message list; a dedicated poll now lights up finished results, capped at 99+); the message list context menu aligns with the chat page "⋯" menu (pin / read-unread / rename / new conversation / export / delete) and adds "Mark unread" — the server rewinds lastReadAt to produce an unread count, cleared again on open',
          'Path-link false positive fix in messages: slash sequences like dates 2026/12/11 and ratios no longer get misdetected as file paths; Chinese directory paths are no longer truncated into broken fragments that fail on click (better plain text than a dead link)',
        ],
      },
    ],
  },
  {
    version: 'v1.0.9',
    date: '2026-12-11',
    entries: [
      {
        date: '2026-12-11',
        items: [
          'Duplicate scheduled-task firing fix: the trailing reschedule after a due-time trigger reused the stale pre-trigger snapshot (the one tail the re-read hardening missed), computing delay=0 and refiring immediately — the busy deferral then overwrote the correct next schedule with +1 minute, turning a daily task into per-minute reruns with endless deferrals (the run log filled with "conversation busy, deferred" lines); the trailing path now re-reads the latest row and reschedules with the schedule advanced inside the trigger transaction',
          'Round limits generalized + idle watchdog: the old "Collaboration limits" setting is renamed "Round limits" and now covers every reply round — collaboration, 1:1 and group chats alike; the round duration cap (default 60 min) counts from round entry, so a hang in setup phases like tool registration or agent building also gets wound down on time (the watchdog cancels in-flight calls and dismisses approval/ask/plan-confirm cards, labeled distinctly from user-initiated stops); a new "Idle timeout" (default 5 min, range 1-60) aborts the round when the event gap exceeds the cap with no tool running — a silent model/gateway/transport hang no longer burns the whole duration; long commands, ask_user, approval and plan-confirmation waits are in-progress tool calls and never count as idle; the per-reply cap (default 5 min) also counts from entry and gains the same idle detection; Settings gains an idle input',

        ],
      },
      {
        date: '2026-12-10',
        items: [
          'Background tasks: a new run_in_background tool detaches long-running or resident commands to the background — it returns the task ID immediately without blocking the round, and output streams to a log file (auto-compacted head+tail when oversized, throttled reads mid-run); three companion tools read_background / stop_background / list_background cover tail reading, stopping and listing; when a task exits on its own the original conversation is woken automatically so the agent reports the result with an output tail (merged into the next round when busy — single chats and collaboration rounds alike; manual stops never wake), and the end-of-task notice stays out of the message flow and the conversation-list preview entirely (the woken agent reports the result; task status lives in the chip); app-log records use a dedicated "Background task" type for interruptions and completions (with the full command and exit code, distinct from scheduled tasks); the execute tool description now guides commands likely over 30 seconds to the background; tasks still running at app restart are marked interrupted',
          'Background task chip: a chip sits at the top-right corner of the input box (running count + pulsing status dot; also shown in the task chat header) — click to open the task list with description, status, duration and exit code, per-row stop and stop-all, and one-click open of the full output log; finished tasks stay visible until you send your next message (10-minute fallback auto-hides them), running ones are unaffected, and the "scroll to bottom" button hides while the popover is open so it never covers the last row; message tool entries show matching labels like "Run in background"',
          'Context usage anchor: the context ring and compression trigger now anchor to provider-measured tokens — every model call overwrites the conversation anchor with the real injected total from usage (system prompt + tool definitions + full history, counted by the provider, not estimated), refreshing the ring live during tool loops; the displayed total is max(estimate, measured); when measured, segments scale proportionally and the ~ prefix is dropped (the tooltip notes the source); the anchor resets after compression or clearing the conversation and falls back to estimation, fresh conversations stay on the estimate; measured peaks from collaboration tool loops only refresh the ring live and never write the persistent anchor of the initiating conversation (loop context includes project-group member output that never joins the next injection of the initiating conversation — anchoring it would inflate the next compression trigger and roll barely-sized history into a digest), and a digest that lands across rounds is no longer rolled back by the stale snapshot of the next round',
          'Incomplete-reset fix for 1:1 chats: clearing a conversation only wiped the message flow while the old compression digest and watermark stayed on the conversation — the removed history kept entering every system prompt as an "early conversation summary" (smart review read it too), the context ring carried phantom weight, and the next compression would roll the stale digest into the new one permanently; both now clear together, ongoing replies and compression are interrupted before clearing (round teardown no longer writes the old digest/anchor back into the freshly emptied conversation), so a reset truly starts from zero',
          'Collaboration compression trigger fix: the orchestration trigger omitted tool-definition tokens (the 12-07 fix only covered the 1:1/group path), so collaboration conversations with heavy MCP/skill toolkits could show a lit ring while compression never fired on the first round — tool definitions now count toward the trigger, same as 1:1',
          'Image tokens in context estimate: the context ring and compression trigger now count image vision blocks toward the conversation segment of the estimate (~1200 tokens per image, approximate) — conversations with images no longer undercount before the first measurement; when an image is seen and degrades to a text note the measured anchor is cleared too — the old measurement came from the image-bearing round, and keeping it would pair a stale measured total with the image-free shape, letting segment scaling push the image cost into the system-prompt/tool segments; it now falls back to estimation and re-measures on the next model call',
        ],
      },
      {
        date: '2026-12-09',
        items: [
          'Syntax highlighting: code blocks in agent messages are colored by language (26 common languages; unlabeled or oversized code falls back to plain text) without affecting streaming performance',
          'Clickable file paths: local file paths in message text become links that open with the system default app (skipped inside code blocks)',
          'AI session titles: archived conversations get an auto-generated topic title — single chats appear as "agent · topic" and groups as "group · topic", keeping ownership visible at a glance; history detail supports manual rename and regenerate, and renamed sessions are never overwritten; a new "Conversation Namer" built-in role can pin a dedicated model in Settings',
          'File edit diffs: write_file/edit_file entries in the tool fold bar expand to a colored diff (context-aware hunks, truncated when oversized); new files show as full additions; clicking anywhere on the row expands/collapses (same as run commands), and the +/- line badge sits at the row end with zero parts hidden',
          'Run command card: execute entries in the tool fold bar become a full card — complete command block, raw output (truncated, scroll-capped) and an exit code badge (red when non-zero); the model can attach a one-line intent shown as the card title; command and output blocks stay collapsed by default and expand on row click (expanded content grouped with the row on a shared tint), with the exit badge flush right',
        ],
      },
      {
        date: '2026-12-08',
        items: [
          'Workspace guard: the main workspace can no longer be placed inside the app install directory (reinstall/uninstall wipes it); existing such configs trigger a log warning at startup advising migration',
          'Settings redesign: left navigation + content pages (general / data & workspace / network & browser / voice recognition / collaboration & context / about), replacing accordion sections, with a close button top-right',
          'Inline domain whitelist: domains listed row by row in the browser group with in-place edit (pencil) and delete (trash); changes enter a pending state committed via the group "Save", with "Reset" to revert',
          'Network proxy: new connection-mode switch in Settings (direct / follow system / manual, default follow-system) covering all outbound requests — search & fetch, image generation, chat models, remote MCP, channels; applies immediately; intranet stays direct',
          'Theme follow-system: new option (first, default), reskins live with the OS, title bar colors sync',
          'Reply language follows UI language: agent replies switch in sync (code/commands as-is); all three reply paths, effective next round',
          'Two locate-on-jump features: avatar click locates in contacts; history popover entry click locates in the tree (zero interference with in-page browsing); popover action buttons iconized',
          'Task thread preview fix: after a task is deleted and archived, the thread preview no longer points to invisible unowned messages (list showed a failure while the thread was empty)',
          'Code block copy: code blocks in agent messages and skill docs get a header bar (language tag + copy button); clicking copies the full text with a copied/failed feedback; code areas stay dark-on-light in the light theme',
        ],
      },
      {
        date: '2026-12-07',
        items: [
          'Fixed voice transcription 403: auth date now uses strict zero-padded RFC1123 with standard URL encoding; connection failures surface iFlytek\'s full error message',
          'Security hardening: fetch_webpage now validates intranet per resolved address with per-hop redirect checks; QQ AppSecret & WeChat token are DPAPI-encrypted and no longer returned to the front end; delete_file description no longer tells the model to delete non-empty dirs file by file',
          'Interjections: the remaining plan voids immediately; stopped rounds no longer accept them',
          'Card expiry: cards vanish on time, and expired cards no longer close live siblings',
          'Collaboration stats & banner: counts merge back; the banner no longer sticks after page closes',
          'Review & compression: judged on user words; trigger includes tool tokens',
          'QQ channel robustness: fixed zombie connections from a stop race, added a heartbeat ACK watchdog, per-image fallback for attachment downloads, and unified reply-quota counting',
          'MCP & keyboard/mouse guards: failed MCP connections reclaim child processes; MCP edit cards validate before approval; keyboard/mouse clicks without a screenshot are rejected with guidance',
          'Task fire race: concurrent pause/config edits no longer overwritten',
          'Migration fixes: broken links self-heal; no more full-table rewrites',
          'Form & popover feedback: agent save dedup + error display, detail-page error toasts, group creation dedup, WeChat/QQ toggles no longer silently dropped',
          'Built-in roles robustness: deleted pinned models normalize to "Auto", list names fall back instantly, and the built-in group name check ignores case',
          'Tasks fixes: the ?task= filter now works after refresh/deep links; task form validation aligns with the backend (past once-times, fractional intervals)',
          'Desktop shell hardening: no misleading error dialogs during startup, backend killed by process tree on exit, atomic workspace restore, API timeouts, tighter token file permissions',
          'Context & logs: compression includes tool tokens; settings cached',
          'Copy & export fixes: three hardcoded Chinese strings internationalized; English weekly preview, brand name and whitelist button corrected; export escapes Markdown markers; history pagination dedupes same-millisecond pages',
          'Cache leak cleanup: QQ reply sequence table, browser session snapshots and process screenshots now get cleaned up',
          'Plan approval moved: into Tool Grants "Collaboration" (on = auto-allow); MCP group pinned to the bottom',
        ],
      },
      {
        date: '2026-12-04',
        items: [
          'Built-in agents: a "Built-in" contacts group hosts the Tool Approval Reviewer, Reply Reviewer, Context Compactor and Discussion Moderator — now visible, manageable, with pinnable models (auto-follow by default); the reviewer card carries a global smart-review default switch',
          'Approval cards now queue: only the earliest card shows at a time with a "N more pending" hint',
          'ask_user Q&A: moved into the tool collapsible',
          'Fixed plan cards having no countdown: they now compute a 5-minute deadline like approval/question cards',
          'Empty bubbles: residue fixed; notes render multi-line',
          'Delegated questions: coordinator proxy restored with the right model',
        ],
      },
    ],
  },
  {
    version: 'v1.0.8',
    date: '2026-12-03',
    entries: [
      {
        date: '2026-12-03',
        items: [
          'Token estimation unified: one formula everywhere; budget in K tokens',
          'Smart review: a per-conversation switch atop Tool Grants routes ungated requests to a dedicated approval model — approve / deny / escalate to you; order: whitelist > session grants > reviewer > card, fully logged, background red lines still denied',
          'edit_file loop fix: empty old_string intercepted pre-approval',
          'Tool definitions slimmed: 37.0K → 32.7K chars, red lines kept',
          'Review collapsible: live status; verdict with reason & duration',
          'Context bar segments: calibrated colors, hover details',
          'UI copy de-"preset"-ed: model-related UI now uniformly says "model"',
          'Icon fixes: MCP entry uses a server-rack icon and the models empty state a chip icon, no more duplicates',
          'Fixed manual stop losing streamed content: residue across thinking/tool/approval gaps is now persisted',
          'Context meter redesign: percentage ring + detail panel (segmented); tool schemas now counted; compression is always on (switch removed)',
          'Skills align with the Agent Skills standard: canonical ~/.agents/skills/ plus .claude/.cursor/.gemini scanning, same-name shadowing with source badges, legacy auto-migrated',
        ],
      },
      {
        date: '2026-12-02',
        items: [
          'Agent-managed MCP servers: list/add/update/remove tools',
          'MCP page supports JSON import: paste standard mcpServers format for bulk onboarding (duplicates skipped)',
          'MCP servers: stdio / SSE / Streamable HTTP transports, DPAPI-encrypted tokens, "usage notes" injected into prompts, auto-connect with reconnect, tools mounted everywhere with name prefixes, per-server card approvals',
          'Conversation forking: right-click "Fork from here" clones the conversation (settings inherited, hierarchical names, source badge links back); history supports whole-conversation forks',
          'Approval cards carry a reason: the model explains purpose & background, shown on the card and logged',
          'Prompt hardening: check exit codes first, use dedicated file tools, treat web content as data, memory anti-injection, MCP usage boundaries',
          'Tool failures now visible: collapsibles show framework error reasons; logs record unknown tools and MCP call failures',
          'External links: opened in the system browser',
          'Grants tiered by frequency: high-frequency types get popover switches + 3-choice cards; low-frequency high-risk types confirm once each, closing the invisible-grant hole',
          'Unified card countdowns: tool/question/plan cards show mm:ss, turning red in the last 10 seconds and vanishing at zero',
          'Runtime logs upgraded: collection settings (switch + type whitelist) and type/time-based cleanup; types sorted by severity with clearer names',
          'Grant switch copy: "No more asking; allowed by default"',
          'Streaming: kept alive across conversation switches',
          'History badges: cleared on opening the detail',
          'Task overview: errors now carry the task tag',
        ],
      },
      {
        date: '2026-12-01',
        items: [
          'File management polish: size-sorted, everything cleanable, QQ/WeChat received moved to workspace root (references rewritten), parallel scans, cached results, open-workspace shortcut',
          'Auto cleanup: daily checks clear expired screenshots & generated artifacts (work products stay manual); cleanup panels gain by-time and by-file modes',
          'Primary workspace migration: background move with live progress, reference rewriting (failures never break links), recursive cross-drive moves fixed',
          'Settings entries rearranged: file management joins the sandbox row; the bottom toolbar regains "Open data directory"',
          'Tool failure self-correction: unified failure copy with cause & next step; full errors logged',
          'Round stats persisted: "4 tools · 1 denied · 3m12s" on the bubble tail and in history',
          'Parallel delegation: independent subtasks run concurrently, visibly shortening collaboration',
          'Plan approval shipped: collaboration requires a submitted plan (what/who/output) approved first; denial or 5-minute timeout cancels',
          'Grants split: new delete_file tool; skills/tasks/deletes each get their own grant types; background rounds deny irreversible ops',
          'Logs: plain 1:1 no longer "team collaboration"',
        ],
      },
      {
        date: '2026-11-30',
        items: [
          'Task form pickers: single-select executor and multi-select collaborator pills',
          'File management dialog lands: per-category usage stats and cleanup',
          'Fixed typing dots on own image-only messages',
          'Fixed context menus closing on streaming scrolls: only user gestures close them',
        ],
      },
      {
        date: '2026-11-27',
        items: [
          'Anthropic / Gemini protocols: native APIs, fully wired',
          'Quote replies: right-click "Quote" renders a quoted block (snapshot persisted) and gives the model the quoted context',
        ],
      },
    ],
  },
  {
    version: 'v1.0.7',
    date: '2026-11-26',
    entries: [
      {
        date: '2026-11-26',
        items: [
          'Group role renamed "Coordinator"',
        ],
      },
      {
        date: '2026-11-25',
        items: [
          'Session grants split into two popovers: File Grants unchanged, Tool Grants upgraded to per-row switches across 5 types (instant both ways, logged)',
          'Voice button: moved beside Send',
          'Context meter: click-through to settings',
          'Keyboard/mouse global switch removed: tools always mounted, gated per session with a three-risk confirmation',
          'Music dance switch: moved into System settings',
        ],
      },
    ],
  },
  {
    version: 'v1.0.6',
    date: '2026-11-24',
    entries: [
      {
        date: '2026-11-24',
        items: [
          'Collaboration summaries: project group first',
          'Fixed intermittent one-sentence generation: structured output forced through the synthetic-tool path, stable across providers',
          'Question navigator hover panel: previews nearby questions with wheel-style scrolling, pinned panel',
          'Menu order unified: non-destructive → updating → destructive, deletions in red',
          'Chat drafts: per conversation, cleared on restart',
          'Detail card: secrets hidden; preset click-through',
          'Fixed lingering thinking dots: animation only before any text',
          'Agent avatars: custom text & color; legacy emoji avatars get hash colors',
          'Group avatars: WeChat-style 9-member mosaics',
        ],
      },
      {
        date: '2026-11-23',
        items: [
          'Onboarding tour: first-launch sidebar spotlight (welcome card + five entries), replayable from Settings, theme-aware',
        ],
      },
      {
        date: '2026-11-17',
        items: [
          'Question navigator: right-edge ticks for my questions with hover previews, click-to-jump and viewport highlights',
          'Music dance: ticks bounce with system audio (loopback, no mic), filler bars when sparse, state remembered',
        ],
      },
      {
        date: '2026-11-12',
        items: [
          'Preset dropdowns: remarks distinguish same names',
        ],
      },
    ],
  },
  {
    version: 'v1.0.5',
    date: '2026-11-11',
    entries: [
      {
        date: '2026-11-11',
        items: [
          'Compression alignment: trigger matches the meter at 90%',
          'Context meter: auto-refresh, 90% warning',
        ],
      },
      {
        date: '2026-11-10',
        items: [
          'Compression moved to background: no longer blocks replies, spinner follows, failures degrade to truncation with cooldown; plain-text summarization fixes stability',
          'Meter breakdown: "fixed + compressible / budget", budget in K units',
        ],
      },
      {
        date: '2026-11-09',
        items: [
          'Live context meter: persistent injection size vs budget (amber past 80%), measured server-side via SSE',
          'Avatar click: opens agent detail pages',
          'Group @ moves to right-click: left-click opens the profile instead of accidental @',
          'Grant revoke: works for deleted files',
        ],
      },
    ],
  },
  {
    version: 'v1.0.4',
    date: '2026-10-28',
    entries: [
      {
        date: '2026-10-27',
        items: [
          'QQ bot: scan-bind the official bot; DMs and group @-mentions reach agents, shown as "QQ · tail" on desktop',
          'QQ security: only the owner\'s turns mount tools; others chat with zero tools',
          'QQ member identity: bubbles show nickname + full ID + role badges; the model recognizes by fixed ID',
          'QQ outbound images: local images in replies (granted dirs only) auto-upload, preventing arbitrary file leaks',
          'Broken images: path encoding & resolution fixed',
        ],
      },
      {
        date: '2026-10-26',
        items: [
          'Keyboard/mouse two-stage targeting: full-screen estimate + original-resolution zoom, fixing systematic misses',
          'Click calibration: hover-pause, verification crop',
          'Session grants: Files & Tools sections, viewable and revocable',
          'Fixed the "all talk" root cause: history now carries a system Action Record for the model to check against',
          'Blocked evidence forgery: evidence only from the system side; compressed summaries distinguish "said" from "done"',
        ],
      },
    ],
  },
  {
    version: 'v1.0.3',
    date: '2026-10-23',
    entries: [
      {
        date: '2026-10-23',
        items: [
          'New ask_user tool: costly ambiguities consolidated into one round of questions, delegated questions proxied first',
          'Built-in prompts de-duplicated: memory rules, browser notes etc. trimmed by about a third',
          'Local snapshots: browser_snapshot reaches deep element numbers',
          'browser_current dedupe note: explicitly says when the page is unchanged',
          'Action discipline ambiguity clause: take the most reasonable reading, check first, confirm last',
          'Scroll amount: model-chosen 0.1–5× viewport',
          'Fixed long-task prompt overflow: snapshot truncation actually works, image labels capped, JPEG screenshots',
          'New computer use: screenshot/click/key/type tools, each card-gated, closed to background rounds',
          'Click calibration: screenshots pre-scaled below vendor resample thresholds with resolution noted, fixing systematic offset',
        ],
      },
      {
        date: '2026-10-22',
        items: [
          'AI can see page images: content images get numbers; browser_screenshot targets them by number',
          '"All talk" upgrade: model reflection, done before segment close',
          'Scroll following completed: thinking & activity bars now keep the window pinned to the action',
          'Thinking vs tool indicators separated: no thinking animation during tool runs',
          'WeChat rounds: browser tools dropped, search/fetch instead',
          'Steadier screenshots: lazy images wait for decode; blank SPA frames re-wait and retake',
          'Lowered first-occurrence of "all talk": action discipline injected into all agents',
          'Built-in prompts trimmed & unified: deduped verdicts, task-only scheduling notes, unified summary blocks',
        ],
      },
    ],
  },
  {
    version: 'v1.0.2',
    date: '2026-10-21',
    entries: [
      {
        date: '2026-10-21',
        items: [
          'Browser anti-detection & humanized pacing: automation flag removed, 0.3–0.8s random throttling',
          'Remember browser login: cookies kept so logged-in sites stay logged in',
          '"All talk" auto-correction: once max, off the record, logged',
          'Smoother browsing: same-page "open" no longer reloads, browser_current added, close notes reflect login state',
          'No silent thinking gaps: animation returns between speech segments and tool runs',
          'Clearer screenshots: 2× density rendering, element-level captures, structure-first reading guidance',
          'Failed rounds no longer hang: API breaks end the round immediately without silent reruns',
          'Reasoning effort: low/medium/high per preset, omitted when empty',
          'Full tool visibility: live tip bars, bubble collapsibles, persisted across paths',
          'New browser_refresh tool: refresh first when stuck instead of retrying blind',
          'Fixed "all talk" false positives: any tool use exempts; completion phrasing no longer triggers',
          'Agent detail: "More" menu and memory dialog',
          'No more lost tabs: auto-follow new tabs, with browser_tabs / browser_select_tab management',
          'Fixed "scrolling does nothing": falls back to the main content area, reporting position changes and bounds',
        ],
      },
    ],
  },
  {
    version: 'v1.0.1',
    date: '2026-10-20',
    entries: [
      {
        date: '2026-10-20',
        items: [
          'AI browses: 8 browser tools via Playwright on the installed Edge/Chrome, handling login, clicks, forms and JS-rendered pages',
          'Page-open approvals & red lines: 4-choice cards, domain whitelist, local/intranet blocked, page content treated as data',
          'Browse visualization: live tip bars and collapsibles (type/URL/title/failures + auto screenshots) persisted per message',
          'Watch mode: a real window shows the AI working by default; headless switchable',
          'Task browser allow: default off; WeChat uses search/fetch',
          'Element-ref interaction: [ref=…] numbers on interactives; long snapshots truncate with scroll+screenshot guidance',
        ],
      },
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-10-12',
    entries: [
      {
        date: '2026-10-12',
        items: [
          'Preset test connection: sends a real message, showing latency & reply or the failure reason',
          'Bulk-apply presets to agents in one go',
          'One-sentence agent creation: describe it, pick a model, basics auto-filled',
          'Close behavior: ask / minimize to tray / quit, changeable anytime',
        ],
      },
      {
        date: '2026-09-30',
        items: [
          'Thinking replay: full text persists (separate field, never in context), replayable everywhere and included in exports',
          'Live thinking: text streams in as generated; non-reasoning models unaffected',
          'Delegation cards: logged, not inserted into groups',
          'list_skills binding notes: "includes you / excludes you" prevents availability misjudgment',
          'Skill auxiliary files: repo metadata filtered; long lists scroll internally',
          'Collapsible settings sections (one open at a time)',
          'Settings visuals: section dividers, unified empty-state icons',
          'Timeout wording: explicit "timed out, aborted"',
          '5-minute cutoff fix: limits raised to 120 minutes; misreports gone',
          'Thinking animation: restored after page switches',
          'Log errors: full exception chains recorded',
          'Fixed group "⋯" menu overflow: fixed 4-column grid with truncation',
        ],
      },
      {
        date: '2026-09-28',
        items: [
          'Web activity visualization: live tip bars and persisted collapsibles for searches & fetches',
          'Agent skill self-install: install_skill & list_skills shipped (approval cards, duplicate interception, all paths)',
          'Skills page, five ways: scope settings, instant bindings, scrollable bodies, renamed fields, detail links',
          'Skill auxiliary resources: multi-file installs (path-whitelisted) with open-folder in details',
          'Install fix: serialized writes keep bindings',
        ],
      },
      {
        date: '2026-09-24',
        items: [
          'Web access for agents: web_search & fetch_webpage read-only tools, anonymous by default with optional key, noise-stripped GBK-friendly extraction',
          'Agent skills system: Markdown-managed skills injected across three paths, effective instantly',
          'Mid-collaboration recruiting: add_member pulls newcomers into the project group and delegates',
          'Orchestrator attribution: collaboration logs all carry the orchestrator\'s name',
        ],
      },
      {
        date: '2026-09-23',
        items: [
          'Chat export: any message area exports Markdown (conversation info, per-message content, task tags) via Save As',
          'Group reset: archive the old group and rebuild a fresh one in a click',
          'Unified menu收纳: page-header buttons folded into the "⋯" menu',
          'Context menus: completed, ordered, deletions in red',
          'Free discussion no longer goes quiet: moderator fallbacks and relay-encouraging prompts; close reasons logged',
          'Group banner: restored after the rework regression',
        ],
      },
      {
        date: '2026-09-22',
        items: [
          'WeChat conversations split per contact: per-friend creation with suffixes, consistent in four places',
          'WeChat push: per segment, summaries never dropped',
          'Full WeChat handler switching: system note + takeover boundary + reset with archive & binding migration',
          'WeChat rounds drop the task machinery: no task prompts or tools, preventing phantom tasks',
          '"Message": skips WeChat chats, uses a normal 1:1',
          'Memory fixes: one aggregated record per round; injection upgraded to a top-priority constraint',
          'Page switches: thinking & bubbles kept',
          'Fixed duplicate sends: sending mid-round now warns immediately',
        ],
      },
      {
        date: '2026-09-21',
        items: [
          'WeChat access (iLink Bot): scan to chat with agents from phone WeChat; desktop read-only with switchable handler',
          'WeChat media: CDN download + AES decryption for images/files/videos; voice uses WeChat transcription',
          'Live WeChat rendering: persistent event subscription streams background rounds in real time',
          'History detail: right-click to copy text/images on bubbles',
          'Background rounds: trigger correction task-only',
          'Unified member lists: plain groups\' "(N)" title opens the member list too',
          'Task cards into groups: cards show as orchestrator messages; denials explained in-group',
          '@-mention precision; budgeted memory retrieval',
          'History: date groups; search expands all',
          'Form styling unified; stale-content fix',
        ],
      },
      {
        date: '2026-09-20',
        items: [
          'Scheduled tasks page lands: conversation list with per-task filtering, normal & collab kinds, agent-schedulable',
          'Task management: edit/pause/run-now/delete, four trigger kinds, optional catch-up, bulk ops and archive restore',
          'Task mechanics: dedicated conversations, anti-loop tagging, and state preserved across page switches',
          'Bulk & archive: deletions archive with restorable snapshots, run-now, paused stays paused after runs',
          'Background auto-allow: writes default-allow, commands default-deny (switchable), decisions logged, denials immediate',
          'Fixed non-executing trigger rounds: judged on real execution evidence with corrective retries (up to two)',
          'Unified task-group menus and status badge colors',
          'Visible trigger waits: a "thinking" preview covers the gap before the first reply',
          'Context compression ships: over-budget rolling summaries join the system prompt, persisted, degrading to truncation, everywhere',
          'Image consumption + view_image: images degrade to notes after first view, re-viewable by path',
          'Agent long-term memory: recordToMemory self-recording in SQLite across sessions',
          'Stop replies anytime: Send becomes Stop, keeping what was produced',
          'Recognizable thinking: shows who is thinking with avatar & name',
          'Orchestration rule: any member involvement (even one) creates a project group; 1:1 gets only the summary',
        ],
      },
      {
        date: '2026-09-18',
        items: [
          'Full i18n: one-click Chinese/English across all copy; System settings (language, theme, launch at login)',
          'History (archiving): group/search/view/resume/delete, with three entry points',
          'Runtime logs: key events persisted async for 30 days with a filterable viewer',
          'Configurable collaboration limits: overall/member timeouts (default 60/5 min), no iteration caps',
          'Approval cards: instant buttons, session-allow batch grants, residual cards closed on stop/archive',
          'Chat input & attachments: paste files/folders/screenshots; one-click open for attachments & grants',
          'Group interactions & entries: avatar @-mention, new-session entries, history shortcuts',
          'Instant termination: cuts in-flight model requests and wakes approvals as denied',
          'Capability-aware orchestration: drawing tasks only to members who can draw',
          'List context menus: batch additions plus fixes',
        ],
      },
      {
        date: '2026-09-17',
        items: [
          'Dual-platform custom title bars: Windows overlay strip, macOS custom traffic lights & drag regions',
          'Hi-res app icon: build-icon.js generates full-size ico from a 512px source',
          'Popover-ized UI with unified button order',
          'Detail card height cap: long personas scroll internally',
          'Repo merge: the web front end joined the desktop repo (git subtree)',
        ],
      },
      {
        date: '2026-09-16',
        items: [
          'Image generation: DashScope / OpenAI Images / SiliconFlow protocols with a generate_image tool',
          'Context menus & conversation management: pin/read/rename/clear/delete, bubble copy',
          'Preset page rebuilt into a contacts-style layout',
          'Model consoles: one-click jumps to ten major platforms',
          'Settings "About": dated version, changelog and links',
          'Desktop shell v1: tray, in-app close confirm, external links to system browser, app icon',
        ],
      },
      {
        date: '2026-09-15',
        items: [
          'Desktop standalone: Electron shell auto-launches the backend (free port + token + splash), SQLite(WAL) + versioned migrations',
          'Backup & restore: VACUUM INTO hot snapshots with an import flow',
          'Controlled approval cards: write/edit/command cards (allow once / allow session / deny, 120s timeout)',
          'AgentScope harness: file/shell tools, multi-drive routing',
          'Front end for the shell: native pickers, data management, token-authenticated thumbnails',
          'Cleanup: MySQL removed; image-only file browsing',
        ],
      },
      {
        date: '2026-09-14',
        items: [
          'Image messages: typed attachments, multimodal vision input, thumbnails opening full size',
          'Real-time voice transcription: /api/asr/stream bridging iFlytek dictation with AudioWorklet 16k PCM capture',
          'Group signing: unified on OpenAIMultiAgentFormatter; control turns stay real',
        ],
      },
      {
        date: '2026-09-13',
        items: [
          'Conversation file grants: auto-registered attachments, grants copied to project groups, view/revoke popover',
          'Free discussion mode: a moderator picks speakers per turn, stoppable anytime',
          'Chat scrolling: reading pauses follow-up, bottom resumes, one-click jump to bottom',
          'Two fixes: DeepSeek thinking 400s; post-revocation file ops',
        ],
      },
      {
        date: '2026-09-11',
        items: [
          'Initial release: first working pass of front & back ends',
          'Group member names and a collaboration stop button',
          'Simple-task fix: no collaboration started without a group',
        ],
      },
      {
        date: '2026-09-10',
        items: [
          'Project kickoff: Vue 3 + TypeScript + Vite front end and the Spring Boot backend skeleton',
        ],
      },
    ],
  },
]
