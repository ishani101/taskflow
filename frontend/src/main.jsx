import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { AppProvider, useApp } from './lib/store.jsx';
import { NAV, Sidebar, Topbar } from './components/Layout.jsx';
import TaskDrawer from './components/TaskDrawer.jsx';
import TaskForm from './components/TaskForm.jsx';
import AiChat from './components/AiChat.jsx';
import { ConfirmHost, Confetti, Toasts } from './components/ui.jsx';
import Overview from './pages/Overview.jsx';
import MyTasks from './pages/MyTasks.jsx';
import Projects, { ProjectDetails } from './pages/Projects.jsx';
import Kanban from './pages/Kanban.jsx';
import { CalendarPage, TimelinePage } from './pages/Planning.jsx';
import { MessagesPage, TeamPage } from './pages/People.jsx';
import { FilesPage, NotificationsPage, ReportsPage, SettingsPage } from './pages/Workspace.jsx';
import { Forgot, Login, Register, Reset } from './pages/Auth.jsx';
import { getToken } from './lib/api.js';

/** "#/projects/p_web?tab=x" → { page: 'projects', id: 'p_web', params: {tab:'x'} } */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [page = '', id = ''] = path.split('/');
  return { page: page || 'overview', id: decodeURIComponent(id), params: Object.fromEntries(new URLSearchParams(query)) };
}
const PUBLIC = ['login', 'register', 'forgot', 'reset'];
const ACCENT = { lavender: ['#8b7bff', '#b7adff'], blue: ['#4c8dff', '#93b9ff'], lime: ['#9ad61f', '#c6ff3d'], pink: ['#ff5fa2', '#ff9cc7'] };
const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

function App() {
  const { me, booting, openTask, creating, newTask, projectById } = useApp();
  const [route, setRoute] = useState(parseHash);
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(load('tf.collapsed', '0') === '1');
  const [theme, setTheme] = useState(load('tf.theme', 'dark'));
  const [accent, setAccent] = useState(load('tf.accent', 'lavender'));

  useEffect(() => { const on = () => setRoute(parseHash()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; keep('tf.theme', theme); }, [theme]);
  useEffect(() => {
    const [a, b] = ACCENT[accent] || ACCENT.lavender;
    document.documentElement.style.setProperty('--accent', a);
    document.documentElement.style.setProperty('--accent-2', b);
    keep('tf.accent', accent);
  }, [accent]);
  useEffect(() => keep('tf.collapsed', collapsed ? '1' : '0'), [collapsed]);
  // #/task/t_1 opens the task drawer on top of the board
  useEffect(() => {
    if (me && route.page === 'task' && route.id) { openTask(route.id); location.replace('#/board'); }
  }, [route, me, openTask]);
  // keyboard: N = new task
  useEffect(() => {
    const on = (e) => {
      if (!me || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newTask({}); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [me, newTask]);
  useEffect(() => { window.scrollTo(0, 0); document.querySelector('.content')?.scrollTo(0, 0); }, [route.page, route.id]);

  if (booting) return <div className="boot"><span className="brand-mark spin"><svg viewBox="0 0 32 32" width="30" height="30"><path d="M6 9h20M6 16h13M6 23h7" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><circle cx="24" cy="23" r="4" fill="var(--lime)" /></svg></span><p>Loading your workspace…</p></div>;

  if (!me) {
    if (!PUBLIC.includes(route.page)) { if (!getToken()) location.replace('#/login'); }
    const p = { params: route.params };
    return (
      <>
        {route.page === 'register' ? <Register {...p} /> : route.page === 'forgot' ? <Forgot /> : route.page === 'reset' ? <Reset {...p} /> : <Login />}
        <Toasts />
      </>
    );
  }
  if (PUBLIC.includes(route.page)) { location.replace('#/overview'); return null; }

  const { page, id, params } = route;
  const nav = NAV.find(([k]) => k === page);
  const project = page === 'projects' && id ? projectById(id) : null;
  const title = project ? project.name : nav ? nav[1] : 'Overview';
  const views = {
    overview: <Overview />,
    'my-tasks': <MyTasks />,
    projects: id ? <ProjectDetails id={id} /> : <Projects params={params} />,
    board: <Kanban params={params} />,
    calendar: <CalendarPage />,
    timeline: <TimelinePage params={params} />,
    team: <TeamPage />,
    messages: <MessagesPage params={params} />,
    files: <FilesPage params={params} />,
    reports: <ReportsPage />,
    notifications: <NotificationsPage />,
    settings: <SettingsPage theme={theme} setTheme={setTheme} accent={accent} setAccent={setAccent} />
  };
  const active = views[page] ? page : 'overview';
  return (
    <div className={`shell${collapsed ? ' is-collapsed' : ''}`}>
      <Sidebar page={active} open={menu} onClose={() => setMenu(false)} collapsed={collapsed} setCollapsed={setCollapsed} />
      <main className="main">
        <Topbar title={title} onMenu={() => setMenu(true)} theme={theme} setTheme={setTheme} />
        <div className="content" key={`${active}/${id}`}>{views[active]}</div>
      </main>
      <TaskDrawer />
      <AiChat />
      {creating && <TaskForm defaults={creating} onClose={() => newTask(null)} />}
    </div>
  );
}

function Root() {
  return (
    <AppProvider>
      <App />
      <Toasts />
      <Confetti />
      <ConfirmHost />
    </AppProvider>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><Root /></StrictMode>);
