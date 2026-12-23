import axios from 'axios';
import { getToken, setToken, clearTokens, isSessionExpired } from '@/lib/token-storage';
import { expireSession } from '@/lib/session';
import { isCredentialEndpoint } from '@/lib/auth-paths';
import { fileNameFrom } from '@/lib/download';
import { allPages } from '@/lib/paging';

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

// Shared axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// ── Request interceptor: attach token + lang ──────────────
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    // A session older than 12 h is over: do not even send the request, send the user to the login page.
    if (!isCredentialEndpoint(config.url) && isSessionExpired()) {
      expireSession('expired');
      return Promise.reject(new axios.CanceledError('Session expired'));
    }

    // Fix UPLOAD-01: when the request body is FormData, delete the instance-level
    // 'Content-Type: application/json' header so the browser/axios can set the
    // correct 'Content-Type: multipart/form-data; boundary=...' automatically.
    // axios v1.x is supposed to handle this, but in some versions the instance
    // default survives the merge and reaches the server unchanged.  If Django
    // receives 'application/json' instead of 'multipart/form-data' it uses
    // JSONParser, request.FILES is empty, and perform_create raises HTTP 400
    // {'file': 'A file is required.'} — which the frontend shows as
    // "Some documents failed to upload".
    if (config.data instanceof FormData) {
      delete (config.headers as Record<string, unknown>)['Content-Type'];
    }

    // Fix: use token-storage helper — reads from both localStorage & sessionStorage
    const token = getToken('access_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;

    // Fix BUG-15: wrap in try/catch — localStorage throws in Safari ITP / incognito / quota exceeded.
    let lang = 'en';
    try { lang = (typeof window !== 'undefined' && localStorage.getItem('sx_lang')) || 'en'; } catch { /* ignore */ }
    config.headers['Accept-Language'] = lang;
    // Fix M-2: only append ?lang= on safe/read methods (GET, HEAD, OPTIONS).
    // Appending it to POST/PUT/PATCH/DELETE mutations is redundant (Accept-Language
    // header already carries the preference) and risks confusing backend URL routing.
    const method = (config.method || 'get').toUpperCase();
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      config.params = { ...(config.params || {}), lang };
    }
  }
  return config;
});

// ── Response interceptor: silent JWT refresh on 401 ───────
let isRefreshing  = false;
// Fix CRITICAL: reject(unknown) instead of any; null-guard before resolve() so a
// null token doesn't propagate as a Bearer header through the non-null assertion.
let failedQueue: { resolve: (t: string) => void; reject: (e: unknown) => void }[] = [];

const flushQueue = (error: unknown, token: string | null) => {
  failedQueue.forEach((p) => {
    if (error)         p.reject(error);
    else if (token !== null) p.resolve(token);
    else p.reject(new Error('Token refresh produced a null access token'));
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const orig = error.config;
    // A 401 from the login / Google credential endpoints means "wrong credentials": hand it
    // straight to the caller so the login page can show the error. Refreshing a session that
    // doesn't exist (and redirecting to /login) would reload the page and wipe the message.
    if (error.response?.status !== 401 || orig._retry || isCredentialEndpoint(orig?.url)) {
      return Promise.reject(error);
    }

    const refresh = getToken('refresh_token');
    if (!refresh) {
      // Fix CRIT-02: flush the queue before redirecting so any requests that
      // stacked up in failedQueue while isRefreshing=true are rejected cleanly
      // rather than being left as unresolved promises (memory leak + hung UX).
      flushQueue(error, null);
      if (typeof window !== 'undefined') {
        clearTokens();
        window.location.replace('/login');        // replace(): no protected page left in the history stack
      }
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then((token) => {
        orig.headers.Authorization = `Bearer ${token}`;
        return api(orig);
      });
    }

    orig._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.post(`${API_URL}/api/v1/auth/token/refresh/`, { refresh });
      // setToken respects the storage where the refresh token currently lives
      setToken('access_token', data.access);
      // Fix R6-02: ROTATE_REFRESH_TOKENS=True means the old refresh token is
      // blacklisted server-side after each refresh cycle.  Without storing the
      // new refresh token the next 401-refresh will fail → forced logout.
      if (data.refresh) setToken('refresh_token', data.refresh);
      api.defaults.headers.common.Authorization = `Bearer ${data.access}`;
      flushQueue(null, data.access);
      orig.headers.Authorization = `Bearer ${data.access}`;
      return api(orig);
    } catch (err) {
      flushQueue(err, null);
      // Only a definite answer from the server ends the session (refresh token expired / blacklisted / invalid /
      // 12 h limit reached). A network failure or a 5xx while refreshing must NOT log the user out.
      const status = (err as { response?: { status?: number } })?.response?.status;
      if ((status === 401 || status === 400 || status === 403) && typeof window !== 'undefined') expireSession('expired');
      return Promise.reject(err);
    } finally {
      isRefreshing = false;
    }
  }
);

/** Delete a record. 404 means it is already gone, in another tab for example: nothing left to do. */
const deleteForGood = async (path: string): Promise<void> => {
  await api.delete(path, { validateStatus: (status) => (status >= 200 && status < 300) || status === 404 });
};

/* ════════════════════════════════════════════════════════
   Attempt API
   ════════════════════════════════════════════════════════ */
export const attemptAPI = {
  getMyAttempts: async () => {
    const { data } = await api.get('/api/v1/attempts/my_attempts/');
    return data;
  },

  // Fix HIGH-06: accept an optional AbortSignal so callers (results page) can
  // cancel the request when the component unmounts, preventing state updates
  // on an already-unmounted component.
  getAttempt: async (id: number, signal?: AbortSignal) => {
    const { data } = await api.get(`/api/v1/attempts/${id}/`, signal ? { signal } : {});
    return data;
  },

  /**
   * Start a new attempt for the given survey.
   * @param surveyId   - The survey to attempt.
   * @param sector     - Optional industry sector code (e.g. 'tech', 'agri').
   *                     When provided the backend stores it on the attempt so
   *                     sector-specific questions are included in the questionnaire.
   *                     Omit or pass '' for a universal (no-sector) attempt.
   */
  startAttempt: async (surveyId: number, sector?: string, cycleName?: string) => {
    const payload: Record<string, number | string> = { survey: surveyId };
    if (sector) payload.selected_sector = sector;
    if (cycleName !== undefined && cycleName !== null) payload.cycle_name = cycleName;
    const { data } = await api.post('/api/v1/attempts/', payload);
    return data;
  },

  submitAnswer: async (
    attemptId:       number,
    questionId:      number,
    choiceId:        number | null,
    choiceIds?:      number[],
    notes?:          string,
    textAnswer?:     string,
    notApplicable?:  boolean,
    numericalValue?: string,
  ) => {
    const payload: Record<string, number | number[] | string | boolean | null | undefined> = {
      attempt: attemptId,
      question: questionId,
    };
    // When N/A is toggled on, send no choice — the backend clears them via validate().
    if (!notApplicable) {
      if (choiceIds && choiceIds.length > 0) payload.choices_ids = choiceIds;
      else if (choiceId !== null && choiceId !== undefined) payload.choice = choiceId;
    }
    // Fix M-29: always include notes/text_answer even when empty so the backend
    // clears the field if the user had previously typed something and then erased it.
    // The old `if (notes)` guard skipped the empty string, leaving stale data on the server.
    payload.notes           = notes           ?? '';
    payload.text_answer     = textAnswer      ?? '';
    payload.not_applicable  = notApplicable   ?? false;
    if (numericalValue !== undefined && numericalValue !== '') {
      payload.numerical_value = numericalValue;
    }
    const { data } = await api.post('/api/v1/answers/', payload);
    return data;  // includes { id, ... }
  },

  completeAttempt: async (id: number) => {
    const { data } = await api.post(`/api/v1/attempts/${id}/complete/`);
    return data;
  },

  /**
   * Save the full list of bookmarked (flagged) question IDs for an attempt.
   * Replaces the server-side list on every call — pass the complete current set.
   * Fire-and-forget: callers should silently ignore errors; localStorage is the
   * fallback if this request fails.
   */
  updateBookmarks: async (attemptId: number, questionIds: number[]) => {
    const { data } = await api.patch(`/api/v1/attempts/${attemptId}/bookmarks/`, {
      bookmarked_questions: questionIds,
    });
    return data;
  },

  /**
   * Consolidated GRI report of one assessment cycle: the latest completed attempt
   * of each phase, with the combined score + grade, and the cycles to choose from.
   * Without a cycle (null) the backend takes the one with the most recent result.
   */
  getCombinedReport: async (cycle: string | null = null) => {
    const { data } = await api.get('/api/v1/attempts/combined_report/', { params: cycle === null ? {} : { cycle } });
    return data;
  },

  /** Fetch all documents uploaded by the current user (central library). */
  getMyDocuments: <T>() =>
    allPages<T>(async (page) => (await api.get('/api/v1/documents/', { params: { page } })).data),

  /** Delete one of the user's own assessments with its answers, notes, documents and score. */
  deleteAttempt: (id: number) => deleteForGood(`/api/v1/attempts/${id}/`),

  /** Delete one of the user's own documents. A completed assessment gets its score calculated again. */
  deleteDocument: (id: number) => deleteForGood(`/api/v1/documents/${id}/`),

  /** Upload a supporting document for a saved answer.
   *
   * Fix R5-C-02: migrated from native `fetch` to the shared `api` axios instance
   * so the 401-refresh interceptor fires automatically when the access token
   * expires mid-upload, instead of silently failing with a 401.
   * Fix R7-10: do NOT set Content-Type manually — when the body is a FormData
   * instance, axios automatically sets Content-Type: multipart/form-data WITH
   * the correct boundary parameter.  Manually setting the header removes the
   * auto-generated boundary, causing the server to return HTTP 400.
   */
  uploadDocument: async (answerId: number, file: File, title?: string): Promise<{
    id: number;
    title: string;
    description: string;
    file: string;
    uploaded_at: string;
    file_size: number;
    file_size_display: string;
  }> => {
    const form = new FormData();
    form.append('answer', String(answerId));
    form.append('file',   file);
    form.append('title',  title || file.name);

    // No explicit Content-Type header — axios injects multipart/form-data + boundary automatically.
    const { data } = await api.post('/api/v1/documents/', form);
    return data;
  },
};

/* ════════════════════════════════════════════════════════
   File downloads
   ════════════════════════════════════════════════════════ */

/**
 * Download a file from an API endpoint that needs the user's login.
 * A plain <a href> to it answers 401: the browser sends no token with a link.
 */
export async function downloadFile(path: string, fallbackName: string, params?: Record<string, string | number | undefined>) {
  const res = await api.get(path, { params, responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameFrom(res.headers['content-disposition']) || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);   // some browsers read it only after the click returns
}

export const documentDownloadPath = (id: number) => `/api/v1/documents/${id}/download/`;
export const questionAttachmentPath = (id: number) => `/api/v1/questions/${id}/attachment/`;
export const lessonAttachmentPath = (id: number) => `/api/v1/lesson-attachments/${id}/download/`;

/* ════════════════════════════════════════════════════════
   Action Plan API
   ════════════════════════════════════════════════════════ */
export interface ActionTask {
  id: number;
  attempt: number | null;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: 'todo' | 'in_progress' | 'done' | 'wont_do';
  due_date: string | null;    // ISO date string
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ActionTaskPayload {
  attempt?: number | null;
  title: string;
  description?: string;
  category?: string;
  priority?: string;
  status?: ActionTask['status'];
  due_date?: string | null;
  notes?: string;
}

export const actionTaskAPI = {
  /** List all action tasks for the current user, optionally filtered by attempt or status. */
  getMyTasks: async (params?: { attempt?: number; status?: string }) => {
    return allPages<ActionTask>(async (page) =>
      (await api.get('/api/v1/action-tasks/', { params: { ...params, page } })).data);
  },

  /** Create a new action task from a recommendation or manually. */
  createTask: async (payload: ActionTaskPayload) => {
    const { data } = await api.post('/api/v1/action-tasks/', payload);
    return data as ActionTask;
  },

  /** Partially update a task (e.g. change status, add notes, set due date). */
  updateTask: async (id: number, payload: Partial<ActionTaskPayload>) => {
    const { data } = await api.patch(`/api/v1/action-tasks/${id}/`, payload);
    return data as ActionTask;
  },

  /** Remove a task. */
  deleteTask: async (id: number) => {
    await api.delete(`/api/v1/action-tasks/${id}/`);
  },
};

/* ════════════════════════════════════════════════════════
   Survey API
   ════════════════════════════════════════════════════════ */
export const surveyAPI = {
  getSurveys: async () => {
    const { data } = await api.get('/api/v1/surveys/');
    return data;
  },
  getSurvey: async (id: number) => {
    const { data } = await api.get(`/api/v1/surveys/${id}/`);
    return data;
  },
  /**
   * Fetch questions for a survey, filtered by the attempt's selected sector.
   * The backend returns: universal questions (sector='') + questions matching
   * the attempt's sector.  For a combined survey this gives 172+8 = 180 Qs.
   * Without `attemptId` it returns ALL active questions (unfiltered).
   */
  getQuestions: async (surveyId: number, attemptId?: number) => {
    const params = attemptId ? { attempt: attemptId } : {};
    const { data } = await api.get(`/api/v1/surveys/${surveyId}/questions/`, { params });
    return data as unknown[];
  },
};

/* ════════════════════════════════════════════════════════
   User API
   ════════════════════════════════════════════════════════ */
export interface ProfilePayload {
  first_name?: string;
  last_name?:  string;
  email?:      string;
  company_name?: string;
  phone?:      string;
}

export const userAPI = {
  getProfile: async () => {
    const { data } = await api.get('/api/v1/users/me/');
    return data;
  },
  updateProfile: async (payload: ProfilePayload) => {
    const { data } = await api.patch('/api/v1/users/update_me/', payload);
    return data;
  },
  changePassword: async (oldPassword: string, newPassword: string) => {
    const { data } = await api.post('/api/v1/users/change_password/', {
      old_password: oldPassword,
      new_password: newPassword,
    });
    return data;
  },
  /** Delete the user's own account with everything in it. Someone who signs in only with Google has no
   *  password and confirms with the username. */
  deleteAccount: async (confirmation: { password: string } | { username: string }): Promise<void> => {
    await api.post('/api/v1/users/delete_me/', confirmation);
  },
  forgotPassword: async (email: string) => {
    const { data } = await api.post('/api/v1/users/forgot_password/', { email });
    return data;
  },
  resetPassword: async (uid: string, token: string, newPassword: string) => {
    const { data } = await api.post('/api/v1/users/reset_password/', {
      uid,
      token,
      new_password: newPassword,
    });
    return data;
  },
};

/* ════════════════════════════════════════════════════════
   E-Learning API
   ════════════════════════════════════════════════════════ */
export const elearningAPI = {
  getCourses: async () => {
    const { data } = await api.get('/api/v1/courses/');
    return data;
  },
  getCourse: async (id: number) => {
    const { data } = await api.get(`/api/v1/courses/${id}/`);
    return data;
  },
  getLessons: async (courseId?: number) => {
    // Fix L-07: use axios params instead of template-literal URL construction
    // so the value is properly encoded and the pattern stays consistent with
    // the rest of the API helpers.
    const { data } = await api.get('/api/v1/lessons/', {
      params: courseId !== undefined ? { course: courseId } : undefined,
    });
    return data;
  },
  getLesson: async (id: number) => {
    const { data } = await api.get(`/api/v1/lessons/${id}/`);
    return data;
  },
  completeLesson: async (id: number) => {
    const { data } = await api.post(`/api/v1/lessons/${id}/complete/`);
    return data;
  },
  getMyProgress: async () => {
    const { data } = await api.get('/api/v1/lesson-progress/my_progress/');
    return data;
  },
};

export default api;
