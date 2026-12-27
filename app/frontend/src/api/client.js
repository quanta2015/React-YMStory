import axios from "axios";

export const TOKEN_KEY = "ym_story_token";
export const USER_KEY = "ym_story_user";

const client = axios.create({
  baseURL: "/api",
  timeout: 60000
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    // Decode JSON error payloads returned from responseType: "blob" requests
    if (error.response && error.response.data instanceof Blob) {
      const contentType = error.response.data.type || error.response.headers?.["content-type"] || "";
      if (contentType.includes("json") || contentType.includes("text")) {
        try {
          const text = await error.response.data.text();
          error.response.data = JSON.parse(text);
        } catch {
          // Leave as-is if not JSON
        }
      }
    }
    if (error.response && error.response.status === 401) {
      const isLogin = error.config?.url?.includes("/auth/login");
      if (!isLogin) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        if (window.location.pathname !== "/login") {
          window.location.href = "/login";
        }
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(err, fallback = "操作失败，请稍后重试") {
  return err?.response?.data?.message || err?.message || fallback;
}

export async function downloadFile(url, params = {}, fallbackName = "export.xlsx") {
  const res = await client.get(url, { params, responseType: "blob" });
  const disposition = res.headers["content-disposition"] || "";
  let filename = fallbackName;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match && utf8Match[1]) {
    filename = decodeURIComponent(utf8Match[1]);
  }
  saveBlob(res.data, filename);
}

export function saveBlob(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

export default client;
