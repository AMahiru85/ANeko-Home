type Repository = {
  description: string;
  language: string;
  stars: number;
  forks: number;
  avatar: string;
};

const cache = new Map<string, { time: number; result: Promise<Repository> }>();

async function loadRepository(repo: string): Promise<Repository> {
  const response = await fetch(`https://api.github.com/repos/${repo}`, {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw new Error('GitHub repository unavailable');
  const data = await response.json();
  if (!Number.isFinite(data.stargazers_count) || !Number.isFinite(data.forks_count)) {
    throw new Error('Invalid GitHub repository');
  }
  return {
    description: typeof data.description === 'string' ? data.description : '',
    language: typeof data.language === 'string' ? data.language : '',
    stars: data.stargazers_count,
    forks: data.forks_count,
    avatar: /^https:\/\/avatars\.githubusercontent\.com\//.test(data.owner?.avatar_url) ? data.owner.avatar_url : '',
  };
}

// Share in-flight requests and recent results across repeated cards and page transitions.
export function repository(repo: string) {
  const key = repo.toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < 600000) return cached.result;
  const result = loadRepository(repo).catch(error => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { time: Date.now(), result });
  return result;
}
