# TIMERYX

Advanced SaaS platform for project management, time tracking, and team collaboration.

## Features

- ⏱️ **Unique Timer System** - Only one active timer at a time, automatic switching
- 📊 **Budget Tracking** - Monthly hour budgets with real-time alerts
- 👥 **Multi-tenant Workspaces** - Role-based access (Admin/Member/Client)
- 📋 **Flexible Task Views** - Table, Kanban, and Calendar views
- 💬 **Real-time Chat** - Task-specific messaging with live updates
- 🔐 **Client Portal** - Dedicated portal for external clients
- 📈 **Reports & Export** - CSV/PDF reports with custom filters

## Tech Stack

- **Frontend**: Next.js 14, React 18, TypeScript
- **Styling**: Tailwind CSS, Shadcn/ui, Framer Motion
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth with RLS
- **State**: Zustand, React Query
- **Real-time**: Supabase Realtime

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- Supabase account and project

### Installation

1. Clone the repository
2. Install dependencies:

```bash
npm install
```

3. Set up environment variables:

Create a `.env.local` file with your Supabase credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

4. Run the database schema:

- Go to your Supabase dashboard
- Navigate to SQL Editor
- Copy and paste the contents of `schema.sql`
- Execute the script

5. Start the development server:

```bash
npm run dev
```

6. Open [http://localhost:3000](http://localhost:3000)

### Custom domain for shared projects

1. Add your client domain to the Timeryx deployment as an additional domain. Apply the DNS records provided by your hosting provider and wait for HTTPS to become active. Serve the app directly on this domain so it stays in the client's address bar.
2. Set `NEXT_PUBLIC_CLIENT_PORTAL_URL=https://portal.example.com` in your production build environment. Use the domain's HTTPS origin without a path.
3. Rebuild and deploy Timeryx. Copy the link from **Compartir proyecto** and open it in a private browser window to verify the project loads at the new domain.

With the variable unset, the share dialog uses the dashboard's current origin. The setting applies to `/client/project/` links and reuses their existing tokens.

## Project Structure

```
TIMERYX/
├── app/                    # Next.js app directory
│   ├── (auth)/            # Authentication pages
│   ├── (dashboard)/       # Main dashboard
│   └── globals.css        # Global styles
├── components/            # React components
│   ├── ui/               # Shadcn components
│   ├── layout/           # Layout components
│   ├── tasks/            # Task views
│   ├── timer/            # Timer components
│   └── ...
├── lib/                   # Utilities and config
│   ├── supabase/         # Supabase clients
│   ├── stores/           # Zustand stores
│   ├── hooks/            # Custom hooks
│   └── utils/            # Utility functions
└── schema.sql            # Database schema
```

## Key Concepts

### Unique Timer Logic

The system ensures only ONE active timer per user:
- Starting a new timer automatically stops the previous one
- The `active_timer_id` in the user profile tracks the current timer
- Uses RPC functions `start_timer()` and `stop_timer()`

### Budget Tracking

Projects have monthly hour budgets:
- Real-time calculation of hours consumed
- Automatic alerts when exceeding budget
- Visual indicators (green → yellow → red)

### Role-Based Access

Three user roles with different permissions:
- **Admin**: Full access to workspace
- **Member**: Can view/edit tasks and track time
- **Client**: Read-only access to visible projects, can send messages

### Client Portal

Dedicated portal at `/portal/[project-id]`:
- Only shows projects marked as `is_client_visible`
- Read-only task view
- Chat functionality for communication
- Budget and progress overview

## Development

### Type Checking

```bash
npm run type-check
```

### Linting

```bash
npm run lint
```

### Building for Production

```bash
npm run build
```

## Database Schema

### Paste a list of subtasks

When creating or editing a task, choose **Pegar lista de subtareas**, paste one
item per line, then select **Revisar subtareas**. The first sentence becomes the
title and the rest becomes the description. Bullets, numbering and trailing
backslashes are removed. Review/edit the items, select **Crear N subtareas**,
then save the parent task. Imported subtasks are appended to existing ones.
No database migration is needed; legacy checklists and completion states are
preserved. An example with 15 Catalan items is in
`tests/fixtures/subtareas-seo-ca.txt`. Run `npm run test:subtasks` to verify parsing
and save/reopen compatibility (Node.js with native TypeScript support).

### Private client links (no account required)

Apply `migrations/20261201_project_share_links.sql` in the Supabase SQL editor after
`migrations/create_project_clients.sql` and `migrations/create_project_messages.sql`.
Then apply `migrations/20261201_select_shared_tasks.sql` to enable task selection.
Apply `migrations/20261201_shared_subtasks.sql` after that to display subtasks,
their descriptions and completion states in the client view. Sharing a task
includes all its subtasks; the parent task's internal description stays private.
Existing links and selections are preserved by this migration.
Existing and new links initially share no tasks. In **Compartir proyecto**, check
the tasks to share and press **Guardar tareas compartidas** (or create the link
with the selected tasks). Newly created tasks stay hidden until explicitly selected.
The migration runs in a transaction. It creates a separate link table and two
token-checked RPC functions, and allows named guest messages in the existing chat.

Project admins can open **Compartir proyecto**, create and copy a private link,
preview the client view, rotate the link or disable it. The client can read all
selected task titles, statuses and due dates, plus the latest 100 project chat messages,
and send messages with a name without registering. The name is not verified.
The guest view refreshes every five seconds; the team receives messages in its
existing project chat. Rotation and disabling preserve chat history and invalidate
the previous link for both reads and sends. These controls affect these new links;
existing account invitations are managed separately.

No email, budget, internal task description or user identifier is returned by
the public RPC. Anonymous table access is not granted. Guest messages are limited
to 4,000 characters, names to 80, and sends to one per two seconds per project link.
Anyone with the link can read the shared information and write in the chat.

Verify with two projects and separate admin/client browsers: create a link, open
it while signed out, send a guest message, reply from the team, check that only
the selected project's tasks/messages appear, then rotate and disable the link.
The old link must fail to load or send. A non-admin must not be able to read or
change the link table, and direct anonymous inserts into chat must fail.

The complete database schema is in `schema.sql` and includes:

- **Tables**: profiles, workspaces, workspace_members, projects, tasks, time_entries, messages, notifications
- **RLS Policies**: Role-based security at database level
- **RPC Functions**: Business logic for timer and budget calculations
- **Triggers**: Automatic notifications and timestamp updates

## License

MIT

## Support

For issues and questions, please open an issue on GitHub.
