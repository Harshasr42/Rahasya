// What Android's back button does: close an open sheet or confirmation first (they all close on Escape), else go back
// a screen, else leave the app without killing it.
export function onNativeBack(canGoBack: boolean, minimize: () => void): void {
  if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]')) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  else if (canGoBack) window.history.back();
  else minimize();
}
