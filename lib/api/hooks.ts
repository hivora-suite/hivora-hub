"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  setCsrfToken,
  type Board,
  type Budget,
  type BudgetLine,
  type BudgetSetting,
  type Company,
  type BoardTask,
  type Candidate,
  type Me,
  type Membership,
  type Project,
  type ProjectMember,
  type ProjectRole,
  type Role,
  type SessionInfo,
  type TaskComment,
  type TaskEvent,
  type CalendarEvent,
  type MyBoard,
  type Plan,
  type User,
} from "./client";

export const keys = { me: ["me"], users: ["users"], sessions: ["sessions"], projects: ["projects"], company: ["company"] } as const;

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      const me = await api<Me>("/auth/me");
      setCsrfToken(me.csrf_token);
      return me;
    },
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { username: string; password: string; totp_code?: string }) =>
      api<Me>("/auth/login", { method: "POST", body }),
    onSuccess: (me) => {
      setCsrfToken(me.csrf_token);
      qc.setQueryData(keys.me, me);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      setCsrfToken(null);
      qc.clear();
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { current: string; new: string }) =>
      api<void>("/auth/password", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export const useMySessions = () =>
  useQuery({ queryKey: keys.sessions, queryFn: () => api<SessionInfo[]>("/auth/sessions") });

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => api<User[]>("/users") });

export function useUserMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.users }) });
}

export const userApi = {
  create: (b: { username: string; role: Role; password: string }) =>
    api<User>("/users", { method: "POST", body: b }),
  update: ({ id, ...b }: { id: number; role?: Role; disabled?: boolean }) =>
    api<User>(`/users/${id}`, { method: "PATCH", body: b }),
  remove: (id: number) => api<void>(`/users/${id}`, { method: "DELETE" }),
  resetPassword: ({ id, temporary }: { id: number; temporary: string }) =>
    api<void>(`/users/${id}/password`, { method: "POST", body: { temporary } }),
  resetTotp: (id: number) => api<void>(`/users/${id}/totp/reset`, { method: "POST" }),
  revokeSessions: (id: number) => api<void>(`/users/${id}/sessions`, { method: "DELETE" }),
};

export const useProjects = (archived: boolean) =>
  useQuery({
    queryKey: [...keys.projects, { archived }],
    queryFn: () => api<Project[]>("/projects", { query: { archived: String(archived) } }),
  });

export const useProject = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id], queryFn: () => api<Project>(`/projects/${id}`), enabled: id > 0, retry: false });

/** A shared project's days: the dates its forms take. None for a personal project. */
export function useProjectPeriod(id: number | null) {
  const { data } = useProject(id ?? 0);
  return data && !data.personal ? { min: data.start_date, max: data.end_date ?? undefined } : {};
}

export const useMembers = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "members"], queryFn: () => api<ProjectMember[]>(`/projects/${id}/members`) });

export const useCandidates = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "candidates"], queryFn: () => api<Candidate[]>(`/projects/${id}/candidates`) });

export const useUserMemberships = (userId: number) =>
  useQuery({
    queryKey: [...keys.projects, "of-user", userId],
    queryFn: () => api<Membership[]>(`/users/${userId}/projects`),
    enabled: userId > 0,
  });

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; language: string }) => api<Project>("/projects", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

/** Card moves and status changes go one at a time, in order: two quick moves sent together
 *  could otherwise reach the server swapped and leave the card where it was first sent. */
export const CARD_QUEUE = { id: "cards" };

/** Any change to a project: everything shown about projects is read again. */
export function useProjectMutation<V>(fn: (v: V) => Promise<unknown>, scope?: { id: string }) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, scope, onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }) });
}

export const projectApi = {
  update: ({ id, ...b }: { id: number; name: string; description: string; start_date: string; end_date: string | null }) =>
    api<Project>(`/projects/${id}`, { method: "PATCH", body: b }),
  archive: (id: number) => api<Project>(`/projects/${id}/archive`, { method: "POST" }),
  unarchive: (id: number) => api<Project>(`/projects/${id}/unarchive`, { method: "POST" }),
  remove: (id: number) => api<void>(`/projects/${id}`, { method: "DELETE" }),
  pin: ({ id, pinned }: { id: number; pinned: boolean }) => api<void>(`/projects/${id}/pin`, { method: pinned ? "PUT" : "DELETE" }),
  setMember: ({ id, userId, role }: { id: number; userId: number; role: ProjectRole }) =>
    api<void>(`/projects/${id}/members/${userId}`, { method: "PUT", body: { role } }),
  removeMember: ({ id, userId }: { id: number; userId: number }) =>
    api<void>(`/projects/${id}/members/${userId}`, { method: "DELETE" }),
};

export const useBoard = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "board"], queryFn: () => api<Board>(`/projects/${id}/board`), enabled: id > 0 });

export const boardApi = {
  createColumn: ({ id, name }: { id: number; name: string }) =>
    api<unknown>(`/projects/${id}/columns`, { method: "POST", body: { name } }),
  updateColumn: ({ id, columnId, ...b }: { id: number; columnId: number; name?: string; position?: number; done?: boolean }) =>
    api<unknown>(`/projects/${id}/columns/${columnId}`, { method: "PATCH", body: b }),
  deleteColumn: ({ id, columnId }: { id: number; columnId: number }) =>
    api<void>(`/projects/${id}/columns/${columnId}`, { method: "DELETE" }),
  createTask: ({ id, ...b }: { id: number; title: string; column_id: number }) =>
    api<BoardTask>(`/projects/${id}/tasks`, { method: "POST", body: b }),
  updateTask: ({ id, taskId, ...b }: { id: number; taskId: number; title?: string; description?: string; start_date?: string | null; due_date?: string | null; labels?: BoardTask["labels"]; assignee_ids?: number[] }) =>
    api<unknown>(`/projects/${id}/tasks/${taskId}`, { method: "PATCH", body: b }),
  moveTask: ({ id, taskId, ...b }: { id: number; taskId: number; column_id: number; position: number }) =>
    api<unknown>(`/projects/${id}/tasks/${taskId}/move`, { method: "POST", body: b }),
  addItem: ({ id, taskId, title }: { id: number; taskId: number; title: string }) =>
    api<void>(`/projects/${id}/tasks/${taskId}/checklist`, { method: "POST", body: { title } }),
  updateItem: ({ id, itemId, ...b }: { id: number; itemId: number; done: boolean }) =>
    api<void>(`/projects/${id}/checklist/${itemId}`, { method: "PATCH", body: b }),
  deleteItem: ({ id, itemId }: { id: number; itemId: number }) =>
    api<void>(`/projects/${id}/checklist/${itemId}`, { method: "DELETE" }),
  /** Validates a card or not: a status, the card does not move. */
  setDone: ({ id, taskId, done }: { id: number; taskId: number; done: boolean }) =>
    api<void>(`/projects/${id}/tasks/${taskId}/complete`, { method: done ? "POST" : "DELETE" }),
  deleteTask: ({ id, taskId }: { id: number; taskId: number }) =>
    api<void>(`/projects/${id}/tasks/${taskId}`, { method: "DELETE" }),
};

export const useEvents = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "events"], queryFn: () => api<CalendarEvent[]>(`/projects/${id}/events`) });

/** My cards in every shared project, with their columns; under `projects`, so card changes refresh it. */
export const useMyBoard = () => useQuery({ queryKey: [...keys.projects, "mine", "board"], queryFn: () => api<MyBoard>("/me/board") });

/** My personal project (My kanban's own board), created on first use with columns in `lang`. */
export const useMyProject = (lang: string) =>
  useQuery({ queryKey: [...keys.projects, "mine", "project"], queryFn: () => api<Project>("/me/project", { query: { language: lang } }) });

/** My personal events: no project, only I see them. */
export const useMyEvents = () => useQuery({ queryKey: [...keys.projects, "mine", "events"], queryFn: () => api<CalendarEvent[]>("/me/events") });

type EventFields = Omit<CalendarEvent, "id">;
/** `id` is the project, or null for my personal events. */
const events = (id: number | null) => (id === null ? "/me/events" : `/projects/${id}/events`);
export const eventApi = {
  create: ({ id, ...b }: EventFields & { id: number | null }) => api<CalendarEvent>(events(id), { method: "POST", body: b }),
  update: ({ id, eventId, ...b }: Partial<EventFields> & { id: number | null; eventId: number }) =>
    api<CalendarEvent>(`${events(id)}/${eventId}`, { method: "PATCH", body: b }),
  remove: ({ id, eventId }: { id: number | null; eventId: number }) => api<void>(`${events(id)}/${eventId}`, { method: "DELETE" }),
};

/** A project's WBS and Gantt, whole: every change reads it again (a new date pushes others). */
export const usePlan = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "plan"], queryFn: () => api<Plan>(`/projects/${id}/plan`) });

const plan = (id: number) => `/projects/${id}/plan`;
type ItemFields = { title?: string; frequency?: number; hypotheses?: string; start_date?: string | null; end_date?: string | null; position?: number };
export const planApi = {
  setHoursPerDay: ({ id, hours_per_day }: { id: number; hours_per_day: number }) =>
    api<void>(`${plan(id)}/settings`, { method: "PUT", body: { hours_per_day } }),
  addItem: ({ id, ...b }: { id: number; kind: "phase" | "step" | "milestone"; title: string; parent_id?: number | null; start_date?: string }) =>
    api<{ id: number }>(`${plan(id)}/items`, { method: "POST", body: b }),
  updateItem: ({ id, itemId, ...b }: ItemFields & { id: number; itemId: number }) =>
    api<void>(`${plan(id)}/items/${itemId}`, { method: "PATCH", body: b }),
  deleteItem: ({ id, itemId }: { id: number; itemId: number }) => api<void>(`${plan(id)}/items/${itemId}`, { method: "DELETE" }),
  setHours: ({ id, itemId, personId, hours }: { id: number; itemId: number; personId: number; hours: number }) =>
    api<void>(`${plan(id)}/items/${itemId}/hours/${personId}`, { method: "PUT", body: { hours } }),
  addPerson: ({ id, ...b }: { id: number; user_id?: number; name?: string }) => api<{ id: number }>(`${plan(id)}/people`, { method: "POST", body: b }),
  renamePerson: ({ id, personId, name }: { id: number; personId: number; name: string }) =>
    api<void>(`${plan(id)}/people/${personId}`, { method: "PATCH", body: { name } }),
  deletePerson: ({ id, personId }: { id: number; personId: number }) => api<void>(`${plan(id)}/people/${personId}`, { method: "DELETE" }),
  link: ({ id, from_id, to_id }: { id: number; from_id: number; to_id: number }) =>
    api<void>(`${plan(id)}/links`, { method: "POST", body: { from_id, to_id } }),
  unlink: ({ id, from_id, to_id }: { id: number; from_id: number; to_id: number }) =>
    api<void>(`${plan(id)}/links/${from_id}/${to_id}`, { method: "DELETE" }),
};

/** A project's budget (D45), managers only; totals are computed from it and the plan. */
export const useBudget = (id: number) =>
  useQuery({ queryKey: [...keys.projects, id, "budget"], queryFn: () => api<Budget>(`/projects/${id}/budget`) });

const budget = (id: number) => `/projects/${id}/budget`;
type LineFields = Omit<BudgetLine, "id">;
export const budgetApi = {
  update: ({ id, ...b }: Partial<BudgetSetting> & { id: number }) => api<void>(budget(id), { method: "PATCH", body: b }),
  setRate: ({ id, personId, rate }: { id: number; personId: number; rate: number | null }) =>
    api<void>(`${budget(id)}/rates/${personId}`, { method: "PUT", body: { rate } }),
  addLine: ({ id, ...b }: Partial<LineFields> & { id: number; label: string }) => api<{ id: number }>(`${budget(id)}/lines`, { method: "POST", body: b }),
  updateLine: ({ id, lineId, ...b }: Partial<LineFields> & { id: number; lineId: number }) =>
    api<void>(`${budget(id)}/lines/${lineId}`, { method: "PATCH", body: b }),
  deleteLine: ({ id, lineId }: { id: number; lineId: number }) => api<void>(`${budget(id)}/lines/${lineId}`, { method: "DELETE" }),
};

/** The instance's identity on quotes; the admin changes it. */
export const useCompany = () => useQuery({ queryKey: keys.company, queryFn: () => api<Company>("/company") });

export function useSetCompany() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (b: Company) => api<void>("/company", { method: "PUT", body: b }), onSuccess: () => qc.invalidateQueries({ queryKey: keys.company }) });
}

export const useComments = (id: number, taskId: number) =>
  useQuery({ queryKey: [...keys.projects, id, "comments", taskId], queryFn: () => api<TaskComment[]>(`/projects/${id}/tasks/${taskId}/comments`) });

export const useTaskHistory = (id: number, taskId: number) =>
  useQuery({ queryKey: [...keys.projects, id, "history", taskId], queryFn: () => api<TaskEvent[]>(`/projects/${id}/tasks/${taskId}/history`) });

export const commentApi = {
  add: ({ id, taskId, body }: { id: number; taskId: number; body: string }) =>
    api<void>(`/projects/${id}/tasks/${taskId}/comments`, { method: "POST", body: { body } }),
  edit: ({ id, commentId, body }: { id: number; commentId: number; body: string }) =>
    api<void>(`/projects/${id}/comments/${commentId}`, { method: "PATCH", body: { body } }),
  remove: ({ id, commentId }: { id: number; commentId: number }) =>
    api<void>(`/projects/${id}/comments/${commentId}`, { method: "DELETE" }),
};

type Move = { taskId: number; column_id: number; position: number };

function moved(tasks: BoardTask[], { taskId, column_id, position }: Move): BoardTask[] {
  const task = tasks.find((x) => x.id === taskId);
  if (!task) return tasks;
  const rest = tasks.filter((x) => x !== task);
  const siblings = rest.filter((x) => x.column_id === column_id);
  const at = position < siblings.length ? rest.indexOf(siblings[position]) : rest.length;
  return [...rest.slice(0, at), { ...task, column_id }, ...rest.slice(at)];
}

/** Moves a card at once on screen; the server's answer then confirms or corrects it. */
export function useMoveTask(id: number) {
  const qc = useQueryClient();
  const key = [...keys.projects, id, "board"];
  return useMutation({
    mutationFn: (v: Move) => boardApi.moveTask({ id, ...v }),
    scope: CARD_QUEUE,
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<Board>(key, (board) => board && { ...board, tasks: moved(board.tasks, v) });
    },
    // Everything about projects: a card put in or out of Done moves in My kanban too.
    onSettled: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

type MyMove = { taskId: number; column_id: number | null; position: number };

/** A move on My kanban (`personal` is my personal project): my cards move for real, project cards
 *  only in my own order. Both kinds share one order per column, applied at once on screen. */
export function useMoveMine(personal: number) {
  const qc = useQueryClient();
  const boardKey = [...keys.projects, personal, "board"];
  const mineKey = [...keys.projects, "mine", "board"];
  return useMutation({
    mutationFn: ({ taskId, column_id, position }: MyMove) => api<void>("/me/board/move", { method: "POST", body: { task_id: taskId, column_id, position } }),
    scope: CARD_QUEUE,
    onMutate: async ({ taskId, column_id, position }) => {
      await Promise.all([qc.cancelQueries({ queryKey: boardKey }), qc.cancelQueries({ queryKey: mineKey })]);
      const own = qc.getQueryData<Board>(boardKey);
      const mine = qc.getQueryData<MyBoard>(mineKey);
      if (!own || !mine) return;
      // The target column's order, without the moving card, then with it at `position`.
      const order = [
        ...own.tasks.filter((t) => t.column_id === column_id && t.id !== taskId).map((t) => ({ id: t.id, at: t.position, filed: false })),
        ...mine.tasks.filter((t) => t.personal_column_id === column_id && column_id !== null && t.id !== taskId).map((t) => ({ id: t.id, at: t.personal_position ?? 0, filed: true })),
      ].sort((a, b) => a.at - b.at || Number(a.filed) - Number(b.filed));
      const filed = mine.tasks.some((t) => t.id === taskId);
      order.splice(position, 0, { id: taskId, at: 0, filed });
      const rank = new Map(order.map((o, i) => [o.id, i]));
      qc.setQueryData<Board>(boardKey, {
        ...own,
        tasks: own.tasks
          .map((t) => (t.id === taskId && column_id !== null ? { ...t, column_id } : t))
          .map((t) => (rank.has(t.id) ? { ...t, position: rank.get(t.id)! } : t)),
      });
      qc.setQueryData<MyBoard>(mineKey, {
        ...mine,
        tasks: mine.tasks.map((t) =>
          t.id === taskId ? { ...t, personal_column_id: column_id, personal_position: column_id === null ? null : rank.get(t.id)! } : rank.has(t.id) ? { ...t, personal_position: rank.get(t.id)! } : t,
        ),
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}
