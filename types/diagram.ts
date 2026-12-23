import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

export type { ExcalidrawElement };

// The old browser diagrams (Dexie "diagrams"), kept only to import them into a site (lot B3).

export interface Diagram {
  id: string;
  name: string;
  description?: string;
  elements: ExcalidrawElement[]; // Excalidraw JSON
  appState: { viewBackgroundColor: string }; // minimal app state
  files: Record<string, { dataURL: string; mimeType: string }>; // embedded images
  assetBindings: AssetBinding[]; // shapeId -> assetId mapping
  version: number; // incremented on each save
  createdAt: number;
  updatedAt: number;
}

export interface AssetBinding {
  shapeId: string;
  assetId: string;
  syncedProps: string[]; // which props are synced (ip, hostname, etc.)
}

export interface DiagramVersion {
  id: string;
  diagramId: string;
  elements: ExcalidrawElement[];
  appState: { viewBackgroundColor: string };
  files: Record<string, { dataURL: string; mimeType: string }>;
  assetBindings: AssetBinding[];
  version: number;
  message?: string; // commit message
  createdAt: number;
}
