import { useEffect, type RefObject } from "react";
import { useLocale } from "../../i18n/locale";

export function useUnsavedGuard(dirty: boolean, leaveRef: RefObject<boolean>) {
  const { t } = useLocale();
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent) => {
      if (!leaveRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
        "a[href]",
      );
      if (!link || (link.hash && link.pathname === location.pathname)) return;
      if (window.confirm(t("orgUnsaved"))) leaveRef.current = true;
      else event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click);
    };
  }, [dirty, leaveRef, t]);
}
