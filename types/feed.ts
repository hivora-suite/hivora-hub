export interface Feed {
  id: string;
  url: string;
  title: string;
  category: string; // user-defined category
  enabled: boolean;
  fetchInterval: number; // minutes
  lastFetched?: number;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Article {
  id: string;
  feedId: string;
  title: string;
  link: string;
  content?: string;
  contentSnippet?: string;
  isoDate: string;
  author?: string;
  categories: string[]; // from feed + user rules
  tags: string[]; // user-applied tags
  read: boolean;
  starred: boolean;
  createdAt: number;
}

export interface RssRule {
  id: string;
  name: string;
  match: "all" | "any"; // all conditions must match OR any
  conditions: RssCondition[];
  actions: RssAction[];
  enabled: boolean;
  createdAt: number;
}

export type RssConditionField = "title" | "content" | "author" | "feedTitle" | "category";
export type RssConditionOp = "contains" | "notContains" | "regex" | "equals" | "startsWith" | "endsWith";

export interface RssCondition {
  field: RssConditionField;
  operator: RssConditionOp;
  value: string;
  caseSensitive: boolean;
}

export type RssActionType = "tag" | "category" | "markRead" | "star" | "notify";

export interface RssAction {
  type: RssActionType;
  value: string; // tag name, category name, etc.
}

export interface OpmlOutline {
  text: string;
  title?: string;
  type?: string;
  xmlUrl?: string;
  htmlUrl?: string;
  outlines?: OpmlOutline[];
}

export interface OpmlData {
  title?: string;
  outlines: OpmlOutline[];
}
