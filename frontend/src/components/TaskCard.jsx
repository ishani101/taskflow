import Icon from './Icon.jsx';
import { Avatar, PriorityBadge, Tag } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { cx, dueLabel, isOverdue, subtaskProgress } from '../lib/utils.js';

/** the card used on the Kanban board (title, description, assignee, priority, due date, subtasks, comments, files, tags) */
export default function TaskCard({ task, dragProps = {}, showProject = false, dragging = false, locked = false }) {
  const { userById, projectById, openTask, me, tasks } = useApp();
  const { onKeyDown, ...restDrag } = dragProps;
  const sp = subtaskProgress(task);
  const p = projectById(task.projectId);
  const blocked = (task.dependsOn || []).some((d) => tasks.find((t) => t.id === d && t.status !== 'done'));
  const late = isOverdue(task);
  return (
    <article
      className={cx('task-card glass-soft', dragging && 'dragging', task.status === 'done' && 'is-done', locked && 'locked', `p-${task.priority}`)}
      data-task-id={task.id}
      tabIndex={0}
      onClick={() => openTask(task.id)}
      onKeyDown={(e) => { if (e.key === 'Enter') openTask(task.id); onKeyDown?.(e); }}
      {...restDrag}
      aria-label={`${task.title}, ${task.priority} priority`}
    >
      <span className="prio-stripe" />
      <div className="tc-top">
        <PriorityBadge p={task.priority} />
        {showProject && p && <span className="proj-chip" style={{ '--c': p.color }}>{p.icon} {p.name}</span>}
        {blocked && <span className="badge blocked" title="Waiting for another task"><Icon name="lock" size={12} /> Blocked</span>}
        {task.recurring && task.recurring !== 'none' && <span className="badge soft" title={`Repeats ${task.recurring}`}><Icon name="repeat" size={12} /></span>}
        {task.runningTimer && <span className="badge live-timer" title="Timer running"><i /> {task.runningTimer.userId === me.id ? 'You' : userById(task.runningTimer.userId)?.name.split(' ')[0]}</span>}
      </div>
      <h4>{task.title}</h4>
      {task.description && <p className="tc-desc">{task.description}</p>}
      {(task.tags || []).length > 0 && <div className="tc-tags">{task.tags.slice(0, 3).map((t) => <Tag key={t} t={t} />)}</div>}
      {sp.total > 0 && (
        <div className="tc-sub">
          <span className="pbar"><i style={{ width: `${(sp.done / sp.total) * 100}%` }} /></span>
          <small>{sp.done}/{sp.total}</small>
        </div>
      )}
      <footer className="tc-foot">
        {task.dueDate && <span className={cx('due', late && 'late', task.status === 'done' && 'ok')}><Icon name="calendar" size={13} />{dueLabel(task.dueDate)}</span>}
        <span className="grow" />
        {task.commentCount > 0 && <span className="meta"><Icon name="comment" size={13} />{task.commentCount}</span>}
        {task.fileCount > 0 && <span className="meta"><Icon name="paperclip" size={13} />{task.fileCount}</span>}
        <Avatar user={userById(task.assigneeId)} size={26} showOnline />
      </footer>
      {locked && <span className="lock-ic" title="You can view this task but not move it"><Icon name="lock" size={12} /></span>}
    </article>
  );
}
