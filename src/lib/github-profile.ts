import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';

export const GITHUB_USERNAME = 'AMahiru85';
export const GITHUB_PROFILE_URL = `https://github.com/${GITHUB_USERNAME}`;

interface GitHubProfile {
  name: string;
  bio: string;
  location: string;
  avatar: string;
  publicRepos: number;
  followers: number;
  following: number;
}

interface GitHubContributions {
  days: Array<{ date: string; count: number; level: number }>;
  total: number;
}

interface GitHubProfileData {
  profile: GitHubProfile | null;
  contributions: GitHubContributions | null;
}

const PROFILE_CACHE_KEY = `home-new:github-profile:v1:${GITHUB_USERNAME.toLowerCase()}`;
const CACHE_LIFETIME_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 9000;
const PROFILE_API_URL = `https://api.github.com/users/${GITHUB_USERNAME}`;
const CONTRIBUTIONS_API_URL = `https://github-contributions-api.jogruber.de/v4/${GITHUB_USERNAME}?y=last`;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readCount(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function normalizeProfile(value: unknown): GitHubProfile {
  if (!isRecord(value) || typeof value.login !== 'string') {
    throw new Error('Invalid GitHub profile');
  }
  return {
    name: readString(value.name) || value.login,
    bio: readString(value.bio),
    location: readString(value.location),
    avatar: readString(value.avatar_url),
    publicRepos: readCount(value.public_repos),
    followers: readCount(value.followers),
    following: readCount(value.following),
  };
}

function normalizeContributions(value: unknown): GitHubContributions {
  if (!isRecord(value) || !Array.isArray(value.contributions)) {
    throw new Error('Invalid GitHub contributions');
  }
  const days = value.contributions.filter(isRecord)
    .filter(day => typeof day.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.date))
    .map(day => ({
      date: readString(day.date),
      count: readCount(day.count),
      level: Math.min(4, readCount(day.level)),
    }));
  const reportedTotal = isRecord(value.total) ? value.total.lastYear : undefined;
  return {
    days,
    total: typeof reportedTotal === 'number' && Number.isFinite(reportedTotal)
      ? readCount(reportedTotal) : days.reduce((total, day) => total + day.count, 0),
  };
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/vnd.github+json, application/json' },
  });
  if (!response.ok) throw new Error(`GitHub request failed (${response.status})`);
  return response.json();
}

function isCachedData(value: unknown): value is GitHubProfileData {
  if (!isRecord(value)) return false;
  const { profile, contributions } = value;
  const hasStrings = (item: JsonRecord, keys: string[]) => keys.every(key => typeof item[key] === 'string');
  const hasNumbers = (item: JsonRecord, keys: string[]) => keys.every(key => typeof item[key] === 'number' && Number.isFinite(item[key]));
  return (profile === null || isRecord(profile)
      && hasStrings(profile, ['name', 'bio', 'location', 'avatar'])
      && hasNumbers(profile, ['publicRepos', 'followers', 'following']))
    && (contributions === null || isRecord(contributions) && hasNumbers(contributions, ['total'])
      && Array.isArray(contributions.days) && contributions.days.every(day => isRecord(day)
        && hasStrings(day, ['date']) && hasNumbers(day, ['count', 'level'])));
}

function readCache(): { cachedAt: number; data: GitHubProfileData } | null {
  try {
    const cached: unknown = JSON.parse(window.localStorage.getItem(PROFILE_CACHE_KEY) || 'null');
    if (!isRecord(cached) || typeof cached.cachedAt !== 'number'
      || !Number.isFinite(cached.cachedAt) || cached.cachedAt > Date.now()
      || !isCachedData(cached.data)) return null;
    // Existing v1 cache entries may include older widget sections.
    return {
      cachedAt: cached.cachedAt,
      data: { profile: cached.data.profile, contributions: cached.data.contributions },
    };
  } catch {
    return null;
  }
}

function writeCache(data: GitHubProfileData): void {
  try {
    window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({ cachedAt: Date.now(), data }));
  } catch {
    // The widget can still show live data if browser storage is unavailable.
  }
}

export function useGitHubProfile() {
  const data = shallowRef<GitHubProfileData>({ profile: null, contributions: null });
  const loading = ref(true);
  let controller: AbortController | null = null;
  let disposed = false;

  async function refresh(): Promise<void> {
    if (disposed || typeof window === 'undefined') return;
    controller?.abort();
    const requestController = new AbortController();
    controller = requestController;
    loading.value = true;
    const timeout = window.setTimeout(() => requestController.abort(), REQUEST_TIMEOUT_MS);

    try {
      const [profileResult, contributionsResult] = await Promise.allSettled([
        fetchJson(PROFILE_API_URL, requestController.signal).then(normalizeProfile),
        fetchJson(CONTRIBUTIONS_API_URL, requestController.signal).then(normalizeContributions),
      ]);
      if (disposed || controller !== requestController) return;

      // Keep previously loaded sections when an individual endpoint is unavailable.
      if (profileResult.status === 'rejected' && contributionsResult.status === 'rejected') return;
      const nextData = {
        profile: profileResult.status === 'fulfilled' ? profileResult.value : data.value.profile,
        contributions: contributionsResult.status === 'fulfilled' ? contributionsResult.value : data.value.contributions,
      };
      data.value = nextData;
      writeCache(nextData);
    } finally {
      window.clearTimeout(timeout);
      if (!disposed && controller === requestController) {
        controller = null;
        loading.value = false;
      }
    }
  }

  onMounted(() => {
    const cached = readCache();
    if (cached) {
      data.value = cached.data;
      if (Date.now() - cached.cachedAt < CACHE_LIFETIME_MS) {
        loading.value = false;
        return;
      }
    }
    void refresh();
  });

  onBeforeUnmount(() => {
    disposed = true;
    controller?.abort();
    controller = null;
  });

  return { data, loading, refresh };
}
