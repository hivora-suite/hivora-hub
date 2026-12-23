"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";

/** `description`: what the question is about (the phase a step goes in…), under the title. */
type Question = { title: string; description?: string; action: string; danger?: boolean; field?: { label: string; value?: string; max: number } };
type Ask = (q: Question) => Promise<string | null>;

const AskContext = createContext<Ask>(() => Promise.resolve(null));

/** The app's confirm and prompt, in its own style: `await ask(...)` gives the text typed ("ok" with no field: truthy, so `if (!(await ask(…))) return;` works), or null if cancelled. */
export const useAsk = () => useContext(AskContext);

export function AskProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [question, setQuestion] = useState<Question | null>(null);
  const answer = useRef<(value: string | null) => void>(null);
  const ask = useCallback<Ask>(
    (q) =>
      new Promise((resolve) => {
        answer.current = resolve;
        // After the menu that asked has closed, so it does not take the focus back.
        setTimeout(() => setQuestion(q));
      }),
    [],
  );
  const close = (value: string | null) => {
    answer.current?.(value);
    answer.current = null;
    setQuestion(null);
  };

  return (
    <AskContext.Provider value={ask}>
      {children}
      <Dialog open={!!question} onOpenChange={(open) => !open && close(null)}>
        {question && (
          <DialogContent title={question.title} description={question.description} closeLabel={t("common.close")} className="max-w-md">
            <form
              noValidate
              className="grid gap-6"
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(new FormData(e.currentTarget).get("value") ?? "").trim();
                if (!question.field) close("ok");
                else if (value) close(value);
              }}
            >
              {question.field && (
                <div className="grid gap-2">
                  <Label htmlFor="ask-value">{question.field.label}</Label>
                  <Input id="ask-value" name="value" autoFocus maxLength={question.field.max} defaultValue={question.field.value} autoComplete="off" />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => close(null)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" variant={question.danger ? "destructive" : "default"} autoFocus={!question.field}>
                  {question.action}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </AskContext.Provider>
  );
}
