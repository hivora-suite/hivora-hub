"use client";

import { create } from "zustand";
import { useEffect } from "react";
import { isToday } from "date-fns";
import type { Article, Feed, RssRule } from "@/types/feed";
import { db } from "@/lib/db";
import { fetchAndProcessAll } from "@/lib/rss/fetch";
import { randomId } from "@/lib/utils";

interface RssState {
  articles: Article[];
  feeds: Feed[];
  rules: RssRule[];
  isLoading: boolean;
  lastFetch: number | null;
  /** Feeds that could not be read or saved, shown by the widget (one line each). */
  error: string | null;
  fetchAll: () => Promise<void>;
  /** Marks an article read (opened): its title is greyed, nothing more. */
  markRead: (id: string) => Promise<void>;
  toggleStar: (id: string) => Promise<void>;
  addFeed: (feed: Omit<Feed, "id" | "createdAt" | "updatedAt">) => Promise<void>;
  updateFeed: (id: string, data: Partial<Feed>) => Promise<void>;
  deleteFeed: (id: string) => Promise<void>;
  addRule: (rule: Omit<RssRule, "id" | "createdAt">) => Promise<void>;
  updateRule: (id: string, data: Partial<RssRule>) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  loadFromDb: () => Promise<void>;
}

/** Articles published today (of the 500 loaded). */
export const useTodayCount = () => useRss((s) => s.articles.filter((a) => isToday(new Date(a.isoDate))).length);

export const useRss = create<RssState>((set, get) => ({
  articles: [],
  feeds: [],
  rules: [],
  isLoading: false,
  lastFetch: null,
  error: null,

  loadFromDb: async () => {
    try {
      const [articles, feeds, rules] = await Promise.all([
        db.articles.orderBy("isoDate").reverse().limit(500).toArray(),
        db.feeds.toArray(),
        db.rules.toArray(),
      ]);
      set({ articles, feeds, rules, isLoading: false });
    } catch (error) {
      set({ error: `Base locale du navigateur : ${error instanceof Error ? error.message : String(error)}`, isLoading: false });
    }
  },

  fetchAll: async () => {
    set({ isLoading: true, error: null });
    try {
      const { errors } = await fetchAndProcessAll();
      set({ error: errors.length ? errors.join("\n") : null });
      await get().loadFromDb();
      set({ lastFetch: Date.now(), isLoading: false });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Erreur inconnue", isLoading: false });
    }
  },

  markRead: async (id) => {
    const article = get().articles.find((a) => a.id === id);
    if (!article || article.read) return;

    await db.articles.update(id, { read: true });
    set((state) => ({ articles: state.articles.map((a) => (a.id === id ? { ...a, read: true } : a)) }));
  },

  toggleStar: async (id) => {
    const article = get().articles.find((a) => a.id === id);
    if (!article) return;

    const newStarred = !article.starred;
    await db.articles.update(id, { starred: newStarred });
    set((state) => ({
      articles: state.articles.map((a) => (a.id === id ? { ...a, starred: newStarred } : a)),
    }));
  },

  addFeed: async (feedData) => {
    const feed: Feed = {
      ...feedData,
      id: `feed_${randomId()}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await db.feeds.add(feed);
    set((state) => ({ feeds: [...state.feeds, feed] }));
  },

  updateFeed: async (id, data) => {
    await db.feeds.update(id, { ...data, updatedAt: Date.now() });
    set((state) => ({
      feeds: state.feeds.map((f) => (f.id === id ? { ...f, ...data, updatedAt: Date.now() } : f)),
    }));
  },

  deleteFeed: async (id) => {
    await db.feeds.delete(id);
    await db.articles.where("feedId").equals(id).delete();
    set((state) => ({
      feeds: state.feeds.filter((f) => f.id !== id),
      articles: state.articles.filter((a) => a.feedId !== id),
    }));
  },

  addRule: async (ruleData) => {
    const rule: RssRule = {
      ...ruleData,
      id: `rule_${randomId()}`,
      createdAt: Date.now(),
    };
    await db.rules.add(rule);
    set((state) => ({ rules: [...state.rules, rule] }));
  },

  updateRule: async (id, data) => {
    await db.rules.update(id, data);
    set((state) => ({
      rules: state.rules.map((r) => (r.id === id ? { ...r, ...data } : r)),
    }));
  },

  deleteRule: async (id) => {
    await db.rules.delete(id);
    set((state) => ({ rules: state.rules.filter((r) => r.id !== id) }));
  },
}));

// Auto-load on mount
export function useRssInit() {
  const loadFromDb = useRss((s) => s.loadFromDb);
  useEffect(() => {
    loadFromDb();
  }, [loadFromDb]);
}
