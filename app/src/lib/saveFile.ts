// Hand a file to the user. Browsers download it; the Android WebView cannot, so there it is written to the app's
// cache and offered through the system share sheet (save to Files, Drive, WhatsApp…).
import { Capacitor } from "@capacitor/core";

export const isNativeApp = () => Capacitor.isNativePlatform();

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export async function saveFile(name: string, blob: Blob, title?: string): Promise<boolean> {
  try {
    if (isNativeApp()) {
      const { Filesystem, Directory } = await import("@capacitor/filesystem");
      const { Share } = await import("@capacitor/share");
      const { uri } = await Filesystem.writeFile({ path: name, data: await base64(blob), directory: Directory.Cache });
      await Share.share({ title: title ?? name, files: [uri] });
      return true;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  } catch {
    return false; // includes closing the share sheet without choosing: nothing was handed over
  }
}

/** Remove files this app wrote for sharing (they may hold exported personal data). */
export async function clearSharedFiles(): Promise<boolean> {
  if (!isNativeApp()) return true;
  try {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { files } = await Filesystem.readdir({ path: "", directory: Directory.Cache });
    await Promise.all(files.filter((f) => f.type === "file" && f.name.startsWith("rahasya-")).map((f) => Filesystem.deleteFile({ path: f.name, directory: Directory.Cache })));
    return true;
  } catch {
    return false;
  }
}
