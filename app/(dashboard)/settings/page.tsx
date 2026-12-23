"use client";

import { useState, useEffect } from "react";
import { Moon, Sun, Monitor, Bell, Database, Download, Upload, Key, Shield, Loader2, Save, Settings, Trash2, RotateCcw, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { PageHeader } from "@/components/app-shell"
import { AccountSecurity } from "@/components/settings/account-security"
import { useRss } from "@/hooks/useRss"
import { db, initializeDb } from "@/lib/db"
import { writePref } from "@/lib/prefs"
import { exportOpml, importOpml } from "@/lib/rss/fetch"

export default function SettingsPage() {
  const { feeds, addFeed, updateFeed, deleteFeed, fetchAll } = useRss();
  type Tab = "general" | "appearance" | "rss" | "security" | "data";
  const [activeTab, setActiveTab] = useState<Tab>("general");
  useEffect(() => {
    const tab = new URLSearchParams(location.search).get("tab");
    if (tab) setActiveTab(tab as Tab);
  }, []);
  const [isLoading, setIsLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  // General settings
  const [timezone, setTimezone] = useState("");
  const [language, setLanguage] = useState("fr");
  const [compactMode, setCompactMode] = useState(false);

  // Appearance
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");

  // RSS
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [newFeedCategory, setNewFeedCategory] = useState("imported");
  const [showImportOpml, setShowImportOpml] = useState(false);
  const [opmlText, setOpmlText] = useState("");

  useEffect(() => {
    loadPrefs();
  }, []);

  const loadPrefs = async () => {
    const prefs = await db.prefs.toArray();
    const prefMap = Object.fromEntries(prefs.map((p) => [p.key, p.value]));
    setTimezone(prefMap.timezone as string || Intl.DateTimeFormat().resolvedOptions().timeZone);
    setLanguage(prefMap.language as string || "fr");
    setCompactMode(prefMap.compactMode as boolean || false);
    setTheme(prefMap.theme as "light" | "dark" | "system" || "system");
    applyTheme(prefMap.theme as "light" | "dark" | "system" || "system");
  };

  const savePref = async (key: string, value: unknown) => {
    await db.prefs.put({ key, value });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const applyTheme = (t: "light" | "dark" | "system") => {
    const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  };

  const handleSaveGeneral = async () => {
    await Promise.all([
      savePref("timezone", timezone),
      savePref("language", language),
      savePref("compactMode", compactMode),
    ]);
  };

  const handleSaveAppearance = async () => {
    await savePref("theme", theme);
    writePref("theme", theme); // read by Providers on every load
    applyTheme(theme);
  };

  const handleAddFeed = async () => {
    if (!newFeedUrl.trim()) return;
    try {
      await addFeed({ url: newFeedUrl, title: newFeedUrl, category: newFeedCategory, enabled: true, fetchInterval: 30 });
      setNewFeedUrl("");
      fetchAll();
    } catch (error) {
      alert("Erreur: " + (error instanceof Error ? error.message : "Inconnue"));
    }
  };

  const handleExportOpml = async () => {
    const opml = await exportOpml();
    const blob = new Blob([opml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hivora-hub-feeds.opml";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportOpml = async () => {
    if (!opmlText.trim()) return;
    try {
      const { added, errors } = await importOpml(opmlText);
      if (errors.length) alert(errors.join("\n"));
      if (added) {
        setShowImportOpml(false);
        setOpmlText("");
        fetchAll();
      }
    } catch (error) {
      alert("Erreur import: " + (error instanceof Error ? error.message : "Inconnue"));
    }
  };

  const tabs = [
    { id: "general", label: "Général", icon: Settings },
    { id: "appearance", label: "Apparence", icon: Monitor },
    { id: "rss", label: "Flux RSS", icon: Database },
    { id: "security", label: "Sécurité", icon: Shield },
    { id: "data", label: "Données", icon: Download },
  ];

  return (
    <div className="animate-enter stagger space-y-6 max-w-4xl mx-auto">
      <PageHeader title="Paramètres" />

      <div className="flex gap-6">
        {/* Sidebar */}
        <div className="w-48 flex-shrink-0">
          <nav className="space-y-1" aria-label="Paramètres">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <tab.icon className="size-4" />
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {activeTab === "general" && (
            <Card>
              <CardHeader>
                <CardTitle>Général</CardTitle>
                <CardDescription>Préférences de base de l'interface</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="timezone">Fuseau horaire</Label>
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                    <SelectContent>
                      {Intl.supportedValuesOf("timeZone").map((tz) => (
                        <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="language">Langue</Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fr">Français</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Mode compact</Label>
                    <p className="text-sm text-muted-foreground">Réduit l'espacement pour afficher plus de contenu</p>
                  </div>
                  <Switch checked={compactMode} onCheckedChange={setCompactMode} />
                </div>
                <Button onClick={handleSaveGeneral} disabled={isLoading}>
                  {isLoading ? <Loader2 className="size-4 animate-spin mr-2" /> : <>Enregistrer <Save className="size-4 ml-2" /></>}
                </Button>
              </CardContent>
            </Card>
          )}

          {activeTab === "appearance" && (
            <Card>
              <CardHeader>
                <CardTitle>Apparence</CardTitle>
                <CardDescription>Thème et affichage</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Thème</Label>
                  <div className="grid grid-cols-3 gap-3">
                    {(["light", "dark", "system"] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setTheme(t)}
                        className={`p-4 border rounded-lg transition-all flex flex-col items-center gap-2 ${
                          theme === t
                            ? "border-primary bg-primary/5"
                            : "hover:bg-muted"
                        }`}
                      >
                        {t === "light" && <Sun className="size-6" />}
                        {t === "dark" && <Moon className="size-6" />}
                        {t === "system" && <Monitor className="size-6" />}
                        <span className="capitalize">{t}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <Button onClick={handleSaveAppearance} disabled={isLoading}>
                  {isLoading ? <Loader2 className="size-4 animate-spin mr-2" /> : <>Appliquer <Save className="size-4 ml-2" /></>}
                </Button>
              </CardContent>
            </Card>
          )}

          {activeTab === "rss" && (
            <div className="space-y-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Flux RSS configurés</CardTitle>
                    <CardDescription>{feeds.length} flux • {feeds.filter(f => f.enabled).length} actifs</CardDescription>
                  </div>
                  <Button variant="outline" onClick={() => fetchAll()} disabled={isLoading}>
                    <RotateCcw className="size-4 mr-2" /> Rafraîchir maintenant
                  </Button>
                </CardHeader>
                <CardContent>
                  {feeds.length === 0 ? (
                    <p className="text-muted-foreground text-center py-8">Aucun flux. Ajoutez-en un ci-dessous ou importez un OPML.</p>
                  ) : (
                    <div className="space-y-3">
                      {feeds.map((feed) => (
                        <div key={feed.id} className="flex items-center gap-3 p-3 border rounded-lg">
                          <Switch
                            checked={feed.enabled}
                            onCheckedChange={(c) => updateFeed(feed.id, { enabled: c })}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate">{feed.title}</p>
                            <p className="text-sm text-muted-foreground truncate">{feed.url}</p>
                          </div>
                          <Badge variant="secondary" className="capitalize">{feed.category}</Badge>
                          <Badge variant="outline">{feed.fetchInterval}min</Badge>
                          <Button variant="ghost" size="icon" onClick={() => deleteFeed(feed.id)} className="text-destructive">
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Ajouter un flux</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="newFeedUrl">URL du flux</Label>
                    <Input
                      id="newFeedUrl"
                      value={newFeedUrl}
                      onChange={(e) => setNewFeedUrl(e.target.value)}
                      placeholder="https://exemple.com/feed.xml"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="newFeedCategory">Catégorie</Label>
                    <Select value={newFeedCategory} onValueChange={setNewFeedCategory}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="alertes">Alertes</SelectItem>
                        <SelectItem value="vulnerabilites">Vulnérabilités</SelectItem>
                        <SelectItem value="menaces">Menaces</SelectItem>
                        <SelectItem value="correctifs">Correctifs</SelectItem>
                        <SelectItem value="actu">Actualités</SelectItem>
                        <SelectItem value="imported">Importé</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button onClick={handleAddFeed} disabled={!newFeedUrl.trim()}>
                    <Plus className="size-4 mr-2" /> Ajouter
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Import / Export OPML</CardTitle>
                    <CardDescription>Portabilité des flux RSS</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={handleExportOpml}>
                      <Download className="size-4 mr-2" /> Exporter OPML
                    </Button>
                    <Button variant="outline" onClick={() => setShowImportOpml(true)}>
                      <Upload className="size-4 mr-2" /> Importer OPML
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {showImportOpml && (
                    <div className="space-y-4">
                      <textarea
                        value={opmlText}
                        onChange={(e) => setOpmlText(e.target.value)}
                        placeholder="Collez le contenu OPML ici..."
                        className="w-full min-h-[200px] p-3 border rounded-md font-mono text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => { setShowImportOpml(false); setOpmlText(""); }}>Annuler</Button>
                        <Button onClick={handleImportOpml}>Importer</Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {activeTab === "security" && <AccountSecurity />}

          {activeTab === "data" && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Sauvegarde / Restauration</CardTitle>
                  <CardDescription>Exportez toutes vos données (assets, diagrammes, flux, règles) ou restaurez une sauvegarde</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={async () => {
                      const data = {
                        assets: await db.assets.toArray(),
                        diagrams: await db.diagrams.toArray(),
                        diagramVersions: await db.diagramVersions.toArray(),
                        feeds: await db.feeds.toArray(),
                        articles: await db.articles.toArray(),
                        rules: await db.rules.toArray(),
                        prefs: await db.prefs.toArray(),
                        exportedAt: new Date().toISOString(),
                      };
                      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `hivora-hub-backup-${new Date().toISOString().split("T")[0]}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}>
                      <Download className="size-4 mr-2" /> Exporter tout (JSON)
                    </Button>
                    <Button variant="outline" onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = ".json";
                      input.onchange = async (e) => {
                        const file = (e.target as HTMLInputElement).files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        try {
                          const data = JSON.parse(text);
                          if (data.assets) await db.assets.bulkPut(data.assets);
                          if (data.diagrams) await db.diagrams.bulkPut(data.diagrams);
                          if (data.diagramVersions) await db.diagramVersions.bulkPut(data.diagramVersions);
                          if (data.feeds) await db.feeds.bulkPut(data.feeds);
                          if (data.articles) await db.articles.bulkPut(data.articles);
                          if (data.rules) await db.rules.bulkPut(data.rules);
                          if (data.prefs) await db.prefs.bulkPut(data.prefs);
                          alert("Restauration terminée. Rechargez la page.");
                          window.location.reload();
                        } catch {
                          alert("Fichier invalide");
                        }
                      };
                      input.click();
                    }}>
                      <Upload className="size-4 mr-2" /> Importer une sauvegarde
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-destructive/50">
                <CardHeader>
                  <CardTitle className="text-destructive">Zone de danger</CardTitle>
                  <CardDescription>Actions irréversibles</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <p className="font-medium">Réinitialiser toutes les données</p>
                      <p className="text-sm text-muted-foreground">Supprime tous les assets, diagrammes, flux, articles et préférences. Conserve le compte utilisateur.</p>
                    </div>
                    <Button variant="destructive" onClick={async () => {
                      if (confirm("Êtes-vous sûr ? Cette action est IRRÉVERSIBLE.")) {
                        await Promise.all([
                          db.assets.clear(),
                          db.diagrams.clear(),
                          db.diagramVersions.clear(),
                          db.feeds.clear(),
                          db.articles.clear(),
                          db.rules.clear(),
                          db.prefs.clear(),
                        ]);
                        await initializeDb();
                        alert("Données réinitialisées. Rechargez la page.");
                        window.location.reload();
                      }
                    }}>
                      <Trash2 className="size-4 mr-2" /> Tout effacer
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

