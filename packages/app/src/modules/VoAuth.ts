import axios from "axios";
import crypto from "crypto-js";
import { Ability, AnyMongoAbility } from "@casl/ability";

import * as Helpers from "./VoHelpers";
import VoBase from "./VoBase";
import VoApi from "./VoApi";
import VoRouter from "./VoRouter";
import VoConfig from "./VoConfig";
import { VoTokenType } from "../global";
import VoGroups from "./VoGroups";
import JsCookies from "js-cookie";
import { withRefreshLock } from "./RefreshLock";
import { withRequestTimeout, isSessionExpiredError } from "./RequestTimeout";

class VoAuth extends VoBase {
  state: string;
  verifier: string;
  challenge: string;
  user: any = null;
  ability: AnyMongoAbility;
  globalAbility: AnyMongoAbility;
  tokenRefreshTimeout: any;
  private refreshPromise: Promise<any> | null = null;
  private logoutPromise: Promise<boolean> | null = null;
  private authFailurePromise: Promise<void> | null = null;
  private sessionGeneration = 0;

  constructor(key: string) {
    super(key);
    this.state = "";
    this.verifier = "";
    this.challenge = "";
    this.ability = new Ability();
    this.globalAbility = new Ability();
  }

  get getAppLoginUrl() {
    const url = this.getUrl + "/authorize";
    const { state, challenge } = this.initAuth();
    const params = {
      client_id: VoConfig.get.AUTH_CLIENT_ID,
      redirect_uri: this.getAuthUrl,
      response_type: "code",
      scope: "*",
      state: state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    };
    return url + "?" + Helpers.encodeQueryData(params);
  }

  auth() {
    return new Promise(async (resolve, reject) => {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get("code");
      const state = urlParams.get("state");
      const initiatedAuth = this.getInitiatedAuth();
      try {
        if (code && state && state === initiatedAuth.state) {
          let params = {
            grant_type: "authorization_code",
            client_id: VoConfig.get.AUTH_CLIENT_ID,
            redirect_uri: this.getAuthUrl,
            code_verifier: initiatedAuth.verifier,
            code,
          };
          const url = this.getUrl + "/token";
          const response = await axios.post(url, params);
          let state = VoConfig.get.AUTH_STORAGE_STATE || "";
          // Helpers.localStorage.remove(state);
          JsCookies.remove(state, {
            domain: VoConfig.get.AUTH_DOMAIN,
            sameSite: "Lax",
          });

          let verifier = VoConfig.get.AUTH_STORAGE_VERIFIER || "";
          // Helpers.localStorage.remove(verifier);
          JsCookies.remove(verifier, {
            domain: VoConfig.get.AUTH_DOMAIN,
            sameSite: "Lax",
          });

          this.setSession(response.data);
          await this.loadUser(true);
          this.startTokenRefreshTimer();
          window.addEventListener("beforeunload", () => clearTimeout(this.tokenRefreshTimeout));
          resolve(true);
        } else {
          reject("Authorization failed");
        }
      } catch (error) {
        reject(error);
      }
    });
  }

  get getAuthUrl() {
    return VoConfig.get.BASE_URL + "" + VoConfig.get.AUTH;
  }

  logout(): Promise<boolean> {
    if (this.logoutPromise) return this.logoutPromise;
    // Invalidate a refresh already in flight before waiting for the server.
    this.sessionGeneration++;
    clearTimeout(this.tokenRefreshTimeout);
    const pending = VoApi.logout().finally(() => this.resetSession());
    this.logoutPromise = pending;
    void pending.then(
      () => { if (this.logoutPromise === pending) this.logoutPromise = null; },
      () => { if (this.logoutPromise === pending) this.logoutPromise = null; }
    );
    return pending;
  }

  handleAuthFailure(error: any): Promise<void> {
    if (!isSessionExpiredError(error)) return Promise.resolve();
    if (!this.authFailurePromise) {
      this.authFailurePromise = this.logout()
        .catch(() => undefined)
        .then(() => { VoRouter.redirectToLogout(); });
    }
    return this.authFailurePromise;
  }

  setSession(token: any, updateCookie = true) {
    this.authFailurePromise = null;
    const { access_token, refresh_token, expires_in } = token;

    if (updateCookie) {
      
      //console.log("setSession updatingCookie");
      const expiryTime = new Date().getTime() + (expires_in || 3600) * 1000;
      JsCookies.set(VoConfig.get.AUTH_STORAGE_EXPIRE_TOKEN || "", expiryTime.toString(), {
        expires: 21,
        sameSite: "Lax",
        domain: VoConfig.get.AUTH_DOMAIN,
      });

      JsCookies.set(VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN || "", refresh_token, {
        expires: 21,
        sameSite: "Lax",
        domain: VoConfig.get.AUTH_DOMAIN,
      });

      let expires = new Date(new Date().getTime() + 4 * 60 * 60 * 1000);
      JsCookies.set(VoConfig.get.AUTH_STORAGE_ACCESS_TOKEN || "", access_token, {
        expires,
        sameSite: "Lax",
        domain: VoConfig.get.AUTH_DOMAIN,
      });
    }

    axios.defaults.headers.common["Authorization"] = "Bearer " + access_token;
    let currentGroup = VoGroups.getCurrent(true);
    axios.defaults.headers.common["VoGroup"] = currentGroup ? currentGroup.id : "";
    this.startTokenRefreshTimer();
  }

  resetSession() {
    this.sessionGeneration++;
    clearTimeout(this.tokenRefreshTimeout);
    JsCookies.remove(VoConfig.get.AUTH_STORAGE_EXPIRE_TOKEN || "", {
      domain: VoConfig.get.AUTH_DOMAIN,
      sameSite: "Lax",
    });
    //console.log("Resetting session");
    const refreshTokenKey = VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN || "";
    Helpers.localStorage.remove(refreshTokenKey);
    JsCookies.remove(refreshTokenKey, {
      domain: VoConfig.get.AUTH_DOMAIN,
      sameSite: "Lax",
    });

    const accessTokenKey = VoConfig.get.AUTH_STORAGE_ACCESS_TOKEN || "";
    Helpers.localStorage.remove(accessTokenKey);
    JsCookies.remove(accessTokenKey, {
      domain: VoConfig.get.AUTH_DOMAIN,
      sameSite: "Lax",
    });

    Helpers.localStorage.remove(VoConfig.get.CURRENT_GROUP || "");
    Helpers.localStorage.remove(VoConfig.get.MASQUERADE_USER || "");
    Helpers.localStorage.remove(VoConfig.get.USER_LICENSEE || "");

    delete axios.defaults.headers.common["Authorization"];
  }

  refreshToken(failedAccessToken?: string): Promise<any> {
    if (this.logoutPromise) {
      return Promise.reject(Object.assign(new Error("Sessionen har avslutats."), { code: "AUTH_SESSION_EXPIRED" }));
    }
    if (this.refreshPromise) return this.refreshPromise;
    const token: any = this.getToken();
    // A late response can refer to a token another request already replaced.
    if (failedAccessToken && token?.access_token && token.access_token !== failedAccessToken) {
      return Promise.resolve(token);
    }
    const generation = this.sessionGeneration;
    const pending = withRefreshLock(
      `vo-refresh:${VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN}`,
      async () => {
        if (generation !== this.sessionGeneration || this.logoutPromise) {
          throw Object.assign(new Error("Sessionen har avslutats."), { code: "AUTH_SESSION_EXPIRED" });
        }
        const current: any = this.getToken();
        // Another tab may have renewed the shared cookie while we waited.
        if (current?.refresh_token && current.refresh_token !== token?.refresh_token) {
          this.setSession(current, false);
          return current;
        }
        if (!current?.refresh_token) {
          throw Object.assign(new Error("Sessionen har gått ut. Logga in igen."), { code: "AUTH_SESSION_EXPIRED" });
        }
        let response;
        try {
          response = await withRequestTimeout(
            signal => axios.post(this.getUrl + "/token", {
              grant_type: "refresh_token",
              refresh_token: current.refresh_token,
              client_id: VoConfig.get.AUTH_CLIENT_ID,
              client_secret: "",
              scope: "",
            }, { signal, timeout: 15000 }),
            15000,
            "Inloggningen kunde inte förnyas i tid. Försök igen."
          );
        } catch (error) {
          const renewed: any = this.getToken();
          // Also tolerate older tabs that do not participate in the lock.
          if (generation === this.sessionGeneration && !this.logoutPromise &&
              renewed?.refresh_token && renewed.refresh_token !== current.refresh_token) {
            this.setSession(renewed, false);
            return renewed;
          }
          throw error;
        }
        const latest: any = this.getToken();
        if (generation === this.sessionGeneration && !this.logoutPromise &&
            latest?.refresh_token && latest.refresh_token !== current.refresh_token) {
          this.setSession(latest, false);
          return latest;
        }
        if (generation !== this.sessionGeneration || !latest?.refresh_token) {
          throw Object.assign(new Error("Sessionen har ändrats."), { code: "AUTH_SESSION_EXPIRED" });
        }
        this.setSession(response.data);
        return this.getToken();
      }
    );
    this.refreshPromise = pending;
    void pending.then(
      () => { if (this.refreshPromise === pending) this.refreshPromise = null; },
      () => { if (this.refreshPromise === pending) this.refreshPromise = null; }
    );
    return pending;
  }

  startTokenRefreshTimer() {
    const expiresAt = JsCookies.get(VoConfig.get.AUTH_STORAGE_EXPIRE_TOKEN);
    if (!expiresAt) return;

    const expiresInMs = parseInt(expiresAt) - (new Date().getTime());
    const refreshAt = Math.max(1000, expiresInMs - 30000);
    clearTimeout(this.tokenRefreshTimeout);
    this.tokenRefreshTimeout = setTimeout(() => {
      void this.refreshToken().catch(error => this.handleAuthFailure(error));
    }, refreshAt);
    //console.log("Setting token refresh timeout in: ", refreshAt);
  }

  check(forceRedirect = false, forceLoad = false): Promise<any> {
    this.checkConfig();
    return new Promise(async (resolve, reject) => {
      // VC-231 | Clear up unnecessary cookies.
      let currentCookies = JsCookies.get();
      for (const cookieName in currentCookies) {
        if (
          [
            "XSRF-TOKEN",
            "voapp_redirectTo",
            "vo_organisation",
            VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN,
            VoConfig.get.AUTH_STORAGE_ACCESS_TOKEN,
            VoConfig.get.AUTH_STORAGE_EXPIRE_TOKEN,
          ].indexOf(cookieName) === -1
        ) {
          JsCookies.remove(cookieName);
          JsCookies.remove(cookieName, {
            domain: `.${VoConfig.get.AUTH_DOMAIN}`,
          });
        }
      }
      const token = this.getToken();
      if (token) {
        try {
          this.setSession(token, false);
          await this.loadUser(forceLoad);
          resolve(this.user);
        } catch (error) {
          reject(error);
        }
      } else {
        if (VoRouter.isCurrentRouterProtected() || forceRedirect) {
          VoRouter.redirectToLogin();
        } else {
          resolve(null);
        }
      }
    });
  }

  loadUser(force = false): Promise<any> {
    return new Promise(async (resolve, reject) => {
      try {
        if (!this.user || force) {
          const response = await VoApi.getUser();
          this.user = response.data.data;
          this.ability.update(this.user.permissions);
          if (VoGroups.getCurrent(true)) {
            this.globalAbility.update(this.user.globalPermissions);
          }
        }
        resolve(this.user);
      } catch (error) {
        reject(error);
      }
    });
  }

  get currentUser() {
    return this.user;
  }

  get isOnlyValidigCandidate() {
    if (this.user?.validig) {
      return this.user?.roles?.length == 1 && this.user?.roles.find((r: any) => r.name ==="candidate");
    }
    return false;
  }

  getToken(): VoTokenType | void {
    try {
      const refreshToken = JsCookies.get(VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN || "");
      const accessToken = JsCookies.get(VoConfig.get.AUTH_STORAGE_ACCESS_TOKEN || "");
      const expiryToken = JsCookies.get(VoConfig.get.AUTH_STORAGE_EXPIRE_TOKEN || "");

      // let tokenTypeKey = VoConfig.get.AUTH_STORAGE_TOKEN_TYPE || "";
      // const tokenType = JsCookies.get(tokenTypeKey);

      // let expiresInKey = VoConfig.get.AUTH_STORAGE_EXPIRES_IN || "";
      // const expiresIn = JsCookies.get(expiresInKey);

      // if (refreshToken && accessToken && tokenType && expiresIn) {
      if (refreshToken) {
        return {
          refresh_token: refreshToken,
          access_token: accessToken || "",
          expiry_token: expiryToken || "",
          // token_type: tokenType,
          // expires_in: expiresIn,
        };
      }
    } catch (error) {
      throw error;
    }
  }

  initAuth(): { state: string; challenge: string } {
    try {
      const state = Helpers.createRandomString(40);
      const verifier = Helpers.createRandomString(128);
      const challenge = Helpers.base64Url(crypto.SHA256(verifier));

      const stateKey = VoConfig.get.AUTH_STORAGE_STATE || "";
      Helpers.localStorage.remove(stateKey);
      JsCookies.set(stateKey, state, {
        expires: 1,
        sameSite: "Lax",
        domain: VoConfig.get.AUTH_DOMAIN,
      });

      const verifierKey = VoConfig.get.AUTH_STORAGE_VERIFIER || "";
      Helpers.localStorage.remove(verifierKey);
      JsCookies.set(verifierKey, verifier, {
        expires: 1,
        sameSite: "Lax",
        domain: VoConfig.get.AUTH_DOMAIN,
      });

      const accessTokenKey = VoConfig.get.AUTH_STORAGE_ACCESS_TOKEN || "";
      Helpers.localStorage.remove(accessTokenKey);
      JsCookies.remove(accessTokenKey, {
        domain: VoConfig.get.AUTH_DOMAIN,
        sameSite: "Lax",
        expires: 1,
      });

      const refreshTokenKey = VoConfig.get.AUTH_STORAGE_REFRESH_TOKEN || "";
      Helpers.localStorage.remove(refreshTokenKey);
      JsCookies.remove(refreshTokenKey, {
        domain: VoConfig.get.AUTH_DOMAIN,
        sameSite: "Lax",
        expires: 1,
      });

      // let tokenTypeKey = VoConfig.get.AUTH_STORAGE_TOKEN_TYPE || "";
      // Helpers.localStorage.remove(tokenTypeKey);
      // JsCookies.remove(tokenTypeKey, {
      //   domain: VoConfig.get.AUTH_DOMAIN,
      //   sameSite: "Lax",
      //   expires: 12,
      // });

      return {
        state,
        challenge,
      };
    } catch (error) {
      throw error;
    }
  }

  getInitiatedAuth(): { state: string; verifier: string } {
    let stateKey = VoConfig.get.AUTH_STORAGE_STATE || "";
    // const state = Helpers.localStorage.get(stateKey);
    const state = JsCookies.get(stateKey);

    let verifierKey = VoConfig.get.AUTH_STORAGE_VERIFIER || "";
    // const verifier = Helpers.localStorage.get(verifierKey);
    const verifier = JsCookies.get(verifierKey);

    return {
      state: state || "",
      verifier: verifier || "",
    };
  }
}

export default new VoAuth("auth");
