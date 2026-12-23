// Browser-side: fetches through /api/rss/proxy, stores in Dexie.
import { db } from "@/lib/db";
import type { Feed, Article, RssRule } from "@/types/feed";
import { randomId } from "@/lib/utils";

type ProxyItem = {
  title?: string;
  link?: string;
  content?: string;
  contentSnippet?: string;
  isoDate?: string;
  author?: string;
  categories: string[];
};

export async function fetchFeed(feed: Feed): Promise<Article[]> {
  try {
    const res = await fetch(`/api/rss/proxy/?url=${encodeURIComponent(feed.url)}`);
    const feedData: { items: ProxyItem[]; error?: { message?: string } } = await res.json();
    if (!res.ok) throw new Error(feedData.error?.message ?? `HTTP ${res.status}`);
    const now = Date.now();
    const articles: Article[] = [];

    for (const item of feedData.items) {
      if (!item.link || !item.title) continue;

      const isoDate = item.isoDate ?? new Date().toISOString();
      const articleId = `art_${randomId()}`;

      articles.push({
        id: articleId,
        feedId: feed.id,
        title: item.title,
        link: item.link,
        content: item.content,
        contentSnippet: item.contentSnippet,
        isoDate,
        author: item.author,
        categories: [...item.categories, feed.category],
        tags: [],
        read: false,
        starred: false,
        createdAt: now,
      });
    }

    await db.feeds.update(feed.id, { lastFetched: now, lastError: undefined });
    return articles;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    await db.feeds.update(feed.id, { lastError: message, lastFetched: Date.now() });
    throw error;
  }
}

export async function fetchAllEnabledFeeds(): Promise<Article[]> {
  const feeds = await db.feeds.filter((f) => f.enabled).toArray();
  const allArticles: Article[] = [];

  for (const feed of feeds) {
    try {
      const articles = await fetchFeed(feed);
      allArticles.push(...articles);
    } catch (error) {
      console.error(`Failed to fetch feed ${feed.title}:`, error);
    }
  }

  return allArticles;
}

export async function applyRules(articles: Article[]): Promise<Article[]> {
  const rules = await db.rules.filter((r) => r.enabled).toArray();
  if (rules.length === 0) return articles;

  for (const article of articles) {
    for (const rule of rules) {
      if (matchesRule(article, rule)) {
        applyActions(article, rule);
      }
    }
  }
  return articles;
}

function matchesRule(article: Article, rule: RssRule): boolean {
  const results = rule.conditions.map((cond) => evaluateCondition(article, cond));
  return rule.match === "all" ? results.every((r) => r) : results.some((r) => r);
}

function evaluateCondition(article: Article, cond: RssRule["conditions"][0]): boolean {
  let value = "";
  switch (cond.field) {
    case "title":
      value = article.title;
      break;
    case "content":
      value = article.content ?? article.contentSnippet ?? "";
      break;
    case "author":
      value = article.author ?? "";
      break;
    case "feedTitle":
      return false;
    case "category":
      value = article.categories.join(" ");
      break;
  }

  const searchValue = cond.caseSensitive ? value : value.toLowerCase();
  const condValue = cond.caseSensitive ? cond.value : cond.value.toLowerCase();

  switch (cond.operator) {
    case "contains":
      return searchValue.includes(condValue);
    case "notContains":
      return !searchValue.includes(condValue);
    case "equals":
      return searchValue === condValue;
    case "startsWith":
      return searchValue.startsWith(condValue);
    case "endsWith":
      return searchValue.endsWith(condValue);
    case "regex":
      try {
        const flags = cond.caseSensitive ? "g" : "gi";
        return new RegExp(condValue, flags).test(searchValue);
      } catch {
        return false;
      }
  }
}

function applyActions(article: Article, rule: RssRule): Article {
  for (const action of rule.actions) {
    switch (action.type) {
      case "tag":
        if (!article.tags.includes(action.value)) article.tags.push(action.value);
        break;
      case "category":
        if (!article.categories.includes(action.value)) article.categories.push(action.value);
        break;
      case "markRead":
        article.read = true;
        break;
      case "star":
        article.starred = true;
        break;
      case "notify":
        break;
    }
  }
  return article;
}

export async function saveArticles(articles: Article[]): Promise<number> {
  if (articles.length === 0) return 0;

  const existingLinks = new Set(
    (await db.articles.where("link").anyOf(articles.map((a) => a.link)).toArray()).map((a) => a.link)
  );

  const newArticles = articles.filter((a) => !existingLinks.has(a.link));
  if (newArticles.length === 0) return 0;

  await db.articles.bulkAdd(newArticles);
  return newArticles.length;
}

export async function fetchAndProcessAll(): Promise<{ fetched: number; saved: number; errors: string[] }> {
  const errors: string[] = [];
  let fetched = 0;
  let saved = 0;

  const feeds = await db.feeds.filter((f) => f.enabled).toArray();

  for (const feed of feeds) {
    try {
      const articles = await fetchFeed(feed);
      fetched += articles.length;
      const processed = await applyRules(articles);
      saved += await saveArticles(processed);
    } catch (error) {
      errors.push(`${feed.title} : ${error instanceof Error ? error.message.split("\n")[0] : "erreur inconnue"}`);
    }
  }

  return { fetched, saved, errors };
}

// Client-side only functions (not server actions)
let workerInterval: ReturnType<typeof setInterval> | null = null;

export function startBackgroundFetch(intervalMinutes = 30): void {
  if (typeof window === "undefined") return;
  if (workerInterval) clearInterval(workerInterval);

  fetchAndProcessAll().then((result) => {
    console.log("[RSS] Initial fetch:", result);
  });

  workerInterval = setInterval(() => {
    fetchAndProcessAll().then((result) => {
      console.log("[RSS] Background fetch:", result);
    });
  }, intervalMinutes * 60 * 1000);
}

export function stopBackgroundFetch(): void {
  if (typeof window === "undefined") return;
  if (workerInterval) {
    clearInterval(workerInterval);
    workerInterval = null;
  }
}

/** Parse OPML and add the feeds not already present (by URL). */
export async function importOpml(opmlText: string): Promise<{ added: number; skipped: number; errors: string[] }> {
  const { parseOpml } = await import("./opml");
  const { feeds, errors } = await parseOpml(opmlText);
  const known = new Set((await db.feeds.toArray()).map((f) => f.url));
  const fresh = feeds.filter((f) => !known.has(f.url));
  if (fresh.length) await db.feeds.bulkAdd(fresh);
  return { added: fresh.length, skipped: feeds.length - fresh.length, errors };
}

export async function exportOpml(): Promise<string> {
  const feeds = await db.feeds.toArray();
  const { generateOpml } = await import("./opml");
  return generateOpml(feeds);
}
