# Meeting Assistant

A Slack-based AI assistant that prepares you for meetings. When someone books a meeting with you, it researches the attendee, posts a concise brief to Slack, and checks in with you when the meeting should be over.

Built with [Mastra](https://mastra.ai), TypeScript, Claude, Exa web search, and the Vercel `chat` SDK.

---

## What it does

- **Automatic meeting briefs.** A Cal.com booking triggers research on the attendee (who they are, their company, why the meeting matters, talking points) and posts a scannable brief to a Slack channel.
- **Post-meeting follow-up.** At the meeting's scheduled end time, the bot replies in the same Slack thread asking how it went.
- **Conversational assistant.** `@mention` the bot in Slack to ask anything. It keeps context from earlier conversations and remembers your role and preferences.

### What it does not do (yet)
It does not join calls, transcribe audio, or generate meeting minutes. It focuses on **preparation and follow-up**.

---

## How it works

```
Cal.com booking
      │  POST /webhooks/cal  (BOOKING_CREATED)
      ▼
┌─────────────────────────────┐
│  Mastra server (index.ts)   │
│  1. Post "Researching…" in  │──────► Slack channel
│     Slack                   │
│  2. meetingAssistant agent  │──► Exa web search ──► LLM (Claude)
│  3. Post brief in thread    │──────► Slack thread
│  4. Save follow-up task     │──┐
└─────────────────────────────┘  │
                                 ▼
                     scheduler.db (SQLite)
                                 ▲
        Scheduler polls every 30s│
                                 ▼
                 At meeting end: post check-in
                 message in the same thread

Slack @mention ──► POST /webhooks/slack ──► chat SDK ──► meetingAssistant ──► reply
```

### Flow in detail

1. **Trigger.** Cal.com sends a `BOOKING_CREATED` webhook to `/webhooks/cal`. Other event types are ignored.
2. **Research.** The server posts a "Researching…" message to the channel in `SLACK_CHANNEL_ID`, then asks the `meetingAssistant` agent to research the first attendee (name, email, event title, start time). This runs asynchronously so Cal.com's webhook doesn't time out.
3. **Brief.** The agent uses the Exa search tool and posts a concise brief in the Slack thread.
4. **Follow-up scheduling.** If the booking has an end time, a task is stored in the `scheduled_tasks` table.
5. **Follow-up delivery.** A lightweight scheduler polls the database every 30 seconds, runs due tasks, and posts the check-in message to the original thread.
6. **Chat.** Mentioning the bot in Slack starts a subscribed thread. Messages are answered by the same agent, with memory scoped to the thread and channel.

---

## Tech stack

| Area | Technology |
|---|---|
| Language / runtime | TypeScript, Node.js ≥ 22.13 |
| Agent framework | Mastra (`@mastra/core`, `@mastra/memory`, `@mastra/libsql`, `@mastra/observability`) |
| LLM | Anthropic Claude Sonnet 4.5 (meeting agent) |
| Web research | [Exa](https://exa.ai) via `exa-js` |
| Chat interface | `chat` SDK with `@chat-adapter/slack` |
| Meeting source | Cal.com webhooks |
| Storage | libSQL / SQLite (`mastra.db` for agent memory, `scheduler.db` for scheduled tasks) |
| ORM | Drizzle ORM + drizzle-kit |
| Embeddings | FastEmbed (local) for semantic recall |
| Validation | Zod |

---

## Project structure

```
meeting-assistant/
├── src/
│   ├── chat.ts                      # Slack bot: mention + thread handlers
│   ├── scheduler.ts                 # DB-backed task scheduler (30s polling)
│   ├── db/
│   │   ├── index.ts                 # Drizzle + libSQL client (scheduler.db)
│   │   └── schema.ts                # scheduled_tasks table
│   └── mastra/
│       ├── index.ts                 # Mastra instance, Slack + Cal.com webhooks
│       ├── agents/
│       │   ├── meeting-assistant.ts # The meeting prep agent (main agent)
│       │   └── agent.ts             # Mastra starter agent (unused template code)
│       └── tools/
│           ├── research-tools.ts    # Exa web search tool
│           └── schedule-tools.ts    # Starter cron schedule tools (unused)
├── .env.example
├── package.json
└── tsconfig.json
```

### The agent

`meetingAssistant` is instructed to research the person and company, summarize who they are and why the meeting matters, highlight talking points, and keep briefs to bullet points. It admits when it doesn't know something instead of guessing.

**Memory** (libSQL + FastEmbed):
- Last 10 messages in context
- Semantic recall of the 3 most relevant past messages
- Working memory profile: name, role, company, communication style, meeting prep preferences, topics of interest

---

## Getting started

### Prerequisites

- Node.js 22.13 or newer
- A Slack app with a bot token and event subscriptions
- An Anthropic API key
- An Exa API key
- A Cal.com account with a webhook configured
- A public URL for the webhooks (for local development, use a tunnel such as ngrok or Cloudflare Tunnel)

### 1. Install

```bash
git clone https://github.com/TsiOnshime/Agents.git
cd Agents/meeting-assistant
npm install
```

### 2. Configure environment

Copy `.env.example` to `.env` and fill in the values:

```env
# LLM
ANTHROPIC_API_KEY=

# Web research
EXA_API_KEY=

# Slack
SLACK_CHANNEL_ID=          # Channel where briefs are posted
SLACK_BOT_TOKEN=           # Bot token (xoxb-...)
SLACK_SIGNING_SECRET=      # Used to verify incoming Slack requests
```

> The Slack adapter reads its credentials from the environment. Check the `@chat-adapter/slack` docs for the exact variable names your version expects.
> `.env.example` currently only lists `GOOGLE_GENERATIVE_AI_API_KEY`, which belongs to the unused starter agent.

### 3. Create the scheduler table

The scheduler expects a `scheduled_tasks` table in `scheduler.db`. The schema is in `src/db/schema.ts`; create the table with drizzle-kit (`drizzle-kit push`) using a Drizzle config pointing at that schema and database.

### 4. Run

```bash
npm run dev      # Mastra dev server + Studio at http://localhost:4111
npm run build    # Production build
npm start        # Run the production build
```

### 5. Connect the webhooks

| Service | Endpoint | Event |
|---|---|---|
| Slack (Event Subscriptions) | `https://<your-domain>/webhooks/slack` | `app_mention`, message events |
| Cal.com | `https://<your-domain>/webhooks/cal` | `BOOKING_CREATED` |

---

## Usage

**Automatic:** Book a meeting through Cal.com. A brief appears in your Slack channel within moments, and a check-in follows when the meeting ends.

**Manual:** In Slack, mention the bot:

> `@meeting-assistant Prepare me for a call with Jane Doe, CTO at Acme Corp`

The bot subscribes to the thread, so you can keep replying without mentioning it again.

---

## Known issues and next steps

- **Follow-up type mismatch.** Follow-ups are scheduled with the type `"follow-up"`, but the handler is registered as `"follow_up"`. Until these match, scheduled follow-ups will be marked as failed.
- **Thread memory in replies.** Replies in subscribed threads (`onSubscribedMessage`) don't pass the memory thread/resource, so they don't use thread-scoped memory the way the first mention does.
- **Unused starter code.** `agents/agent.ts` and `tools/schedule-tools.ts` come from the Mastra template and aren't used by the meeting flow.
- **Single attendee.** Only the first attendee of a booking is researched.
- **Ideas:** join meetings and capture transcripts, generate minutes and action items, calendar integrations beyond Cal.com, in-memory chat state replaced with a persistent store.

---

## Security notes

- Keep all API keys and tokens in `.env` and out of version control.
- Verify Slack request signatures in production.
- The Cal.com webhook endpoint is currently unauthenticated. Add secret verification before exposing it publicly.

---

## License

Apache-2.0