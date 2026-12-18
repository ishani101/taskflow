# TaskFlow: Smart Project Management Platform

TaskFlow is a full-stack project management app in the spirit of Linear, Trello and ClickUp, with its own design: dark navy and deep purple glass panels, lavender, electric blue and neon lime accents, and both light and dark themes.

It brings Kanban boards, calendars, Gantt timelines, team chat, file sharing, reports and an AI assistant together in one workspace, with live updates for every user.

> **Live demo:** _add link here_ · **Demo login:** `priya@taskflow.dev` / `taskflow123`

![TaskFlow overview](docs/screenshots/overview.png)

| Kanban board | Reports and analytics |
|---|---|
| ![Kanban board with drag and drop](docs/screenshots/kanban.png) | ![Reports with charts and employee performance](docs/screenshots/reports.png) |

---

## Highlights

- **Real-time collaboration:** when one user moves a card, sends a message or comments, everyone else sees it instantly, using Server-Sent Events (SSE).
- **Secure authentication:** passwords are hashed with scrypt, and logins use signed tokens (JWT-style). Changing or resetting a password signs out the user's other devices.
- **Role-based access:** Admin, Project Manager and Employee each have their own permissions.
- **AI assistant:** ask questions about your projects in plain language. It works with Claude, or with a built-in assistant when no API key is set.
- **Zero setup database:** data is stored in a JSON file, so there is no MongoDB or SQL server to install.
- **One command to run:** `npm start` installs packages, starts the API and the web app, and opens the browser.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, custom CSS (no UI library) |
| Backend | Node.js 18+, Express 4 |
| Real-time | Server-Sent Events (SSE) |
| Auth | scrypt password hashing, HMAC-signed tokens |
| Storage | JSON file database and local file uploads |
| AI | Anthropic Claude API (optional) |

---

## Features

### Pages

1. **Overview:** six stat cards, a weekly productivity chart, a completion ring, upcoming deadlines, live team activity, a priority donut, team workload, my next tasks, an AI project summary and a 30-day trend.
2. **My Tasks:** tasks grouped into Overdue, Today, Next 7 days and Later, with one-click completion and a timer.
3. **Projects:** project cards with filters, and a create form with icon, colour, dates, budget (₹), manager, members and milestones.
   - **Project details:** progress compared with time used, task counts, clickable milestones, open work, team, files, activity history and an AI summary.
4. **Kanban board:** Backlog, To Do, In Progress, In Review and Done columns. Smooth drag and drop works with mouse and touch, `Alt + ←/→` moves cards from the keyboard, and you can filter by person, priority and search text.
5. **Calendar:** month, week and day views. Drag a task to another day to change its due date, or double-click a day to create a task.
6. **Timeline (Gantt):** drag bars to reschedule, with dependency arrows, milestones, a today line and zoom.
7. **Team:** members, workload levels (Free, Balanced, Busy, Overloaded) and invite links. Admins can change roles.
8. **Messages:** a `#general` channel plus one chat per project, live, with typing indicators and @mentions.
9. **Files:** drag-and-drop upload, image preview, filters, download and delete.
10. **Reports and analytics:** charts, employee performance (on-time %), hours logged, and **Export to CSV** and **Export to PDF**.
11. **Notifications:** assignments, comments, @mentions, deadline reminders and status changes.
12. **Settings:** profile picture, name, password change, dark or light theme, accent colour and notification preferences.

### Tasks

Each task has a title, description, project, assignee, priority, status, start and due dates, tags, a checklist of subtasks, and an estimate. Tasks also support:

- **Dependencies:** a task can't move to Done until the tasks it depends on are finished.
- **Recurring tasks:** daily, weekly or monthly.
- **Reminders, attachments and live comments.**
- **Time tracking** with a start/stop timer.
- **Activity history** of every change.
- A 🎉 confetti animation when a task is completed.

### Roles

| Role | Can do |
|---|---|
| **Admin** | Everything: all projects, people and roles |
| **Project Manager** | Create projects, invite people, manage all tasks in their own projects |
| **Employee** | Edit and move tasks assigned to them or created by them, comment, upload files, track time |

### AI chat

Click **Ask AI** in the bottom-right corner, or press `Ctrl + J` (`Cmd + J` on macOS), and ask about your work:

- "What is overdue?"
- "What is due this week?"
- "How is Website Redesign going?"
- "What is Priya working on?"
- "Who has the most work?" / "Which tasks are blocked?" / "Summary of all projects"

Task names in the answers are links that open the task. Each user only gets answers from the projects they are a member of.

- **Without an API key:** a built-in assistant answers common questions like the ones above.
- **With Claude:** set `ANTHROPIC_API_KEY` in `backend/.env` to ask anything, in any language. Claude answers from your project data. API usage is billed to your Anthropic account.

The same assistant powers **Write with AI** and **Suggest subtasks** in the task form, and the **AI project summary** on the Overview and Project pages.

---

## Getting started

### Requirements

- Node.js 18.17 or newer

### Run locally

```bash
cd taskflow
npm start
```

On the first run, `npm start` installs the backend and frontend packages (this takes a minute or two). It then starts the API on port **5100** and the web app on port **5173**, and opens the app in your browser.

If the browser doesn't open, go to **http://localhost:5173**.

Press `Ctrl + C` in the terminal to stop the app.

### Demo accounts

All demo accounts use the password `taskflow123`.

| Email | Role |
|---|---|
| isha@taskflow.dev | Admin |
| rohan@taskflow.dev | Project Manager |
| neha@taskflow.dev | Project Manager |
| priya@taskflow.dev | Employee |
| arjun@taskflow.dev | Employee |
| sara@taskflow.dev | Employee |
| dev@taskflow.dev | Employee |

**Try real-time updates:** log in as Isha in a normal window and as Priya in a private window, then drag a card on the Kanban board.

### Accounts and sign-up

- The first account that signs up becomes the Admin. Everyone else joins with an **invite link** (Team → Invite).
- **Forgot password:** there is no email server, so the reset link is printed in the backend terminal. Copy it from there and open it in the browser.

### Production build

```bash
npm run prod
```

This builds the frontend, and Express serves both the website and the API on one port: http://localhost:5100

---

## Configuration

Copy `backend/.env.example` to `backend/.env` and edit the values.

| Variable | Default | Description |
|---|---|---|
| `AUTH_SECRET` | auto-generated | Secret used to sign login tokens. Use a long random string. |
| `PORT` | `5100` | API port |
| `APP_URL` | `http://localhost:5173` | Web app address, used in invite and reset links |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed origin for the API |
| `SEED_DEMO` | `true` | Create demo people, projects and tasks on first start |
| `DEMO_PASSWORD` | `taskflow123` | Password of all demo accounts |
| `SESSION_HOURS` | `168` | How long a login stays valid |
| `MAX_FILE_MB` | `5` | Maximum upload size per file |
| `ANTHROPIC_API_KEY` | _(empty)_ | Optional. Enables Claude for the AI assistant. |
| `AI_MODEL` | `claude-haiku-5-5` | Claude model used by the assistant |

### Before real use

1. Set a long random `AUTH_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Set `SEED_DEMO=false`, or change `DEMO_PASSWORD`. Everyone knows the demo password.
3. Never commit or share `backend/.env`. It is already in `.gitignore`.
4. To start over with empty data, stop the server and delete the `backend/data` folder.

---

## Project structure

```
taskflow/
├─ package.json            root scripts: npm start, npm run prod
├─ scripts/start.js        installs packages, starts API and Vite, opens the browser
├─ backend/
│  ├─ .env.example
│  └─ src/
│     ├─ server.js         Express app and static serving
│     ├─ config.js         .env loader and settings
│     ├─ db.js             JSON file database
│     ├─ auth.js           scrypt hashing, signed tokens, roles
│     ├─ realtime.js       Server-Sent Events
│     ├─ services.js       shared business logic
│     ├─ seed.js           demo data
│     └─ routes/           auth.js, work.js, team.js, ai-chat.js
└─ frontend/
   ├─ index.html, vite.config.js
   └─ src/
      ├─ main.jsx          router
      ├─ styles.css
      ├─ lib/              api.js, store.jsx, utils.js
      ├─ components/       Layout, TaskCard, TaskDrawer, TaskForm, Charts, AiChat, ui, Icon
      └─ pages/            Overview, MyTasks, Projects, Kanban, Planning (Calendar + Timeline),
                           People (Team + Messages), Workspace (Files, Reports,
                           Notifications, Settings), Auth
```

## Troubleshooting

- **`Missing script: "start"`:** you are in the wrong folder. Go to `taskflow/`, where `package.json` and `scripts/` are.
- **`port 5100 already in use`:** an old server is still running. Close that terminal.
- **"Request failed" on the login page:** the backend isn't running. Check the output of `npm start`.

---

## Author

Built by **Milan Bhalala**. _Add your GitHub, LinkedIn or portfolio link here._
