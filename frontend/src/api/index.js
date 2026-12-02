import axios from 'axios';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

// Attach JWT to every request
API.interceptors.request.use(config => {
  const token = localStorage.getItem('rmt_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally
API.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('rmt_token');
      localStorage.removeItem('rmt_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Auth
export const authApi = {
  register: data => API.post('/auth/register', data),
  login:    data => API.post('/auth/login', data),
  profile:  ()   => API.get('/auth/profile'),
};

// Roadmaps
export const roadmapApi = {
  createInterest:     data               => API.post('/roadmap/interest', data),
  regenerateInterest: (interestId, data) => API.post(`/roadmap/interest/${interestId}/regenerate`, data),
  deactivateInterest: (interestId)       => API.post(`/roadmap/interest/${interestId}/deactivate`),
  getAll:             ()                 => API.get('/roadmap/all'),
  getInterests:       ()                 => API.get('/roadmap/interests'),
  getHistory:         ()                 => API.get('/roadmap/history'),
  getOne:             id                 => API.get(`/roadmap/${id}`),
  advanceWeek:        id                 => API.post(`/roadmap/${id}/advance-week`),
};

// Progress
export const progressApi = {
  dashboard:        ()          => API.get('/progress/dashboard'),
  currentTasks:     ()          => API.get('/progress/current-tasks'),
  weeklyTasks:      (rid, wk)   => API.get(`/progress/tasks/${rid}/week/${wk}`),
  completeTask:     (tid, data) => API.post(`/progress/task/${tid}/complete`, data),
  milestones:       rid         => API.get(`/progress/milestones/${rid}`),
  achieveMilestone: (mid, data) => API.post(`/progress/milestone/${mid}/achieve`, data),
  weeklyMessage:    ()          => API.get('/progress/weekly-message'),
  history:          params      => API.get('/progress/history', { params }),
  analytics:        ()          => API.get('/progress/analytics'),
};

// ML (experimental progress classification)
export const mlApi = {
  progressStatus: () => API.get('/ml/progress-status'),
};

export default API;
