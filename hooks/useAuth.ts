"use client";

import { create } from "zustand";
import { api, ApiError, setCsrfToken } from "@/lib/api/client";
import type { Me } from "@/types/auth";

// Not persisted: the session cookie is the only source of truth, read through /auth/me.
interface AuthStore {
  user: Me | null;
  isLoading: boolean;
  setUser: (user: Me | null) => void;
  /** Reload the account from the server (null when signed out). */
  refresh: () => Promise<Me | null>;
  /** Me on success; throws ApiError (code: invalid_credentials, totp_required, too_many_attempts…). */
  login: (username: string, password: string, totpCode?: string) => Promise<Me>;
  logout: () => Promise<void>;
}

export const useAuth = create<AuthStore>()((set) => ({
  user: null,
  isLoading: true,

  setUser: (user) => {
    setCsrfToken(user?.csrfToken ?? null);
    set({ user, isLoading: false });
  },

  refresh: async () => {
    try {
      const user = await api<Me>("/auth/me");
      setCsrfToken(user.csrfToken);
      set({ user, isLoading: false });
      return user;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) console.error(e);
      setCsrfToken(null);
      set({ user: null, isLoading: false });
      return null;
    }
  },

  login: async (username, password, totpCode) => {
    const user = await api<Me>("/auth/login", { method: "POST", body: { username, password, totp_code: totpCode || undefined } });
    setCsrfToken(user.csrfToken);
    set({ user, isLoading: false });
    return user;
  },

  logout: async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setCsrfToken(null);
    set({ user: null });
  },
}));

/** Where a signed-in account must go before anything else, if anywhere. */
export function pendingStep(user: Me): string | null {
  if (user.mustChangePassword) return "/change-password/";
  if (user.totpRequired && !user.totpEnabled) return "/setup-totp/";
  return null;
}

/** What to call an account: its display name, else its username. */
export const nameOf = (u: { displayName: string | null; username: string }) => u.displayName || u.username;

/** French message for an auth error code. */
export function authMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : "";
  const messages: Record<string, string> = {
    invalid_credentials: "Identifiants invalides.",
    invalid_display_name: "Nom invalide : 64 caractères au plus, sans caractères de contrôle ni < >.",
    totp_required: "Code à deux facteurs requis.",
    too_many_attempts: `Trop d'essais. Réessayez dans ${(e as ApiError)?.details?.retry_after ?? "quelques"} s.`,
    weak_password: "Mot de passe trop faible : 10 caractères minimum, différent du nom d'utilisateur et de « admin ».",
    same_password: "Choisissez un mot de passe différent de l'actuel.",
    invalid_code: "Code invalide.",
    totp_mandatory: "Ce hub est public : la double authentification est obligatoire.",
    last_admin: "Il faut au moins un administrateur actif.",
    self_delete: "Vous ne pouvez pas supprimer votre propre compte.",
    username_taken: "Ce nom d'utilisateur existe déjà.",
    invalid_username: "Nom d'utilisateur invalide (minuscules, chiffres, . _ -, 2 à 64 caractères).",
    forbidden: "Votre rôle ne permet pas cette action.",
    bad_passphrase: "Phrase de passe incorrecte.",
    busy: "Un déverrouillage est déjà en cours, patientez.",
    not_initialized: "Le hub n'est pas initialisé : lancez « hivora-hub init-sealed » dans le conteneur.",
    vault_unavailable: "Clé maître introuvable ou invalide : vérifiez le secret du conteneur.",
    no_account: "Aucun compte Hub n'est lié à ce compte Panel. Demandez à un administrateur.",
    not_found: "Introuvable : supprimé entre-temps ?",
    invalid_field: "Champ invalide : texte trop long, vide ou avec des caractères interdits (< >).",
    name_taken: "Ce nom est déjà utilisé.",
    org_not_empty: "Supprimez d'abord les sites de cette organisation.",
    site_not_empty: "Supprimez d'abord les équipements de ce site.",
    version_conflict: "Le schéma a été modifié par quelqu'un d'autre depuis son ouverture. Rechargez-le avant d'enregistrer.",
    diagram_too_large: "Schéma trop volumineux (5 Mo au plus) : allégez les images.",
    invalid_diagram: "Schéma illisible.",
    rack_overlap: `Ces unités sont déjà prises${(e as ApiError)?.details?.device ? ` par ${(e as ApiError).details.device}` : ""}.`,
    rack_too_small: "Un équipement est placé au-dessus de cette hauteur : déplacez-le d'abord.",
    too_many_racks: "100 baies au plus par site.",
  };
  return messages[code] ?? (e instanceof Error ? e.message : "Erreur inconnue");
}
