import axios from "axios";
import VoAuth from "./modules/VoAuth";

(function () {
  axios.defaults.withCredentials = true;
  axios.defaults.headers.common["X-Requested-With"] = "XMLHttpRequest";

  axios.interceptors.request.use(req => {
    const token = VoAuth.getToken();
    if (!req.headers.Authorization && token) {
      req.headers.Authorization = `Bearer ${token.access_token}`;
    }
    return req;
  });

  axios.interceptors.response.use(res => res, async error => {
    const config = error?.config;
    // These endpoints must not recursively renew or log out through themselves.
    if (!config || /\/(?:oauth\/token|logout)(?:\?|$)/.test(config.url || "")) {
      return Promise.reject(error);
    }
    // Validation (400) and permission (403) errors are not expired sessions.
    if (error.response?.status === 401 && !config._retry) {
      config._retry = true;
      const failedToken = String(config.headers?.Authorization || "").replace(/^Bearer /, "");
      try {
        const token = await VoAuth.refreshToken(failedToken);
        config.headers.Authorization = `Bearer ${token.access_token}`;
      } catch (refreshError) {
        void VoAuth.handleAuthFailure(refreshError);
        return Promise.reject(refreshError);
      }
      return axios(config);
    }
    return Promise.reject(error);
  });
})();
